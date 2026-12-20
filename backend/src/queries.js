import { ensure, roles, unique } from './domain.js'

function transferScope(site) {
  return site.role === roles.factory ? {} : { $or: [{ actor: site._id }, { toId: site._id }] }
}

export async function dashboard(site, session, store) {
  const { Action, Batch, Lot, Notice, Recall, Sale, Shipment, Site } = store
  const id = site._id
  const factory = site.role === roles.factory
  const supplier = site.role === roles.mill
  const read = (model, where, fields = '') =>
    model.find(where).select(fields).sort({ at: -1, _id: 1 }).session(session).lean()
  const sites = await read(Site, supplier ? { $or: [{ _id: id }, { role: roles.factory }] } : {})
  const result = {
    site,
    sites,
    lots: [],
    notices: [],
    batches: [],
    shipments: [],
    recalls: [],
    actions: [],
    sales: [],
  }
  if (factory || supplier) {
    result.lots = await read(Lot, factory ? {} : { actor: id })
    result.notices = await read(Notice, factory ? {} : { actor: id })
  }
  if (supplier) return result
  result.shipments = await read(Shipment, transferScope(site))
  const scope = factory ? {} : { _id: { $in: unique(result.shipments.map((s) => s.batchId)) } }
  const batches = await read(Batch, scope)
  result.batches = batches.map((b) => ({
    _id: b._id,
    product: b.product,
    sku: b.sku,
    recallId: b.recallId,
    units: b.stock[id] || 0,
    held: b.held?.[id] || 0,
    available: b.recallId ? 0 : b.stock[id] || 0,
  }))
  result.recalls = await read(Recall, { sites: id }, 'actor at lotId batchIds')
  if (!factory) {
    result.recalls.forEach((r) => {
      r.batchIds = r.batchIds.filter((batch) => batches.some((b) => b._id === batch))
    })
  }
  result.actions = await read(Action, factory ? {} : { actor: id })
  if (site.role === roles.store) result.sales = await read(Sale, { actor: id })
  return result
}

// A receipt pins the batch only. Earlier deliveries are possible sources, not serial tracking.
export async function trace(site, code, session, store) {
  const { Batch, Lot, Notice, Sale, Shipment } = store
  const supplier = site.role === roles.mill
  const factory = site.role === roles.factory
  const sale =
    site.role === roles.store
      ? await Sale.findOne({ _id: code, actor: site._id }).session(session).lean()
      : null
  const lot = await Lot.findOne({ _id: code, ...(supplier && { actor: site._id }) })
    .session(session)
    .lean()
  const query = sale ? { _id: sale.batchId } : lot ? { 'inputs.lotId': code } : { _id: code }
  const shipments = supplier ? [] : await Shipment.find(transferScope(site)).session(session).lean()
  const local = unique(shipments.map((s) => s.batchId))
  const filter = supplier
    ? { 'inputs.lotId': { $in: await Lot.distinct('_id', { actor: site._id }).session(session) } }
    : factory
      ? {}
      : { _id: { $in: local } }
  const batches = await Batch.find({ $and: [query, filter] })
    .session(session)
    .lean()
  ensure(batches.length || (lot && (factory || supplier)), 'No matching record', 404)
  const lotIds = unique(batches.flatMap((b) => b.inputs.map((i) => i.lotId)).concat(lot ? [code] : []))
  const lots = await Lot.find({ _id: { $in: lotIds }, ...(supplier && { actor: site._id }) })
    .select('ingredient actor recallId receivedAt')
    .session(session)
    .lean()
  const notices = await Notice.find({ lotId: { $in: lots.map((l) => l._id) } })
    .select('lotId confirmedAt')
    .session(session)
    .lean()
  const batchIds = batches.map((b) => b._id)
  const totals =
    factory || site.role === roles.store
      ? await Sale.aggregate([
          { $match: { batchId: { $in: batchIds }, ...(!factory && { actor: site._id }) } },
          { $group: { _id: { batchId: '$batchId', site: '$actor' }, units: { $sum: '$units' } } },
        ]).session(session)
      : []
  return {
    sale,
    code,
    lots: lots.map((l) => ({ ...l, notice: notices.find((n) => n.lotId === l._id)?._id })),
    batches: batches.map((b) => ({
      _id: b._id,
      actor: b.actor,
      sku: b.sku,
      product: b.product,
      units: b.units,
      recallId: b.recallId,
      inputs: b.inputs.filter((i) => lots.some((l) => l._id === i.lotId)),
    })),
    sales: totals.map((t) => ({ ...t._id, units: t.units })),
    shipments: shipments.filter(
      (s) => batchIds.includes(s.batchId) && (!sale || (s.receivedAt && s.receivedAt <= sale.at)),
    ),
  }
}
