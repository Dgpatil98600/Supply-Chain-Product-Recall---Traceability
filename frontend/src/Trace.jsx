import { useState } from 'react'
import { ArrowRight, Search, Sprout, Factory, Truck, ReceiptText } from 'lucide-react'
import { Panel, Pending, Table, siteName, num } from './ui'
import { useResource } from './api'

function Diagram({ data, batch, sites }) {
  const [selected, select] = useState(batch?._id || data.code)
  const sources = data.lots
    .filter((l) => !batch || batch.inputs.some((i) => i.lotId === l._id))
    .map((l) => ({
      icon: Sprout,
      id: l._id,
      title: l.ingredient,
      name: siteName(sites, l.actor),
      quantity: batch ? num(batch.inputs.find((i) => i.lotId === l._id).grams) + ' g' : 'Unused',
      status: l.recallId
        ? 'Recalled'
        : l.notice
          ? 'Notice ' + l.notice
          : l.receivedAt
            ? 'Received'
            : 'Registered',
    }))
  const product = batch && {
    icon: Factory,
    id: batch._id,
    title: batch.product,
    name: siteName(sites, batch.actor),
    quantity: num(batch.units) + ' bars',
    status: batch.recallId ? 'Blocked' : 'Produced',
  }
  const transfers = data.shipments
    .filter((s) => s.batchId === batch?._id)
    .map((s) => ({
      icon: Truck,
      id: s._id,
      title: s.actor + ' → ' + s.toId,
      fromFactory: s.actor === batch.actor,
      name: siteName(sites, s.actor) + ' → ' + siteName(sites, s.toId),
      quantity: num(s.units) + ' bars',
      status: s.intercept ? 'Intercept' : s.receivedAt ? 'Received' : 'In transit',
    }))
  const receipts = data.sale
    ? [
        {
          icon: ReceiptText,
          id: data.sale._id,
          title: 'Receipt',
          quantity: data.sale.units + ' bars',
          name: siteName(sites, data.sale.actor),
          status: 'Sold',
        },
      ]
    : data.sales
        .filter((s) => s.batchId === batch?._id)
        .map((s) => ({
          icon: ReceiptText,
          id: s.site,
          title: 'Sales',
          quantity: num(s.units) + ' bars',
          name: siteName(sites, s.site),
          status: 'Sold',
        }))
  const stages = [
    sources,
    product ? [product] : [],
    transfers.filter((t) => t.fromFactory),
    transfers.filter((t) => !t.fromFactory),
    receipts,
  ].filter((group) => group.length)
  const nodes = stages.flat()
  const detail = nodes.find((n) => n.id === selected) || nodes[0]
  return (
    <Panel title={batch ? batch._id + ' · ' + batch.sku : data.code}>
      {data.sale && (
        <p className="copy">
          Possible shipment sources received before this sale. Batch records cannot identify the exact
          shipment or individual bar.
        </p>
      )}
      <div className="diagram">
        {stages.map((stage, i) => (
          <div className="stage" key={i}>
            {i > 0 && <ArrowRight />}
            <div>
              {stage.map(({ id, icon: Icon, title, quantity, status }) => (
                <button key={id} onClick={() => select(id)} aria-pressed={id === detail.id}>
                  <b>
                    <Icon />
                    {id}
                  </b>
                  <span>{title}</span>
                  <strong>{quantity}</strong>
                  <small>{status}</small>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="details">
        <b>{detail.id}</b> · {detail.name} · {detail.title} · {detail.quantity} · {detail.status}
      </div>
      <details>
        <summary>View trace as a table</summary>
        <Table
          headers={['Record', 'Source or route', 'Details', 'Quantity', 'Status']}
          rows={nodes.map((n) => [n.id, n.name, n.title, n.quantity, n.status])}
        />
      </details>
    </Panel>
  )
}
export default function Trace({ initial, state, revision }) {
  const [term, change] = useState(initial)
  const [code, search] = useState(initial)
  const result = useResource(code && 'trace/' + encodeURIComponent(code), revision)
  const { data } = result
  return (
    <>
      <h1>Trace explorer</h1>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (code === term.trim().toUpperCase()) result.retry()
          search(term.trim().toUpperCase())
        }}
      >
        <input
          required
          maxLength={32}
          aria-label="Trace code"
          value={term}
          onChange={(e) => change(e.target.value)}
          placeholder={
            'Enter a lot or batch code' + (state.site.role === 'retailer' ? ', or a local receipt' : '')
          }
        />
        <button className="primary">
          <Search />
          Trace
        </button>
      </form>
      {!code ? (
        <Panel>
          <p className="empty">Search a code or select a record from Inventory to follow its path.</p>
        </Panel>
      ) : !data ? (
        <Pending resource={result} />
      ) : (
        (data.batches.length ? data.batches : [null]).map((batch) => (
          <Diagram key={code + batch?._id} data={data} sites={state.sites} batch={batch} />
        ))
      )}
    </>
  )
}
