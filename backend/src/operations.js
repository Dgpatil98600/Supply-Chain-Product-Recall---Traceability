import { randomUUID } from 'node:crypto'
import { atomic } from './database.js'
import { digest } from './passwords.js'
import { ensure, FACTORY, roles } from './domain.js'
import { confirm } from './review.js'

const newCode = (prefix) => prefix + '-' + randomUUID().slice(0, 8).toUpperCase()
const requireRow = (row) => ensure(row, 'No matching record', 404)
async function move(Batch, batchId, site, delta, session) {
  const field = 'stock.' + site
  const where = { _id: batchId, recallId: null }
  if (delta < 0) where[field] = { $gte: -delta }
  const result = await Batch.updateOne(where, { $inc: { [field]: delta } }, { session })
  if (!result.modifiedCount) {
    const batch = await Batch.findById(batchId).session(session).lean()
    requireRow(batch && (site in batch.stock || delta > 0))
    ensure(!batch.recallId, 'Batch blocked by recall ' + batch.recallId + '.', 409, batch.recallId)
    ensure(false, 'Insufficient stock at this site.')
  }
}

async function apply(type, body, site, session, store) {
  const { Action, Batch, Lot, Notice, Recall, Sale, Shipment, Site } = store
  const { id, batchId, lotId, toId, units } = body
  const actor = site._id
  const save = async (Model, key, fields, targets = []) => {
    await Model.create([{ _id: key, actor, ...fields }], { session })
    return { id: key, targets }
  }
  switch (type) {
    case 'lot':
      return save(Lot, id, { ingredient: body.ingredient, grams: body.grams, remaining: body.grams }, [
        FACTORY,
      ])
    case 'notice':
      requireRow(await Lot.exists({ _id: lotId, actor }).session(session))
      return save(Notice, newCode('N'), body, [FACTORY])
    case 'receiveLot': {
      const lot = await Lot.findById(id).session(session)
      requireRow(lot)
      ensure(!lot.receivedAt && !lot.recallId, 'Ingredient already received or recalled.')
      lot.receivedAt = new Date()
      lot.receivedBy = actor
      await lot.save({ session })
      return { id, targets: [lot.actor] }
    }
    case 'produce': {
      const suppliers = []
      for (const input of body.inputs) {
        const lot = await Lot.findOneAndUpdate(
          {
            _id: input.lotId,
            receivedBy: actor,
            recallId: null,
            remaining: { $gte: input.grams },
          },
          { $inc: { remaining: -input.grams } },
          { session },
        )
        ensure(lot, input.lotId + ' is unreceived, recalled or has insufficient grams.')
        suppliers.push(lot.actor)
      }
      return save(
        Batch,
        id,
        {
          sku: body.sku,
          product: body.product,
          units,
          inputs: body.inputs.map((i) => ({ ...i, _id: newCode('IN') })),
          stock: { [actor]: units },
        },
        suppliers,
      )
    }
    case 'dispatch': {
      const role = actor === FACTORY ? roles.depot : roles.store
      ensure(await Site.exists({ _id: toId, role }).session(session), 'Choose a valid recipient.', 403)
      await move(Batch, batchId, actor, -units, session)
      return save(Shipment, newCode('SH'), body, [toId, FACTORY])
    }
    case 'receive': {
      const row = await Shipment.findOne({ _id: id, toId: actor }).session(session)
      requireRow(row)
      ensure(!row.receivedAt, 'Shipment already received.')
      ensure(!row.intercept, 'Intercept this shipment. Receipt blocked.')
      await move(Batch, row.batchId, actor, row.units, session)
      row.receivedAt = new Date()
      await row.save({ session })
      return { id, targets: [row.actor, FACTORY] }
    }
    case 'sale':
      await move(Batch, batchId, actor, -units, session)
      return save(Sale, newCode('BILL'), body, [FACTORY])
    case 'confirm':
      return confirm(id, session, store)
    case 'acknowledge':
    case 'hold': {
      const recall = await Recall.findOne({ _id: id, sites: actor }).session(session).lean()
      requireRow(recall)
      const fields = { type, recallId: id }
      if (type === 'acknowledge') return save(Action, id + ':' + actor, fields, [FACTORY])
      ensure(recall.batchIds.includes(batchId), 'Batch outside recall.', 403)
      const field = 'held.' + actor
      const res = await Batch.updateOne(
        {
          _id: batchId,
          recallId: id,
          $expr: { $gte: [{ $subtract: ['$stock.' + actor, { $ifNull: ['$' + field, 0] }] }, units] },
        },
        { $inc: { [field]: units } },
        { session },
      )
      ensure(res.modifiedCount, 'Quantity exceeds the remaining physical hold.')
      return save(Action, randomUUID(), { ...fields, units, batchId }, [FACTORY])
    }
  }
}

// The operation receipt commits together with the movement. The same key can only
// replay an identical request by the same account, including after a lost response.
export async function execute(type, body, site, key, store) {
  const { Operation } = store
  const _id = site._id + ':' + key
  const fingerprint = digest(JSON.stringify([type, body]))
  const replay = (op) => {
    ensure(op.digest === fingerprint, 'Operation key reused with different input.')
    return { id: op.result.id, targets: [], replay: true }
  }
  try {
    return await atomic(async (session) => {
      const previous = await Operation.findById(_id).session(session).lean()
      if (previous) return replay(previous)
      const record = { _id, actor: site._id, digest: fingerprint }
      if (type === 'produce' || type === 'lot') {
        // Imported and older records can predate the unique operation index.
        const other = type === 'produce' ? store.Lot : store.Batch
        ensure(!body.id.startsWith('BILL-'), 'BILL- is reserved for receipts.', 400)
        ensure(!(await other.exists({ _id: body.id }).session(session)),
          'This trace code already identifies another lot or batch.')
        record.traceCode = body.id
      }
      await Operation.create([record], { session })
      const result = await apply(type, body, site, session, store)
      await Operation.updateOne({ _id }, { result: { id: result.id } }, { session })
      return { ...result, targets: [...result.targets, site._id] }
    })
  } catch (error) {
    if (error.code !== 11000) throw error
    const op = await Operation.findById(_id).lean()
    if (op) return replay(op)
    ensure(false, 'This code or operation is already recorded.')
  }
}
