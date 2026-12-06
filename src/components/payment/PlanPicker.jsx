// Screen 1: choose a plan. Prices and seats come from get_plan_offer(); nothing is hard-coded.
import { FiCalendar, FiCheckCircle } from 'react-icons/fi'
import { TIER_LABEL, fmtRs } from '../../../API/payments'

const PLAN_COPY = {
  DROPPER: 'For students re-attempting CEE.',
  FRESHER: 'For Class 11/12 students.',
}
const FEATURES = [
  'MCQ Practice + CEE Mock Tests',
  'Video Lessons',
  'Notes',
  'Weekly Live Tests',
  'Personal Feedback from Mentor',
]

// isOfferFor(plan) -> true when this student gets the offer price for that plan.
export default function PlanPicker({ plans, isOfferFor, onSelect, selectLabel = 'Select' }) {
  const first = plans[0]
  const seatsLeft = first?.seats_left ?? 0
  const seatLimit = first?.seat_limit ?? 0

  return (
    <section className="pay-choose" aria-labelledby="pay-choose-title">
      {seatsLeft > 0 && seatLimit > 0 && (
        <div className="pay-offer" role="status">
          <strong>Launch offer — first {seatLimit} students only</strong>
          <span className="pay-offer-count">{seatsLeft} of {seatLimit} seats left</span>
          <span className="pay-offer-bar" aria-hidden="true">
            <span style={{ width: `${Math.min(100, (seatsLeft / seatLimit) * 100)}%` }} />
          </span>
        </div>
      )}

      <h1 id="pay-choose-title" className="pay-title">Choose your plan</h1>
      <p className="pay-sub">Get full access to HighCareMentor for 1 year.</p>

      <div className="pay-plans">
        {plans.map(p => {
          const offer = isOfferFor(p)
          return (
            <article key={p.tier} className="pay-plan">
              <h2>{TIER_LABEL[p.tier] || p.tier}</h2>
              <p className="pay-plan-desc">{PLAN_COPY[p.tier] || ''}</p>
              <div className="pay-plan-price">
                {offer && <s aria-label={`Was ${fmtRs(p.full_price)}`}>{fmtRs(p.full_price)}</s>}
                <strong>{fmtRs(offer ? p.offer_price : p.full_price)}</strong>
              </div>
              <ul className="pay-plan-features">
                {FEATURES.map(f => (
                  <li key={f}><FiCheckCircle aria-hidden="true" />{f}</li>
                ))}
              </ul>
              <div className="pay-plan-foot">
                <span><FiCalendar aria-hidden="true" /> 1 year access</span>
                <button type="button" className="pay-btn" onClick={() => onSelect(p.tier)}
                  aria-label={`${selectLabel} ${TIER_LABEL[p.tier] || p.tier} plan`}>
                  {selectLabel}
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
