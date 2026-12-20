import { useEffect, useState } from 'react'

export async function downloadReport(id, signal) {
  const res = await fetch('/api/reviews/' + encodeURIComponent(id) + '/report.csv', { signal })
  if (!res.ok || !res.headers.get('content-type')?.startsWith('text/csv')) {
    const details = await res.json().catch(() => null)
    throw new Error(details?.error || 'The report is unavailable. Try again.')
  }
  const disposition = res.headers.get('content-disposition') || ''
  const filename = disposition.match(/;\s*filename="?([\w-]+\.csv)"?(?:;|$)/i)?.[1] || 'RecallChain-' + id + '.csv'
  const report = await res.blob()
  if (!report.size) throw new Error('The report was empty. Try again.')
  const link = document.createElement('a')
  const url = URL.createObjectURL(report)
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function api(path, body, key, signal) {
  const res = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(key && { 'Idempotency-Key': key }) },
          body: JSON.stringify(body),
        }
      : { signal },
  )
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) {
    const error = new Error(data?.error || 'Cannot reach the server. Please retry.')
    error.status = res.ok ? 502 : res.status
    throw error
  }
  return data
}

export function useResource(path, revision = 0, keepLast = false) {
  const [state, set] = useState({})
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!path) return
    const request = new AbortController()
    api(path, undefined, undefined, AbortSignal.any([request.signal, AbortSignal.timeout(12000)]))
      .then((data) => {
        if (!request.signal.aborted) set({ path, data, revision })
      })
      .catch((error) => {
        if (request.signal.aborted) return
        const transient = !error.status || error.status >= 500
        set((last) =>
          keepLast && transient && last.path === path ? { ...last, error } : { path, error },
        )
      })
    return () => request.abort()
  }, [path, revision, attempt, keepLast])
  return {
    ...(path && state.path === path && state),
    syncing: state.revision !== revision,
    retry: () => {
      set({})
      retry((x) => x + 1)
    },
  }
}
