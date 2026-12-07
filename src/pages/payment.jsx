// /payment — choose a plan, pay by eSewa/bank QR, upload proof, see review status.
// Public route: logged-out visitors see the plans and are sent to /Login on Select.
//
// Which screen (in order):
//   plan_expires_at in the future  -> Approved
//   latest payment pending         -> Pending
//   student picked a plan          -> Pay
//   latest payment rejected        -> Rejected ("Submit again" -> Pay, same tier)
//   otherwise                      -> Choose plan
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiAlertTriangle } from 'react-icons/fi'
import AppSidebar from '../../components/AppSidebar'
import { useAuth } from '../../context/authProvider'
import { fmtRs, friendlyError, getMyPaymentState, getPlanOffer } from '../../API/payments'
import PlanPicker from '../components/payment/PlanPicker'
import PayScreen from '../components/payment/PayScreen'
import PaymentStatus from '../components/payment/PaymentStatus'
import '../Css/payment.css'

export default function Payment() {
  const { user, authReady } = useAuth()
  if (!authReady) {
    return (
      <div className="pay-shell">
        <AppSidebar active="" bottomNav />
        <main className="pay-main"><p className="pay-muted pay-pad">Loading…</p></main>
      </div>
    )
  }
  // Keyed by user: logging in/out starts the page fresh.
  return <PaymentPage key={user?.id || 'guest'} uid={user?.id || null} email={user?.email || ''} />
}

function PaymentPage({ uid, email }) {
  const navigate = useNavigate()

  const [offer, setOffer] = useState({ loading: true, plans: [], error: '' })
  const [me, setMe] = useState({ loading: !!uid, data: null, error: '' })
  // null = follow the data; { screen: 'choose' } or { screen: 'pay', tier } = student's pick.
  const [pick, setPick] = useState(null)
  // Set when the server's amount differs from the preview (seats ran out meanwhile).
  const [priceChange, setPriceChange] = useState(null)

  const fetchOffer = useCallback(() =>
    getPlanOffer()
      .then(plans => setOffer({ loading: false, plans, error: '' }))
      .catch(err => setOffer({ loading: false, plans: [], error: friendlyError(err) })), [])

  const fetchMe = useCallback(() => {
    if (!uid) return
    getMyPaymentState(uid)
      .then(data => setMe({ loading: false, data, error: '' }))
      .catch(err => setMe({ loading: false, data: null, error: friendlyError(err) }))
  }, [uid])

  useEffect(() => { fetchOffer() }, [fetchOffer])
  useEffect(() => { fetchMe() }, [fetchMe])

  const loadOffer = () => { setOffer(o => ({ ...o, loading: true, error: '' })); fetchOffer() }
  const loadMe = () => { setMe(m => ({ ...m, loading: true, error: '' })); fetchMe() }

  const latest = me.data?.latest ?? null
  const active = !!me.data?.planExpiresAt && new Date(me.data.planExpiresAt) > new Date()
  // A rejected offer payment keeps the offer price on resubmit (server rule).
  const locked = latest?.status === 'rejected' && latest.is_offer
  const isOfferFor = (p) => locked || p.seats_left > 0

  let screen
  if (uid && me.loading) screen = 'loading'
  else if (uid && me.error) screen = 'error'
  else if (active) screen = 'approved'
  else if (latest?.status === 'pending') screen = 'pending'
  else if (pick?.screen === 'pay') screen = 'pay'
  else if (latest?.status === 'rejected' && pick?.screen !== 'choose') screen = 'rejected'
  else screen = 'choose'

  function selectTier(tier) {
    if (!uid) { navigate('/Login'); return }
    setPick({ screen: 'pay', tier })
    window.scrollTo(0, 0)
  }

  function onSubmitted(row, previewAmount) {
    setMe(m => ({ ...m, data: { ...m.data, latest: row } }))
    setPick(null)
    if (row.amount !== previewAmount) setPriceChange({ was: previewAmount, now: row.amount })
    fetchOffer()
    window.scrollTo(0, 0)
  }

  let body
  if (screen === 'loading') {
    body = <p className="pay-muted pay-pad">Loading…</p>
  } else if (screen === 'error') {
    body = (
      <div className="pay-alert" role="alert">
        <p>{me.error}</p>
        <button type="button" className="pay-btn" onClick={loadMe}>Try again</button>
      </div>
    )
  } else if (screen === 'approved' || screen === 'pending' || screen === 'rejected') {
    body = (
      <>
        {screen === 'pending' && priceChange && (
          <div className="pay-pricechange" role="alert">
            <FiAlertTriangle aria-hidden="true" />
            <div>
              <strong>Your payment was recorded at {fmtRs(priceChange.now)}, not {fmtRs(priceChange.was)}.</strong>
              <p>The launch offer seats filled up just before you submitted, so the full price applies.
                Our admin team will check the amount you paid when reviewing it.</p>
              <button type="button" className="pay-btn ghost" onClick={() => setPriceChange(null)}>OK, got it</button>
            </div>
          </div>
        )}
        <PaymentStatus
          kind={screen}
          payment={latest}
          planExpiresAt={me.data?.planExpiresAt}
          studentType={me.data?.studentType}
          email={email}
          onDashboard={() => navigate('/dashboard')}
          onSubmitAgain={() => selectTier(latest.tier)}
          onChooseOther={() => setPick({ screen: 'choose' })}
        />
      </>
    )
  } else if (offer.loading && !offer.plans.length) {
    body = <p className="pay-muted pay-pad">Loading plans…</p>
  } else if (offer.error || !offer.plans.length) {
    body = (
      <div className="pay-alert" role="alert">
        <p>{offer.error || 'Plans are not available right now.'}</p>
        <button type="button" className="pay-btn" onClick={loadOffer}>Try again</button>
      </div>
    )
  } else if (screen === 'pay') {
    const plan = offer.plans.find(p => p.tier === pick.tier)
    body = plan ? (
      <PayScreen
        key={plan.tier}
        userId={uid}
        email={email}
        plan={plan}
        isOffer={isOfferFor(plan)}
        onBack={() => setPick(latest?.status === 'rejected' ? null : { screen: 'choose' })}
        onSubmitted={onSubmitted}
      />
    ) : (
      <div className="pay-alert" role="alert">
        <p>This plan is no longer available.</p>
        <button type="button" className="pay-btn" onClick={() => setPick({ screen: 'choose' })}>Choose a plan</button>
      </div>
    )
  } else {
    body = <PlanPicker plans={offer.plans} isOfferFor={isOfferFor} onSelect={selectTier} />
  }

  return (
    <div className={`pay-shell pay-screen-${screen}`}>
      <AppSidebar active="" bottomNav />
      <main className="pay-main">{body}</main>
    </div>
  )
}
