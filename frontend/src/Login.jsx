import { useState } from 'react'
import {
  ArrowRight, Building2, ChevronDown, Eye, EyeOff, FlaskConical,
  KeyRound, LockKeyhole, Mail, MapPin, Users,
} from 'lucide-react'
import { Brand, Pending } from './ui'
import { api, useResource } from './api'
import Network from './Network'

const screens = {
  login: ['Welcome back', 'Sign in to your RecallChain workspace.', 'Sign in'],
  create: ['Create your network', 'Register your manufacturing site and invite partners.', 'Create account'],
  join: ['Join a network', 'Use the email and code from your manufacturer.', 'Join network'],
  demo: ['Explore the demo', 'Choose a fictional site to rehearse a recall.', 'Sign in'],
}

function AccessForm({ mode, sites, refresh, switchMode }) {
  const [visible, toggle] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [title, description, action] = screens[mode]
  const demo = mode === 'demo'
  const signup = mode === 'create' || mode === 'join'
  async function submit(event) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    wait(true)
    fail('')
    try {
      await api(demo ? 'demo-login' : signup ? 'register' : 'login', body)
      refresh()
    } catch (err) {
      fail(err.status ? err.message : 'Connection lost. Check your connection and try again.')
      wait(false)
    }
  }
  return (
    <div className={'loginBody' + (signup ? ' signup' : '')}>
      <h1>{title}</h1>
      <p>{description}</p>
      <form onSubmit={submit}>
        {demo ? (
          <label>
            Demo account
            <div className="control">
              <Building2 />
              <select name="account" defaultValue={sites.find((s) => s.role === 'manufacturer')?._id}>
                {sites.map((site) => (
                  <option key={site._id} value={site._id}>{site.name} · {site.role}</option>
                ))}
              </select>
              <ChevronDown />
            </div>
          </label>
        ) : (
          <>
            {signup && (
              <>
                <label>
                  Site name
                  <div className="control">
                    <Building2 />
                    <input name="name" required minLength={2} maxLength={72} autoComplete="organization" />
                  </div>
                </label>
                <label>
                  City
                  <div className="control">
                    <MapPin />
                    <input name="city" required minLength={2} maxLength={60} autoComplete="address-level2" />
                  </div>
                </label>
              </>
            )}
            <label>
              Work email
              <div className="control">
                <Mail />
                <input name={signup ? 'email' : 'account'} required type="email"
                  maxLength={254} autoComplete="username" placeholder="you@company.com" />
              </div>
            </label>
            {mode === 'join' && (
              <label>
                Invitation code
                <div className="control">
                  <KeyRound />
                  <input name="invite" required autoComplete="off" placeholder="Paste your one-time code"
                    spellCheck={false} />
                </div>
              </label>
            )}
            <div>
              <label htmlFor="password">Password</label>
              <div className="control passwordControl">
                <LockKeyhole />
                <input id="password" name="password" required type={visible ? 'text' : 'password'}
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  minLength={signup ? 12 : 1} maxLength={128}
                  placeholder={signup ? 'At least 12 characters' : 'Enter your password'} />
                <button className="icon" type="button" aria-label={visible ? 'Hide password' : 'Show password'}
                  onClick={() => toggle(!visible)}>
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </div>
          </>
        )}
        {error && <div className="error" role="alert">{error}</div>}
        <button className="primary sign" disabled={busy}>
          {busy ? 'Please wait…' : action}
          <ArrowRight />
        </button>
      </form>
      <div className="accessLinks">
        {mode === 'login' ? (
          <>
            <span>New manufacturer? <button className="link" disabled={busy}
              onClick={() => switchMode('create')}>Create account</button></span>
            <button className="secondary" disabled={busy} onClick={() => switchMode('join')}>
              <Users /> Join a network
            </button>
            {!!sites.length && (
              <button className="link" disabled={busy} onClick={() => switchMode('demo')}>
                <FlaskConical /> Try fictional demo
              </button>
            )}
          </>
        ) : (
          <button className="link" disabled={busy} onClick={() => switchMode('login')}>Back to sign in</button>
        )}
      </div>
    </div>
  )
}

export default function Login({ refresh }) {
  const sites = useResource('demo')
  const [mode, switchMode] = useState('login')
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
        {sites.data ? (
          <AccessForm key={mode} mode={mode} sites={sites.data} refresh={refresh} switchMode={switchMode} />
        ) : <Pending resource={sites} />}
      </section>
    </main>
  )
}
