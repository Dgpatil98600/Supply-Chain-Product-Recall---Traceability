import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import mongoose from 'mongoose'
import { createApp } from '../src/app.js'
import { connect, prepareIndexes } from '../src/database.js'
import { seed } from './import.js'
import { startReplica } from '../src/replica.js'

const mode = process.argv[2] || 'register'
if (!['demo', 'register', 'accounts'].includes(mode)) throw Error('Choose register, demo or accounts.')
const dir = mkdtempSync(resolve('test-mongo-'))
const replica = await startReplica(dir)
const live = mode === 'register'
const { http, io } = createApp('http://127.0.0.1:5181', !live)
try {
  await connect(replica.uri, 'recallchain_test_browser')
  if (live) await prepareIndexes()
  else await seed(mode)
  const port = live ? 4114 : mode === 'accounts' ? 4112 : 4113
  http.listen(port, '127.0.0.1')
  await once(http, 'listening')
  console.log('Browser test API ready for ' + mode + ' on port ' + port)
  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 10 * 60 * 1000)
    const stop = () => {
      clearTimeout(timeout)
      resolve()
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
    http.on('request', (req, res) => {
      if (
        req.method === 'POST' &&
        (req.originalUrl || req.url) === (live ? '/api/test-finished' : '/api/logout') &&
        req.headers.origin === 'http://127.0.0.1:5181'
      ) {
        res.once('finish', () => setTimeout(stop, 1500))
      }
    })
  })
} finally {
  await io.close()
  await mongoose.disconnect()
  await replica.stop()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
}
