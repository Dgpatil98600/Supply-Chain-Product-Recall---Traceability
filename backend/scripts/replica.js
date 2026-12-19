import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { mongo } from 'mongoose'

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
  let failed = false
  child.on('error', () => {
    failed = true
  })
  const uri = 'mongodb://' + host
  const client = new mongo.MongoClient(uri + '/?directConnection=true', {
    serverSelectionTimeoutMS: 25000,
  })
  async function stop() {
    if (child.exitCode !== null || failed) return
    const exited = once(child, 'exit')
    const admin = new mongo.MongoClient(uri + '/?directConnection=true', {
      serverSelectionTimeoutMS: 1000,
    })
    try {
      await admin.db('admin').command({ shutdown: 1, force: true, timeoutSecs: 1 })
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
    while (Date.now() < deadline && child.exitCode === null && !failed) {
      const db = client.db('admin')
      const hello = await db.command({ hello: 1 })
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
    if (child.exitCode === null && !failed) child.kill()
    throw error
  } finally {
    await client.close()
  }
}
