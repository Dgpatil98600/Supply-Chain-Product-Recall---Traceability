import mongoose from 'mongoose'
const { Schema } = mongoose
const id = { _id: { type: String, required: true } }
const audit = { actor: String, at: { type: Date, default: Date.now } }
function model(name, fields, indexes = []) {
  const schema = new Schema({ ...id, ...fields }, { versionKey: false, strict: 'throw' })
  for (const index of indexes) schema.index(index)
  return mongoose.model(name, schema)
}
export const Site = model('Site', { name: String, city: String, role: String })
export const Account = model('Account', { siteId: String, passwordHash: String })
export const Session = model('Session', { siteId: String, expires: { type: Date, expires: 0 } })
export const Lot = model(
  'Lot',
  {
    ...audit,
    ingredient: String,
    grams: Number,
    remaining: Number,
    receivedAt: Date,
    receivedBy: String,
    recallId: String,
  },
  [{ actor: 1, at: -1 }],
)

// Stock and the recall gate share a write target, even for sales at different sites.
export const Batch = model(
  'Batch',
  {
    ...audit,
    sku: String,
    product: String,
    units: Number,
    inputs: [{ _id: String, lotId: String, grams: Number }],
    stock: { type: Map, of: Number },
    held: { type: Map, of: Number },
    recallId: String,
  },
  [{ 'inputs.lotId': 1 }, { sku: 1 }],
)
export const Shipment = model(
  'Shipment',
  {
    ...audit,
    batchId: String,
    toId: String,
    units: Number,
    receivedAt: Date,
    intercept: String,
  },
  [
    { actor: 1, batchId: 1 },
    { toId: 1, batchId: 1 },
    { batchId: 1, receivedAt: 1 },
  ],
)
export const Sale = model(
  'Sale',
  {
    ...audit,
    batchId: String,
    units: Number,
    customerRef: String,
  },
  [{ actor: 1, batchId: 1 }, { batchId: 1 }, { actor: 1, at: -1 }],
)
export const Notice = model('Notice', {
  ...audit,
  lotId: { type: String, unique: true },
  reason: String,
  confirmedAt: Date,
})
export const Recall = model(
  'Recall',
  {
    ...audit,
    lotId: String,
    batchIds: [String],
    sites: [String],
    snapshot: Schema.Types.Mixed,
  },
  [{ batchIds: 1 }, { sites: 1 }],
)
export const Action = model(
  'Action',
  {
    ...audit,
    recallId: String,
    type: String,
    batchId: String,
    units: Number,
  },
  [{ recallId: 1, actor: 1, batchId: 1 }],
)
export const Operation = model('Operation', { ...audit, digest: String, result: Schema.Types.Mixed })
export const models = [
  Site,
  Account,
  Session,
  Lot,
  Batch,
  Shipment,
  Sale,
  Notice,
  Recall,
  Action,
  Operation,
]
