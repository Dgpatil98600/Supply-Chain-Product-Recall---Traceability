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

const hold = { type: 'hold', actor: 'S1', batchId: 'PB-101', units: 10 }

function confirmedReport(actions = []) {
  const { lots, batches, shipments, sales } = adapt()
  const snapshot = calculateImpact(['SUN-01'], batches, shipments, sales, sites)
  return {
    notice: { _id: 'OLD', confirmedAt: new Date(0), reason: 'Archived' },
    lot: lots[0],
    sites,
    snapshot,
    actions,
  }
}

test('holds accumulate within on-hand stock, independently of acknowledgments', () => {
  const report = impactReport(confirmedReport([
    { type: 'acknowledge', actor: 'S1', at: new Date(0) },
    hold,
    { ...hold, units: 240 },
  ]))
  const lines = report.content.split('\r\n')
  assert.ok(lines[1].endsWith(',1600,1000,100,500,250,750,""'))
  assert.ok(lines.some((line) => line.endsWith(',250,0,150,250,0,"1970-01-01T00:00:00.000Z"')))
})

test('reports reject unmatched holds, invalid quantities and actions before confirmation', () => {
  for (const change of [
    { actor: 'UNKNOWN' }, { batchId: 'PB-103' }, { units: 0 },
    { units: -1 }, { units: 1.5 }, { units: '2' }, { units: 241 },
  ]) {
    assert.throws(() => impactReport(confirmedReport([hold, { ...hold, ...change }])), { status: 500 })
  }
  const preview = confirmedReport([hold])
  delete preview.notice.confirmedAt
  assert.throws(() => impactReport(preview), { status: 500 })
})

test('inconsistent summary and site quantities prevent an export', () => {
  const data = confirmedReport()
  data.snapshot.sold += 1
  assert.throws(() => impactReport(data), /totals do not match/)
})

test('historical reports preserve site totals and enforce the original per-batch limits', () => {
  const data = confirmedReport([hold])
  for (const site of data.snapshot.breakdown) {
    site.items = site.items.map(({ batchId, units }) => ({ batchId, units }))
  }
  const report = impactReport(data)
  assert.ok(report.content.includes('"Site total"'))
  assert.ok(report.content.includes('"S1","Kothrud Store",600,400,0,200,10,390,""'))
  assert.ok(!report.content.includes('"Site batch"'))
  data.actions.push({ ...hold, units: 241 })
  assert.throws(() => impactReport(data), { status: 500 })
})
