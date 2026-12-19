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
export function calculateImpact(lotIds, batches, transfers, sales, sites) {
  const matches = batches.filter((b) => b.inputs.some((i) => lotIds.includes(i.lotId)))
  const affected = unique(matches.map((b) => b._id))
  const relevant = (row) => affected.includes(row.batchId)
  const sold = sales.filter(relevant)
  const linked = sold.filter((row) => row.customerRef)
  const transit = transfers.filter((t) => relevant(t) && !t.receivedAt)
  const breakdown = sites
    .filter((s) => s.role !== roles.mill)
    .map((site) => {
      const id = site._id
      const items = matches.map((b) => ({ batchId: b._id, units: b.stock[id] || 0 }))
      return {
        id,
        items,
        onHand: sum(items),
        sold: sum(sold.filter((row) => row.actor === id)),
        incoming: sum(transit.filter((t) => t.toId === id)),
      }
    })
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
