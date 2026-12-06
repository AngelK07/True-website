// Admin → Payments. Review queue for plan payments (not live test payments).
// All payments load once via rpc('admin_list_payments'); status filter, search and paging are
// client-side, like Students. Approve/reject go through approve_payment / reject_payment, which
// only act on pending rows, so two admins can't both review the same payment.
import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import {
  FiAlertCircle, FiAlertTriangle, FiCheck, FiCheckCircle, FiChevronLeft, FiChevronRight, FiClock,
  FiCopy, FiCreditCard, FiExternalLink, FiImage, FiInfo, FiSearch, FiTag, FiXCircle,
} from 'react-icons/fi'
import { Modal } from './AdminVideoFields'
import { NO_NAME, PAGE_SIZE, tierLabel, timeAgo } from '../../API/adminStudents'
import {
  REASON_MAX, REJECT_REASONS, STATUSES, approvePayment, expectedPrice, loadOffer, loadPayments,
  nepalDay, offerSeatNumbers, proofUrl, rejectPayment,
} from '../../API/adminPayments'
import { fmtDateTime, fmtRs } from '../../API/payments'
import '../Css/AdminVideos.css' // modal styles
import '../Css/AdminStudents.css' // shared list/filter/stat styles
import '../Css/AdminPayments.css'

const EMPTY_FILTERS = { q: '', status: 'pending' }
const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' }

const nameOf = p => p.student_name?.trim() || NO_NAME

function TierBadge({ tier }) {
  if (!tier) return <span className="ads-tier none">—</span>
  return <span className={`ads-tier tier-${tier}`}>{tierLabel(tier)}</span>
}

function StatusPill({ status }) {
  return <span className={`adp-status s-${status}`}>{STATUS_LABEL[status] || status}</span>
}

function OfferChip() {
  return <span className="adp-offer"><FiTag aria-hidden="true" /> Offer</span>
}

function DupWarning({ n }) {
  if (!n) return null
  return (
    <span className="adp-dup">
      <FiAlertTriangle aria-hidden="true" /> Txn ID used {n} other time{n === 1 ? '' : 's'}
    </span>
  )
}

function CopyButton({ text }) {
  const [state, setState] = useState('') // '' | 'ok' | 'fail'
  useEffect(() => {
    if (!state) return
    const t = setTimeout(() => setState(''), 1500)
    return () => clearTimeout(t)
  }, [state])
  async function copy(e) {
    e.stopPropagation()
    try { await navigator.clipboard.writeText(text); setState('ok') } catch { setState('fail') }
  }
  return (
    <button type="button" className="adp-copy" onClick={copy}
      aria-label={state === 'ok' ? 'Copied' : `Copy transaction ID ${text}`}>
      {state === 'ok' ? <FiCheck aria-hidden="true" /> : <FiCopy aria-hidden="true" />}
      <span>{state === 'ok' ? 'Copied' : state === 'fail' ? 'Copy failed' : 'Copy'}</span>
    </button>
  )
}

function Chips({ label, options, value, onChange, counts }) {
  return (
    <div className="ads-chipset" role="group" aria-label={label}>
      <span className="ads-chip-label">{label}:</span>
      {options.map(o => (
        <button key={o.key || 'all'} type="button" className={value === o.key ? 'on' : ''}
          aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
          {o.label}{counts?.[o.key] != null && <span className="adp-chip-n">{counts[o.key]}</span>}
        </button>
      ))}
    </div>
  )
}

/* ---------------- Page ---------------- */

export default function AdminPayments({ onPendingCount }) {
  const [payments, setPayments] = useState([])
  const [boot, setBoot] = useState({ state: 'loading' })
  const [offer, setOffer] = useState({ rows: [], error: '' })
  const [now, setNow] = useState(0) // time of last load/change; keeps render pure
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState(null)

  const fetchOffer = useCallback(() => loadOffer()
    .then(rows => setOffer({ rows, error: '' }))
    .catch(e => setOffer(o => ({ ...o, error: e.message }))), [])

  const fetchPayments = useCallback(() => loadPayments()
    .then(rows => { setPayments(rows); setNow(Date.now()); setBoot({ state: 'ready' }) })
    .catch(e => setBoot({ state: 'error', msg: e.message })), [])

  useEffect(() => { fetchPayments(); fetchOffer() }, [fetchPayments, fetchOffer])

  const pendingCount = useMemo(() => payments.filter(p => p.status === 'pending').length, [payments])
  useEffect(() => {
    if (boot.state === 'ready') onPendingCount?.(pendingCount)
  }, [boot.state, pendingCount, onPendingCount])

  const patch = useCallback((id, p) => {
    setPayments(list => list.map(x => (x.id === id ? { ...x, ...p } : x)))
    setNow(Date.now())
  }, [])

  function setFilter(p) {
    setFilters(f => ({ ...f, ...p }))
    setPage(1)
  }

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, '': payments.length, approvedToday: 0 }
    const today = now ? nepalDay(now) : ''
    for (const p of payments) {
      c[p.status] = (c[p.status] || 0) + 1
      if (p.status === 'approved' && p.reviewed_at && nepalDay(p.reviewed_at) === today) c.approvedToday++
    }
    return c
  }, [payments, now])

  const seatNo = useMemo(() => offerSeatNumbers(payments), [payments])
  const seats = offer.rows[0] // seat_limit / seats_left are the same on every row

  const shown = useMemo(() => {
    const q = filters.q.trim().toLowerCase()
    return payments.filter(p =>
      (!filters.status || p.status === filters.status) &&
      (!q || [p.student_name, p.student_email, p.txn_ref].some(v => (v || '').toLowerCase().includes(q))))
  }, [payments, filters])

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const curPage = Math.min(page, pages)
  const pageRows = shown.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE)
  const open = payments.find(p => p.id === openId)

  if (boot.state === 'loading') return <p className="adm-empty">Loading…</p>
  if (boot.state === 'error') {
    return (
      <section className="adm-card">
        <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> Couldn't load payments: {boot.msg}</p>
        <button onClick={() => { setBoot({ state: 'loading' }); fetchPayments() }}>Retry</button>
      </section>
    )
  }

  return (
    <div className="ads adp">
      <section className="adm-card ads-intro">
        <FiCreditCard aria-hidden="true" className="ads-intro-icon" />
        <div className="ads-intro-text">
          <h2>Review payments</h2>
          <p className="adm-muted adm-small">Check each screenshot against your eSewa or bank app, then approve or reject.</p>
        </div>
      </section>

      <div className="ads-stats adp-stats">
        <div className="ads-stat amber"><FiClock aria-hidden="true" /><span>Pending<b>{counts.pending}</b></span></div>
        <div className="ads-stat green"><FiCheckCircle aria-hidden="true" /><span>Approved today<b>{counts.approvedToday}</b></span></div>
        <div className="ads-stat green" title={offer.error || undefined}>
          <FiTag aria-hidden="true" />
          <span>Offer seats left<b>{seats ? `${seats.seats_left} / ${seats.seat_limit}` : '—'}</b></span>
        </div>
      </div>
      {offer.error && (
        <p className="adm-state bad adp-gap"><FiAlertCircle aria-hidden="true" /> Couldn't load prices and seats: {offer.error}
          <button className="adm-link-btn" onClick={fetchOffer}>Retry</button></p>
      )}

      <section className="adm-card ads-filters">
        <label className="ads-search">
          <FiSearch aria-hidden="true" />
          <span className="sr-only">Search by name, email or transaction ID</span>
          <input type="search" placeholder="Search name, email or txn ID…" value={filters.q}
            onChange={e => setFilter({ q: e.target.value })} />
        </label>
        <Chips label="Status" options={STATUSES} value={filters.status} counts={counts}
          onChange={status => setFilter({ status })} />
      </section>

      <section className="adm-card ads-list">
        {!payments.length ? (
          <p className="adm-empty ads-empty">No payments yet.</p>
        ) : !shown.length ? (
          <div className="ads-empty">
            <p className="adm-empty">
              {filters.status === 'pending' && !filters.q ? 'No payments waiting for review.' : 'No payments match these filters.'}
            </p>
            {(filters.q || filters.status !== 'pending') &&
              <button onClick={() => { setFilters(EMPTY_FILTERS); setPage(1) }}>Clear filters</button>}
          </div>
        ) : (
          <>
            <table className="ads-table adp-table">
              <thead>
                <tr>
                  <th>Student</th><th>Tier</th><th>Amount</th><th>Transaction ID</th>
                  <th>Submitted</th><th>Status</th><th><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map(p => (
                  <tr key={p.id} onClick={() => setOpenId(p.id)} className={p.dup_txn_count > 0 ? 'dup' : ''}>
                    <td className="c-name">
                      <button type="button" className="ads-name" onClick={e => { e.stopPropagation(); setOpenId(p.id) }}>
                        <span className={p.student_name ? '' : 'ads-noname'}>{nameOf(p)}</span>
                      </button>
                      <span className="adp-email">{p.student_email || '—'}</span>
                    </td>
                    <td className="c-tier"><TierBadge tier={p.tier} /></td>
                    <td className="c-amt"><b>{fmtRs(p.amount)}</b>{p.is_offer && <OfferChip />}</td>
                    <td className="c-txn" onClick={e => e.stopPropagation()}>
                      <span className="adp-txn"><code>{p.txn_ref}</code><CopyButton text={p.txn_ref} /></span>
                      <DupWarning n={p.dup_txn_count} />
                    </td>
                    <td className="c-when" title={fmtDateTime(p.created_at)}>{timeAgo(p.created_at, now)}</td>
                    <td className="c-status"><StatusPill status={p.status} /></td>
                    <td className="c-go" aria-hidden="true"><FiChevronRight /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <nav className="ads-pager" aria-label="Pages">
              <span className="adm-muted adm-small">
                {(curPage - 1) * PAGE_SIZE + 1}–{Math.min(curPage * PAGE_SIZE, shown.length)} of {shown.length}
              </span>
              <span className="ads-pager-btns">
                <button className="icon" aria-label="Previous page" disabled={curPage <= 1}
                  onClick={() => setPage(curPage - 1)}><FiChevronLeft aria-hidden="true" /></button>
                <span className="ads-page">Page {curPage} of {pages}</span>
                <button className="icon" aria-label="Next page" disabled={curPage >= pages}
                  onClick={() => setPage(curPage + 1)}><FiChevronRight aria-hidden="true" /></button>
              </span>
            </nav>
          </>
        )}
      </section>

      {open && (
        <ReviewModal key={open.id} p={open} now={now} offerRows={offer.rows} seats={seats}
          seatNo={seatNo.get(open.id)} onClose={() => setOpenId(null)} onPatch={x => patch(open.id, x)}
          onStale={fetchPayments} onReviewed={fetchOffer} />
      )}
    </div>
  )
}

/* ---------------- Review ---------------- */

function ProofImage({ path, name }) {
  const [s, setS] = useState({ state: path ? 'loading' : 'none' })
  const fetchUrl = useCallback(() => proofUrl(path)
    .then(url => setS({ state: 'ready', url }))
    .catch(e => setS({ state: 'error', msg: e.message })), [path])
  useEffect(() => { if (path) fetchUrl() }, [path, fetchUrl])
  const retry = () => { setS({ state: 'loading' }); fetchUrl() }

  if (s.state === 'none') {
    return <div className="adp-proof empty"><FiImage aria-hidden="true" /><p>No screenshot was uploaded.</p></div>
  }
  if (s.state === 'loading') {
    return <div className="adp-proof empty"><FiImage aria-hidden="true" /><p>Loading screenshot…</p></div>
  }
  if (s.state === 'error') {
    return (
      <div className="adp-proof empty bad" role="alert">
        <FiAlertCircle aria-hidden="true" />
        <p>Screenshot couldn't be loaded. {s.msg}</p>
        <button type="button" onClick={retry}>Try again</button>
      </div>
    )
  }
  return (
    <a className="adp-proof" href={s.url} target="_blank" rel="noopener noreferrer"
      title="Open full size in a new tab">
      <img src={s.url} alt={`Payment screenshot from ${name}`}
        onError={() => setS({ state: 'error', msg: 'The file is missing or not an image.' })} />
      <span className="adp-proof-open"><FiExternalLink aria-hidden="true" /> Open full size</span>
    </a>
  )
}

function ReviewModal({ p, now, offerRows, seats, seatNo, onClose, onPatch, onStale, onReviewed }) {
  const uid = useId()
  const [mode, setMode] = useState('view') // view | approve | reject
  const [reason, setReason] = useState('')
  const [run, setRun] = useState({ busy: false, msg: '' })
  const name = nameOf(p)
  const tier = tierLabel(p.tier)
  const expected = expectedPrice(p, offerRows)
  const priceKnown = offerRows.length > 0
  const mismatch = priceKnown && expected != null && expected !== p.amount
  const overLimit = p.is_offer && seats && seatNo != null && seatNo > seats.seat_limit
  const pending = p.status === 'pending'

  async function go(fn, onDone) {
    if (run.busy) return
    setRun({ busy: true, msg: '' })
    try {
      await fn()
      onDone()
      setRun({ busy: false, msg: '' })
      setMode('view')
      onReviewed()
    } catch (e) {
      setRun({ busy: false, msg: e.message })
      if (e.stale) { setMode('view'); onStale() }
    }
  }

  const approve = () => go(() => approvePayment(p.id), () => onPatch({
    status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by_name: 'You',
  }))

  const cleanReason = reason.trim()
  const reject = () => go(() => rejectPayment(p.id, cleanReason), () => onPatch({
    status: 'rejected', reviewed_at: new Date().toISOString(), reviewed_by_name: 'You',
    rejection_reason: cleanReason,
  }))

  return (
    <Modal title="Review payment" wide onClose={onClose} closeDisabled={run.busy}>
      <div className="adp-review">
        <ProofImage path={p.screenshot_path} name={name} />

        <div className="adp-facts">
          <div className="adp-who">
            <strong>{name}</strong>
            <StatusPill status={p.status} />
          </div>
          <dl>
            <dt>Email</dt><dd>{p.student_email || '—'}</dd>
            <dt>Phone</dt><dd>{p.student_phone || 'No phone'}</dd>
            <dt>Tier</dt><dd><TierBadge tier={p.tier} /></dd>
            <dt>Amount</dt><dd><b>{fmtRs(p.amount)}</b>{p.is_offer && <OfferChip />}</dd>
            <dt>Expected</dt>
            <dd>{!priceKnown ? '—' : expected == null ? 'No price set for this tier'
              : `${fmtRs(expected)} (${p.is_offer ? 'offer' : 'full'} price)`}</dd>
            <dt>Txn ID</dt>
            <dd><span className="adp-txn"><code>{p.txn_ref}</code><CopyButton text={p.txn_ref} /></span></dd>
            <dt>Submitted</dt><dd>{fmtDateTime(p.created_at)} <span className="adm-muted">({timeAgo(p.created_at, now)})</span></dd>
          </dl>

          {p.dup_txn_count > 0 && (
            <p className="adm-state bad"><FiAlertTriangle aria-hidden="true" />
              This transaction ID is used by {p.dup_txn_count} other payment{p.dup_txn_count === 1 ? '' : 's'}.</p>
          )}
          {mismatch && (
            <p className="adp-warn"><FiAlertTriangle aria-hidden="true" />
              Amount is {fmtRs(p.amount)} but the {p.is_offer ? 'offer' : 'full'} price for {tier} is {fmtRs(expected)}.</p>
          )}
          {overLimit && (
            <p className="adm-state info"><FiInfo aria-hidden="true" />
              Offer over limit (seat {seatNo} of {seats.seat_limit}). The student keeps the price they were shown; you can still approve.</p>
          )}

          {!pending && (
            <div className={`adp-reviewed s-${p.status}`}>
              <p>
                {p.status === 'approved' ? <FiCheckCircle aria-hidden="true" /> : <FiXCircle aria-hidden="true" />}
                {' '}{STATUS_LABEL[p.status]} by <b>{p.reviewed_by_name || 'unknown'}</b>
                {p.reviewed_at && <> on {fmtDateTime(p.reviewed_at)}</>}
              </p>
              {p.status === 'rejected' && (
                <p><span className="ads-k">Reason shown to the student</span>{p.rejection_reason || '—'}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {run.msg && <p className="adm-state bad adp-gap-t"><FiAlertCircle aria-hidden="true" /> {run.msg}</p>}

      {pending && mode === 'view' && (
        <div className="adv-actions">
          <button className="danger" onClick={() => setMode('reject')} disabled={run.busy}>
            <FiXCircle aria-hidden="true" /> Reject
          </button>
          <button className="primary" onClick={() => setMode('approve')} disabled={run.busy}>
            <FiCheckCircle aria-hidden="true" /> Approve
          </button>
        </div>
      )}

      {pending && mode === 'approve' && (
        <div className="adp-step">
          <h3>Give 1 year {tier} access to {name}?</h3>
          <p className="adm-muted">Their tier becomes {tier} and paid videos unlock for one year from now.</p>
          <div className="adv-actions">
            <button onClick={() => setMode('view')} disabled={run.busy}>Back</button>
            <button className="primary" onClick={approve} disabled={run.busy}>
              {run.busy ? 'Approving…' : 'Approve payment'}
            </button>
          </div>
        </div>
      )}

      {pending && mode === 'reject' && (
        <div className="adp-step">
          <h3>Why are you rejecting this payment?</h3>
          <div className="ads-chipset adp-reasons" role="group" aria-label="Quick reasons">
            {REJECT_REASONS.map(r => (
              <button key={r} type="button" className={reason === r ? 'on' : ''} disabled={run.busy}
                onClick={() => setReason(r)}>{r}</button>
            ))}
          </div>
          <label className="adv-field" htmlFor={`${uid}-r`}>
            <span>Reason the student will see</span>
            <textarea id={`${uid}-r`} rows={3} maxLength={REASON_MAX} value={reason} disabled={run.busy}
              placeholder="e.g. We couldn't find this transaction ID in our eSewa account."
              onChange={e => setReason(e.target.value)} />
          </label>
          <p className="adm-hint">{reason.length} / {REASON_MAX}</p>
          <div className="adv-actions">
            <button onClick={() => setMode('view')} disabled={run.busy}>Back</button>
            <button className="danger" onClick={reject} disabled={!cleanReason || run.busy}>
              {run.busy ? 'Rejecting…' : 'Reject payment'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
