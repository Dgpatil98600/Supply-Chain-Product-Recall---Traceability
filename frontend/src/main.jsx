import { createRoot } from 'react-dom/client'
import { useEffect, useState, useCallback } from 'react'
import { useLiveUpdates } from './useLiveUpdates'
import {
  Activity,
  Boxes,
  Building2,
  ChevronRight,
  FlaskConical,
  LogOut,
  Menu,
  Route,
  ShieldAlert,
  Truck,
  ReceiptText,
  X,
  Factory,
  Store,
  Warehouse,
  Sprout,
  Users,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import { Brand, Pending, Panel, date, siteName } from './ui'
import { api, useResource } from './api'
import Login from './Login'
import Review from './Review'
import { Inventory, Shipments, Receipts, ActionForm } from './Operations'
import Trace from './Trace'
import Partners from './Partners'

const pages = {
  review: ['Recall center', ShieldAlert],
  inventory: ['Inventory', Boxes],
  partners: ['Partner network', Users],
  transfers: ['Transfers', Truck],
  receipts: ['Receipts', ReceiptText],
  trace: ['Trace explorer', Route],
  activity: ['Activity', Activity],
}
const icons = { manufacturer: Factory, retailer: Store, warehouse: Warehouse, supplier: Sprout }

function History({ state }) {
  const events = [
    ...state.notices.map((n) => ({ ...n, text: 'reported a concern about ' + n.lotId })),
    ...state.recalls.map((r) => ({ ...r, text: 'initiated recall ' + r._id + ' for ' + r.lotId })),
    ...state.actions.map((a) => ({
      ...a,
      text:
        a.type === 'hold'
          ? 'isolated ' + a.units + ' bars of ' + a.batchId + ' · ' + a.recallId
          : 'acknowledged recall ' + a.recallId,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return (
    <Panel title="Recall activity" extra={<small>India time</small>}>
      {events.length ? (
        events.map((a, i) => (
          <div key={i} className="event">
            <Activity />
            <div>
              <strong>{siteName(state.sites, a.actor)}</strong> {a.text}
            </div>
            <small>{date(a.at)}</small>
          </div>
        ))
      ) : (
        <p className="empty">No recall events for this site.</p>
      )}
    </Panel>
  )
}
function Workspace({ state, refresh, revision, failed, syncing }) {
  const { site, notices } = state
  const factory = site.role === 'manufacturer'
  const supplier = site.role === 'supplier'
  const initialPage = factory && !state.demo && state.sites.length === 1 ? 'partners' : 'inventory'
  const [page, setPage] = useState(factory && notices.length ? 'review' : initialPage)
  const [menu, toggle] = useState(false)
  const connection = useLiveUpdates(refresh, failed)
  const disconnected = connection !== 'Live'
  let status = connection
  if (connection !== 'Offline') {
    if (failed) status = 'Stale'
    else if (syncing) status = 'Syncing'
  }
  const [form, open] = useState(null)
  const [search, setSearch] = useState('')
  const [message, notify] = useState('')
  const SiteIcon = icons[site.role] || Building2
  const tabs = Object.keys(pages).filter((p) => {
    if (p === 'review') return factory
    if (p === 'partners') return factory && !state.demo
    if (p === 'receipts') return site.role === 'retailer'
    if (p === 'transfers') return !supplier
    return true
  })
  useEffect(() => {
    const timer = setTimeout(() => notify(''), 4500)
    return () => clearTimeout(timer)
  }, [message])
  function go(tab, code = '') {
    setPage(tab)
    toggle(false)
    setSearch(code)
    window.scrollTo(0, 0)
  }
  const props = { state, open, go, revision }
  const pending = notices.filter((n) => !n.confirmedAt).length
  const needsAttention =
    state.recalls.some(
      (r) =>
        !state.actions.some(
          (a) => a.recallId === r._id && a.type === 'acknowledge' && a.actor === site._id,
        ),
    ) || state.batches.some((b) => b.recallId && b.units > b.held)
  return (
    <div className="layout">
      {menu && <button className="shade" aria-label="Close navigation" onClick={() => toggle(false)} />}
      <aside className={menu ? 'shown' : ''}>
        <Brand />
        <div className="site">
          <SiteIcon />
          <div>
            <strong>{site.name}</strong>
            <small>
              {site.role} · {site._id}
            </small>
          </div>
        </div>
        <div className="eyebrow">Workspace</div>
        <nav>
          {tabs.map((tab) => {
            const [name, Icon] = pages[tab]
            return (
              <button key={tab} aria-current={page === tab ? 'page' : undefined} onClick={() => go(tab)}>
                <Icon />
                {name}
                {tab === 'review' && pending > 0 && <b>{pending}</b>}
              </button>
            )
          })}
        </nav>
        <button
          className="logout"
          onClick={async () => {
            try {
              await api('logout', {})
              refresh()
            } catch (err) {
              notify(err.message)
            }
          }}
        >
          <LogOut />
          Sign out
        </button>
      </aside>
      <div className="work">
        <header>
          <button className="icon mobile" aria-label="Open navigation" onClick={() => toggle(true)}>
            <Menu />
          </button>
          <span className="crumb">
            {site.city} <ChevronRight /> {pages[page][0]}
          </span>
          <span className="mobile siteName">
            {site.name} · {site.role}
          </span>
          {state.demo && (
            <span className="demoLabel"><FlaskConical /> Fictional demo</span>
          )}
          <span className={status === 'Live' ? 'status live' : 'status'} role="status">
            <i />
            {status}
          </span>
        </header>
        <main className="content">
          {(disconnected || failed) && (
            <div className="warning" role="alert">
              {failed
                ? 'Refresh failed. Showing the last known inventory. Retrying automatically.'
                : 'Live updates paused. Inventory may be out of date.'}
              <button className="link" onClick={refresh}>
                Refresh
              </button>
            </div>
          )}
          {message && (
            <div role="status" className="toast">
              {message}
              <button className="icon" onClick={() => notify('')} aria-label="Dismiss">
                <X />
              </button>
            </div>
          )}
          {!factory && page !== 'inventory' && needsAttention && (
            <div className="warning" role="alert">
              <ShieldAlert />
              Recall needs attention
              <button className="link" onClick={() => go('inventory')}>
                Review inventory
              </button>
            </div>
          )}
          {page === 'review' && <Review {...props} />}
          {page === 'inventory' && <Inventory {...props} />}
          {page === 'partners' && <Partners {...props} refresh={refresh} />}
          {page === 'transfers' && <Shipments {...props} />}
          {page === 'receipts' && <Receipts {...props} />}
          {page === 'trace' && <Trace {...props} initial={search} />}
          {page === 'activity' && (
            <>
              <h1>Activity</h1>
              <History state={state} />
            </>
          )}
        </main>
      </div>
      {form && (
        <ActionForm
          form={form}
          state={state}
          status={status}
          refresh={refresh}
          cancel={() => open(null)}
          done={(msg) => {
            open(null)
            notify(msg)
            refresh()
          }}
        />
      )}
    </div>
  )
}
function App() {
  const [revision, refresh] = useState(0)
  const increment = useCallback(() => refresh((n) => n + 1), [])
  const resource = useResource('state', revision, true)
  if (resource.error?.status === 401) return <Login refresh={increment} />
  if (!resource.data)
    return (
      <div className="loading">
        <Brand />
        <Pending resource={resource} />
      </div>
    )
  return (
    <Workspace
      key={resource.data.viewId}
      state={resource.data}
      failed={!!resource.error}
      syncing={resource.syncing}
      refresh={increment}
      revision={revision}
    />
  )
}
createRoot(document.getElementById('root')).render(<App />)
