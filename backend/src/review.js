import { calculateImpact, ensure, FACTORY, unique } from './domain.js'

export async function review(id, session, store) {
  const { Batch, Lot, Notice, Recall, Sale, Shipment, Site, Action } = store
  const notice = await Notice.findById(id).session(session).lean()
  ensure(notice, 'No matching record', 404)
  const lot = await Lot.findById(notice.lotId).session(session).lean()
  const sites = await Site.find().session(session).lean()
  const existing = await Recall.findById(id).session(session).lean()
  const batches = await Batch.find({ 'inputs.lotId': lot._id }).sort({ _id: 1 }).session(session).lean()
  const query = { batchId: { $in: batches.map((b) => b._id) } }
  const snapshot =
    existing?.snapshot ??
    calculateImpact(
      [lot._id],
      batches,
      await Shipment.find(query).session(session).lean(),
      await Sale.find(query).session(session).lean(),
      sites,
    )
  const sameSku = await Batch.find({
    sku: { $in: unique(batches.map((b) => b.sku)) },
    'inputs.lotId': { $ne: lot._id },
  })
    .select('sku inputs recallId')
    .session(session)
    .lean()
  const actions = await Action.find({ recallId: id }).sort({ at: -1 }).session(session).lean()
  const overlap = batches.find((b) => b.recallId && b.recallId !== id)?.recallId
  return { notice, lot, snapshot, sameSku, actions, overlap, sites }
}

export async function confirm(id, session, store) {
  const { Batch, Lot, Notice, Recall, Shipment } = store
  const { notice, snapshot, overlap } = await review(id, session, store)
  ensure(!notice.confirmedAt, 'Recall already confirmed.', 409, id)
  ensure(!overlap, 'Stock already covered by recall ' + overlap, 409, overlap)
  const batchIds = snapshot.batches.map((b) => b.id)
  const sites = unique([
    FACTORY,
    ...snapshot.breakdown.filter((s) => s.onHand || s.sold || s.incoming).map((s) => s.id),
    ...snapshot.transit.map((t) => t.actor),
  ])
  const at = new Date()
  // Concurrent production also writes this lot. Concurrent movements write the batches.
  await Lot.updateOne({ _id: notice.lotId }, { recallId: id }, { session })
  await Batch.updateMany({ _id: { $in: batchIds } }, { recallId: id }, { session })
  await Shipment.updateMany(
    { batchId: { $in: batchIds }, receivedAt: null },
    { intercept: id },
    { session },
  )
  await Notice.updateOne({ _id: id }, { confirmedAt: at }, { session })
  await Recall.create(
    [{ _id: id, actor: FACTORY, at, lotId: notice.lotId, batchIds, sites, snapshot }],
    { session },
  )
  return { id, targets: [...sites, notice.actor] }
}
