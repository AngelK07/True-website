// Live tab on QuizSelection: the next live test(s) as cards + the tests this student took.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fmtMarks } from '../../lib/exam'
import {
  rpcWithClock, serverNow, liveState, fmtDate, fmtShortDate, fmtCountdown, fmtResultsAt, fmtNpr, fmtTime,
} from '../../lib/live'
import LivePaymentForm from './LivePaymentForm'
import { CalendarIcon, ClockIcon, ArrowIcon, InfoIcon } from './icons'
import '../../Css/LiveTest.css'

function Badge({ state }) {
  const map = {
    live: ['LIVE', 'live'],
    submitted: ['Submitted', 'grey'],
    results: ['Results Out', 'green'],
    missed: ['Ended', 'grey'],
  }
  const [label, cls] = map[state] || ['Upcoming', 'green']
  return <span className={`lt-badge ${cls}`}>{label}</span>
}

export function LiveCard({ t, now, onPay, onOpen, onResults }) {
  const state = liveState(t, now)
  const start = Date.parse(t.start_at)
  const end = Date.parse(t.end_at)
  const priceLine = t.price > 0 ? fmtNpr(t.price) : 'Free'

  let line = null
  let action = null
  switch (state) {
    case 'unpaid':
      line = <p className="lt-line"><ClockIcon /> Starts in {fmtCountdown(start - now)}</p>
      action = (
        <>
          <p className="lt-note">{priceLine} · pay by {fmtTime(t.payment_deadline)}, {fmtShortDate(t.payment_deadline)}</p>
          <button type="button" className="qs-btn block" onClick={() => onPay(t)}>Pay {fmtNpr(t.price)}</button>
        </>
      )
      break
    case 'pending':
      line = <p className="lt-line"><ClockIcon /> {now >= start ? `Ends in ${fmtCountdown(end - now)}` : `Starts in ${fmtCountdown(start - now)}`}</p>
      action = <p className="lt-status wait">Payment under review</p>
      break
    case 'rejected':
      line = <p className="lt-line"><ClockIcon /> Starts in {fmtCountdown(start - now)}</p>
      action = (
        <>
          <p className="lt-status bad">Payment rejected — submit again</p>
          <button type="button" className="qs-btn block" onClick={() => onPay(t)}>Submit payment again</button>
        </>
      )
      break
    case 'closed':
      line = <p className="lt-line"><ClockIcon /> {now >= start ? `Ends in ${fmtCountdown(end - now)}` : `Starts in ${fmtCountdown(start - now)}`}</p>
      action = <p className="lt-status muted">Payment closed</p>
      break
    case 'upcoming':
      line = <p className="lt-line"><ClockIcon /> Starts in {fmtCountdown(start - now)}</p>
      action = <button type="button" className="qs-btn ghost block" onClick={() => onOpen(t)}>View instructions</button>
      break
    case 'live':
      line = <p className="lt-line urgent"><ClockIcon /> Ends in {fmtCountdown(end - now)}</p>
      action = (
        <button type="button" className="qs-btn block" onClick={() => onOpen(t)}>
          {t.attempt_started ? 'Resume' : 'Join'}
        </button>
      )
      break
    case 'submitted':
      line = <p className="lt-line"><ClockIcon /> Submitted. Results at {fmtResultsAt(t)}</p>
      break
    case 'missed':
      line = <p className="lt-line">This test has ended.</p>
      break
    case 'results':
      line = (
        <p className="lt-score">
          Your Score: <strong>{t.score == null ? '—' : fmtMarks(Number(t.score))} / {t.question_count}</strong>
          <span>Rank: {t.rank ?? '—'} / {t.participants ?? '—'}</span>
        </p>
      )
      action = <button type="button" className="qs-btn block" onClick={() => onResults(t)}>View Results</button>
      break
    default:
  }

  return (
    <article className={`lt-card ${state}`}>
      <div className="lt-card-top">
        <span className="lt-cal"><CalendarIcon /></span>
        <Badge state={state} />
        {state !== 'results' && state !== 'submitted' && <span className="lt-price">{priceLine}</span>}
      </div>
      <h3>{t.title}</h3>
      <p className="lt-date">{fmtDate(t.start_at)} · {fmtTime(t.start_at)}–{fmtTime(t.end_at)}</p>
      {line}
      {action && <div className="lt-action">{action}</div>}
    </article>
  )
}

export default function LiveTestPanel() {
  const navigate = useNavigate()
  const [data, setData] = useState(null) // { tests, offset }
  const [error, setError] = useState('')
  const [, setTick] = useState(0)
  const [paying, setPaying] = useState(null)

  // Bump `reload` to fetch again; the fetch itself runs in an effect.
  const [reload, setReload] = useState(0)
  const load = useCallback(() => setReload(n => n + 1), [])
  useEffect(() => {
    let alive = true
    rpcWithClock('get_my_live_tests')
      .then(({ data: d, offset }) => {
        if (!alive) return
        setData({ tests: d?.tests || [], offset })
        setError('')
      })
      .catch(e => {
        console.error('Live tests load failed', e)
        if (alive) setError(e.message)
      })
    return () => { alive = false }
  }, [reload])

  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 1000)
    return () => clearInterval(t)
  }, [])

  const now = serverNow(data?.offset)
  const tests = data?.tests || []

  // When a card crosses a boundary (starts, ends, results open), ask the server again.
  const stateKey = tests.map(t => liveState(t, now)).join()
  const prevKey = useRef('')
  useEffect(() => {
    if (prevKey.current && prevKey.current !== stateKey) load()
    prevKey.current = stateKey
  }, [stateKey, load])

  if (error && !data) {
    return (
      <div className="qs-state-row">
        <p className="qs-state">Could not load live tests. {error}</p>
        <button type="button" className="qs-btn ghost small" onClick={load}>Retry</button>
      </div>
    )
  }
  if (!data) return <p className="qs-state">Loading…</p>

  // Cards: everything not finished yet. With nothing coming up, the latest result stays on top.
  const byStartDesc = (a, b) => Date.parse(b.start_at) - Date.parse(a.start_at)
  let current = tests
    .filter(t => !['results', 'missed'].includes(liveState(t, now)))
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))
  if (current.length === 0) {
    const latest = tests.filter(t => liveState(t, now) === 'results').sort(byStartDesc)[0]
    if (latest) current = [latest]
  }
  const past = tests
    .filter(t => !current.includes(t) && t.attempt_started)
    .sort(byStartDesc)

  const open = (t) => navigate(`/live-test/${t.id}`)
  const results = (t) => navigate(`/live-test/${t.id}/results`)

  return (
    <div className="lt-panel">
      <section aria-labelledby="lt-next-title">
        <h2 id="lt-next-title" className="lt-h2">Next live test</h2>
        {current.length === 0 ? (
          <p className="lt-empty">No live test scheduled right now. Live tests run on Saturdays, 12:00–2:00 PM (Nepal time).</p>
        ) : (
          <div className="lt-cards">
            {current.map(t => (
              <LiveCard key={t.id} t={t} now={now} onPay={setPaying} onOpen={open} onResults={results} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="lt-past-title">
        <h2 id="lt-past-title" className="lt-h2">Your past live tests</h2>
        {past.length === 0 ? (
          <p className="lt-empty">Tests you take will show here with your score and rank.</p>
        ) : (
          <ul className="lt-past">
            {past.map(t => {
              const state = liveState(t, now)
              return (
                <li key={t.id}>
                  <div className="lt-past-main">
                    <strong>{t.title}</strong>
                    <span>{fmtShortDate(t.start_at)}</span>
                  </div>
                  {state === 'results' ? (
                    <>
                      <span className="lt-past-stat"><small>Score</small>{t.score == null ? '—' : fmtMarks(Number(t.score))} / {t.question_count}</span>
                      <span className="lt-past-stat"><small>Rank</small>{t.rank ?? '—'} / {t.participants ?? '—'}</span>
                      <button type="button" className="qs-btn small" onClick={() => results(t)}>View results <ArrowIcon /></button>
                    </>
                  ) : (
                    <span className="lt-past-wait">Results at {fmtResultsAt(t)}</span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <p className="qs-info">
        <InfoIcon />
        <span>Same paper for everyone · one attempt · <strong>−0.25</strong> per wrong answer. Results, answers and the leaderboard open after the test ends.</span>
      </p>

      {paying && (
        <LivePaymentForm
          test={paying}
          onClose={() => setPaying(null)}
          onDone={() => { setPaying(null); load() }}
        />
      )}
    </div>
  )
}
