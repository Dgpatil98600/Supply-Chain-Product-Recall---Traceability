export const FACTORY = 'FAC'
export const roles = { factory: 'manufacturer', depot: 'warehouse', store: 'retailer', mill: 'supplier' }
export class Problem extends Error {
  constructor(status, message, recallId) {
    super(message)
    this.status = status
    this.recallId = recallId
  }
}
export function ensure(condition, message, status = 409, recallId) {
  if (!condition) throw new Problem(status, message, recallId)
}
export const sum = (rows, key = 'units') => rows.reduce((n, row) => n + row[key], 0)
export const unique = (items) => [...new Set(items)]

// Replay each movement independently of the cached stock counters. Opposite errors
// at two sites can cancel out even when the overall production total is correct.
function reconcile(batches, transfers, sales, sites) {
  const ledger = new Map()
  const message = 'Stock reconciliation failed. Review the movement ledger.'
  for (const site of sites) {
    if (site.role === roles.mill) continue
    const items = new Map()
    for (const batch of batches) {
      items.set(batch._id, {
        batchId: batch._id,
        units: batch.actor === site._id ? batch.units : 0,
        incoming: 0,
        sold: 0,
      })
    }
    ledger.set(site._id, items)
  }
  function item(site, batchId) {
    const entry = ledger.get(site)?.get(batchId)
    ensure(entry, message, 500)
    return entry
  }
  for (const transfer of transfers) {
    item(transfer.actor, transfer.batchId).units -= transfer.units
    const destination = item(transfer.toId, transfer.batchId)
    if (transfer.receivedAt) destination.units += transfer.units
    else destination.incoming += transfer.units
  }
  for (const sale of sales) {
    const entry = item(sale.actor, sale.batchId)
    entry.units -= sale.units
    entry.sold += sale.units
  }
  for (const batch of batches) {
    ensure(Object.keys(batch.stock).every((id) => ledger.has(id)), message, 500)
    for (const id of ledger.keys()) {
      const { units } = item(id, batch._id)
      ensure(Number.isSafeInteger(units) && units >= 0 && units === (batch.stock[id] ?? 0), message, 500)
    }
  }
  return Array.from(ledger, ([id, entries]) => {
    const items = [...entries.values()]
    return { id, items, onHand: sum(items), sold: sum(items, 'sold'), incoming: sum(items, 'incoming') }
  })
}

export function calculateImpact(lotIds, batches, transfers, sales, sites) {
  const matches = batches.filter((b) => b.inputs.some((i) => lotIds.includes(i.lotId)))
  const affected = new Set(matches.map((b) => b._id))
  const relevant = (row) => affected.has(row.batchId)
  const sold = sales.filter(relevant)
  const linked = sold.filter((row) => row.customerRef)
  const shipments = transfers.filter(relevant)
  const transit = shipments.filter((t) => !t.receivedAt)
  const breakdown = reconcile(matches, shipments, sold, sites)
  const summary = {
    total: sum(matches),
    onHand: sum(breakdown, 'onHand'),
    inTransit: sum(transit),
    sold: sum(sold),
    linked: sum(linked),
    anonymous: sum(sold) - sum(linked),
    customers: unique(linked.map((row) => row.customerRef)).length,
    batches: matches.map((b) => ({
      id: b._id,
      sku: b.sku,
      units: b.units,
      reasons: b.inputs.filter((i) => lotIds.includes(i.lotId)),
    })),
    breakdown,
    transit,
  }
  ensure(
    summary.onHand + summary.inTransit + summary.sold === summary.total,
    'Stock reconciliation failed. Review the movement ledger.',
    500,
  )
  return summary
}
