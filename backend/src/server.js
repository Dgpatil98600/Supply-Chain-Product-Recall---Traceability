import { once } from 'node:events'
import mongoose from 'mongoose'
import { openDatabase, demo, origin, prepareIndexes } from './database.js'
import { createApp } from './app.js'

const port = Number(process.env.PORT)
function configurationError() {
  const required = ['MONGO_URI', 'DB_NAME', 'WEB_ORIGIN', 'PORT']
  const missing = required.filter((name) => !process.env[name]?.trim())
  if (missing.length) {
    return 'Missing ' + missing.join(', ') + '. Check backend/.env or copy backend/.env.example if absent.'
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return 'Set PORT in backend/.env to a number from 1 to 65535.'
  }
}

async function start() {
  let hint = configurationError()
  if (hint) return hint
  let database, app
  let stop
  const stopped = new Promise((resolve) => { stop = resolve })
  process.once('SIGINT', () => stop())
  process.once('SIGTERM', () => stop())
  try {
    hint = 'Check MONGO_URI and replica readiness. For local MongoDB, check mongod on PATH and backend/.local/mongo/mongod.log.'
    database = await openDatabase()
    if (database.child) {
      const lost = 'Local MongoDB stopped unexpectedly. Check backend/.local/mongo/mongod.log.'
      database.child.once('exit', () => stop(lost))
      if (database.child.exitCode !== null || database.child.signalCode !== null) return lost
    }
    hint = 'Check MongoDB permissions to create collections and indexes.'
    if (demo && !(await mongoose.connection.db.listCollections({ name: 'accounts' }).hasNext())) {
      console.warn('No demo accounts found. You can still create a new network.')
    }
    await prepareIndexes()
    hint = 'Check the API port and local network permissions.'
    app = createApp(origin)
    app.http.listen(port, '127.0.0.1')
    await once(app.http, 'listening')
    console.log('MongoDB replica set ready. RecallChain API ready.')
    return await stopped
  } catch (error) {
    // Keep connection details and raw driver errors out of startup messages.
    if (error.code === 'ENOENT') return 'MongoDB Server is required. Install it and add mongod to PATH.'
    if (error.code === 'EADDRINUSE') {
      return 'API port already in use. Check for a running RecallChain API before starting a second copy.'
    }
    return hint
  } finally {
    try {
      await app?.io.close()
    } finally {
      await database?.close()
    }
  }
}

const failure = await start()
if (failure) {
  console.error('RecallChain API error.', failure)
  process.exitCode = 1
}
