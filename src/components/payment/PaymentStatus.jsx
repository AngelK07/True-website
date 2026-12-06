// Screen 3: Pending / Approved / Rejected.
import { useEffect, useState } from 'react'
import { FiCheckCircle, FiClock, FiXCircle } from 'react-icons/fi'
import { TIER_LABEL, fmtDate, fmtDateTime, fmtRs, proofUrl } from '../../../API/payments'
import ContactHelp from './ContactHelp'

function ProofThumb({ path }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    proofUrl(path).then(u => live && setUrl(u)).catch(() => live && setFailed(true))
    return () => { live = false }
  }, [path])
  if (failed) return <p className="pay-muted">Screenshot couldn't be loaded.</p>
  if (!url) return <div className="pay-proof pay-proof--loading" aria-label="Loading screenshot" />
  return (
    <a className="pay-proof" href={url} target="_blank" rel="noopener noreferrer" title="Open your screenshot">
      <img src={url} alt="Your payment screenshot" />
    </a>
  )
}

const Row = ({ k, v }) => <div className="pay-status-row"><dt>{k}</dt><dd>{v}</dd></div>

export default function PaymentStatus({ kind, payment, planExpiresAt, studentType, email, onDashboard, onSubmitAgain, onChooseOther }) {
  const tier = TIER_LABEL[payment?.tier || studentType] || payment?.tier || studentType || '—'

  if (kind === 'approved') {
    return (
      <section className="pay-status ok" aria-labelledby="pay-status-title">
        <FiCheckCircle className="pay-status-icon" aria-hidden="true" />
        <h1 id="pay-status-title">You're in</h1>
        <p>Your payment has been approved!</p>
        <dl>
          <Row k="Plan" v={tier} />
          <Row k="Access valid until" v={fmtDate(planExpiresAt)} />
        </dl>
        <button type="button" className="pay-btn block" onClick={onDashboard}>Go to dashboard</button>
      </section>
    )
  }

  if (kind === 'pending') {
    return (
      <>
        <section className="pay-status wait" aria-labelledby="pay-status-title">
          <FiClock className="pay-status-icon" aria-hidden="true" />
          <h1 id="pay-status-title">Payment under review</h1>
          <p>Your payment is being reviewed by our admin team. This usually takes up to 24 hours.</p>
          <dl>
            <Row k="Plan" v={tier} />
            <Row k="Amount" v={fmtRs(payment.amount)} />
            <Row k="Transaction ID" v={payment.txn_ref} />
            <Row k="Submitted" v={fmtDateTime(payment.created_at)} />
          </dl>
          <ProofThumb path={payment.screenshot_path} />
        </section>
        <ContactHelp tier={payment.tier} amount={payment.amount} txnRef={payment.txn_ref} email={email} />
      </>
    )
  }

  // rejected
  return (
    <>
      <section className="pay-status bad" aria-labelledby="pay-status-title">
        <FiXCircle className="pay-status-icon" aria-hidden="true" />
        <h1 id="pay-status-title">Payment not approved</h1>
        <p className="pay-status-reason">{payment.rejection_reason || 'Your payment could not be verified.'}</p>
        <dl>
          <Row k="Plan" v={tier} />
          <Row k="Amount" v={fmtRs(payment.amount)} />
          <Row k="Transaction ID" v={payment.txn_ref} />
        </dl>
        <button type="button" className="pay-btn block" onClick={onSubmitAgain}>Submit again</button>
        <button type="button" className="pay-link" onClick={onChooseOther}>Choose a different plan</button>
      </section>
      <ContactHelp tier={payment.tier} amount={payment.amount} txnRef={payment.txn_ref} email={email} />
    </>
  )
}
