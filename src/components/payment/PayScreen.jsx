// Screen 2: pay. The amount shown is a preview; submit_payment decides the real one.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FiArrowLeft, FiCheck, FiCopy, FiDownload, FiInfo, FiLock, FiMaximize2, FiUploadCloud, FiX,
} from 'react-icons/fi'
import { PAY_METHODS } from '../../config/paymentDetails'
import {
  MAX_PROOF_BYTES, PROOF_TYPES, TIER_LABEL, fmtRs, friendlyError, submitPayment,
} from '../../../API/payments'
import ContactHelp from './ContactHelp'

/* ---------- copy button ---------- */

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older mobile browsers: fall back to a temporary textarea.
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

function CopyButton({ value, label }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button type="button" className="pay-copy" aria-label={`Copy ${label}`}
      onClick={async () => setDone(await copyText(value))}>
      {done ? <FiCheck aria-hidden="true" /> : <FiCopy aria-hidden="true" />}
      <span aria-live="polite">{done ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

/* ---------- QR full-size modal ---------- */

function QrModal({ method, onClose }) {
  const closeRef = useRef(null)
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="pay-modal" onClick={onClose}>
      <div className="pay-modal-box" role="dialog" aria-modal="true" aria-label={`${method.label} QR code`}
        onClick={e => e.stopPropagation()}>
        <button ref={closeRef} type="button" className="pay-modal-x" aria-label="Close" onClick={onClose}>
          <FiX aria-hidden="true" />
        </button>
        <img src={method.qr} alt={`${method.label} QR code`} />
        <a className="pay-btn ghost" href={method.qr} download={method.qrFileName}>
          <FiDownload aria-hidden="true" /> Download QR
        </a>
      </div>
    </div>
  )
}

/* ---------- screenshot upload ---------- */

function ProofUpload({ file, onFile, error, onError, disabled }) {
  const [drag, setDrag] = useState(false)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  function take(f) {
    if (!f) return
    if (!PROOF_TYPES[f.type]) { onError('That file isn\'t a PNG, JPG or WEBP image. Upload a screenshot of your payment.'); return }
    if (f.size > MAX_PROOF_BYTES) { onError(`That image is ${(f.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`); return }
    onError('')
    onFile(f)
  }

  return (
    <div className="pay-upload">
      <h3 className="pay-h3" id="pay-upload-label">Upload payment screenshot</h3>
      {!file ? (
        <label
          className={`pay-drop ${drag ? 'drag' : ''} ${disabled ? 'disabled' : ''}`}
          onDragOver={e => { e.preventDefault(); if (!disabled) setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); if (!disabled) take(e.dataTransfer.files?.[0]) }}
        >
          <input type="file" className="pay-sr" accept={Object.keys(PROOF_TYPES).join(',')}
            aria-labelledby="pay-upload-label" disabled={disabled}
            onChange={e => { take(e.target.files?.[0]); e.target.value = '' }} />
          <FiUploadCloud aria-hidden="true" />
          <span className="pay-drop-desktop">Drag &amp; drop or click to upload</span>
          <span className="pay-drop-mobile">Tap to choose a screenshot</span>
          <small>(PNG, JPG or WEBP, up to 5 MB)</small>
        </label>
      ) : (
        <div className="pay-thumb">
          {preview && <img src={preview} alt="Your payment screenshot" />}
          <div className="pay-thumb-meta">
            <span>{file.name}</span>
            <small>{(file.size / 1024).toFixed(0)} KB</small>
          </div>
          <button type="button" className="pay-thumb-x" aria-label="Remove screenshot" disabled={disabled}
            onClick={() => onFile(null)}>
            <FiX aria-hidden="true" />
          </button>
        </div>
      )}
      {error && <p className="pay-error" role="alert">{error}</p>}
    </div>
  )
}

/* ---------- screen ---------- */

export default function PayScreen({ userId, email, plan, isOffer, onBack, onSubmitted }) {
  const [methodId, setMethodId] = useState(PAY_METHODS[0].id)
  const [qrOpen, setQrOpen] = useState(false)
  const [file, setFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [txn, setTxn] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)

  const method = PAY_METHODS.find(m => m.id === methodId)
  const amount = isOffer ? plan.offer_price : plan.full_price
  const tierName = TIER_LABEL[plan.tier] || plan.tier
  const canSubmit = !!file && txn.trim().length > 0 && !busy

  async function submit(e) {
    e.preventDefault()
    if (!canSubmit || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      const row = await submitPayment({ userId, tier: plan.tier, txnRef: txn, file })
      onSubmitted(row, amount)
    } catch (err) {
      setError(friendlyError(err))
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <form className="pay-pay" onSubmit={submit} noValidate>
      <div className="pay-pay-left">
        <button type="button" className="pay-back" onClick={onBack} disabled={busy}>
          <FiArrowLeft aria-hidden="true" /> Back
        </button>

        <div className="pay-summary">
          <h1>{tierName} Plan</h1>
          <div className="pay-summary-row">
            <strong>{fmtRs(amount)}</strong>
            {isOffer && <span className="pay-chip"><FiLock aria-hidden="true" /> Price locked for you</span>}
          </div>
        </div>

        <h2 className="pay-h2">Choose a payment method</h2>
        <div className="pay-tabs" role="tablist" aria-label="Payment method">
          {PAY_METHODS.map(m => (
            <button key={m.id} type="button" role="tab" id={`pay-tab-${m.id}`}
              aria-selected={methodId === m.id} aria-controls="pay-method-panel"
              className={methodId === m.id ? 'active' : ''} onClick={() => setMethodId(m.id)}>
              {m.label}
            </button>
          ))}
        </div>

        <div className="pay-method" id="pay-method-panel" role="tabpanel" aria-labelledby={`pay-tab-${method.id}`}>
          <div className="pay-qr">
            <button type="button" className="pay-qr-btn" onClick={() => setQrOpen(true)}
              aria-label={`Open ${method.label} QR code full size`}>
              <img src={method.qr} alt={`${method.label} QR code`} />
              <span className="pay-qr-zoom"><FiMaximize2 aria-hidden="true" /> Click to enlarge</span>
            </button>
            <a className="pay-btn ghost pay-qr-download" href={method.qr} download={method.qrFileName}>
              <FiDownload aria-hidden="true" /> Download QR
            </a>
          </div>
          <dl className="pay-details">
            <div className="pay-details-title">{method.label}</div>
            {method.details.map(d => (
              <div key={d.label} className="pay-detail">
                <dt>{d.label}</dt>
                <dd>
                  <span>{d.value}</span>
                  {d.copy && <CopyButton value={d.value} label={d.label} />}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <p className="pay-exact">Pay exactly <strong>{fmtRs(amount)}</strong></p>
      </div>

      <div className="pay-pay-right">
        <ol className="pay-steps" aria-label="Steps">
          <li className="done"><span>1</span>Pay</li>
          <li className={file ? 'done' : ''}><span>2</span>Upload proof</li>
          <li><span>3</span>Wait for approval</li>
        </ol>

        <ProofUpload file={file} onFile={setFile} error={fileError} onError={setFileError} disabled={busy} />

        <label className="pay-field">
          <span className="pay-h3">Transaction ID</span>
          <input type="text" value={txn} onChange={e => setTxn(e.target.value)} maxLength={100}
            placeholder="Enter transaction ID" autoComplete="off" autoCapitalize="characters"
            spellCheck="false" disabled={busy} />
        </label>

        {error && <p className="pay-error" role="alert">{error}</p>}

        <div className="pay-submit-wrap">
          <button type="submit" className="pay-btn block" disabled={!canSubmit} aria-disabled={!canSubmit}>
            {busy ? 'Submitting…' : 'Submit'}
          </button>
          {!busy && (!file || !txn.trim()) && (
            <small className="pay-submit-hint">
              {!file && !txn.trim() ? 'Add the screenshot and transaction ID to submit'
                : !file ? 'Add the payment screenshot to submit' : 'Add the transaction ID to submit'}
            </small>
          )}
        </div>
        <p className="pay-note"><FiInfo aria-hidden="true" /> Approval usually takes up to 24 hours.</p>

        <ContactHelp tier={plan.tier} amount={amount} email={email} />
      </div>

      {qrOpen && <QrModal method={method} onClose={() => setQrOpen(false)} />}
    </form>
  )
}
