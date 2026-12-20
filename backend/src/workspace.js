import mongoose from 'mongoose'
import { randomBytes } from 'node:crypto'
import { ensure } from './domain.js'
import { Action, Batch, Lot, Notice, Operation, Recall, Sale, Shipment, Site } from './models.js'

const operational = { Action, Batch, Lot, Notice, Operation, Recall, Sale, Shipment, Site }

// All network databases share the same connection pool and transaction sessions.
// Only a server-issued ID from an account or invitation can select a database.
export function newWorkspace() {
  const prefix = mongoose.connection.name
  ensure(/^[a-zA-Z0-9_-]{1,35}$/.test(prefix), 'Invalid registration database name.', 500)
  return prefix + '_w_' + randomBytes(12).toString('hex')
}

export function storeFor(workspace) {
  if (!workspace) return operational // opt-in fixtures only
  const prefix = mongoose.connection.name + '_w_'
  ensure(workspace.startsWith(prefix) && /^[a-f0-9]{24}$/.test(workspace.slice(prefix.length)),
    'Invalid workspace.', 403)
  const db = mongoose.connection.useDb(workspace, { useCache: true, noListener: true })
  for (const [name, base] of Object.entries(operational)) {
    if (!db.models[name]) db.model(name, base.schema)
  }
  return db.models
}

export const siteRoom = (workspace, siteId) => 'site:' + (workspace || 'demo') + ':' + siteId
