import mongoose from 'mongoose'
import { connect, origin, prepareIndexes } from './database.js'
import { createApp } from './app.js'

try {
  if (!origin || !process.env.PORT) throw Error('Configuration incomplete')
  await connect()
  if (!(await mongoose.connection.db.listCollections({ name: 'accounts' }).hasNext())) {
    console.error('No accounts found. Seed the selected database before starting the API.')
    throw Error('Uninitialized database')
  }
  await prepareIndexes()
  const { http, io } = createApp(origin)
  http.listen(Number(process.env.PORT), '127.0.0.1', () => console.log('RecallChain API ready.'))
  const stop = () => io.close(() => mongoose.disconnect())
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
} catch (error) {
  console.error('API startup failed. Check environment and replica readiness.', error.name)
  await mongoose.disconnect()
  process.exitCode = 1
}
