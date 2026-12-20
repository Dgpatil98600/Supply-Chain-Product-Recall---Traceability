import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { mongo } from 'mongoose'

const localDirectory = fileURLToPath(new URL('../.local/mongo', import.meta.url))

// Only the bundled local configuration opts into process management. A busy
// port is left alone. The caller must still verify the configured replica set.
export async function startLocalDatabase(uri, { directory = localDirectory, port = 27181 } = {}) {
  if (uri !== 'mongodb://127.0.0.1:' + port + '/?replicaSet=rcLocal') return
  try {
    return await startReplica(directory, port)
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
  }
}

export async function startReplica(directory, port = 0) {
  const probe = createServer().listen(port, '127.0.0.1')
  await once(probe, 'listening')
  port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  mkdirSync(directory, { recursive: true })
  const host = '127.0.0.1:' + port
  const child = spawn(
    'mongod',
    [
      '--dbpath',
      directory,
      '--port',
      String(port),
      '--bind_ip',
      '127.0.0.1',
      '--replSet',
      'rcLocal',
      '--oplogSize',
      '64',
      '--wiredTigerCacheSizeGB',
      '0.25',
      '--logpath',
      directory + '/mongod.log',
      '--logappend',
    ],
    { windowsHide: true, stdio: 'ignore' },
  )
  await once(child, 'spawn')
  const running = () => child.exitCode === null && child.signalCode === null
  const uri = 'mongodb://' + host
  const client = new mongo.MongoClient(uri + '/?directConnection=true', {
    serverSelectionTimeoutMS: 25000,
  })
  async function stop() {
    if (!running()) return
    const exited = once(child, 'exit')
    const admin = new mongo.MongoClient(uri + '/?directConnection=true', {
      serverSelectionTimeoutMS: 1000,
    })
    try {
      const db = admin.db('admin')
      if ((await db.command({ serverStatus: 1 })).pid === child.pid && running()) {
        await db.command({ shutdown: 1, force: true, timeoutSecs: 1 })
      }
    } catch {
      /* A shutdown normally closes the connection. */
    }
    await admin.close()
    const timer = setTimeout(() => child.kill(), 6000)
    await exited
    clearTimeout(timer)
  }
  try {
    const deadline = Date.now() + 45000
    let initialized = false
    let verified = false
    while (Date.now() < deadline && running()) {
      const db = client.db('admin')
      const hello = await db.command({ hello: 1 })
      // The port can change hands between releasing the probe and mongod binding.
      if (!verified) {
        if ((await db.command({ serverStatus: 1 })).pid !== child.pid) {
          throw Error('MongoDB port belongs to a different process.')
        }
        verified = true
      }
      if (hello?.isWritablePrimary && hello.setName === 'rcLocal') {
        return { uri: uri + '/?replicaSet=rcLocal', child, stop }
      }
      if (hello?.isreplicaset && !initialized) {
        await db.command({ replSetInitiate: { _id: 'rcLocal', members: [{ _id: 0, host }] } })
        initialized = true
      }
      await delay(250)
    }
    throw Error('Check mongod on PATH and mongod.log in ' + directory)
  } catch (error) {
    if (running()) child.kill()
    throw error
  } finally {
    await client.close()
  }
}
