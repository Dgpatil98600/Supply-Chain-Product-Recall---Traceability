import fixtures from '../fixtures/verify.cjs'
import mongoose from 'mongoose'
import { atomic, prepareIndexes } from '../src/database.js'
import { roles, FACTORY, ensure } from '../src/domain.js'
import { hashPassword } from '../src/passwords.js'
import { Account, Site, Lot, Batch, Shipment, Sale, Notice } from '../src/models.js'

const grams = (kg) => kg * 1000
export const sites = fixtures.locations.map((s) => ({
  ...s,
  role: s.role === 'factory' ? roles.factory : s.role,
}))
export function adapt() {
  const lots = fixtures.ingredients.map((l) => ({
    _id: l._id,
    actor: l.supplierId,
    at: l.receivedOn,
    ingredient: l.ingredient,
    receivedBy: l.receivedBy,
    receivedAt: l.receivedOn,
    grams: grams(l.receivedKg),
    remaining: grams(
      l.receivedKg - fixtures.inputs.filter((i) => i.lotId === l._id).reduce((n, i) => n + i.kg, 0),
    ),
  }))
  const batches = fixtures.batches.map((b) => ({
    _id: b._id,
    actor: b.factoryId,
    at: b.madeOn,
    units: b.units,
    sku: b.sku,
    product: b.product,
    inputs: fixtures.inputs
      .filter((i) => i.batchId === b._id)
      .map((i) => ({
        _id: i._id,
        lotId: i.lotId,
        grams: grams(i.kg),
      })),
    stock: { [FACTORY]: b.units },
  }))
  function move(site, batch, units) {
    const { stock } = batches.find((b) => b._id === batch)
    stock[site] = (stock[site] || 0) + units
    ensure(stock[site] >= 0, 'Invalid historical stock')
  }
  const shipments = fixtures.shipments.map((s) => {
    move(s.fromId, s.batchId, -s.units)
    if (s.receivedOn) move(s.toId, s.batchId, s.units)
    return {
      _id: s._id,
      actor: s.fromId,
      at: s.dispatchedOn,
      receivedAt: s.receivedOn,
      toId: s.toId,
      batchId: s.batchId,
      units: s.units,
    }
  })
  const sales = fixtures.sales.map((s) => {
    move(s.storeId, s.batchId, -s.units)
    return {
      _id: s._id,
      actor: s.storeId,
      at: s.soldAt,
      batchId: s.batchId,
      customerRef: s.customerRef,
      units: s.units,
    }
  })
  const notices = fixtures.notices.map((n) => ({
    _id: n._id,
    actor: n.reportedBy,
    at: n.reportedAt,
    reason: n.reason,
    lotId: n.lotId,
  }))
  return { lots, batches, shipments, sales, notices }
}

export async function seed(mode) {
  ensure(['demo', 'accounts'].includes(mode), 'Select demo or accounts.')
  const db = mongoose.connection.db
  ensure(!(await db.listCollections().hasNext()), 'Database already in use. Select a fresh database.')
  await prepareIndexes()
  const accounts = await Promise.all(
    sites.map(async (site) => ({
      _id: site._id,
      siteId: site._id,
      passwordHash: await hashPassword('drill-' + site._id),
    })),
  )
  await atomic(async (session) => {
    await Site.insertMany(sites, { session, ordered: true })
    await Account.insertMany(accounts, { session, ordered: true })
    if (mode === 'accounts') return
    const data = adapt()
    for (const [model, rows] of [
      [Lot, data.lots],
      [Batch, data.batches],
      [Shipment, data.shipments],
      [Sale, data.sales],
      [Notice, data.notices],
    ]) {
      await model.insertMany(rows, { session, ordered: true })
    }
  })
}
