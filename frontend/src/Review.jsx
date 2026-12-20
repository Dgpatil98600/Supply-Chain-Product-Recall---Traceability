import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Download,
  Factory,
  ReceiptText,
  ShieldAlert,
  Truck,
} from 'lucide-react'
import { downloadReport, useResource } from './api'
import { Badge, Panel, Pending, Table, held, num, date, siteName } from './ui'

function ReportButton({ id }) {
  const controller = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => controller.current?.abort(), [])
  async function download() {
    if (controller.current) return
    controller.current = new AbortController()
    const { signal } = controller.current
    setBusy(true)
    setError('')
    try {
      await downloadReport(id, signal)
    } catch (err) {
      if (!signal.aborted) {
        setError(err instanceof TypeError ? 'Download failed. Check your connection and retry.' : err.message)
      }
    } finally {
      controller.current = null
      if (!signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="reportControl">
      <button className="secondary exportReport" onClick={download} disabled={busy} aria-busy={busy}>
        <Download aria-hidden="true" />
        {busy ? 'Exporting…' : 'Export CSV'}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  )
}

export default function Review({ state, revision, go, open }) {
  const { sites, notices } = state
  const [selected, select] = useState(() => notices.find((n) => !n.confirmedAt)?._id || notices[0]?._id)
  const current = selected || notices[0]?._id
  const resource = useResource(current && 'reviews/' + current, revision)
  if (!current)
    return (
      <>
        <h1>Recall center</h1>
        <Panel title="Supplier notices">
          <p className="empty">No notices yet. New supplier reports will appear here.</p>
        </Panel>
      </>
    )
  if (!resource.data) return <Pending resource={resource} />
  const { notice, lot, snapshot: x, sameSku, overlap, actions } = resource.data
  const active = !!notice.confirmedAt
  const isolated = actions.reduce((sum, a) => sum + (a.type === 'hold' ? a.units : 0), 0)
  const metrics = [
    [
      Boxes,
      'Affected bars',
      x.total,
      x.batches.length + (x.batches.length === 1 ? ' finished batch' : ' finished batches'),
    ],
    [Factory, 'On site', x.onHand, active ? 'Blocked from sale' : 'To block on recall'],
    [
      Truck,
      'In transit',
      x.inTransit,
      x.transit.length + (x.transit.length === 1 ? ' shipment' : ' shipments'),
    ],
    [ReceiptText, 'Sold', x.sold, num(x.anonymous) + ' anonymous bars'],
  ]
  return (
    <>
      <div className="title reviewTitle">
        <h1>Recall center</h1>
        {notices.length > 1 && (
          <select aria-label="Supplier notice" value={current} onChange={(e) => select(e.target.value)}>
            {notices.map((n) => (
              <option key={n._id} value={n._id}>
                {n._id} · {n.lotId} · {n.confirmedAt ? 'Active' : 'Pending'}
              </option>
            ))}
          </select>
        )}
        <ReportButton key={current} id={current} />
      </div>
      <Panel className="notice">
        <div className="noticeTop">
          <span className="alertIcon">
            <AlertTriangle />
          </span>
          <div>
            <div className="inline">
              <h2>{notice._id}</h2>
              <Badge tone={active ? 'red' : 'amber'}>
                {active ? 'Active recall' : 'Pending review'}
              </Badge>
            </div>
            <p>
              {siteName(sites, notice.actor)} · {lot.ingredient} · <strong>{lot._id}</strong>
            </p>
          </div>
          {!active && !overlap && (
            <button
              className="danger"
              onClick={() => open({ type: 'confirm', id: current, lotId: lot._id, total: x.total })}
            >
              <ShieldAlert />
              Confirm recall
            </button>
          )}
          {overlap && (
            <button className="link" onClick={() => select(overlap)}>
              Already covered by {overlap}
            </button>
          )}
        </div>
        <p className="reason">{notice.reason}</p>
      </Panel>
      {active && (
        <Panel
          title="Physical isolation"
          extra={
            <Badge tone={isolated === x.onHand ? 'green' : 'amber'}>
              {num(x.onHand - isolated)} still to hold
            </Badge>
          }
        >
          <div className="progress">
            <strong>
              {num(isolated)} held of {num(x.onHand)} on site
            </strong>
            <progress value={isolated} max={x.onHand || 1} />
            {x.breakdown.some((s) => s.id === state.site._id && s.onHand > 0) && (
              <button className="link" onClick={() => go('inventory')}>
                Manage factory holds
              </button>
            )}
          </div>
        </Panel>
      )}
      <div className="sectionTitle subtitle">
        <h2>{active ? 'Confirmation snapshot' : 'Impact preview'}</h2>
        <small>{active ? date(notice.confirmedAt) + ' IST' : 'Preview only · stock unchanged'}</small>
      </div>
      <div className="metrics">
        {metrics.map(([Icon, label, value, hint]) => (
          <div key={label}>
            <span>
              <Icon />
              {label}
            </span>
            <strong>{num(value)}</strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>
      <div className="reviewGrid">
        <Panel title="Location breakdown">
          <Table
            headers={['Site', 'On site', 'Transit', 'Sold', ...(active ? ['Held'] : [])]}
            rows={x.breakdown.map((s) => [
              <div key={s.id}>
                <strong>{siteName(sites, s.id)}</strong>
                <small>
                  {s.id}{' '}
                  {active &&
                    actions.some((a) => a.type === 'acknowledge' && a.actor === s.id) &&
                    '· Acknowledged'}
                </small>
              </div>,
              num(s.onHand),
              num(s.incoming),
              num(s.sold),
              ...(active ? [num(s.items.reduce((n, i) => n + held(actions, s.id, i.batchId), 0))] : []),
            ])}
          />
          <p className="foot">Transit is counted at destination, outside on-site stock.</p>
        </Panel>
        <div className="stack">
          <Panel
            title="Batch scope"
            extra={
              <button className="link" onClick={() => go('trace', lot._id)}>
                Trace lot →
              </button>
            }
          >
            {x.batches.map((b) => (
              <div key={b.id} className="batchRow">
                <div>
                  <strong>{b.id}</strong> · {b.sku}
                  <small>
                    Used {num(b.reasons[0].grams)} g of {lot._id}
                  </small>
                </div>
                <b>{num(b.units)} bars</b>
              </div>
            ))}
            {!x.batches.length && (
              <p className="empty">
                No finished batches used this lot. Confirmation blocks the ingredient.
              </p>
            )}
            {sameSku.map((b) => (
              <div className="safe" key={b._id}>
                <CheckCircle2 />
                <div>
                  <strong>
                    {b._id} {b.recallId ? 'outside scope' : 'remains available'}
                  </strong>
                  <p>
                    Same {b.sku} SKU, made with {b.inputs.map((i) => i.lotId).join(' and ')}. No{' '}
                    <span style={{ whiteSpace: 'nowrap' }}>{lot._id}.</span>
                  </p>
                </div>
              </div>
            ))}
          </Panel>
          <Panel title="Sales exposure">
            <p className="copy">
              {num(x.linked)} bars linked to {num(x.customers)} distinct references. {num(x.anonymous)}{' '}
              bars sold anonymously.
            </p>
          </Panel>
          {x.transit.length > 0 && (
            <Panel title={active ? 'Intercept shipments' : 'In transit'}>
              {x.transit.map((t) => (
                <div className="batchRow" key={t._id}>
                  <div>
                    <strong>{t._id}</strong> · {t.batchId}
                    <small>
                      {t.actor} → {t.toId}
                    </small>
                  </div>
                  {num(t.units)} bars
                </div>
              ))}
            </Panel>
          )}
        </div>
      </div>
      {active && (
        <Panel title="Live hold progress">
          <Table
            headers={['Site', 'Batch', 'Blocked', 'Held', 'Outstanding']}
            rows={x.breakdown.flatMap((s) =>
              s.items
                .filter((i) => i.units)
                .map((i) => {
                  const done = held(actions, s.id, i.batchId)
                  return [siteName(sites, s.id), i.batchId, i.units, done, i.units - done]
                }),
            )}
          />
        </Panel>
      )}
    </>
  )
}
