import test from 'node:test'
import assert from 'node:assert/strict'
import { csvCell, impactReport } from '../src/report.js'
import { adapt, sites } from '../scripts/import.js'
import { calculateImpact } from '../src/domain.js'

test('CSV keeps numeric quantities and escapes quotes, delimiters, newlines and formula prefixes', () => {
  assert.equal(csvCell(1300), '1300')
  assert.equal(csvCell('Seeds, "lot A"\r\nsecond line'), '"Seeds, ""lot A""\r\nsecond line"')
  for (const prefix of ['=', '+', '-', '@', ' \t=', '\n', '\r', '\t', '\u200b+', '＝', '＠']) {
    assert.equal(csvCell(prefix + '1'), '"\'' + prefix + '1"')
  }
})

test('an unused lot has an explicit zero summary and no invented site or hold detail', () => {
  const data = adapt()
  const report = impactReport({
    notice: { _id: 'NEW', reason: 'Concern, with "quotes"' },
    lot: data.lots[0],
    sites,
    snapshot: calculateImpact(['UNUSED'], data.batches, data.shipments, data.sales, sites),
    actions: [],
  })
  const rows = report.content.trim().split('\r\n')
  assert.equal(rows.length, 2)
  assert.match(rows[1], /"Concern, with ""quotes"""/)
  assert.ok(rows[1].endsWith(',0,0,0,0,"","",""'))
})

test('historical reports preserve site totals where per-batch sales were never captured', () => {
  const { lots, batches, shipments, sales } = adapt()
  const snapshot = calculateImpact(['SUN-01'], batches, shipments, sales, sites)
  for (const site of snapshot.breakdown) {
    site.items = site.items.map(({ batchId, units }) => ({ batchId, units }))
  }
  const report = impactReport({
    notice: { _id: 'OLD', confirmedAt: new Date(0), reason: 'Archived' },
    lot: lots[0],
    sites,
    snapshot,
    actions: [{ type: 'hold', actor: 'S1', batchId: 'PB-101', units: 10 }],
  })
  assert.ok(report.content.includes('"Site total"'))
  assert.ok(report.content.includes('"S1","Kothrud Store",600,400,0,200,10,390,""'))
  assert.ok(!report.content.includes('"Site batch"'))
})
