import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/authProvider'
import supabaseClient from '../../API/supabase'
import AppSidebar from '../../components/AppSidebar'
import { SUBJECTS, fmtMarks } from '../lib/exam'
import '../Css/History.css'

const PAGE_SIZE = 20
const ANSWER_PAGE = 1000 // PostgREST caps a response at 1000 rows

// quiz_attempts.test_type -> tab. Values come from Quiz.jsx (chapter, cee_mock, CEE, weekly).
// Live tests are stored in live_test_attempts, not quiz_attempts, so 'live' matches nothing yet.
const TYPE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'practice', label: 'Practice', types: ['chapter'] },
  { key: 'mock', label: 'Mock', types: ['cee_mock', 'CEE', 'weekly'] },
  { key: 'live', label: 'Live', types: ['live'] },
]
const MOCK_TYPES = TYPE_TABS.find(t => t.key === 'mock').types

function badgeOf(testType) {
  const tab = TYPE_TABS.find(t => t.types?.includes(testType))
  return tab ? { key: tab.key, label: tab.label } : { key: 'test', label: 'Test' }
}

function titleOf(a) {
  if (a.test_type === 'cee_mock') {
    if (a.total === 200) return 'Full Mock — 200 Q'
    if (a.total === 100) return 'Half Mock — 100 Q'
    return `Mock — ${a.total} Q`
  }
  // For these two the label is just the paper number/name
  if (a.test_type === 'CEE') return a.test_label ? `Model Paper ${a.test_label}` : 'Model Paper'
  if (a.test_type === 'weekly') return a.test_label ? `Weekly Test ${a.test_label}` : 'Weekly Test'
  if (a.test_label) return a.test_label
  return [a.subject, a.chapter].filter(Boolean).join(' · ') || 'Test'
}

const fmtDate = (s, withYear = true) =>
  new Date(s).toLocaleDateString('en-GB', withYear
    ? { day: 'numeric', month: 'short', year: 'numeric' }
    : { day: 'numeric', month: 'short' })

function fmtTime(sec) {
  if (sec == null) return '—'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

const pctOf = (a) => (a.total ? (a.score / a.total) * 100 : 0)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

/* ---------- data ---------- */

async function fetchPage(userId, { type, subject, sort }, from) {
  const asc = sort === 'asc'
  let q = supabaseClient
    .from('quiz_attempts')
    .select('attempt_id, score, total, time_taken, attempted_at, test_type, test_label, subject, chapter, section')
    .eq('user_id', userId)
  const tab = TYPE_TABS.find(t => t.key === type)
  if (tab?.types) q = q.in('test_type', tab.types)
  if (subject !== 'all') q = q.eq('subject', subject)
  // One extra row tells us whether there is a next page
  const { data, error } = await q
    .order('attempted_at', { ascending: asc })
    .order('attempt_id', { ascending: asc })
    .range(from, from + PAGE_SIZE)
  if (error) throw error

  const rows = data.slice(0, PAGE_SIZE)
  const counts = await fetchCounts(rows.map(r => r.attempt_id))
  return { rows, counts, hasMore: data.length > PAGE_SIZE }
}

// One .in() query for the whole page. 20 full mocks = 4000 answer rows, so it is read in
// 1000-row ranges of that same query.
async function fetchCounts(ids) {
  const counts = {}
  if (!ids.length) return counts
  for (let from = 0; ; from += ANSWER_PAGE) {
    const { data, error } = await supabaseClient
      .from('attempt_answers')
      .select('attempt_id, selected, is_correct')
      .in('attempt_id', ids)
      .order('answer_id', { ascending: true })
      .range(from, from + ANSWER_PAGE - 1)
    if (error) throw error
    data.forEach(r => {
      const c = counts[r.attempt_id] || (counts[r.attempt_id] = { c: 0, w: 0, s: 0 })
      if (r.selected == null) c.s += 1
      else if (r.is_correct) c.c += 1
      else c.w += 1
    })
    if (data.length < ANSWER_PAGE) break
  }
  return counts
}

// Every attempt, few columns: for the summary cards and the trend chart.
async function fetchSummary(userId) {
  const items = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseClient
      .from('quiz_attempts')
      .select('score, total, test_type, test_label, attempted_at')
      .eq('user_id', userId)
      .order('attempted_at', { ascending: true })
      .range(from, from + 999)
    if (error) throw error
    items.push(...data)
    if (data.length < 1000) break
  }
  return items
}

/* ---------- pieces ---------- */

function TrendChart({ items }) {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pts = items.slice(-10)
  const H = 210
  const pad = { l: 42, r: 14, t: 12, b: 30 }
  const plotW = Math.max(0, width - pad.l - pad.r)
  const plotH = H - pad.t - pad.b
  const n = pts.length
  const x = (i) => pad.l + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1))
  const y = (p) => pad.t + (1 - clamp(p, 0, 100) / 100) * plotH // negatives sit on 0% here only
  const step = width < 520 ? 3 : 1 // fewer date labels on narrow screens; always keep the latest

  return (
    <section className="hs-card hs-trend" aria-labelledby="hs-trend-title">
      <h2 id="hs-trend-title">Score Trend</h2>
      <div className="hs-trend-box" ref={ref}>
        {width > 0 && (
          <svg width={width} height={H} role="img"
            aria-label={`Score percentage for your last ${n} tests, oldest to newest`}>
            {[0, 25, 50, 75, 100].map(g => (
              <g key={g}>
                <line className="hs-grid" x1={pad.l} x2={width - pad.r} y1={y(g)} y2={y(g)} />
                <text className="hs-axis" x={pad.l - 8} y={y(g)} dy="0.32em" textAnchor="end">{g}%</text>
              </g>
            ))}
            {pts.map((p, i) => (n - 1 - i) % step === 0 && (
              <text key={i} className="hs-axis" x={x(i)} y={H - 8} textAnchor="middle">
                {fmtDate(p.attempted_at, false)}
              </text>
            ))}
            <polyline className="hs-line" points={pts.map((p, i) => `${x(i)},${y(pctOf(p))}`).join(' ')} />
            {pts.map((p, i) => (
              <circle key={i} className="hs-dot" cx={x(i)} cy={y(pctOf(p))} r="4">
                <title>{`${fmtDate(p.attempted_at)} · ${pctOf(p).toFixed(1)}%`}</title>
              </circle>
            ))}
          </svg>
        )}
      </div>
    </section>
  )
}

function AttemptRow({ a, counts, onReview }) {
  const badge = badgeOf(a.test_type)
  const fill = a.total ? clamp((a.score / a.total) * 100, 0, 100) : 0
  return (
    <li className="hs-row">
      <span className={`hs-badge ${badge.key}`}>{badge.label}</span>
      <div className="hs-info">
        <h3>{titleOf(a)}</h3>
        <p>{fmtDate(a.attempted_at)} · {fmtTime(a.time_taken)}</p>
      </div>
      <div className="hs-score">
        <strong>{fmtMarks(a.score)} / {a.total}</strong>
        <div className="hs-bar" aria-hidden="true"><span style={{ width: `${fill}%` }} /></div>
      </div>
      <p className="hs-counts">
        {counts
          ? <>C: {counts.c} <i>|</i> W: {counts.w} <i>|</i> S: {counts.s}</>
          : <>C: — <i>|</i> W: — <i>|</i> S: —</>}
      </p>
      <button type="button" className="hs-btn small" onClick={onReview}>Review</button>
    </li>
  )
}

const SkeletonRows = () => (
  <ul className="hs-list" aria-busy="true" aria-label="Loading tests">
    {Array.from({ length: 4 }).map((_, i) => <li key={i} className="hs-row hs-skel" />)}
  </ul>
)

/* ---------- page ---------- */

const LOADING_LIST = { rows: [], counts: {}, hasMore: false, status: 'loading', loadingMore: false, moreError: false }

export default function History() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const userId = user?.id

  const [filters, setFilters] = useState({ type: 'all', subject: 'all', sort: 'desc' })
  const [list, setList] = useState(LOADING_LIST)
  const [summary, setSummary] = useState({ status: 'loading', items: [] })
  const [reloadKey, setReloadKey] = useState(0)
  const reqRef = useRef(0) // drops responses for filters that are no longer selected

  useEffect(() => {
    if (!userId) return
    const id = ++reqRef.current
    fetchPage(userId, filters, 0)
      .then(res => { if (reqRef.current === id) setList({ ...LOADING_LIST, ...res, status: 'ready' }) })
      .catch(e => {
        console.error('History load failed', e)
        if (reqRef.current === id) setList({ ...LOADING_LIST, status: 'error' })
      })
  }, [userId, filters, reloadKey])

  useEffect(() => {
    if (!userId) return
    let alive = true
    fetchSummary(userId)
      .then(items => { if (alive) setSummary({ status: 'ready', items }) })
      .catch(e => {
        console.error('History summary failed', e)
        if (alive) setSummary({ status: 'error', items: [] })
      })
    return () => { alive = false }
  }, [userId, reloadKey])

  const changeFilter = (patch) => {
    setFilters(f => ({ ...f, ...patch }))
    setList(LOADING_LIST)
  }

  const retry = () => {
    setList(LOADING_LIST)
    setSummary({ status: 'loading', items: [] })
    setReloadKey(k => k + 1)
  }

  const loadMore = useCallback(() => {
    const id = reqRef.current
    setList(l => ({ ...l, loadingMore: true, moreError: false }))
    fetchPage(userId, filters, list.rows.length)
      .then(res => {
        if (reqRef.current !== id) return
        setList(l => {
          const seen = new Set(l.rows.map(r => r.attempt_id))
          return {
            ...l,
            rows: [...l.rows, ...res.rows.filter(r => !seen.has(r.attempt_id))],
            counts: { ...l.counts, ...res.counts },
            hasMore: res.hasMore,
            loadingMore: false,
          }
        })
      })
      .catch(e => {
        console.error('Load more failed', e)
        if (reqRef.current === id) setList(l => ({ ...l, loadingMore: false, moreError: true }))
      })
  }, [userId, filters, list.rows.length])

  /* ---------- derived ---------- */

  const items = summary.items
  const filtersActive = filters.type !== 'all' || filters.subject !== 'all'
  const noneAtAll =
    (summary.status === 'ready' && items.length === 0) ||
    (list.status === 'ready' && list.rows.length === 0 && !filtersActive)

  const avg = items.length ? items.reduce((s, a) => s + pctOf(a), 0) / items.length : null
  const fullMocks = items.filter(a => MOCK_TYPES.includes(a.test_type) && a.total === 200)
  const best = fullMocks.length ? Math.max(...fullMocks.map(a => a.score)) : null
  const sumVal = (v) => (summary.status === 'ready' ? v : '—')

  const initial = (user?.email?.[0] || 'U').toUpperCase()

  return (
    <div className="hs-shell">
      <AppSidebar active="history" />

      <main className="hs-main">
        <header className="hs-head">
          <div>
            <h1>Test History</h1>
            <p>Your past practice, mock and live tests</p>
          </div>
          <span className="hs-avatar" aria-hidden="true">{initial}</span>
        </header>

        {noneAtAll ? (
          <section className="hs-card hs-empty">
            <h2>No tests yet</h2>
            <p>Your finished tests will show up here.</p>
            <button type="button" className="hs-btn" onClick={() => navigate('/QuizSelection')}>
              Start a practice test
            </button>
          </section>
        ) : (
          <>
            <div className="hs-stats">
              <div className="hs-card hs-stat">
                <span>Tests taken</span>
                <strong>{sumVal(items.length)}</strong>
              </div>
              <div className="hs-card hs-stat">
                <span>Average score %</span>
                <strong>{sumVal(avg == null ? '—' : `${Number(avg.toFixed(1))}%`)}</strong>
              </div>
              <div className="hs-card hs-stat">
                <span>Best score</span>
                <strong>{sumVal(best == null ? '—' : `${fmtMarks(best)} / 200`)}</strong>
                {summary.status === 'ready' && best == null && <small>Take a full mock</small>}
              </div>
            </div>

            {items.length >= 2 && <TrendChart items={items} />}

            <div className="hs-toolbar">
              <div className="hs-scroll hs-types" role="tablist" aria-label="Test type">
                {TYPE_TABS.map(t => (
                  <button key={t.key} type="button" role="tab" aria-selected={filters.type === t.key}
                    className={filters.type === t.key ? 'active' : ''}
                    onClick={() => filters.type !== t.key && changeFilter({ type: t.key })}>
                    {t.label}
                  </button>
                ))}
              </div>
              <span className="hs-divider" aria-hidden="true" />
              <div className="hs-scroll hs-subjects" role="group" aria-label="Subject">
                {['all', ...SUBJECTS].map(s => (
                  <button key={s} type="button" aria-pressed={filters.subject === s}
                    className={filters.subject === s ? 'active' : ''}
                    onClick={() => filters.subject !== s && changeFilter({ subject: s })}>
                    {s === 'all' ? 'All' : s}
                  </button>
                ))}
              </div>
              <span className="hs-divider" aria-hidden="true" />
              <div className="hs-select">
                <select aria-label="Sort" value={filters.sort}
                  onChange={e => changeFilter({ sort: e.target.value })}>
                  <option value="desc">Newest first</option>
                  <option value="asc">Oldest first</option>
                </select>
              </div>
            </div>

            {list.status === 'loading' ? <SkeletonRows /> : list.status === 'error' ? (
              <div className="hs-card hs-error" role="alert">
                <p>Could not load your test history.</p>
                <button type="button" className="hs-btn small" onClick={retry}>Retry</button>
              </div>
            ) : list.rows.length === 0 ? (
              <p className="hs-card hs-none">No tests match these filters</p>
            ) : (
              <>
                <ul className="hs-list">
                  {list.rows.map(a => (
                    <AttemptRow key={a.attempt_id} a={a} counts={list.counts[a.attempt_id]}
                      onReview={() => navigate(`/result/${a.attempt_id}`)} />
                  ))}
                </ul>
                {list.moreError && <p className="hs-more-error" role="alert">Could not load more tests.</p>}
                {list.hasMore && (
                  <button type="button" className="hs-more" disabled={list.loadingMore} onClick={loadMore}>
                    {list.loadingMore ? 'Loading…' : list.moreError ? 'Retry' : 'Load more'}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}
