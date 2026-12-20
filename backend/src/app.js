import express from 'express'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { z } from 'zod'
import { atomic, demo } from './database.js'
import { siteRoom } from './workspace.js'
import { invitationRoutes } from './enrollment.js'
import { digest } from './passwords.js'
import { ensure, FACTORY, Problem, roles, unique } from './domain.js'
import { authenticate, authRoutes } from './auth.js'
import { code, rules } from './validation.js'
import { execute } from './operations.js'
import { review } from './review.js'
import { impactReport } from './report.js'
import { dashboard, trace } from './queries.js'
import { Session } from './models.js'

export function createApp(origin, allowDemo = demo, webRoot) {
  const app = express()
  const http = createServer(app)
  const io = new Server(http, {
    allowRequest: (req, done) => done(null, req.headers.origin === origin),
  })
  io.use(async (socket, next) => {
    try {
      const auth = await authenticate(socket.handshake.headers, allowDemo)
      if (!auth?.site) return next(new Error('Unauthorized'))
      socket.data = { session: auth.session, site: auth.site }
      next()
    } catch {
      next(new Error('Connection failed'))
    }
  })
  io.on('connection', async (socket) => {
    const { session, site } = socket.data
    // A logout can land between the handshake and joining the revocation room.
    // Join it first and recheck the session before enabling site events.
    socket.join('session:' + session._id)
    const valid = await Session.exists({ _id: session._id, expires: { $gt: new Date() } }).catch(() => null)
    if (!valid || !socket.connected) return socket.disconnect(true)
    socket.join(siteRoom(session.workspace, site._id))
    if (session.workspace) socket.join('network:' + session.workspace)
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, session.expires - Date.now()))
    socket.once('disconnect', () => clearTimeout(expiry))
    socket.emit('ready')
  })

  app.disable('x-powered-by')
  const api = express.Router()
  app.use('/api', api)
  api.use(
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      if (req.method !== 'GET') ensure(req.headers.origin === origin, 'Invalid origin.', 403)
      next()
    },
    express.json({ limit: '24kb' }),
  )
  authRoutes(api, io, origin, allowDemo)
  invitationRoutes(api, io)
  api.get('/state', async (req, res) => {
    const { session, site, store } = req.auth
    const state = await atomic((s) => dashboard(site, s, store))
    res.json({ ...state, demo: !session.workspace, viewId: digest(session._id).slice(0, 24) })
  })
  api.use('/reviews', (req, res, next) => {
    ensure(req.auth.site._id === FACTORY && req.auth.site.role === roles.factory, 'Factory review only.', 403)
    next()
  })
  api.get('/reviews/:id', async (req, res) => {
    res.json(await atomic((s) => review(code.parse(req.params.id), s, req.auth.store)))
  })
  api.get('/reviews/:id/report.csv', async (req, res) => {
    const id = code.parse(req.params.id)
    const data = await atomic((session) => review(id, session, req.auth.store))
    const report = impactReport(data)
    res.attachment(report.filename).type('text/csv').set('X-Content-Type-Options', 'nosniff')
    res.send(report.content)
  })
  api.get('/trace/:id', async (req, res) =>
    res.json(await atomic((s) => trace(req.auth.site, code.parse(req.params.id), s, req.auth.store))),
  )
  api.post('/actions/:type', async (req, res) => {
    const { type } = req.params
    ensure(Object.hasOwn(rules, type), 'No matching operation', 404)
    const rule = rules[type]
    const { site } = req.auth
    ensure(
      rule.roles.includes(site.role) && (site.role !== roles.factory || site._id === FACTORY),
      'This action is unavailable for your role.',
      403,
    )
    const key = z.uuid().parse(req.get('Idempotency-Key'))
    const body = rule.body.parse(req.body)
    const { targets, id, replay } = await execute(type, body, site, key, req.auth.store)
    for (const target of unique(targets)) {
      // Never broadcast a local receipt number to the factory.
      const eventId = type === 'sale' && target !== site._id ? body.batchId : id
      io.to(siteRoom(req.auth.session.workspace, target)).emit('changed', { id: eventId })
    }
    res.status(replay ? 200 : 201).json({ id })
  })
  // Only the local reviewer launcher supplies a compiled React build.
  if (webRoot) app.use(express.static(webRoot))
  app.use(() => {
    throw new Problem(404, 'No matching endpoint')
  })
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err instanceof z.ZodError) {
      const issue = err.issues[0]
      return res
        .status(400)
        .json({ error: [issue.path.join('.'), issue.message].filter(Boolean).join(' — ') })
    }
    if (err instanceof Problem)
      return res.status(err.status).json({ error: err.message, recallId: err.recallId })
    if ([400, 413].includes(err.status))
      return res.status(err.status).json({ error: 'Invalid request body.' })
    console.error('API request failed', err.name, err.code)
    res.status(500).json({ error: 'Request failed. Retry the same operation.' })
  })
  return { http, io }
}
