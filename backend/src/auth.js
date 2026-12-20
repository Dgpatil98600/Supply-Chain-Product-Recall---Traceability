import { randomBytes } from 'node:crypto'
import { Account, Site, Session } from './models.js'
import { ensure } from './domain.js'
import { atomic } from './database.js'
import { digest, matchesPassword } from './passwords.js'
import { register } from './enrollment.js'
import { storeFor } from './workspace.js'
import { z } from 'zod'

const lifetime = 8 * 60 * 60 * 1000
function sessionId(headers) {
  const token = headers.cookie?.match(/(?:^|; *)rc=([a-f0-9]{64})(?:;|$)/)?.[1]
  return token && digest(token)
}
export async function authenticate(headers, allowDemo) {
  const id = sessionId(headers)
  if (!id) return null
  const session = await Session.findOne({ _id: id, expires: { $gt: new Date() } }).lean()
  if (!session || (!session.workspace && !allowDemo)) return null
  const store = storeFor(session.workspace)
  const site = await store.Site.findById(session.siteId).lean()
  return site && { session, site, store }
}
export function authRoutes(api, io, origin, allowDemo) {
  const cookie = { httpOnly: true, secure: origin.startsWith('https:'), sameSite: 'strict', path: '/' }
  const attempts = new Map()
  api.get('/demo', async (req, res) => {
    res.json(allowDemo ? await Site.find().sort({ _id: 1 }).lean() : [])
  })
  function limit(req, res, next) {
    const entry = attempts.get(req.ip)
    const rate = entry?.until > Date.now() ? entry : { until: Date.now() + 60000, count: 0 }
    attempts.set(req.ip, rate)
    ensure(++rate.count <= 30, 'Too many sign-in attempts. Try again in a minute.', 429)
    req.loginRate = rate
    next()
  }
  async function startSession(req, res, user, status = 200) {
    const previous = sessionId(req.headers)
    const token = randomBytes(32).toString('hex')
    const record = {
      _id: digest(token), siteId: user.siteId, workspace: user.workspace, expires: Date.now() + lifetime,
    }
    await atomic(async (session) => {
      if (previous) await Session.deleteOne({ _id: previous }, { session })
      await Session.create([record], { session })
    })
    if (previous) io.in('session:' + previous).disconnectSockets(true)
    if (status === 200) req.loginRate.count--
    res.status(status).cookie('rc', token, { ...cookie, maxAge: lifetime }).json({ ok: true })
  }
  api.post('/register', limit, async (req, res) => {
    const user = await register(req.body, io)
    await startSession(req, res, user, 201)
  })
  api.post('/login', limit, async (req, res) => {
    const { account, password } = z.strictObject({
      account: z.string().trim().min(1).max(254),
      password: z.string().min(1).max(128),
    }).parse(req.body)
    const user = await Account.findById(account.includes('@') ? account.toLowerCase() : account).lean()
    const valid = await matchesPassword(password, user?.passwordHash)
    ensure(valid && (user.workspace || allowDemo), 'Check your account and password.', 401)
    await startSession(req, res, user)
  })
  api.post('/demo-login', limit, async (req, res) => {
    ensure(allowDemo, 'Demo access is disabled.', 403)
    const { account } = z.strictObject({ account: z.string().max(32) }).parse(req.body)
    const user = await Account.findOne({ _id: account, workspace: null }).lean()
    ensure(user, 'Demo site unavailable.', 404)
    await startSession(req, res, user)
  })
  api.use(async (req, res, next) => {
    const auth = await authenticate(req.headers, allowDemo)
    ensure(auth?.site, 'Please sign in again.', 401)
    req.auth = auth
    next()
  })
  api.post('/logout', async (req, res) => {
    const id = req.auth.session._id
    await Session.deleteOne({ _id: id })
    io.in('session:' + id).disconnectSockets(true)
    res.clearCookie('rc', cookie).json({ ok: true })
  })
}
