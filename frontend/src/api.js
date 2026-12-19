import { useEffect, useState } from 'react'

export async function api(path, body, key) {
  const res = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(key && { 'Idempotency-Key': key }) },
          body: JSON.stringify(body),
        }
      : {},
  )
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) {
    const error = new Error(data?.error || 'Cannot reach the server. Please retry.')
    error.status = res.status
    throw error
  }
  return data
}

export function useResource(path, revision = 0, keepLast = false) {
  const [state, set] = useState({})
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!path) return
    let current = true
    api(path)
      .then((data) => {
        if (current) set({ path, data, revision })
      })
      .catch((error) => {
        if (!current) return
        const transient = !error.status || error.status >= 500
        set((last) =>
          keepLast && transient && last.path === path ? { ...last, error } : { path, error },
        )
      })
    return () => {
      current = false
    }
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
