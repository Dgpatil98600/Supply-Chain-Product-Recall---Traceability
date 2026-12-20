import { useRef, useState } from 'react'
import { AlertTriangle, ArrowUpRight, Plus, ScanLine, ShieldAlert, Truck } from 'lucide-react'
import { api } from './api'
import { Badge, Modal, Panel, Table, date, find, num, siteName } from './ui'

const titles = {
  lot: 'Register lot',
  notice: 'Report concern',
  receiveLot: 'Receive ingredient',
  produce: 'Create batch',
  dispatch: 'Dispatch stock',
  receive: 'Receive shipment',
  sale: 'Record sale',
  confirm: 'Confirm recall',
  acknowledge: 'Acknowledge recall',
  hold: 'Record hold',
}
function LotList({ state, open, go }) {
  const supplier = state.site.role === 'supplier'
  return (
    <Panel title="Ingredient lots">
      <Table
        headers={['Lot', 'Ingredient', 'Remaining', 'Status', 'Action']}
        empty={
          supplier
            ? 'Register a lot to send ingredients to the factory.'
            : 'Waiting for suppliers to register lots.'
        }
        rows={state.lots.map((l) => {
          const notice = state.notices.find((n) => n.lotId === l._id)
          return [
            <button key="trace" className="link" onClick={() => go('trace', l._id)}>
              {l._id}
            </button>,
            l.ingredient,
            num(l.remaining) + ' / ' + num(l.grams) + ' g',
            l.recallId ? (
              <Badge tone="red">Recalled</Badge>
            ) : !l.receivedAt ? (
              <Badge tone="amber">Awaiting receipt</Badge>
            ) : (
              <Badge tone="green">Received</Badge>
            ),
            supplier ? (
              notice ? (
                notice._id
              ) : (
                <button className="link" onClick={() => open({ type: 'notice', lotId: l._id })}>
                  Report concern
                </button>
              )
            ) : !l.receivedAt && !l.recallId ? (
              <button className="secondary" onClick={() => open({ type: 'receiveLot', id: l._id })}>
                Receive
              </button>
            ) : (
              '—'
            ),
          ]
        })}
      />
    </Panel>
  )
}
function Tasks({ state, open }) {
  return state.recalls.map((r) => {
    const acknowledged = state.actions.some((a) => a.recallId === r._id && a.type === 'acknowledge')
    const stock = state.batches.filter((b) => b.recallId === r._id && b.units)
    const outstanding = stock.reduce((n, b) => n + b.units - b.held, 0)
    return (
      <Panel key={r._id} className="task">
        <div className="noticeTop">
          <span className="alertIcon">
            <ShieldAlert />
          </span>
          <div>
            <h2>Active recall · {r._id}</h2>
            <p>
              {r.lotId} · {r.batchIds.join(', ')} · {num(outstanding)} bars to isolate
            </p>
          </div>
          {acknowledged ? (
            <Badge tone="green">Acknowledged</Badge>
          ) : (
            <button className="secondary" onClick={() => open({ type: 'acknowledge', id: r._id })}>
              Acknowledge
            </button>
          )}
        </div>
        {stock.map((b) => (
          <div className="batchRow" key={b._id}>
            <strong>{b._id}</strong>
            <span>
              {b.held} / {b.units} held
            </span>
            {b.held === b.units ? (
              <Badge tone="green">Isolated</Badge>
            ) : (
              <button
                className="secondary"
                onClick={() => open({ type: 'hold', id: r._id, batchId: b._id })}
              >
                Record hold
              </button>
            )}
          </div>
        ))}
      </Panel>
    )
  })
}
export function Inventory({ state, go, open }) {
  const supplier = state.site.role === 'supplier'
  const factory = state.site.role === 'manufacturer'
  const retail = state.site.role === 'retailer'
  const canMake = state.lots.some((l) => l.receivedAt && !l.recallId && l.remaining)
  const destination = factory ? 'warehouse' : 'retailer'
  const canDispatch = state.sites.some((s) => s.role === destination)
  const incoming = state.shipments.filter((t) => t.toId === state.site._id && !t.receivedAt)
  return (
    <>
      <div className="title">
        <h1>Inventory</h1>
        {supplier && (
          <button className="primary" onClick={() => open({ type: 'lot' })}>
            <Plus />
            Register lot
          </button>
        )}
        {factory && (
          <button className="primary" disabled={!canMake} onClick={() => open({ type: 'produce' })}>
            <Plus />
            Create batch
          </button>
        )}
      </div>
      <Tasks state={state} open={open} />
      {!state.demo && factory && !state.sites.some((s) => s.role === 'supplier') && (
        <div className="warning">
          Invite a supplier to register your first ingredient lot.
          <button className="link" onClick={() => go('partners')}>Manage partners</button>
        </div>
      )}
      {!supplier && !retail && !canDispatch && state.batches.some((b) => b.available) && (
        <div className="warning">
          {factory ? 'Invite a warehouse before dispatching.' : 'Ask the manufacturer to invite a retailer before dispatching.'}
          {factory && <button className="link" onClick={() => go('partners')}>Manage partners</button>}
        </div>
      )}
      {!!incoming.length && (
        <button className="incoming" onClick={() => go('transfers')}>
          <Truck />
          {incoming.length} incoming · {incoming.filter((t) => t.intercept).length} to intercept{' '}
          <ArrowUpRight />
        </button>
      )}
      {(supplier || factory) && <LotList state={state} open={open} go={go} />}
      {factory && !canMake && <small>Receive more ingredients to create a batch.</small>}
      {!supplier && (
        <Panel className="stock" title="Finished stock" extra={<small>Bars at {state.site.name}</small>}>
          <Table
            headers={['Batch', 'Product', 'On hand', 'Available', 'Status', 'Action']}
            empty="No finished batches at this site yet."
            rows={state.batches.map((b) => [
              <button key="trace" className="link" onClick={() => go('trace', b._id)}>
                {b._id}
              </button>,
              <div key="sku">
                {b.product}
                <small>{b.sku}</small>
              </div>,
              num(b.units),
              <strong key="units">{num(b.available)}</strong>,
              b.recallId ? (
                <Badge tone="red">Recall block</Badge>
              ) : b.units ? (
                <Badge tone="green">Available</Badge>
              ) : (
                <Badge>No stock</Badge>
              ),
              <button
                key="action"
                className="secondary"
                disabled={!b.available || (!retail && !canDispatch)}
                onClick={() => open({ type: retail ? 'sale' : 'dispatch', batchId: b._id })}
              >
                {b.recallId ? 'Blocked' : retail ? 'Record sale' : 'Dispatch'}
              </button>,
            ])}
          />
          {state.batches.some((b) => b.recallId) && (
            <p className="foot">
              Recall blocks prevent sales and dispatches. Held units remain on hand.
            </p>
          )}
        </Panel>
      )}
    </>
  )
}
export function Shipments({ state, open }) {
  const { site, sites, shipments } = state
  return (
    <>
      <h1>Transfers</h1>
      {shipments.some((t) => t.intercept) && (
        <div className="warning">
          <AlertTriangle />
          Intercept flagged transfers. Normal receipt is blocked.
        </div>
      )}
      <Panel title="Shipment ledger">
        <Table
          headers={['Shipment', 'Batch', 'From', 'To', 'Bars', 'Status', 'Action']}
          empty="No transfers yet. Dispatch available batches from Inventory."
          rows={shipments.map((t) => [
            t._id,
            t.batchId,
            siteName(sites, t.actor),
            siteName(sites, t.toId),
            num(t.units),
            t.intercept ? (
              <Badge tone="red">Intercept</Badge>
            ) : t.receivedAt ? (
              <Badge tone="green">Received</Badge>
            ) : (
              <Badge tone="amber">In transit</Badge>
            ),
            site._id === t.toId && !t.receivedAt ? (
              <button
                className="secondary"
                disabled={!!t.intercept}
                onClick={() => open({ type: 'receive', id: t._id })}
              >
                Receive
              </button>
            ) : (
              '—'
            ),
          ])}
        />
      </Panel>
    </>
  )
}
export function Receipts({ state, go }) {
  const [term, setTerm] = useState('')
  return (
    <>
      <h1>Receipts</h1>
      <input
        aria-label="Search receipts"
        placeholder="Search receipt, batch or customer reference"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />
      <Panel title="Local sales">
        <Table
          headers={['Receipt', 'Batch', 'Bars', 'Reference', 'Sold · IST', 'Action']}
          empty="No matching receipts"
          rows={state.sales
            .filter((s) =>
              [s._id, s.batchId, s.customerRef].join(' ').includes(term.trim().toUpperCase()),
            )
            .map((s) => [
              s._id,
              s.batchId,
              s.units,
              s.customerRef || 'Anonymous',
              date(s.at),
              <button key="trace" className="link" onClick={() => go('trace', s._id)}>
                <ScanLine />
                Trace
              </button>,
            ])}
        />
      </Panel>
    </>
  )
}
function Field({ name, label, max, numeric, ...props }) {
  return (
    <label>
      {label}
      <input
        name={name}
        required
        type={numeric ? 'number' : 'text'}
        min={numeric ? 1 : undefined}
        max={numeric ? (max ?? 100000000) : undefined}
        maxLength={100}
        {...props}
      />
    </label>
  )
}
const availableGrams = (lot) => (lot?.receivedAt && !lot.recallId ? lot.remaining : 0)

function useRecipeDraft(lots) {
  // Keep the rows the operator started with, even if a live update consumes a lot.
  const [draft, setDraft] = useState(() =>
    lots.filter(availableGrams).map(({ _id, ingredient }) => ({ lotId: _id, ingredient, grams: '' })),
  )
  function change(lotId, grams) {
    setDraft((rows) => rows.map((row) => (row.lotId === lotId ? { ...row, grams } : row)))
  }
  const stock = new Map(lots.map((lot) => [lot._id, availableGrams(lot)]))
  const rows = draft.map((row) => ({ ...row, remaining: stock.get(row.lotId) ?? 0 }))
  const selected = rows.filter((row) => row.grams !== '')
  const inputs = selected.map(({ lotId, grams }) => ({ lotId, grams: Number(grams) }))
  let reason = ''
  for (const { lotId, grams, remaining } of selected) {
    if (!remaining) reason = lotId + ' is unavailable. Clear its quantity to continue.'
    else if (!Number.isSafeInteger(Number(grams)) || grams < 1 || grams > remaining)
      reason = 'Enter a whole number from 1 to ' + num(remaining) + ' g for ' + lotId + '.'
    if (reason) break
  }
  return { rows, inputs, reason, change }
}

function Recipe({ rows, change }) {
  return (
    <>
      <Field name="id" label="Batch code" />
      <Field name="sku" label="SKU" />
      <Field name="product" label="Product name" />
      <Field name="units" label="Bars produced" numeric />
      <fieldset>
        <legend>Ingredient inputs · grams</legend>
        <small>Enter grams for each lot used. Leave others blank.</small>
        {rows.map(({ lotId, ingredient, grams, remaining }) => (
          <Field
            key={lotId}
            numeric
            required={false}
            max={remaining}
            value={grams}
            disabled={!remaining && !grams}
            onChange={(e) => change(lotId, e.target.value)}
            label={lotId + ' · ' + ingredient + ' (' + num(remaining) + ' g available)'}
          />
        ))}
      </fieldset>
    </>
  )
}
function disabledReason(state, form, batch, status) {
  const { type, id } = form
  if (status === 'Offline') return 'Offline. Reconnect to verify stock before saving.'
  if (status === 'Reconnecting') return 'Reconnecting. Wait for updated stock before saving.'
  if (status === 'Stale') return 'Waiting for a successful inventory refresh before saving.'
  if (type === 'receive') {
    const transfer = find(state.shipments, id)
    if (transfer.intercept) return 'Intercept this shipment. Receipt blocked by recall ' + transfer.intercept + '.'
    if (transfer.receivedAt) return 'This shipment has already been received.'
  }
  if (type === 'receiveLot') {
    const lot = find(state.lots, id)
    if (lot.recallId || lot.receivedAt) return 'This lot is recalled or already received.'
  }
  if (type === 'confirm' && find(state.notices, id)?.confirmedAt) return 'Recall already confirmed.'
  if (type === 'acknowledge' && state.actions.some((a) =>
    a.type === 'acknowledge' && a.recallId === id && a.actor === state.site._id
  )) return 'Your site has already acknowledged this recall.'
  if (type === 'hold' && batch.held >= batch.units) return 'All bars are already isolated.'
  if (type === 'sale' || type === 'dispatch') {
    if (batch.recallId) return 'Batch blocked by recall ' + batch.recallId + '.'
    if (!batch.available) return 'No eligible bars remain for this action.'
  }
  return ''
}

export function ActionForm({ state, form, status, refresh, cancel, done }) {
  const { type, id, batchId, lotId } = form
  const batch = find(state.batches, batchId)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const attempt = useRef({})
  const partner = state.site.role === 'manufacturer' ? 'warehouse' : 'retailer'
  const limit = type === 'hold' ? batch.units - batch.held : batch?.available
  const recipe = useRecipeDraft(type === 'produce' ? state.lots : [])
  const reason = disabledReason(state, form, batch, status) || recipe.reason
  const disabled = busy || !!reason || status === 'Syncing' || status === 'Connecting'
  async function submit(e) {
    e.preventDefault()
    if (disabled) return
    const body = Object.fromEntries(new FormData(e.target))
    if (id) body.id = id
    if (batchId) body.batchId = batchId
    if (type === 'notice') body.lotId = lotId
    if (body.units) body.units = Number(body.units)
    if (body.grams) body.grams = Number(body.grams)
    if (!body.customerRef) delete body.customerRef
    if (type === 'produce') {
      body.inputs = recipe.inputs
      if (!body.inputs.length) return fail('Choose at least one ingredient quantity.')
    }
    const payload = JSON.stringify(body)
    if (attempt.current.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() }
    wait(true)
    fail('')
    try {
      const result = await api('actions/' + type, body, attempt.current.key)
      done(
        type === 'sale'
          ? 'Sale recorded · ' + result.id
          : type === 'hold'
            ? 'Physical hold recorded'
            : type === 'confirm'
              ? 'Recall confirmed · ' + id
              : 'Recorded · ' + result.id,
      )
    } catch (err) {
      fail(err.message)
      wait(false)
      if ([401, 409].includes(err.status)) refresh()
    }
  }
  return (
    <Modal title={titles[type]} cancel={cancel} busy={busy}>
      <form onSubmit={submit}>
        {type === 'lot' && (
          <>
            <Field name="id" label="Lot code" />
            <Field name="ingredient" label="Ingredient" />
            <Field name="grams" label="Quantity in grams" numeric />
          </>
        )}
        {type === 'produce' && <Recipe rows={recipe.rows} change={recipe.change} />}
        {type === 'notice' && (
          <label>
            Reason for reporting {lotId}
            <textarea required name="reason" maxLength={400} />
          </label>
        )}
        {type === 'confirm' && (
          <p>
            Confirm {id} for {lotId}? The preview covers {num(form.total)} bars. The server will
            recalculate, block affected stock and notify sites immediately. This cannot be undone.
          </p>
        )}
        {type === 'acknowledge' && (
          <p>Confirm you received {id}. Record physical isolation separately.</p>
        )}
        {type === 'receive' && (
          <p>
            Confirm delivery of {find(state.shipments, id).units} bars in {id} at {state.site.name}.
          </p>
        )}
        {type === 'receiveLot' && (
          <p>
            Confirm receipt of {num(find(state.lots, id).grams)} g from {id} at the factory.
          </p>
        )}
        {type === 'dispatch' && (
          <label>
            Destination
            <select name="toId" required defaultValue="">
              <option value="">Select {partner}</option>
              {state.sites
                .filter((s) => s.role === partner)
                .map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} · {s.city}
                  </option>
                ))}
            </select>
          </label>
        )}
        {batch && (
          <Field
            name="units"
            label={batchId + ' · ' + limit + (type === 'hold' ? ' outstanding' : ' available')}
            numeric
            max={limit}
            defaultValue={type === 'hold' ? limit : 1}
          />
        )}
        {type === 'hold' && <small>Confirm only bars already isolated at your site.</small>}
        {type === 'sale' && (
          <Field
            name="customerRef"
            label="Anonymous reference (optional)"
            required={false}
            placeholder="Code only, no personal details"
          />
        )}
        {(reason || error) && (
          <div role="alert" className="error">
            {reason || error}
            {status === 'Stale' && (
              <button type="button" className="link" onClick={refresh} disabled={busy}>
                Retry refresh
              </button>
            )}
          </div>
        )}
        <div className="buttons">
          <button className="secondary" type="button" onClick={cancel} disabled={busy}>
            Cancel
          </button>
          <button className={type === 'confirm' ? 'danger' : 'primary'} disabled={disabled}>
            {busy ? 'Saving…' : titles[type]}
          </button>
        </div>
      </form>
    </Modal>
  )
}
