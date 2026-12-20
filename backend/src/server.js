import { once } from 'node:events'
import mongoose from 'mongoose'
import { connect, demo, origin, prepareIndexes } from './database.js'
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
  try {
    hint = 'Check MONGO_URI and replica readiness. For local MongoDB, run npm.cmd run db in backend first.'
    await connect()
    hint = 'Check MongoDB permissions to create collections and indexes.'
    if (demo && !(await mongoose.connection.db.listCollections({ name: 'accounts' }).hasNext())) {
      console.warn('No demo accounts found. You can still create a new network.')
    }
    await prepareIndexes()
    hint = 'Check the API port and local network permissions.'
    const { http, io } = createApp(origin)
    http.listen(port, '127.0.0.1')
    await once(http, 'listening')
    console.log('RecallChain API ready.')
    const stop = () => io.close(() => mongoose.disconnect())
    process.once('SIGTERM', stop)
    process.once('SIGINT', stop)
  } catch (error) {
    await mongoose.disconnect()
    // Keep connection details and raw driver errors out of startup messages.
    if (error.code === 'EADDRINUSE') {
      return 'API port already in use. Check for a running RecallChain API before starting a second copy.'
    }
    return hint
  }
}

const failure = await start()
if (failure) {
  console.error('API startup failed.', failure)
  process.exitCode = 1
}
