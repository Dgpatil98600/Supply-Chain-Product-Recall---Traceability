import test from 'node:test'
import assert from 'node:assert/strict'
import { adapt, sites } from '../scripts/import.js'
import { calculateImpact } from '../src/domain.js'
const data = adapt()
const impact = (...ids) => calculateImpact(ids, data.batches, data.shipments, data.sales, sites)
test('direct lot edges only, despite shared SKU and oats', () => {
  const result = impact('SUN-01')
  assert.deepEqual(
    result.batches.map((b) => b.id),
    ['PB-101', 'PB-102'],
  )
  assert.deepEqual(
    [
      result.total,
      result.onHand,
      result.inTransit,
      result.sold,
      result.linked,
      result.customers,
      result.anonymous,
    ],
    [1600, 1000, 100, 500, 350, 93, 150],
  )
  assert.deepEqual(
    result.breakdown.map((row) => row.onHand),
    [0, 100, 100, 400, 100, 300, 0],
  )
  assert.equal(data.sales.length, 313)
  assert.equal(data.batches[2].stock.S1, 140)
  assert.equal(data.batches[0].inputs[0].grams, 10000)
})
test('distinct batches in union of multiple inputs', () => {
  assert.equal(impact('SUN-02').total, 800)
  assert.equal(impact('OAT-01').total, 2400)
  assert.equal(impact('SUN-01', 'OAT-01').total, 2400)
})
