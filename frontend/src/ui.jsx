import { useEffect, useRef } from 'react'
import { AlertCircle, X, RefreshCw } from 'lucide-react'
export const num = (n) => n.toLocaleString('en-IN')
export const date = (value) =>
  new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })
export const find = (list, id) => list.find((i) => i._id === id)
export const siteName = (sites, id) => find(sites, id)?.name || id
export const held = (actions, site, batch) =>
  actions.filter((a) => a.actor === site && a.batchId === batch).reduce((n, a) => n + a.units, 0)
export function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" alt="" width="36" height="36" />
      RecallChain
    </div>
  )
}
export function Badge({ children, tone = '' }) {
  return <span className={'badge ' + tone}>{children}</span>
}
export function Pending({ resource }) {
  return resource.error ? (
    <div role="alert" className="error">
      <AlertCircle />
      {resource.error.message}
      <button className="link" onClick={resource.retry}>
        <RefreshCw />
        Retry
      </button>
    </div>
  ) : (
    <p role="status">Loading…</p>
  )
}
export function Panel({ title, children, extra, className = '' }) {
  return (
    <section className={'panel ' + className}>
      {title && (
        <div className="sectionTitle">
          <h2>{title}</h2>
          {extra}
        </div>
      )}
      {children}
    </section>
  )
}
export function Table({ headers, rows, empty = 'No records yet.' }) {
  return rows.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j} data-label={headers[j]}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="empty">{empty}</p>
  )
}
export function Modal({ title, cancel, children, busy }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modalTitle"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) cancel()
      }}
    >
      <div className="sectionTitle">
        <h2 id="modalTitle">{title}</h2>
        <button className="icon" disabled={busy} aria-label="Close" onClick={cancel}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
