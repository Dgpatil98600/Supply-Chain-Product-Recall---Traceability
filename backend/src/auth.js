import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { Account, Site, Session } from './models.js'
import { ensure } from './domain.js'
import { atomic, demo } from './database.js'
import { z } from 'zod'

const derive = promisify(scrypt)
export const digest = (text) => createHash('sha256').update(text).digest('hex')
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return salt + '.' + (await derive(password, salt, 64)).toString('hex')
}
const lifetime = 8 * 60 * 60 * 1000
function sessionId(headers) {
  const token = headers.cookie?.match(/(?:^|; *)rc=([a-f0-9]{64})(?:;|$)/)?.[1]
  return token && digest(token)
}
export async function authenticate(headers) {
  const id = sessionId(headers)
  if (!id) return null
  const session = await Session.findOne({ _id: id, expires: { $gt: new Date() } }).lean()
  if (!session) return null
  return { session, site: await Site.findById(session.siteId).lean() }
}
export function authRoutes(api, io, origin) {
  const cookie = { httpOnly: true, secure: origin.startsWith('https:'), sameSite: 'strict', path: '/' }
  const attempts = new Map()
  api.get('/demo', async (req, res) => {
    res.json(demo ? await Site.find().sort({ _id: 1 }).lean() : [])
  })
  api.post('/login', async (req, res) => {
    const { account, password } = z
      .strictObject({
        account: z.string().min(1).max(32),
        password: z.string().min(1).max(128),
      })
      .parse(req.body)
    const entry = attempts.get(req.ip)
    const rate = entry?.until > Date.now() ? entry : { until: Date.now() + 60000, count: 0 }
    attempts.set(req.ip, rate)
    ensure(++rate.count <= 30, 'Too many sign-in attempts. Try again in a minute.', 429)
    const user = await Account.findById(account).lean()
    const [salt, hash] = user?.passwordHash.split('.') ?? ['unknown']
    const actual = await derive(password, salt, 64)
    ensure(
      user && timingSafeEqual(actual, Buffer.from(hash, 'hex')),
      'Check your account and password.',
      401,
    )
    // Count failed and outstanding attempts. Successful partner logins from the
    // same reverse proxy must not consume the entire network's allowance.
    rate.count--
    const previous = sessionId(req.headers)
    const token = randomBytes(32).toString('hex')
    const record = { _id: digest(token), siteId: user.siteId, expires: Date.now() + lifetime }
    await atomic(async (session) => {
      if (previous) await Session.deleteOne({ _id: previous }, { session })
      await Session.create([record], { session })
    })
    if (previous) io.in('session:' + previous).disconnectSockets(true)
    res.cookie('rc', token, { ...cookie, maxAge: lifetime }).json({ ok: true })
  })
  api.use(async (req, res, next) => {
    const auth = await authenticate(req.headers)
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
