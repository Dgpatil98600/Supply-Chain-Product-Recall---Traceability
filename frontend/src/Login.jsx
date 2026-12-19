import { useState } from 'react'
import { ArrowRight, Building2, ChevronDown, Eye, EyeOff, LockKeyhole, FlaskConical } from 'lucide-react'
import { Brand, Pending } from './ui'
import { api, useResource } from './api'
import Network from './Network'

export default function Login({ refresh }) {
  const sites = useResource('demo')
  const [account, setAccount] = useState('FAC')
  const [password, setPassword] = useState(null)
  const [visible, toggle] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const demo = !!sites.data?.length
  const pass = password ?? (demo ? 'drill-' + account : '')
  async function submit(e) {
    e.preventDefault()
    wait(true)
    fail('')
    try {
      await api('login', { account, password: pass })
      refresh()
    } catch (err) {
      fail(err.message)
    } finally {
      wait(false)
    }
  }
  return (
    <main className="login">
      <section className="poster">
        <Brand />
        <div className="tagline">
          Trace every batch.
          <br />
          <span>Contain every recall.</span>
        </div>
        <Network />
      </section>
      <section className="entry">
        <div className="loginBody">
          <h1>Welcome back</h1>
          <p>Sign in to your RecallChain workspace.</p>
          {!sites.data ? (
            <Pending resource={sites} />
          ) : (
            <form onSubmit={submit}>
              <label>
                {demo ? 'Demo account' : 'Account'}
                <div className="control">
                  <Building2 />
                  {demo ? (
                    <>
                      <select
                        value={account}
                        onChange={(e) => {
                          setAccount(e.target.value)
                          setPassword(null)
                        }}
                      >
                        {sites.data.map((s) => (
                          <option key={s._id} value={s._id}>
                            {s.name} · {s.role[0].toUpperCase() + s.role.slice(1)}
                          </option>
                        ))}
                      </select>
                      <ChevronDown />
                    </>
                  ) : (
                    <input value={account} onChange={(e) => setAccount(e.target.value)} required />
                  )}
                </div>
              </label>
              <label>
                Password
                <div className="control">
                  <LockKeyhole />
                  <input
                    required
                    type={visible ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={pass}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    className="icon"
                    type="button"
                    aria-label={visible ? 'Hide password' : 'Show password'}
                    onClick={() => toggle(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </label>
              {error && (
                <div className="error" role="alert">
                  {error}
                </div>
              )}
              <button className="primary sign" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
                <ArrowRight />
              </button>
            </form>
          )}
          {demo && (
            <div className="demo">
              <FlaskConical />
              <div>
                <strong>Fictional demo</strong>
                <p>Select a site to explore its role. The demo password fills in automatically.</p>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
