// Required once after login: full name + phone, saved through rpc('set_my_profile').
// ProtectedRoute, AdminRoute, Login and ProfileGate send any logged-in user without a
// full_name here.
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { FiArrowRight } from 'react-icons/fi'
import '../Css/Login.css'
import '../Css/CompleteProfile.css'
import { useAuth } from '../../context/authProvider'
import { supabaseClient } from '../../API/supabase'

const cleanName = s => s.trim().replace(/\s+/g, ' ')

function validate(name, phone) {
  const e = {}
  if (cleanName(name).length < 3) e.name = 'Enter your full name (at least 3 characters).'
  if (!/^[0-9]{10}$/.test(phone)) e.phone = 'Enter a 10-digit phone number.'
  return e
}

export default function CompleteProfile() {
  const navigate = useNavigate()
  const { user, authReady, profileReady, needsProfile, markProfileComplete, handleLogout } = useAuth()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  if (!authReady || (user && !profileReady)) return <p style={{ padding: 24 }}>Loading…</p>
  if (!user) return <Navigate to="/Login" replace />
  if (!needsProfile && !saving) return <Navigate to="/dashboard" replace />

  async function onSubmit(e) {
    e.preventDefault()
    const found = validate(name, phone)
    setErrors(found)
    if (Object.keys(found).length) return

    setSaving(true)
    const fullName = cleanName(name)
    const { error } = await supabaseClient.rpc('set_my_profile', { p_full_name: fullName, p_phone: phone })
    if (error) {
      setSaving(false)
      const msg = error.message || 'Could not save. Try again.'
      if (/full name/i.test(msg)) setErrors({ name: msg })
      else if (/phone/i.test(msg)) setErrors({ phone: msg })
      else setErrors({ form: msg })
      return
    }
    markProfileComplete(fullName)
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="login-page">
      <main className="login-main cp-main">
        <section className="login-panel">
          <div className="login-card">
            <h1 className="login-card__title">Complete your profile</h1>
            <p className="cp-lead">One last step before you start.</p>

            <form className="login-form" onSubmit={onSubmit} noValidate>
              <div className="field">
                <label htmlFor="cp-name" className="field__label">Full name</label>
                <input id="cp-name" type="text" autoComplete="name" autoFocus
                  className={`field__input ${errors.name ? 'field__input--error' : ''}`}
                  placeholder="e.g. Anuj Sharma" maxLength={100}
                  value={name} onChange={e => setName(e.target.value)}
                  aria-invalid={Boolean(errors.name)} aria-describedby="cp-name-note" disabled={saving} />
                <p id="cp-name-note" className="cp-note">
                  Enter your real full name. Your mentor uses it to identify you and track your progress.
                </p>
                {errors.name && <p className="field__error">{errors.name}</p>}
              </div>

              <div className="field">
                <label htmlFor="cp-phone" className="field__label">Phone</label>
                <input id="cp-phone" type="tel" inputMode="numeric" pattern="[0-9]*" autoComplete="tel-national"
                  className={`field__input ${errors.phone ? 'field__input--error' : ''}`}
                  placeholder="98XXXXXXXX" maxLength={10}
                  value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  aria-invalid={Boolean(errors.phone)} disabled={saving} />
                {errors.phone && <p className="field__error">{errors.phone}</p>}
              </div>

              {errors.form && <p className="field__error" role="alert">{errors.form}</p>}

              <button type="submit" className="btn btn--solid btn--block" disabled={saving}>
                {saving
                  ? <><span className="spinner" aria-hidden="true" /> Saving…</>
                  : <>Continue <FiArrowRight aria-hidden="true" /></>}
              </button>
            </form>

            <p className="login-card__access">
              Wrong account?{' '}
              <button type="button" className="cp-logout" onClick={handleLogout} disabled={saving}>Log out</button>
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
