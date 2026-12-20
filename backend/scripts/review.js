import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import mongoose from 'mongoose'
import { createApp } from '../src/app.js'
import { connect } from '../src/database.js'
import { seed } from './import.js'
import { startReplica } from '../src/replica.js'

const webRoot = resolve(process.argv[2] || '')
const port = 4180
const origin = 'http://127.0.0.1:' + port

async function review() {
  if (basename(webRoot) !== 'dist' || !existsSync(join(webRoot, 'index.html')) ||
      !existsSync(join(webRoot, 'assets'))) {
    console.error('Build the frontend first, then pass its dist folder to the review command.')
    process.exitCode = 1
    return
  }

  const directory = mkdtempSync(join(tmpdir(), 'recallchain-review-'))
  let replica, app
  try {
    // Always use a new local replica. Never seed the configured application database.
    replica = await startReplica(directory)
    await connect(replica.uri, 'recallchain_review')
    await seed('demo')
    app = createApp(origin, true, webRoot)
    app.http.listen(port, '127.0.0.1')
    await once(app.http, 'listening')
    console.log('RecallChain review ready at ' + origin)
    console.log('Choose Create account or Try fictional demo. Press Enter to stop and discard review data.')
    await new Promise((stop) => {
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
      process.stdin.once('data', stop)
    })
  } catch (error) {
    console.error(error.code === 'EADDRINUSE'
      ? 'Review port 4180 is in use. Close the previous review before starting another.'
      : 'Review startup failed. Check that mongod is on PATH and the frontend build is available.')
    process.exitCode = 1
  } finally {
    process.stdin.pause()
    await app?.io.close()
    await mongoose.disconnect()
    await replica?.stop()
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 })
  }
}

await review()
