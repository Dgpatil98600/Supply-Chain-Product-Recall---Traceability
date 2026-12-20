import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const mode = process.argv[2] || 'register'
const review = mode === 'review'
const base = review ? 'http://127.0.0.1:4180' : 'http://127.0.0.1:5181'
if (!review) {
  process.env.API_TARGET = 'http://127.0.0.1:' + (mode === 'register' ? 4114 : mode === 'accounts' ? 4112 : 4113)
  process.env.WEB_PORT = '5181'
}
const errors = []
const folder = process.argv.includes('--screenshots') ? 'checks/screenshots' : '.local/checks'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const server = review ? null : await preview()
const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
const row = (p, text) => p.locator('tbody tr').filter({ hasText: text }).first()
const fill = (page, name, value) => page.getByLabel(name).fill(String(value))
const show = (page, text) => page.getByText(text, { exact: true }).first().waitFor()
async function snap(p, name) {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: folder + '/' + name + '.png', fullPage: true })
}
async function openApp() {
  const p = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(base)
  await show(p, 'Welcome back')
  return p
}
async function login(site) {
  const p = await openApp()
  await click(p, 'Try fictional demo')
  await p.locator('select').selectOption(site)
  await click(p, 'Sign in')
  await show(p, 'Live')
  return p
}
async function submit(p, name) {
  const dialog = p.getByRole('dialog')
  await click(dialog, name)
  await dialog.waitFor({ state: 'hidden' })
}
async function downloadReport(page, phase, expectedTotals) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    click(page, 'Export CSV'),
  ])
  assert.ok(download.suggestedFilename().startsWith('RecallChain-DEMO-01-' + phase + '-'))
  const content = readFileSync(await download.path(), 'utf8')
  assert.ok(content.startsWith('\uFEFF"Row type"'))
  assert.ok(content.split('\r\n')[1].endsWith(expectedTotals))
  assert.doesNotMatch(content, /BILL-|customerRef|C-121|PB-103/i)
}
async function demo() {
  const fac = await login('FAC')
  const s = await login('S1')
  const s2 = await login('S2')
  await show(fac, '1,600')
  await show(fac, 'PB-103 remains available')
  await snap(fac, 'review')
  assert.equal(await s.getByRole('button', { name: 'Export CSV' }).count(), 0)
  await fac.route('**/report.csv', (route) => route.abort(), { times: 1 })
  await click(fac, 'Export CSV')
  await show(fac, 'Download failed. Check your connection and retry.')
  await downloadReport(fac, 'preview', ',1600,1000,100,500,"","",""')
  // Keep a sale open in a live store and a pending receipt open in a store
  // that will miss the confirmation event. Both forms must update in place.
  await click(row(s, 'PB-101'), 'Record sale')
  await click(s2, 'Transfers')
  await click(row(s2, 'SH-015'), 'Receive')
  await s2.context().setOffline(true)
  await show(s2, 'Offline. Reconnect to verify stock before saving.')
  const receipt = s2.getByRole('dialog').getByRole('button', { name: 'Receive shipment' })
  assert(await receipt.isDisabled())
  // The first live invalidation fails while the sale dialog is still open.
  // Keep the failure in place until the stale state is observed, even on a slow machine.
  const sale = s.getByRole('dialog')
  const save = sale.getByRole('button', { name: 'Record sale' })
  await fill(sale, 'PB-101', 2)
  const failRefresh = (route) => route.fulfill({ status: 503, json: { error: 'Temporary outage' } })
  await s.route('**/api/state', failRefresh)
  await click(fac, 'Confirm recall')
  await submit(fac, 'Confirm recall')
  await show(s, 'Stale')
  await show(sale, 'Retry refresh')
  assert(await save.isDisabled())
  assert.equal(await sale.getByLabel('PB-101 · 250 available').inputValue(), '2')
  await s.unroute('**/api/state', failRefresh)
  const recovery = s.waitForResponse((r) => r.url().endsWith('/api/state') && r.ok())
  await click(sale, 'Retry refresh')
  await recovery
  await show(s, 'Batch blocked by recall DEMO-01.')
  assert(await save.isDisabled())
  assert.equal(await sale.getByLabel('PB-101').inputValue(), '2')
  await click(s, 'Cancel')
  await s2.context().setOffline(false)
  await show(s2, 'Intercept this shipment. Receipt blocked by recall DEMO-01.')
  assert(await receipt.isDisabled())
  await click(s2, 'Cancel')
  await show(s2, 'Live')
  await show(s2, 'Intercept')
  await show(s, 'Active recall · DEMO-01')
  assert(await row(s, 'PB-101').getByRole('button', { name: 'Blocked' }).isDisabled())
  const denied = await s.request.post(base + '/api/actions/sale', {
    headers: { Origin: base, 'Idempotency-Key': crypto.randomUUID() },
    data: { batchId: 'PB-101', units: 1 },
  })
  assert.equal(denied.status(), 409)
  await snap(s, 'retailer')
  await click(s, 'Acknowledge')
  await submit(s, 'Acknowledge recall')
  await click(row(s, 'PB-103'), 'Record sale')
  await submit(s, 'Record sale')
  await row(s, 'PB-103').getByText('139').first().waitFor()
  for (const id of ['PB-101', 'PB-102']) {
    await click(s.locator('.batchRow').filter({ hasText: id }), 'Record hold')
    await submit(s, 'Record hold')
  }
  await show(fac, '400 held of 1,000 on site')
  await show(fac, '600 still to hold')
  await fac.locator('.toast').waitFor({ state: 'hidden' })
  await snap(fac, 'progress')
  await fac.setViewportSize({ width: 390, height: 844 })
  assert(await fac.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await downloadReport(fac, 'confirmed', ',1600,1000,100,500,400,600,""')
  await fac.setViewportSize({ width: 1440, height: 940 })
  await Promise.all([fac.reload(), s.reload()])
  await show(fac, '400 held of 1,000 on site')
  await show(s, '250 / 250 held')
  await row(s, 'PB-103').getByText('139').first().waitFor()
  await s.setViewportSize({ width: 390, height: 844 })
  assert(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await snap(s, 'mobile')
  await click(s2, 'Trace explorer')
  await fill(s2, 'Trace code', 'BILL-0001')
  await click(s2, 'Trace')
  await show(s2, 'SUN-01')
  await show(s2, 'OAT-01')
  await snap(s2, 'trace')
  await click(fac, 'Activity')
  await fac.getByText(/isolated 250/).waitFor()
  console.log(
    'Demo passed: CSV downloads, stale 503 retry, offline recovery, live alert, blocked sale, 139 remaining, 400 isolated, reload, mobile and trace.',
  )
  return fac
}

async function accounts(registered) {
  const mill = registered?.mill ?? await login('SUP-1')
  const fac = registered?.fac ?? await login('FAC')
  const depot = registered?.depot ?? await login('W1')
  const store = registered?.store ?? await login('S1')
  for (const [id, ingredient] of [['SEED-X', 'Seeds'], ['OAT-Y', 'Oats']]) {
    await click(mill, 'Register lot')
    await fill(mill, 'Lot code', id)
    await fill(mill, 'Ingredient', ingredient)
    await fill(mill, 'Quantity in grams', 400)
    await submit(mill, 'Register lot')
    await click(row(fac, id), 'Receive')
    await submit(fac, 'Receive ingredient')
    await row(fac, id).getByText('Received', { exact: true }).waitFor()
  }
  await click(fac, 'Create batch')
  await fill(fac, 'Batch code', 'FRESH-12')
  await fill(fac, 'SKU', 'PLAIN')
  await fill(fac, 'Product name', 'Plain bar')
  await fill(fac, 'Bars produced', 12)
  await fill(fac, 'SEED-X', 150)
  await fill(fac, 'OAT-Y', 50)

  // A second production request consumes a selected lot while the form is open.
  const competing = await fac.request.post(base + '/api/actions/produce', {
    headers: { Origin: base, 'Idempotency-Key': crypto.randomUUID() },
    data: {
      id: 'OAT-ONLY', sku: 'OAT', product: 'Oat bar', units: 8,
      inputs: [{ lotId: 'OAT-Y', grams: 400 }],
    },
  })
  assert.equal(competing.status(), 201)
  const draft = fac.getByRole('dialog')
  const save = draft.getByRole('button', { name: 'Create batch' })
  await show(draft, 'OAT-Y is unavailable. Clear its quantity to continue.')
  assert(await save.isDisabled())
  assert.equal(await draft.getByLabel('OAT-Y').inputValue(), '50')
  assert.equal(await draft.getByLabel('SEED-X').inputValue(), '150')
  await fill(draft, 'OAT-Y', '')
  const [request] = await Promise.all([
    fac.waitForRequest((req) => req.url().endsWith('/api/actions/produce')),
    submit(fac, 'Create batch'),
  ])
  assert.deepEqual(request.postDataJSON().inputs, [{ lotId: 'SEED-X', grams: 150 }])
  for (const [from, to] of [
    [fac, depot],
    [depot, store],
  ]) {
    await click(row(from, 'FRESH-12'), 'Dispatch')
    await from.getByLabel('Destination').selectOption({ index: 1 })
    await fill(from, 'FRESH-12', 12)
    await submit(from, 'Dispatch stock')
    await click(to, 'Transfers')
    await click(to, 'Receive')
    await submit(to, 'Receive shipment')
    await click(to, 'Inventory')
  }
  await click(store, 'Record sale')
  await fill(store, 'FRESH-12', 2)
  await submit(store, 'Record sale')
  await click(row(mill, 'SEED-X'), 'Report concern')
  await fill(mill, 'Reason for reporting', 'Packaging seal failed during inspection. Isolate the affected lot.')
  await submit(mill, 'Report concern')
  await fac.locator('nav button').filter({ hasText: 'Recall center' }).click()
  await click(fac, 'Confirm recall')
  await submit(fac, 'Confirm recall')
  await show(fac, '0 held of 10 on site')
  await fac.locator('.metrics>div').filter({ hasText: 'Sold' }).getByText('2', { exact: true }).waitFor()
  await show(store, 'Blocked')
  console.log(mode + ' passed: register, receive, preserve draft after depletion, make 12, dispatch twice, sell 2, recall 10 on site.')
  return fac
}

async function signup(page, name, email, password, code) {
  await click(page, code ? 'Join a network' : 'Create account')
  await fill(page, 'Site name', name)
  await fill(page, 'City', 'Nashik')
  await fill(page, 'Work email', email)
  if (code) await fill(page, 'Invitation code', code)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await click(page, code ? 'Join network' : 'Create account')
  await show(page, 'Live')
  assert.equal(await page.getByText('Fictional demo').count(), 0)
}

async function registration() {
  const fac = await openApp()
  await snap(fac, 'login')
  assert.equal(await fac.getByText('Try fictional demo').count(), review ? 1 : 0)
  const email = 'manufacturer@example.test'
  const password = crypto.randomUUID()
  await signup(fac, 'Green Valley Foods', email, password)
  await show(fac, 'Connect your sites')
  await click(fac, 'Sign out')
  await fill(fac, 'Work email', email)
  await fac.getByLabel('Password', { exact: true }).fill(password)
  await click(fac, 'Sign in')
  await show(fac, 'Live')
  const registered = { fac }
  for (const [key, role, name] of [
    ['mill', 'supplier', 'Meadow Ingredients'],
    ['depot', 'warehouse', 'Central Distribution'],
    ['store', 'retailer', 'Market Square'],
  ]) {
    const address = key + '@example.test'
    await click(fac, 'Invite partner')
    await fill(fac, 'Partner email', address)
    await fac.getByLabel('Partner role').selectOption(role)
    await click(fac, 'Create invitation')
    const code = await fac.getByLabel('Invitation code').inputValue()
    await click(fac, 'Done')
    await show(fac, address)
    const page = await openApp()
    await signup(page, name, address, crypto.randomUUID(), code)
    await show(fac, name)
    registered[key] = page
  }
  await show(fac, 'No outstanding invitations.')
  await show(fac, 'Your network is connected')
  await snap(fac, 'partners')
  await fac.setViewportSize({ width: 390, height: 844 })
  assert(await fac.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await fac.setViewportSize({ width: 1440, height: 940 })
  await click(fac, 'View inventory')
  await accounts(registered)
  await click(registered.store, 'Acknowledge')
  await submit(registered.store, 'Acknowledge recall')
  await click(registered.store, 'Record hold')
  await submit(registered.store, 'Record hold')
  await show(fac, '10 held of 10 on site')
  await fac.reload()
  await show(fac, '10 held of 10 on site')
  await snap(fac, 'registered-review')
  console.log('New network passed: no seed, four registrations, login, live enrollment, mobile and persistent holds.')
  return fac
}
try {
  // Exercise both workflows against the same running review instance.
  if (review) await demo()
  const fac = await (review || mode === 'register' ? registration() : mode === 'accounts' ? accounts() : demo())
  assert.deepEqual(errors, [])
  await Promise.all([
    fac.waitForResponse((r) => r.url().endsWith('/api/logout')),
    click(fac, 'Sign out'),
  ])
} catch (error) {
  for (const c of browser.contexts()) {
    const p = c.pages()[0]
    if (p) console.log(await p.locator('h1, h2, .error').allTextContents())
  }
  console.log(errors)
  throw error
} finally {
  if (mode === 'register') {
    await fetch(process.env.API_TARGET + '/api/test-finished', {
      method: 'POST', headers: { Origin: base },
    }).catch(() => {})
  }
  await browser.close()
  server?.httpServer.closeAllConnections()
  server?.httpServer.close()
}
