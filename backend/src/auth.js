import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { Account, Site, Session } from './models.js'
import { ensure } from './domain.js'
import { demo, origin } from './database.js'
import { z } from 'zod'

const derive = promisify(scrypt)
export const digest = (text) => createHash('sha256').update(text).digest('hex')
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return salt + '.' + (await derive(password, salt, 64)).toString('hex')
}
const cookie = { httpOnly: true, secure: origin?.startsWith('https:'), sameSite: 'strict', path: '/' }
const lifetime = 8 * 60 * 60 * 1000
export async function authenticate(headers) {
  const token = headers.cookie?.match(/(?:^|; *)rc=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!token) return null
  const session = await Session.findOne({ _id: digest(token), expires: { $gt: new Date() } }).lean()
  if (!session) return null
  return { session, site: await Site.findById(session.siteId).lean() }
}
const attempts = new Map()
export function authRoutes(api, io) {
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
    const token = randomBytes(32).toString('hex')
    await Session.create({ _id: digest(token), siteId: user.siteId, expires: Date.now() + lifetime })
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
    io.in('session:' + id).disconnectSockets()
    res.clearCookie('rc', cookie).json({ ok: true })
  })
}
