import { ensure, sum } from './domain.js'

// Quote all text, preserve embedded line breaks and keep quantities numeric.
// Escape formula prefixes even after whitespace and invisible formatting marks.
export function csvCell(value) {
  if (typeof value === 'number') return String(value)
  const text = String(value ?? '')
  const prefix = /^(?:[\t\r\n]|[\s\p{Cf}]*[=+@\-＝＋＠－])/u.test(text) ? "'" : ''
  return '"' + prefix + text.replaceAll('"', '""') + '"'
}

function progressBySite(actions, breakdown, batches, confirmed) {
  const message = 'Recall actions do not match the confirmation snapshot.'
  ensure(confirmed || !actions.length, message, 500)
  const sites = new Map(breakdown.map(({ id, items }) => [id, {
    stock: new Map(items.map((item) => [item.batchId, item.units])),
    held: new Map(),
    acknowledged: '',
  }]))
  for (const action of actions) {
    const entry = sites.get(action.actor)
    ensure(entry, message, 500)
    if (action.type === 'acknowledge') {
      entry.acknowledged = action.at.toISOString()
      continue
    }
    const { batchId, units } = action
    ensure(action.type === 'hold' && batches.has(batchId), message, 500)
    ensure(Number.isSafeInteger(units) && units > 0, message, 500)
    const held = (entry.held.get(batchId) ?? 0) + units
    ensure(held <= entry.stock.get(batchId), message, 500)
    entry.held.set(batchId, held)
  }
  return sites
}

export function impactReport({ notice, lot, snapshot, actions, sites }, generated = new Date()) {
  const confirmed = !!notice.confirmedAt
  const phase = confirmed ? 'confirmed' : 'preview'
  const names = new Map(sites.map((site) => [site._id, site.name]))
  const batches = new Map(snapshot.batches.map((batch) => [batch.id, batch.sku]))
  const progress = progressBySite(actions, snapshot.breakdown, batches, confirmed)
  const metadata = {
    'Notice ID': notice._id,
    'Recall ID': confirmed ? notice._id : '',
    'Status': confirmed ? 'Active recall' : 'Pending review',
    'Supplier': names.get(lot.actor),
    'Ingredient lot': lot._id,
    'Ingredient': lot.ingredient,
    'Reason': notice.reason,
    'Quantity basis': confirmed ? 'Confirmation snapshot' : 'Current preview',
    'Confirmed UTC': notice.confirmedAt?.toISOString(),
    'Generated UTC': generated.toISOString(),
  }

  function row(kind, site, batchIds, onHand, inTransit, sold, held) {
    const outstanding = onHand - held
    ensure(held >= 0 && outstanding >= 0, 'Physical holds exceed the recorded stock.', 500)
    return {
      'Row type': kind,
      ...metadata,
      'Batch': batchIds.join(' | '),
      'SKU': batchIds.map((id) => batches.get(id)).join(' | '),
      'Site ID': site,
      'Site': names.get(site),
      'Affected bars': onHand + inTransit + sold,
      'On site': onHand,
      'In transit': inTransit,
      'Sold': sold,
      'Held now': confirmed ? held : '',
      'Still to hold': confirmed ? outstanding : '',
      'Acknowledged UTC': progress.get(site)?.acknowledged,
    }
  }

  const allIds = [...batches.keys()]
  const held = sum(actions.filter((a) => a.type === 'hold'))
  const rows = [
    row('Total', '', allIds, snapshot.onHand, snapshot.inTransit, snapshot.sold, held),
  ]
  for (const site of snapshot.breakdown) {
    const current = progress.get(site.id)
    // Historic confirmations recorded site totals only. Keep their original
    // granularity instead of guessing the split or rebuilding a past snapshot.
    if (site.items.some((item) => item.sold == null || item.incoming == null)) {
      const heldAtSite = [...(current?.held.values() ?? [])].reduce((n, units) => n + units, 0)
      rows.push(row('Site total', site.id, allIds, site.onHand, site.incoming, site.sold, heldAtSite))
      continue
    }
    for (const item of site.items) {
      const isolated = current?.held.get(item.batchId) ?? 0
      if (!item.units && !item.sold && !item.incoming && !isolated) continue
      rows.push(row('Site batch', site.id, [item.batchId], item.units, item.incoming, item.sold, isolated))
    }
  }
  // Held bars are a subset of on-site stock. Reconcile each column separately.
  const detail = rows.slice(1)
  const columns = ['On site', 'In transit', 'Sold']
  if (confirmed) columns.push('Held now', 'Still to hold')
  ensure(
    columns.every((column) => sum(detail, column) === rows[0][column]),
    'Recall report totals do not match site records.',
    500,
  )
  const lines = [Object.keys(rows[0]), ...rows.map((entry) => Object.values(entry))]
  const csv = lines.map((line) => line.map(csvCell).join(',')).join('\r\n')
  return {
    filename: 'RecallChain-' + notice._id + '-' + phase + '-' + generated.toISOString().slice(0, 10) + '.csv',
    content: '\uFEFF' + csv + '\r\n',
  }
}
