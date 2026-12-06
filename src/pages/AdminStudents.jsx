// Admin → Students. List (filters, paid toggle, end-all) and an in-tab detail view.
// All students load once via rpc('admin_list_students'); filtering, sorting and paging are
// client-side. Filters live here, so going back from the detail view keeps them.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlertCircle, FiAlertTriangle, FiArrowLeft, FiBarChart2, FiCheckCircle, FiChevronDown,
  FiChevronLeft, FiChevronRight, FiClock, FiRefreshCw, FiSearch, FiSend, FiTrash2, FiUsers, FiXCircle,
} from 'react-icons/fi'
import { useAuth } from '../../context/authProvider'
import { ConfirmModal, Modal, Switch } from './AdminVideoFields'
import {
  FEEDBACK_MAX, NO_NAME, PAGE_SIZE, TIERS, accessOf, deleteFeedback, endAllPaid, fmtDate, fmtDateTime,
  fmtDuration, fmtNum, fmtPct, isInactive,
  loadFeedback, loadRecentTests, loadStudents, loadWeakChapters, sendFeedback, setName, setPaid,
  setTier, tierLabel, timeAgo,
} from '../../API/adminStudents'
import '../Css/AdminVideos.css' // modal styles
import '../Css/AdminStudents.css'

const TIER_CHIPS = [{ key: '', label: 'All' }, ...TIERS.filter(t => t.key !== 'WEAK')]
const ACCESS_CHIPS = [
  { key: '', label: 'All' }, { key: 'paid', label: 'Paid' },
  { key: 'unpaid', label: 'Unpaid' }, { key: 'expired', label: 'Expired' },
]
const SORTS = [
  { key: 'last', label: 'Last active' },
  { key: 'score', label: 'Avg score (lowest first)' },
  { key: 'name', label: 'Name' },
]
const EMPTY_FILTERS = { q: '', tier: '', access: '', inactive: false, sort: 'last' }

const nameOf = s => s.full_name?.trim() || NO_NAME
const time = v => (v ? new Date(v).getTime() : null)

// Nulls always last, whatever the direction.
function byNullable(a, b, dir) {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  return a < b ? -dir : a > b ? dir : 0
}
const SORTERS = {
  last: (a, b) => byNullable(time(a.last_active), time(b.last_active), -1),
  score: (a, b) => byNullable(a.avg_score_pct == null ? null : Number(a.avg_score_pct),
    b.avg_score_pct == null ? null : Number(b.avg_score_pct), 1),
  name: (a, b) => byNullable(a.full_name?.trim().toLowerCase() || null, b.full_name?.trim().toLowerCase() || null, 1),
}

function TierBadge({ tier }) {
  if (!tier) return <span className="ads-tier none">—</span>
  return <span className={`ads-tier tier-${tier}`}>{tierLabel(tier)}</span>
}

// Paid toggle + "Exp: <date>". Clicking never opens the row.
function PaidCell({ s, now, busy, onAsk }) {
  const status = accessOf(s, now)
  return (
    <div className="ads-paid">
      <Switch checked={status === 'paid'} disabled={busy} label={`Paid access for ${nameOf(s)}`}
        onChange={() => onAsk(s)} />
      {status === 'paid' && <span className="ads-exp">Exp: {fmtDate(s.plan_expires_at)}</span>}
      {status === 'expired' && <span className="ads-exp expired">Expired {fmtDate(s.plan_expires_at)}</span>}
    </div>
  )
}

function Chips({ label, options, value, onChange }) {
  return (
    <div className="ads-chipset" role="group" aria-label={label}>
      <span className="ads-chip-label">{label}:</span>
      {options.map(o => (
        <button key={o.key || 'all'} type="button" className={value === o.key ? 'on' : ''}
          aria-pressed={value === o.key} onClick={() => onChange(o.key)}>{o.label}</button>
      ))}
    </div>
  )
}

/* ---------------- Page ---------------- */

export default function AdminStudents() {
  const [students, setStudents] = useState([])
  const [boot, setBoot] = useState({ state: 'loading' })
  const [now, setNow] = useState(0) // time of last load/change; keeps render pure
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState(null)
  const [paidAsk, setPaidAsk] = useState(null) // { s, next, busy, msg }
  const [rowBusy, setRowBusy] = useState({})
  const [endAll, setEndAll] = useState(null) // { text, busy, msg }
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    try {
      const rows = await loadStudents()
      setStudents(rows)
      setNow(Date.now())
      setBoot({ state: 'ready' })
    } catch (e) { setBoot({ state: 'error', msg: e.message }) }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const patch = useCallback((id, p) => setStudents(list => list.map(s => (s.id === id ? { ...s, ...p } : s))), [])

  function setFilter(p) {
    setFilters(f => ({ ...f, ...p }))
    setPage(1)
  }

  function askPaid(s) {
    setPaidAsk({ s, next: accessOf(s, now) !== 'paid', busy: false, msg: '' })
  }

  async function confirmPaid() {
    const { s, next } = paidAsk
    setPaidAsk(a => ({ ...a, busy: true, msg: '' }))
    setRowBusy(m => ({ ...m, [s.id]: true }))
    try {
      const exp = await setPaid(s.id, next)
      patch(s.id, { plan_expires_at: exp })
      // OFF sets the expiry to the server's now(); make sure the UI counts it as past.
      setNow(Math.max(Date.now(), new Date(exp).getTime()))
      setPaidAsk(null)
    } catch (e) {
      setPaidAsk(a => ({ ...a, busy: false, msg: e.message }))
    } finally {
      setRowBusy(m => { const n = { ...m }; delete n[s.id]; return n })
    }
  }

  async function confirmEndAll() {
    setEndAll(x => ({ ...x, busy: true, msg: '' }))
    try {
      const n = await endAllPaid()
      setEndAll(null)
      setNotice(`Paid access ended for ${n} student${n === 1 ? '' : 's'}.`)
      await refresh()
    } catch (e) { setEndAll(x => ({ ...x, busy: false, msg: e.message })) }
  }

  const counts = useMemo(() => {
    const c = { total: students.length, paid: 0, unpaid: 0, expired: 0 }
    for (const s of students) c[accessOf(s, now)]++
    return c
  }, [students, now])

  const shown = useMemo(() => {
    const q = filters.q.trim().toLowerCase()
    return students
      .filter(s =>
        (!q || (s.full_name || '').toLowerCase().includes(q)) &&
        (!filters.tier || s.student_type === filters.tier) &&
        (!filters.access || accessOf(s, now) === filters.access) &&
        (!filters.inactive || isInactive(s, now)))
      .sort(SORTERS[filters.sort])
  }, [students, filters, now])

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const curPage = Math.min(page, pages)
  const pageRows = shown.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE)

  const modals = (
    <>
      {paidAsk && (
        <ConfirmModal
          title={paidAsk.next ? `Give paid access to ${nameOf(paidAsk.s)}?` : `Remove paid access from ${nameOf(paidAsk.s)}?`}
          confirmLabel="Confirm" danger={!paidAsk.next} busy={paidAsk.busy} error={paidAsk.msg}
          onConfirm={confirmPaid} onClose={() => setPaidAsk(null)}>
          <p>{paidAsk.next
            ? 'They can open paid videos and solutions for one year from today.'
            : 'Their access ends now. They will show as Expired.'}</p>
        </ConfirmModal>
      )}
      {endAll && <EndAllModal state={endAll} paidCount={counts.paid} onChange={setEndAll}
        onConfirm={confirmEndAll} />}
    </>
  )

  if (boot.state === 'loading') return <p className="adm-empty">Loading…</p>
  if (boot.state === 'error') {
    return (
      <section className="adm-card">
        <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> Couldn't load students: {boot.msg}</p>
        <button onClick={() => { setBoot({ state: 'loading' }); refresh() }}>Retry</button>
      </section>
    )
  }

  const open = students.find(s => s.id === openId)
  if (open) {
    return (
      <>
        <StudentDetail key={open.id} s={open} now={now} busy={!!rowBusy[open.id]} onBack={() => setOpenId(null)}
          onAskPaid={askPaid} onPatch={p => patch(open.id, p)} />
        {modals}
      </>
    )
  }

  return (
    <div className="ads">
      <section className="adm-card ads-intro">
        <FiUsers aria-hidden="true" className="ads-intro-icon" />
        <div className="ads-intro-text">
          <h2>Manage your students</h2>
          <p className="adm-muted adm-small">View the student list, filter by status and access, and check their performance.</p>
        </div>
        <button className="danger" onClick={() => setEndAll({ text: '', busy: false, msg: '' })}
          disabled={!counts.paid}>
          <FiAlertTriangle aria-hidden="true" /> End all paid access
        </button>
      </section>

      {notice && (
        <p className="adm-state info ads-notice">
          <FiCheckCircle aria-hidden="true" /> {notice}
          <button className="adm-link-btn" onClick={() => setNotice('')}>Dismiss</button>
        </p>
      )}

      <section className="adm-card ads-filters">
        <label className="ads-search">
          <FiSearch aria-hidden="true" />
          <span className="sr-only">Search by name</span>
          <input type="search" placeholder="Search by name…" value={filters.q}
            onChange={e => setFilter({ q: e.target.value })} />
        </label>
        <Chips label="Tier" options={TIER_CHIPS} value={filters.tier} onChange={tier => setFilter({ tier })} />
        <Chips label="Access" options={ACCESS_CHIPS} value={filters.access} onChange={access => setFilter({ access })} />
        <div className="ads-filter-row">
          <label className="ads-inactive">
            <Switch checked={filters.inactive} label="Inactive 7+ days"
              onChange={inactive => setFilter({ inactive })} />
            <span>Inactive 7+ days</span>
          </label>
          <label className="ads-sort">
            <span>Sort by:</span>
            <select value={filters.sort} onChange={e => setFilter({ sort: e.target.value })}>
              {SORTS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </label>
        </div>
      </section>

      <div className="ads-stats">
        <div className="ads-stat green"><FiUsers aria-hidden="true" /><span>Total<b>{counts.total}</b></span></div>
        <div className="ads-stat green"><FiCheckCircle aria-hidden="true" /><span>Paid<b>{counts.paid}</b></span></div>
        <div className="ads-stat amber"><FiXCircle aria-hidden="true" /><span>Unpaid<b>{counts.unpaid}</b></span></div>
        <div className="ads-stat red"><FiClock aria-hidden="true" /><span>Expired<b>{counts.expired}</b></span></div>
      </div>

      <section className="adm-card ads-list">
        {!students.length ? (
          <p className="adm-empty ads-empty">No students yet.</p>
        ) : !shown.length ? (
          <div className="ads-empty">
            <p className="adm-empty">No students match these filters.</p>
            <button onClick={() => { setFilters(EMPTY_FILTERS); setPage(1) }}>Clear filters</button>
          </div>
        ) : (
          <>
            <table className="ads-table">
              <thead>
                <tr>
                  <th>Name</th><th>Email</th><th>Tier</th><th>Paid</th><th>Last active</th>
                  <th>Tests taken</th><th>Avg score %</th><th><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map(s => (
                  <tr key={s.id} onClick={() => setOpenId(s.id)}>
                    <td className="c-name">
                      <button type="button" className="ads-name" onClick={e => { e.stopPropagation(); setOpenId(s.id) }}>
                        <span className={s.full_name ? '' : 'ads-noname'}>{nameOf(s)}</span>
                      </button>
                    </td>
                    <td className="c-email">{s.email || '—'}</td>
                    <td className="c-tier"><TierBadge tier={s.student_type} /></td>
                    <td className="c-paid" onClick={e => e.stopPropagation()}><PaidCell s={s} now={now} busy={!!rowBusy[s.id]} onAsk={askPaid} /></td>
                    <td className="c-last"><span className="ads-k">Last active</span>{timeAgo(s.last_active, now)}</td>
                    <td className="c-tests"><span className="ads-k">Tests</span>{s.tests_taken}</td>
                    <td className="c-avg"><span className="ads-k">Avg score:</span> {fmtPct(s.avg_score_pct)}</td>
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
      {modals}
    </div>
  )
}

function EndAllModal({ state, paidCount, onChange, onConfirm }) {
  const id = useId()
  const ok = state.text === 'END'
  return (
    <Modal title="End all paid access?" onClose={() => onChange(null)} closeDisabled={state.busy}>
      <div className="adv-confirm-body">
        <p>This ends paid access <b>now</b> for all {paidCount} paid student{paidCount === 1 ? '' : 's'}.
          They will show as Expired. You can turn students back on one by one.</p>
        <label className="adv-field" htmlFor={id}>
          <span>Type END to confirm</span>
          <input id={id} value={state.text} autoComplete="off" disabled={state.busy}
            onChange={e => onChange({ ...state, text: e.target.value })} />
        </label>
      </div>
      {state.msg && <p className="adm-state bad">{state.msg}</p>}
      <div className="adv-actions">
        <button onClick={() => onChange(null)} disabled={state.busy}>Cancel</button>
        <button className="danger" onClick={onConfirm} disabled={!ok || state.busy}>
          {state.busy ? 'Working…' : 'End all paid access'}
        </button>
      </div>
    </Modal>
  )
}

/* ---------------- Detail ---------------- */

const accClass = v => (v == null ? '' : v < 40 ? 'bad' : v <= 70 ? 'mid' : 'good')
const PHONE_WEAK_ROWS = 5

function StudentDetail({ s, now, busy, onBack, onAskPaid, onPatch }) {
  const uid = useId()
  const [data, setData] = useState({ state: 'loading' })
  const [name, setNameDraft] = useState(s.full_name || '')
  const [nameState, setNameState] = useState({}) // { saving, err, ok }
  const [tierState, setTierState] = useState({})
  const [showAllWeak, setShowAllWeak] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([loadWeakChapters(s.id), loadRecentTests(s.id), loadFeedback(s.id)])
      .then(([weak, tests, feedback]) => { if (alive) setData({ state: 'ready', weak, tests, feedback, at: Date.now() }) })
      .catch(e => { if (alive) setData({ state: 'error', msg: e.message }) })
    return () => { alive = false }
  }, [s.id])

  async function saveName() {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (clean === (s.full_name || '')) return
    if (clean.length < 3) { setNameState({ err: 'Name must be at least 3 characters.' }); return }
    setNameState({ saving: true })
    try {
      const saved = await setName(s.id, clean)
      onPatch({ full_name: saved })
      setNameDraft(saved)
      setNameState({ ok: true })
    } catch (e) {
      setNameDraft(s.full_name || '')
      setNameState({ err: `Name not saved: ${e.message}` })
    }
  }

  async function changeTier(tier) {
    const prev = s.student_type
    onPatch({ student_type: tier || null })
    setTierState({ saving: true })
    try {
      await setTier(s.id, tier || null)
      setTierState({})
    } catch (e) {
      onPatch({ student_type: prev })
      setTierState({ err: `Tier not saved: ${e.message}` })
    }
  }

  const status = accessOf(s, now)
  const weak = data.weak || []

  return (
    <div className="ads ads-detail">
      <button className="ads-back" onClick={onBack}><FiArrowLeft aria-hidden="true" /> Back to students</button>

      <section className="adm-card ads-head">
        <div className="ads-head-main">
          <label htmlFor={`${uid}-n`} className="sr-only">Full name</label>
          <input id={`${uid}-n`} className="ads-name-input" value={name} placeholder={NO_NAME}
            onChange={e => { setNameDraft(e.target.value); setNameState({}) }}
            onBlur={saveName} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
            disabled={nameState.saving} />
          <p className="ads-contact">{s.email || '—'}<span>{s.phone || 'No phone'}</span></p>
          {nameState.err && <p className="adm-state bad adm-small">{nameState.err}</p>}
          {nameState.ok && <p className="adm-hint">Name saved.</p>}
        </div>

        <label className="ads-head-item" htmlFor={`${uid}-t`}>
          <span className="ads-k">Tier</span>
          <select id={`${uid}-t`} value={s.student_type || ''} disabled={tierState.saving}
            onChange={e => changeTier(e.target.value)}>
            {!s.student_type && <option value="">Not set</option>}
            {TIERS.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
          {tierState.err && <span className="adv-err adm-small">{tierState.err}</span>}
        </label>

        <div className="ads-head-item">
          <span className="ads-k">Paid</span>
          <div className="ads-paid">
            <Switch checked={status === 'paid'} disabled={busy} label={`Paid access for ${s.full_name || 'this student'}`}
              onChange={() => onAskPaid(s)} />
            <span className={`ads-exp${status === 'expired' ? ' expired' : ''}`}>
              {status === 'paid' ? `Exp: ${fmtDate(s.plan_expires_at)}`
                : status === 'expired' ? `Expired ${fmtDate(s.plan_expires_at)}` : 'Unpaid'}
            </span>
          </div>
        </div>

        <div className="ads-head-item"><span className="ads-k">Joined</span>{fmtDate(s.created_at)}</div>
        <div className="ads-head-item"><span className="ads-k">Last active</span>{timeAgo(s.last_active, now)}</div>
      </section>

      {data.state === 'loading' && <p className="adm-empty">Loading…</p>}
      {data.state === 'error' && <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> {data.msg}</p>}

      {data.state === 'ready' && (
        <>
          <section className="adm-card">
            <h2><FiBarChart2 aria-hidden="true" /> Weak chapters</h2>
            {!weak.length ? <p className="adm-empty">No answered questions yet.</p> : (
              <>
                <table className={`ads-grid ads-weak${showAllWeak ? '' : ' collapsed'}`}>
                  <thead>
                    <tr><th>Subject</th><th>Chapter</th><th className="c-num">Attempted</th>
                      <th className="c-num">Correct</th><th>Accuracy %</th></tr>
                  </thead>
                  <tbody>
                    {weak.map((w, i) => {
                      const acc = w.accuracy == null ? null : Number(w.accuracy)
                      return (
                        <tr key={`${w.subject}|${w.chapter}`} className={i >= PHONE_WEAK_ROWS ? 'extra' : ''}>
                          <td>{w.subject || '—'}</td>
                          <td>{w.chapter || '—'}</td>
                          <td className="c-num">{w.attempted}</td>
                          <td className="c-num">{w.correct}</td>
                          <td className="c-acc">
                            <span className="ads-acc-num">{fmtPct(acc)}</span>
                            <span className="ads-bar" aria-hidden="true">
                              <span className={accClass(acc)} style={{ width: `${Math.min(100, acc ?? 0)}%` }} />
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {weak.length > PHONE_WEAK_ROWS && (
                  <button className="ads-more" onClick={() => setShowAllWeak(v => !v)} aria-expanded={showAllWeak}>
                    <FiChevronDown aria-hidden="true" className={showAllWeak ? 'up' : ''} />
                    {showAllWeak ? 'Show less' : `View more (${weak.length - PHONE_WEAK_ROWS})`}
                  </button>
                )}
              </>
            )}
          </section>

          <section className="adm-card">
            <h2><FiClock aria-hidden="true" /> Recent tests</h2>
            {!data.tests.length ? <p className="adm-empty">No tests taken yet.</p> : (
              <table className="ads-grid ads-tests">
                <thead>
                  <tr><th>Date</th><th>Mode</th><th>Score</th><th>Accuracy %</th><th>Time taken</th></tr>
                </thead>
                <tbody>
                  {data.tests.map(t => (
                    <tr key={t.attempt_id}>
                      <td data-k="Date">{fmtDate(t.attempted_at)}</td>
                      <td data-k="Mode">—</td>
                      <td data-k="Score">{fmtNum(t.score)} / {t.total ?? '—'}</td>
                      <td data-k="Accuracy">{t.total ? fmtPct((Number(t.score) / t.total) * 100) : '—'}</td>
                      <td data-k="Time">{fmtDuration(t.time_taken)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <FeedbackPanel studentId={s.id} initial={data.feedback} loadedAt={data.at} />
        </>
      )}
    </div>
  )
}

/* ---------------- Feedback messages ---------------- */

const seenText = (readAt, now) => {
  const ago = timeAgo(readAt, now)
  return `Seen ${ago.charAt(0).toLowerCase()}${ago.slice(1)}`
}

// Chat-like history (oldest at top, newest at bottom) + compose box + inline delete confirm.
function FeedbackPanel({ studentId, initial, loadedAt }) {
  const { user } = useAuth()
  const uid = useId()
  const [items, setItems] = useState(initial)
  const [clock, setClock] = useState(loadedAt) // "now" for relative times; set outside render
  const [reload, setReload] = useState({}) // { busy, err }
  const [msg, setMsg] = useState('')
  const [sendState, setSendState] = useState({}) // { busy, err }
  const sending = useRef(false) // double-submit guard (state updates are async)
  const [confirmId, setConfirmId] = useState(null)
  const [del, setDel] = useState({}) // { id, busy, err }
  const listRef = useRef(null)
  const stickBottom = useRef(true) // scroll to newest after load / send, not after delete

  useLayoutEffect(() => {
    if (!stickBottom.current || !listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
    stickBottom.current = false
  }, [items])

  const body = msg.trim()
  const tooLong = body.length > FEEDBACK_MAX
  const canSend = !!body && !tooLong && !sendState.busy

  async function refresh() {
    setReload({ busy: true })
    try {
      const rows = await loadFeedback(studentId)
      stickBottom.current = true
      setItems(rows)
      setClock(Date.now())
      setReload({})
    } catch (e) { setReload({ err: `Couldn't refresh: ${e.message}` }) }
  }

  async function send(e) {
    e.preventDefault()
    if (sending.current) return
    if (!body) { setSendState({ err: 'Message is empty.' }); return }
    if (tooLong) { setSendState({ err: `Message is too long (max ${FEEDBACK_MAX} characters).` }); return }
    sending.current = true
    setSendState({ busy: true })
    try {
      const row = await sendFeedback({ studentId, sentBy: user.id, body })
      stickBottom.current = true
      setItems(list => [...list, row])
      setClock(Date.now())
      setMsg('')
      setSendState({})
    } catch (err) {
      setSendState({ err: `Not sent: ${err.message}` }) // keep the text so it can be retried
    } finally {
      sending.current = false
    }
  }

  async function remove(id) {
    if (del.busy) return
    setDel({ id, busy: true })
    try {
      await deleteFeedback(id)
      setItems(list => list.filter(m => m.id !== id))
      setConfirmId(null)
      setDel({})
    } catch (e) { setDel({ id, err: e.message }) }
  }

  return (
    <section className="adm-card ads-fb">
      <div className="ads-fb-head">
        <h2><FiSend aria-hidden="true" /> Feedback messages</h2>
        <button type="button" className="icon" onClick={refresh} disabled={reload.busy}
          aria-label="Refresh messages" title="Refresh messages">
          <FiRefreshCw aria-hidden="true" className={reload.busy ? 'spin' : ''} />
        </button>
      </div>
      {reload.err && <p className="adm-state bad adm-small">{reload.err}</p>}

      {!items.length ? <p className="adm-empty">No messages sent yet.</p> : (
        <ul className="ads-msgs" ref={listRef} aria-label="Message history">
          {items.map(m => (
            <li key={m.id}>
              <p className="ads-msg-text">{m.body}</p>
              <div className="ads-msg-meta">
                <span className="ads-msg-date">{fmtDateTime(m.created_at)}</span>
                <span className={`ads-read${m.read_at ? ' read' : ''}`}>
                  {m.read_at ? seenText(m.read_at, clock) : 'Not seen yet'}
                </span>
                {confirmId === m.id ? (
                  <span className="ads-del-ask" role="group" aria-label="Confirm delete">
                    Delete?
                    <button type="button" className="ads-del-yes" onClick={() => remove(m.id)}
                      disabled={del.busy}>{del.busy && del.id === m.id ? 'Deleting…' : 'Yes'}</button>
                    <button type="button" className="ads-del-no" disabled={del.busy && del.id === m.id}
                      onClick={() => { setConfirmId(null); setDel({}) }}>No</button>
                  </span>
                ) : (
                  <button type="button" className="ads-del" aria-label="Delete message" title="Delete message"
                    disabled={del.busy} onClick={() => { setConfirmId(m.id); setDel({}) }}>
                    <FiTrash2 aria-hidden="true" />
                  </button>
                )}
              </div>
              {del.err && del.id === m.id && <p className="adv-err adm-small">{del.err}</p>}
            </li>
          ))}
        </ul>
      )}

      <form className="ads-send" onSubmit={send}>
        <label htmlFor={`${uid}-m`} className="sr-only">Message</label>
        <textarea id={`${uid}-m`} rows={3} placeholder="Write your feedback…" value={msg}
          onChange={e => { setMsg(e.target.value); if (sendState.err) setSendState({}) }}
          disabled={sendState.busy} aria-describedby={`${uid}-c`} />
        <button type="submit" className="primary" disabled={!canSend}>
          {sendState.busy ? 'Sending…' : 'Send'}
        </button>
        <span id={`${uid}-c`} className={`ads-count${tooLong ? ' over' : ''}`} aria-live="polite">
          {body.length} / {FEEDBACK_MAX}{tooLong ? ' (too long)' : ''}
        </span>
      </form>
      {sendState.err && <p className="adm-state bad" role="alert">{sendState.err}</p>}
    </section>
  )
}
