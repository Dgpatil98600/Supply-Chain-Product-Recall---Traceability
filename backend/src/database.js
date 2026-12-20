import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import { models } from './models.js'
import { startLocalDatabase } from './replica.js'

// Resolve the same backend/.env for npm scripts and direct launches from src.
const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)
export const dbName = process.env.DB_NAME
export const origin = process.env.WEB_ORIGIN
export const demo = process.env.DEMO_LOGIN === 'true'

export async function connect(uri = process.env.MONGO_URI, name = dbName) {
  if (!name || !uri) throw Error('Configure MONGO_URI and DB_NAME in backend/.env.')
  mongoose.set('autoCreate', false)
  mongoose.set('autoIndex', false)
  await mongoose.connect(uri, { dbName: name, serverSelectionTimeoutMS: 5000 })
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName || !hello.isWritablePrimary) throw Error('Writable replica set required.')
}

// The API and seed commands share this lifecycle. Browser tests and the review
// launcher use connect() directly with their own disposable replica instead.
export async function openDatabase() {
  const replica = await startLocalDatabase(process.env.MONGO_URI)
  async function close() {
    try {
      await mongoose.disconnect()
    } finally {
      await replica?.stop()
    }
  }
  try {
    await connect()
    return { child: replica?.child, close }
  } catch (error) {
    await close()
    throw error
  }
}

export async function prepareIndexes(collections = models) {
  for (const model of collections) await model.createIndexes()
}
export const atomic = (work) =>
  mongoose.connection.transaction(work, {
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' },
  })
