import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { io } from 'socket.io-client'
import mongoose from 'mongoose'
import { createApp } from '../src/app.js'
import { connect } from '../src/database.js'
import { Invitation, Session } from '../src/models.js'
import { seed } from '../scripts/import.js'
import { startLocalDatabase, startReplica } from '../src/replica.js'

const origin = 'http://127.0.0.1:6173'
const dir = mkdtempSync(resolve('test-mongo-'))
let replica, app, url
const sockets = []
before(async () => {
  replica = await startReplica(dir)
  app = createApp(origin, true)
  app.http.listen(0, '127.0.0.1')
  await once(app.http, 'listening')
  url = 'http://127.0.0.1:' + app.http.address().port
})
after(async () => {
  sockets.forEach((s) => s.close())
  await app?.io.close()
  await mongoose.disconnect()
  if (replica) {
    await replica.stop()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})
async function fresh(name, mode = 'demo') {
  await mongoose.disconnect()
  await connect(replica.uri, 'recallchain_test_' + name)
  await seed(mode)
}
async function request(path, status, cookie = '', body, key = randomUUID()) {
  const res = await fetch(url + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin, cookie, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  if (status) assert.equal(res.status, status, path + ' ' + (data.error || ''))
  const header = res.headers.get('set-cookie')
  return { data, status: res.status, cookie: header?.split(';')[0], flags: header?.split(';').slice(1) }
}
function openSocket(cookie, source = origin) {
  const socket = io(url, {
    transports: ['websocket'],
    extraHeaders: { cookie, origin: source },
    forceNew: true,
    reconnection: false,
  })
  sockets.push(socket)
  return socket
}
const event = (socket, name) => once(socket, name, { signal: AbortSignal.timeout(5000) })

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  await new Promise((done) => probe.close(done))
  return port
}

test('automatic MongoDB startup preserves data and never takes ownership of an existing server', async (t) => {
  const directory = mkdtempSync(resolve('test-mongo-persistent-'))
  t.after(() => rmSync(directory, { recursive: true, force: true, maxRetries: 5 }))
  const port = await freePort()
  const uri = 'mongodb://127.0.0.1:' + port + '/?replicaSet=rcLocal'
  const options = { port, directory }
  assert.equal(await startLocalDatabase(replica.uri, options), undefined)
  for (const firstRun of [true, false]) {
    const owned = await startLocalDatabase(uri, options)
    assert.ok(owned)
    const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
    try {
      assert.equal(await startLocalDatabase(uri, options), undefined)
      const sites = client.db('recallchain_test_startup').collection('sites')
      if (firstRun) await sites.insertOne({ _id: 'FAC', name: 'First Plant' })
      assert.equal((await sites.findOne({ _id: 'FAC' })).name, 'First Plant')
    } finally {
      await client.close()
      await owned.stop()
    }
  }
})

test('node server.js from src uses the parent .env and starts without seed data', async (t) => {
  // Isolate both the configuration and the database from the developer's machine.
  const root = mkdtempSync(resolve('test-mongo-startup-'))
  const src = resolve(root, 'src')
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }))
  mkdirSync(src)
  const source = new URL('../src/', import.meta.url)
  for (const name of readdirSync(source).filter((file) => file.endsWith('.js'))) {
    copyFileSync(new URL(name, source), resolve(src, name))
  }
  const port = await freePort()
  writeFileSync(resolve(root, '.env'), [
    'MONGO_URI=' + replica.uri, 'DB_NAME=recallchain_test_startup',
    'WEB_ORIGIN=' + origin, 'PORT=' + port, 'DEMO_LOGIN=false',
  ].join('\n'))
  const child = spawn(process.execPath, ['server.js'], { cwd: src, env: {}, windowsHide: true })
  const closed = once(child, 'close')
  try {
    const ready = once(child.stdout, 'data', { signal: AbortSignal.timeout(20000) })
    const result = await Promise.race([ready, closed])
    assert.match(String(result[0]), /RecallChain API ready/)
    const response = await fetch('http://127.0.0.1:' + port + '/api/demo')
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), [])
  } finally {
    if (child.exitCode === null) child.kill()
    await closed
  }
})

async function login(account) {
  const { cookie } = await request('login', 200, '', { account, password: 'drill-' + account })
  return {
    cookie,
    get: (path = 'state', status = 200) => request(path, status, cookie).then((r) => r.data),
    post: (action, body, status = 201, key) =>
      request('actions/' + action, status, cookie, body, key).then((r) => (status ? r.data : r.status)),
    async live() {
      const socket = openSocket(cookie)
      await event(socket, 'ready')
      return socket
    },
  }
}
const notice = { id: 'DEMO-01' }
const registration = (id) => ({
  name: 'Business ' + id, city: 'Nashik', email: id + '@example.test', password: randomUUID(),
})

test('create an empty workspace, normalize email, reject duplicate accounts and log back in', async () => {
  await fresh('identity', 'accounts')
  const person = registration('owner')
  await request('register', 400, '', { ...person, password: 'short' })
  await request('register', 400, '', { ...person, role: 'manufacturer' })
  const { cookie } = await request('register', 201, '', person)
  const { data } = await request('state', 200, cookie)
  assert.equal(data.demo, false)
  assert.deepEqual(data.sites.map((s) => s.name), [person.name])
  assert.equal(data.site.role, 'manufacturer')
  assert.equal(data.lots.length + data.batches.length + data.shipments.length, 0)
  assert.ok(!(JSON.stringify(data).includes(person.email)))
  const account = person.email.toUpperCase()
  await request('register', 409, '', { ...person, email: account })
  await request('logout', 200, cookie, {})
  await request('state', 401, cookie)
  await request('login', 401, '', { account, password: randomUUID() })
  const next = await request('login', 200, '', { account, password: person.password })
  assert.equal((await request('state', 200, next.cookie)).data.site.name, person.name)
  await request('demo-login', 404, '', { account: person.email })
})

test('only the owner can issue invitations, which expire, bind email and redeem once', async () => {
  await fresh('invitations', 'accounts')
  const owner = (await request('register', 201, '', registration('plant'))).cookie
  const partner = registration('farm')
  const issue = { email: partner.email, role: 'supplier' }
  const create = async () => (await request('invitations', 201, owner, issue)).data.code
  await request('invitations', 403, (await login('FAC')).cookie, issue)
  await request('invitations', 400, owner, { ...issue, role: 'manufacturer' })
  const old = await create()
  const expired = await create()
  await request('register', 400, '', { ...partner, invite: old })
  await Invitation.updateOne({ email: partner.email }, { expires: new Date(0) })
  await request('register', 400, '', { ...partner, invite: expired })
  const revoked = await create()
  const [row] = (await request('invitations', 200, owner)).data
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'email', 'expires', 'role'])
  await request('invitations/' + row._id + '/revoke', 200, owner, {})
  await request('register', 400, '', { ...partner, invite: revoked })
  const invite = await create()
  await request('register', 400, '', { ...registration('someone-else'), invite })
  const results = await Promise.all([1, 2].map(() => request('register', 0, '', { ...partner, invite })))
  assert.equal(results.filter((r) => r.status === 201).length, 1)
  assert.ok(results.some((r) => [400, 409].includes(r.status)))
  const cookie = results.find((r) => r.status === 201).cookie
  assert.equal((await request('state', 200, cookie)).data.site.role, 'supplier')
  await request('invitations', 403, cookie, issue)
  assert.equal((await request('invitations', 200, owner)).data.length, 0)
  assert.equal((await request('state', 200, owner)).data.sites.length, 2)
})

test('two networks can reuse codes without sharing partners, stock, trace, events or recall access', async () => {
  await fresh('networks', 'accounts')
  const networks = []
  for (const id of ['north', 'south']) {
    const fac = (await request('register', 201, '', registration(id))).cookie
    const supplier = registration(id + '-supply')
    const issue = { email: supplier.email, role: 'supplier' }
    const invite = (await request('invitations', 201, fac, issue)).data.code
    const mill = (await request('register', 201, '', { ...supplier, invite })).cookie
    networks.push({ fac, mill })
  }
  const [north, south] = networks
  const pending = { email: 'invitee@example.test', role: 'warehouse' }
  await request('invitations', 201, north.fac, pending)
  const [invite] = (await request('invitations', 200, north.fac)).data
  assert.deepEqual((await request('invitations', 200, south.fac)).data, [])
  await request('invitations/' + invite._id + '/revoke', 404, south.fac, {})
  const other = openSocket(south.fac)
  await event(other, 'ready')
  const events = []
  other.on('changed', (row) => events.push(row.id))
  const lot = { id: 'LOT-4', ingredient: 'Cocoa', grams: 250 }
  await request('actions/lot', 201, north.mill, lot)
  await request('trace/LOT-4', 404, south.fac)
  const notice = (await request('actions/notice', 201, north.mill, {
    lotId: lot.id, reason: 'Supplier investigation',
  })).data
  await request('reviews/' + notice.id, 404, south.fac)
  await request('actions/confirm', 404, south.fac, notice)
  const update = event(other, 'changed')
  await request('actions/lot', 201, south.mill, { ...lot, ingredient: 'Almonds' })
  await update
  assert.deepEqual(events, ['LOT-4'])
  assert.equal((await request('state', 200, south.fac)).data.lots[0].ingredient, 'Almonds')
  assert.equal((await request('state', 200, north.fac)).data.lots[0].ingredient, 'Cocoa')
  other.close()
})

const lookup = (rows, code) => rows.find((row) => row._id === code)
test(
  'demo review, scoped trace, live recall, interception, holds and reconnect',
  { timeout: 30000 },
  async () => {
    await fresh('demo')
    await assert.rejects(seed('demo'), /already in use/)
    await request('state', 401)
    assert.equal((await fetch(url + '/api/login', { method: 'POST' })).status, 403)
    const [fac, s1, s2, s4, w1, mill] = await Promise.all(
      ['FAC', 'S1', 'S2', 'S4', 'W1', 'SUP-2'].map(login),
    )
    await s1.get('reviews/DEMO-01', 403)
    await s1.post('confirm', notice, 403)
    await s1.get('trace/BILL-0001', 404)
    await s1.get('trace/UNKNOWN', 404)
    const trace = await s2.get('trace/BILL-0001')
    assert.deepEqual(
      trace.batches.map((b) => b._id),
      ['PB-101'],
    )
    assert.deepEqual(trace.lots.map((l) => l._id).sort(), ['OAT-01', 'SUN-01'])
    assert.deepEqual(
      trace.lots.filter((l) => l.notice).map((l) => l._id),
      ['SUN-01'],
    )
    assert.equal(trace.sale.units, 2)
    assert.equal((await mill.get()).sales.length, 0)
    await mill.post('notice', { lotId: 'SUN-01', reason: 'Wrong supplier' }, 404)
    const preview = await fac.get('reviews/DEMO-01')
    const x = preview.snapshot
    assert.deepEqual(
      [x.total, x.onHand, x.inTransit, x.sold, x.linked, x.customers, x.anonymous],
      [1600, 1000, 100, 500, 350, 93, 150],
    )
    assert.deepEqual(
      Object.fromEntries(x.breakdown.map((row) => [row.id, row.onHand])),
      { FAC: 0, W1: 100, W2: 100, S1: 400, S2: 100, S3: 300, S4: 0 },
    )
    assert.equal(preview.sameSku[0]._id, 'PB-103')
    assert.equal(JSON.stringify(preview).includes('customerRef'), false)
    const stock = async (id) => lookup((await s1.get()).batches, id)
    assert.equal((await stock('PB-101')).available, 250)
    const socket = await s1.live()
    const offline = await s2.live()
    offline.disconnect()
    const other = await s4.live()
    const unrelated = []
    other.on('changed', (e) => unrelated.push(e))
    const alert = once(socket, 'changed', { signal: AbortSignal.timeout(5000) })
    await fac.post('confirm', notice)
    assert.deepEqual(await alert, [notice])
    await fac.post('confirm', notice, 409)
    offline.connect()
    await event(offline, 'ready')
    assert.equal((await s2.get()).recalls.length, 1)
    assert.equal(lookup((await s2.get()).shipments, 'SH-015').intercept, notice.id)
    await s2.post('receive', { id: 'SH-015' }, 409)
    await w1.post('dispatch', { batchId: 'PB-101', toId: 'S1', units: 1 }, 409)
    await s1.post('sale', { batchId: 'PB-101', units: 1 }, 409)
    assert.equal((await stock('PB-101')).units, 250)
    assert.equal((await stock('PB-103')).units, 140)
    await s1.post('sale', { batchId: 'PB-103', units: 1 })
    assert.equal((await stock('PB-103')).units, 139)
    await s1.post('acknowledge', notice)
    await s1.post('acknowledge', notice, 409)
    await s4.post('acknowledge', notice, 404)
    const hold = { ...notice, batchId: 'PB-101', units: 125 }
    await s1.post('hold', { ...hold, units: 300 }, 409)
    await s4.post('hold', hold, 404)
    await s1.post('hold', { ...hold, batchId: 'PB-103' }, 403)
    const key = randomUUID()
    const first = await s1.post('hold', hold, 201, key)
    assert.deepEqual(await s1.post('hold', hold, 200, key), first)
    await s1.post('hold', { ...hold, units: 126 }, 409)
    await s1.post('hold', hold)
    await s1.post('hold', { ...hold, batchId: 'PB-102', units: 150 })
    const updated = await fac.get('reviews/DEMO-01')
    assert.deepEqual(updated.snapshot, x)
    assert.equal(
      updated.actions.reduce((sum, a) => sum + (a.units || 0), 0),
      400,
    )
    assert.equal((await s2.get()).actions.length, 0)
    assert.deepEqual(unrelated, [])
    assert.deepEqual((await s4.get()).recalls, [])
    const oat = await mill.post('notice', { lotId: 'OAT-01', reason: 'Overlap' })
    assert.equal((await fac.post('confirm', oat, 409)).recallId, notice.id)
    sockets.forEach((s) => s.disconnect())
  },
)

test('empty start, validation, ownership and simultaneous last-unit sales', async () => {
  await fresh('accounts', 'accounts')
  const [mill, fac, depot, store, wrong] = await Promise.all(
    ['SUP-1', 'FAC', 'W1', 'S1', 'S2'].map(login),
  )
  assert.equal((await fac.get()).batches.length, 0)
  const lot = { id: 'LOT-X', ingredient: 'Seeds', grams: 100 }
  const production = {
    id: 'BAR-X',
    sku: 'X',
    product: 'Test bar',
    units: 12,
    inputs: [{ lotId: lot.id, grams: 80 }],
  }
  await mill.post('lot', lot)
  await fac.post('produce', production, 409)
  await fac.post('receiveLot', { id: lot.id })
  await fac.post('receiveLot', { id: lot.id }, 409)
  await fac.post('produce', { ...production, id: lot.id }, 409)
  await mill.post('lot', { ...lot, id: 'BILL-45' }, 400)
  const missingInput = { lotId: 'MISSING', grams: 5 }
  await fac.post('produce', { ...production, inputs: [...production.inputs, missingInput] }, 409)
  assert.equal(lookup((await fac.get()).lots, lot.id).remaining, 100)
  await fac.post('produce', production)
  await mill.post('lot', { ...lot, id: production.id }, 409)
  assert.equal(lookup((await fac.get()).lots, lot.id).remaining, 20)
  await fac.post('produce', { ...production, id: 'TOO-MUCH' }, 409)
  const goods = { batchId: production.id, units: 12 }
  await fac.post('dispatch', { ...goods, toId: 'S1' }, 403)
  const shipment = await fac.post('dispatch', { ...goods, toId: 'W1' })
  await depot.post('receive', shipment)
  const delivery = await depot.post('dispatch', { ...goods, toId: 'S1' })
  await wrong.post('receive', delivery, 404)
  await store.post('receive', delivery)
  await store.post('receive', delivery, 409)
  for (const units of [0, -1, 1.5, '1']) await store.post('sale', { ...goods, units }, 400)
  await store.post('sale', { ...goods, actor: 'S2' }, 400)
  await store.post('sale', { ...goods, units: 13 }, 409)
  await store.post('sale', { ...goods, units: 2 })
  const concern = await mill.post('notice', { lotId: lot.id, reason: 'Review requested' })
  await fac.post('confirm', concern)
  const { snapshot } = await fac.get('reviews/' + concern.id)
  assert.deepEqual([snapshot.onHand, snapshot.sold], [10, 2])
  await fac.post('produce', { ...production, id: 'REUSE', inputs: [{ lotId: lot.id, grams: 1 }] }, 409)
  await mill.post('lot', { ...lot, id: 'OTHER' })
  await fac.post('receiveLot', { id: 'OTHER' })
  await fac.post('produce', {
    ...production,
    id: 'FINAL',
    units: 1,
    inputs: [{ lotId: 'OTHER', grams: 30 }],
  })
  const final = { batchId: 'FINAL', units: 1 }
  await depot.post('receive', await fac.post('dispatch', { ...final, toId: 'W1' }))
  await store.post('receive', await depot.post('dispatch', { ...final, toId: 'S1' }))
  const outcomes = await Promise.all([store.post('sale', final, 0), store.post('sale', final, 0)])
  assert.deepEqual(outcomes.sort(), [201, 409])
  assert.equal(lookup((await store.get()).batches, 'FINAL').units, 0)
})

test('competing lot and batch registrations cannot create an ambiguous trace code', async () => {
  await fresh('trace_codes', 'accounts')
  const mill = await login('SUP-1')
  const fac = await login('FAC')
  await mill.post('lot', { id: 'SOURCE', ingredient: 'Oats', grams: 400 })
  await fac.post('receiveLot', { id: 'SOURCE' })
  const outcomes = await Promise.all([
    mill.post('lot', { id: 'SHARED', ingredient: 'Seeds', grams: 200 }, 0),
    fac.post('produce', {
      id: 'SHARED', sku: 'PLAIN', product: 'Plain bar', units: 2,
      inputs: [{ lotId: 'SOURCE', grams: 100 }],
    }, 0),
  ])
  assert.deepEqual([...outcomes].sort(), [201, 409])
  const state = await fac.get()
  assert.equal(lookup(state.lots, 'SOURCE').remaining, outcomes[0] === 201 ? 400 : 300)
  const result = await fac.get('trace/SHARED')
  assert.equal(result.batches.length, outcomes[0] === 201 ? 0 : 1)
})

test('confirmation recomputes a stale preview and serializes a concurrent sale', async () => {
  await fresh('race')
  const [fac, store] = await Promise.all(['FAC', 'S1'].map(login))
  const review = () => fac.get('reviews/DEMO-01').then((r) => r.snapshot)
  assert.equal((await review()).sold, 500)
  const sale = { batchId: 'PB-101', units: 1 }
  const key = randomUUID()
  const duplicate = await Promise.all([store.post('sale', sale, 0, key), store.post('sale', sale, 0, key)])
  assert.deepEqual(duplicate.sort(), [200, 201])
  await store.post('sale', sale, 200, key)
  await store.post('sale', { ...sale, units: 2 }, 409, key)
  const [status] = await Promise.all([store.post('sale', sale, 0), fac.post('confirm', notice)])
  assert.ok([201, 409].includes(status))
  const snapshot = await review()
  const expected = status === 201 ? 502 : 501
  assert.equal(snapshot.sold, expected)
  assert.equal(snapshot.onHand, 1500 - expected)
  await store.post('sale', sale, 409)
  assert.equal(lookup((await store.get()).batches, 'PB-101').units, 750 - expected)
})

test('simultaneous production and dispatch cannot spend the same units twice', async () => {
  await fresh('production', 'accounts')
  const [supplier, factory, warehouse] = await Promise.all(['SUP-1', 'FAC', 'W1'].map(login))
  await supplier.post('lot', { id: 'ONLY', ingredient: 'Seeds', grams: 100 })
  await factory.post('receiveLot', { id: 'ONLY' })
  const recipe = { sku: 'PLAIN', product: 'Seed bar', units: 5, inputs: [{ lotId: 'ONLY', grams: 75 }] }
  const attempts = await Promise.all(
    ['FIRST', 'SECOND'].map((id) => factory.post('produce', { ...recipe, id }, 0)),
  )
  assert.deepEqual(attempts.sort(), [201, 409])
  const { lots, batches } = await factory.get()
  assert.equal(lots[0].remaining, 25)
  assert.equal(batches.length, 1)
  const dispatch = { batchId: batches[0]._id, toId: 'W1', units: 5 }
  const sends = await Promise.all([1, 2].map(() => factory.post('dispatch', dispatch, 0)))
  assert.deepEqual(sends.sort(), [201, 409])
  const { shipments } = await warehouse.get()
  assert.equal(shipments.length, 1)
  const receive = { id: shipments[0]._id }
  const receipts = await Promise.all([1, 2].map(() => warehouse.post('receive', receive, 0)))
  assert.deepEqual(receipts.sort(), [201, 409])
  assert.equal((await warehouse.get()).batches[0].units, 5)
  assert.equal((await factory.get()).batches[0].units, 0)
})

test('a receipt racing confirmation is either blocked in transit or included on site', async () => {
  await fresh('receipt')
  const [fac, store] = await Promise.all(['FAC', 'S2'].map(login))
  const [status] = await Promise.all([
    store.post('receive', { id: 'SH-015' }, 0),
    fac.post('confirm', notice),
  ])
  assert.ok([201, 409].includes(status))
  const { snapshot } = await fac.get('reviews/DEMO-01')
  const shipment = lookup((await store.get()).shipments, 'SH-015')
  const received = status === 201
  assert.equal(Boolean(shipment.receivedAt), received)
  assert.equal(shipment.intercept, received ? undefined : notice.id)
  assert.equal(snapshot.inTransit, received ? 0 : 100)
  assert.equal(snapshot.onHand, received ? 1100 : 1000)
  const hold = { ...notice, batchId: 'PB-101', units: 75 }
  const held = await Promise.all([1, 2].map(() => store.post('hold', hold, 0)))
  assert.deepEqual(held.sort(), [201, 409])
  const state = await store.get()
  assert.equal(state.actions.length, 1)
  assert.equal(lookup(state.batches, 'PB-101').held, 75)
  assert.equal(lookup(state.batches, 'PB-101').units, 100)
})

test('switching sites and logging out revoke only that browser session and its live subscription', async () => {
  await fresh('sessions')
  const store = await login('S1')
  const otherBrowser = await login('S1')
  const old = await store.live()
  const separate = await otherBrowser.live()
  await request('login', 401, store.cookie, { account: 'S2', password: 'incorrect' })
  assert.equal((await store.get()).site._id, 'S1')
  const replaced = event(old, 'disconnect')
  const next = await request('login', 200, store.cookie, { account: 'S2', password: 'drill-S2' })
  await replaced
  assert.ok(next.flags.some((v) => v.trim() === 'HttpOnly'))
  assert.ok(next.flags.some((v) => v.trim() === 'SameSite=Strict'))
  await store.get('state', 401)
  await event(openSocket(store.cookie), 'connect_error')
  assert.equal((await request('state', 200, next.cookie)).data.site._id, 'S2')
  const active = openSocket(next.cookie)
  await event(active, 'ready')
  const closed = event(active, 'disconnect')
  await request('logout', 200, next.cookie, {})
  await closed
  await request('state', 401, next.cookie)
  assert.ok(separate.connected)
  assert.equal((await otherBrowser.get()).site._id, 'S1')
  separate.close()
})

test('expired sessions, invalid origins and untrusted actor fields are refused', async () => {
  await fresh('expiry')
  const store = await login('S1')
  await event(openSocket('', origin), 'connect_error')
  await event(openSocket(store.cookie, 'http://127.0.0.1:6999'), 'connect_error')
  await store.post('sale', { batchId: 'PB-103', units: 1, role: 'manufacturer' }, 400)
  await store.post('sale', { batchId: 'PB-103', units: 1 }, 400, 'invalid-key')
  await store.post('dispatch', { batchId: 'PB-103', toId: 'S2', units: 1 }, 403)
  assert.equal(lookup((await store.get()).batches, 'PB-103').units, 140)
  // Force expiry in the isolated DB before MongoDB's TTL sweep removes the record.
  await Session.updateOne({ siteId: 'S1' }, { expires: new Date(0) })
  await store.get('state', 401)
  await store.post('sale', { batchId: 'PB-103', units: 1 }, 401)
  await event(openSocket(store.cookie), 'connect_error')
})

test('trace and stock history expose only authorized legs, lots and local receipts', async () => {
  await fresh('privacy')
  const [mill, fac, warehouse, store] = await Promise.all(['SUP-1', 'FAC', 'W1', 'S1'].map(login))
  const supplierTrace = await mill.get('trace/PB-101')
  assert.deepEqual(supplierTrace.lots.map((l) => l._id), ['SUN-01'])
  assert.equal(JSON.stringify(supplierTrace).includes('OAT-01'), false)
  assert.deepEqual(supplierTrace.shipments, [])
  assert.deepEqual(supplierTrace.sales, [])
  for (const partner of [mill, fac, warehouse, store]) await partner.get('trace/BILL-0001', 404)
  const factoryTrace = await fac.get('trace/PB-101')
  assert.equal(factoryTrace.sales.reduce((n, sale) => n + sale.units, 0), 370)
  assert.equal(JSON.stringify(factoryTrace).includes('customerRef'), false)
  assert.deepEqual((await warehouse.get('trace/PB-101')).sales, [])
  const local = await store.get('trace/PB-101')
  assert.deepEqual(local.sales, [{ batchId: 'PB-101', site: 'S1', units: 150 }])
  assert.deepEqual(local.shipments.map((s) => s._id), ['SH-007'])
})

test('only the factory can export a preview or confirmation with current site holds', async () => {
  await fresh('export')
  const [fac, store, depot, supplier] = await Promise.all(['FAC', 'S1', 'W2', 'SUP-1'].map(login))
  const path = 'reviews/DEMO-01/report.csv'
  await request(path, 401)
  for (const user of [store, depot, supplier]) await user.get(path, 403)
  await fac.get('reviews/BAD%20CODE/report.csv', 400)
  await fac.get('reviews/UNKNOWN/report.csv', 404)

  async function download(phase) {
    const response = await fetch(url + '/api/' + path, { headers: { cookie: fac.cookie } })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /^text\/csv/)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.ok(response.headers.get('content-disposition').includes('RecallChain-DEMO-01-' + phase))
    const csv = await response.text()
    assert.doesNotMatch(csv, /customerRef|BILL-|C-121|PB-103|passwordHash/i)
    const rows = csv.trim().split('\r\n')
    assert.ok(rows[0].includes('"Quantity basis"'))
    assert.ok(rows[1].includes('"Demo Seed Mill","SUN-01","Sunflower seeds"'))
    assert.ok(rows[1].includes('"PB-101 | PB-102","CHOCO | BERRY"'))
    return rows
  }
  const preview = await download('preview')
  assert.ok(preview[1].includes('"Current preview"'))
  assert.ok(preview[1].endsWith(',1600,1000,100,500,"","",""'))
  assert.ok(preview.some((r) => r.includes('"S2","Chinchwad Store",100,0,100,0,')))
  await fac.post('confirm', notice)
  assert.ok((await download('confirmed'))[1].endsWith(',1600,1000,100,500,0,1000,""'))
  await store.post('acknowledge', notice)
  for (const units of [100, 150]) await store.post('hold', { ...notice, batchId: 'PB-101', units })
  await store.post('hold', { ...notice, batchId: 'PB-102', units: 150 })
  const confirmed = await download('confirmed')
  assert.ok(confirmed[1].includes('"Confirmation snapshot"'))
  assert.ok(confirmed[1].endsWith(',1600,1000,100,500,400,600,""'))
  assert.ok(confirmed.some((r) => /"S1","Kothrud Store",400,250,0,150,250,0,"\d{4}-/.test(r)))
  assert.ok(confirmed.some((r) => /"S1","Kothrud Store",200,150,0,50,150,0,"\d{4}-/.test(r)))
})
