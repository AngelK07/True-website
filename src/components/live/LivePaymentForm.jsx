// Pay for ONE live test: amount, where to pay, transaction ID, screenshot.
// The screenshot goes to the private payment-proofs bucket under <user_id>/ (same as
// existing payments); submit_live_payment checks the deadline and forces status = pending.
import { useEffect, useState } from 'react'
import supabaseClient from '../../../API/supabase'
import { useAuth } from '../../../context/authProvider'
import { PAY_METHODS } from '../../config/paymentDetails'
import { rpc, fmtNpr, fmtTime, fmtShortDate } from '../../lib/live'
import { CloseIcon } from './icons'

const MAX_BYTES = 5 * 1024 * 1024
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic']

export default function LivePaymentForm({ test, onClose, onDone }) {
  const { user } = useAuth()
  const [method, setMethod] = useState(PAY_METHODS[0].id)
  const [txn, setTxn] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const m = PAY_METHODS.find(x => x.id === method)

  function pickFile(f) {
    setError('')
    if (!f) { setFile(null); return }
    if (!TYPES.includes(f.type)) { setError('Upload a PNG, JPG, WEBP or HEIC image.'); return }
    if (f.size > MAX_BYTES) { setError('Screenshot must be under 5 MB.'); return }
    setFile(f)
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const ref = txn.trim()
    if (ref.length < 3) { setError('Enter the transaction ID from your payment.'); return }
    if (!file) { setError('Attach a screenshot of the payment.'); return }
    if (!user?.id) { setError('Please log in again.'); return }

    setBusy(true)
    setError('')
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
      const path = `${user.id}/live-${test.id}-${Date.now()}.${ext}`
      const up = await supabaseClient.storage.from('payment-proofs').upload(path, file, { contentType: file.type, upsert: false })
      if (up.error) throw new Error(up.error.message)
      await rpc('submit_live_payment', { p_test_id: test.id, p_txn_ref: ref, p_screenshot_path: path })
      onDone()
    } catch (err) {
      setError(err.message || 'Could not submit payment')
      setBusy(false)
    }
  }

  return (
    <div className="lt-overlay" onClick={() => !busy && onClose()}>
      <form className="lt-modal" role="dialog" aria-modal="true" aria-labelledby="lt-pay-title"
        onClick={e => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="lt-modal-x" aria-label="Close" onClick={onClose} disabled={busy}><CloseIcon /></button>
        <h2 id="lt-pay-title">Pay for {test.title}</h2>
        <p className="lt-muted">
          This payment unlocks <strong>only this test</strong>. Pay before {fmtTime(test.payment_deadline)}, {fmtShortDate(test.payment_deadline)}.
        </p>

        <div className="lt-amount"><span>Amount</span><strong>{fmtNpr(test.price)}</strong></div>

        <div className="qs-programs" role="tablist" aria-label="Payment method">
          {PAY_METHODS.map(x => (
            <button key={x.id} type="button" role="tab" aria-selected={method === x.id}
              className={method === x.id ? 'active' : ''} onClick={() => setMethod(x.id)}>{x.label}</button>
          ))}
        </div>
        <div className="lt-paybox">
          <img src={m.qr} alt={`${m.label} QR`} />
          <dl>
            {m.details.map(d => (
              <div key={d.label}><dt>{d.label}</dt><dd>{d.value}</dd></div>
            ))}
          </dl>
        </div>

        <label className="lt-field">
          <span>Transaction ID</span>
          <input type="text" value={txn} onChange={e => setTxn(e.target.value)} maxLength={100}
            placeholder="e.g. 0A1B2C3D" autoComplete="off" required />
        </label>
        <label className="lt-field">
          <span>Payment screenshot</span>
          <input type="file" accept={TYPES.join(',')} onChange={e => pickFile(e.target.files?.[0])} />
        </label>

        {error && <p className="lt-error" role="alert">{error}</p>}

        <div className="lt-modal-actions">
          <button type="button" className="qs-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="qs-btn" disabled={busy}>{busy ? 'Submitting…' : 'Submit payment'}</button>
        </div>
      </form>
    </div>
  )
}
