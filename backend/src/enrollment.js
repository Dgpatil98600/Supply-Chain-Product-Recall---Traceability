import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { Account, Invitation } from './models.js'
import { atomic, prepareIndexes } from './database.js'
import { ensure, FACTORY, roles } from './domain.js'
import { newWorkspace, siteRoom, storeFor } from './workspace.js'
import { digest, hashPassword } from './passwords.js'

const email = z.string().trim().toLowerCase().max(254).pipe(z.email())
const partnerRoles = [roles.mill, roles.depot, roles.store]
const registration = z.strictObject({
  email,
  password: z.string().min(12).max(128).refine((s) => s.trim().length >= 12, 'Use at least 12 characters.'),
  name: z.string().trim().min(2).max(72),
  city: z.string().trim().min(2).max(60),
  invite: z.string().trim().length(32).optional(),
})

export async function register(body, io) {
  const data = registration.parse(body)
  const existing = 'This email is already registered. Sign in instead.'
  ensure(!(await Account.exists({ _id: data.email })), existing)
  const passwordHash = await hashPassword(data.password)
  const owner = !data.invite
  const network = owner ? newWorkspace() : null
  if (owner) await prepareIndexes(Object.values(storeFor(network)))
  let user
  try {
    user = await atomic(async (session) => {
      let workspace = network
      let role = roles.factory
      let siteId = FACTORY
      if (!owner) {
        const invitation = await Invitation.findOneAndDelete({
          tokenHash: digest(data.invite), email: data.email, expires: { $gt: new Date() },
        }, { session }).lean()
        ensure(invitation, 'Check the invitation code and email. The invitation may have expired.', 400)
        workspace = invitation.workspace
        role = invitation.role
        siteId = role[0].toUpperCase() + '-' + randomBytes(4).toString('hex').toUpperCase()
      }
      const { Site } = storeFor(workspace)
      await Site.create([{ _id: siteId, name: data.name, city: data.city, role }], { session })
      await Account.create([{
        _id: data.email, passwordHash, siteId, workspace, createdAt: new Date(),
      }], { session })
      return { workspace, siteId }
    })
  } catch (error) {
    if (error.code === 11000) ensure(false, existing)
    throw error
  }
  if (!owner) io.to('network:' + user.workspace).emit('changed', { id: 'sites' })
  return user
}

export function invitationRoutes(api, io) {
  const requireOwner = (req, res, next) => {
    const { session, site } = req.auth
    ensure(session.workspace && site.role === roles.factory && site._id === FACTORY,
      'Only a registered manufacturer can manage invitations.', 403)
    next()
  }
  api.use('/invitations', requireOwner)
  api.get('/invitations', async (req, res) => {
    const rows = await Invitation.find({
      workspace: req.auth.session.workspace, expires: { $gt: new Date() },
    }).select('email role expires').sort({ expires: -1 }).lean()
    res.json(rows)
  })
  api.post('/invitations', async (req, res) => {
    const { email: recipient, role } = z.strictObject({
      email, role: z.enum(partnerRoles),
    }).parse(req.body)
    const workspace = req.auth.session.workspace
    ensure(!(await Account.exists({ _id: recipient })), 'This address already has an account.')
    const code = randomBytes(24).toString('base64url')
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000)
    // A replacement invalidates any earlier code for the same email in this network.
    const id = digest(workspace + ':' + recipient)
    await Invitation.updateOne({ _id: id }, {
      $set: { workspace, email: recipient, role, tokenHash: digest(code), expires },
    }, { upsert: true })
    io.to(siteRoom(workspace, FACTORY)).emit('changed', { id: 'invitations' })
    res.status(201).json({ code, expires })
  })
  api.post('/invitations/:id/revoke', async (req, res) => {
    const workspace = req.auth.session.workspace
    const result = await Invitation.deleteOne({ _id: req.params.id, workspace })
    ensure(result.deletedCount, 'Invitation unavailable.', 404)
    io.to(siteRoom(workspace, FACTORY)).emit('changed', { id: 'invitations' })
    res.json({ ok: true })
  })
}
