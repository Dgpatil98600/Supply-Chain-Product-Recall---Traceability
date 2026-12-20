import { useState } from 'react'
import { Check, Copy, Factory, Sprout, Store, UserPlus, Warehouse } from 'lucide-react'
import { api, useResource } from './api'
import { Badge, Modal, Panel, Pending, Table, date } from './ui'

const categories = {
  manufacturer: ['Manufacturer', Factory, 'Receive lots and make batches'],
  supplier: ['Supplier', Sprout, 'Register ingredient lots'],
  warehouse: ['Warehouse', Warehouse, 'Receive and dispatch stock'],
  retailer: ['Retailer', Store, 'Sell bars and trace receipts'],
}

function Invite({ close, refresh }) {
  const [issued, setIssued] = useState(null)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [copied, setCopied] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    wait(true)
    fail('')
    try {
      const result = await api('invitations', body)
      setIssued({ ...body, ...result })
      refresh()
    } catch (err) {
      fail(err.message)
    } finally {
      wait(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(issued.code)
      setCopied(true)
    } catch {
      fail('Select and copy the invitation code manually.')
    }
  }
  return (
    <Modal title={issued ? 'Invitation ready' : 'Invite partner'} cancel={close} busy={busy}>
      {issued ? (
        <div className="issued">
          <p>Share this code privately with <strong>{issued.email}</strong>. Ask them to select
            <strong> Join a network</strong> and register as a {issued.role} with that address.</p>
          <label>
            Invitation code
            <input readOnly value={issued.code} onFocus={(event) => event.target.select()} />
          </label>
          <small>Shown once · expires {date(issued.expires)} IST. No email is sent automatically.</small>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="buttons">
            <button className="secondary" onClick={copy}>
              {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy code'}
            </button>
            <button className="primary" onClick={close}>Done</button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label>
            Partner email
            <input name="email" required type="email" maxLength={254} autoComplete="off"
              placeholder="partner@company.com" />
          </label>
          <label>
            Partner role
            <select name="role" required defaultValue="">
              <option value="" disabled>Choose a role</option>
              {Object.entries(categories).filter(([role]) => role !== 'manufacturer')
                .map(([role, [name]]) => <option key={role} value={role}>{name}</option>)}
            </select>
          </label>
          <small>The one-time code expires in 24 hours. Creating a new code replaces any earlier
            invitation for this address in your network.</small>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="buttons">
            <button type="button" className="secondary" onClick={close} disabled={busy}>Cancel</button>
            <button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create invitation'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

export default function Partners({ state, revision, refresh, go }) {
  const invites = useResource('invitations', revision)
  const [open, setOpen] = useState(false)
  const [revoking, revoke] = useState(null)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  async function confirmRevoke() {
    wait(true)
    try {
      await api('invitations/' + revoking._id + '/revoke', {})
      revoke(null)
      refresh()
    } catch (err) {
      fail(err.message)
    } finally {
      wait(false)
    }
  }
  const { sites } = state
  const missing = Object.keys(categories).filter((role) => !sites.some((s) => s.role === role))
  return (
    <>
      <div className="title partnerTitle">
        <h1>Partner network</h1>
        <button className="primary" onClick={() => setOpen(true)}><UserPlus /> Invite partner</button>
      </div>
      <div className="metrics">
        {Object.entries(categories).map(([role, [name, Icon, description]]) => (
          <div key={role}>
            <span><Icon />{name}</span>
            <strong>{sites.filter((s) => s.role === role).length}</strong>
            <small>{description}</small>
          </div>
        ))}
      </div>
      <div className="partnerNext">
        <div>
          <h2>{missing.length ? 'Connect your sites' : 'Your network is connected'}</h2>
          <p>{missing.length
            ? 'Invite a ' + missing[0] + ' to join. Each partner registers their own site using a private code.'
            : state.batches.length
              ? 'Review incoming ingredients and available batches in Inventory.'
              : 'Suppliers register lots in Inventory. Receive those lots to create the first batch.'}</p>
        </div>
        <button className="secondary" onClick={() => go('inventory')}>View inventory</button>
      </div>
      <Panel title="Connected sites">
        <Table headers={['Site', 'Role', 'City', 'Site code']} rows={sites.map((site) => [
          site.name, categories[site.role][0], site.city, site._id,
        ])} />
      </Panel>
      <Panel title="Pending invitations">
        {invites.data ? (
          <Table headers={['Email', 'Role', 'Expires · IST', 'Action']}
            empty="No outstanding invitations."
            rows={invites.data.map((item) => [
              item.email, categories[item.role][0],
              new Date(item.expires) <= new Date() ? <Badge key="expiry">Expired</Badge> : date(item.expires),
              <button key="revoke" className="link" onClick={() => { fail(''); revoke(item) }}>Revoke</button>,
            ])} />
        ) : <Pending resource={invites} />}
      </Panel>
      {open && <Invite close={() => setOpen(false)} refresh={refresh} />}
      {revoking && (
        <Modal title="Revoke invitation" cancel={() => revoke(null)} busy={busy}>
          <p>Void the unused code issued to {revoking.email}?</p>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="buttons">
            <button className="secondary" onClick={() => revoke(null)} disabled={busy}>Cancel</button>
            <button className="danger" onClick={confirmRevoke} disabled={busy}>Revoke code</button>
          </div>
        </Modal>
      )}
    </>
  )
}
