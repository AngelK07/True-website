import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import supabaseClient from '../../API/supabase'
import AppSidebar from '../../components/AppSidebar'
import ReviewList from '../components/exam/ReviewList'
import {
  computeResult, durationFor, normalizeQuestion,
  fmtMarks, fmtDuration, notesLink, sessionTitle,
} from '../lib/exam'
import '../Css/result.css'

const Svg = ({ children, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const CheckCircle = () => <Svg size={26}><circle cx="12" cy="12" r="10" /><path d="M7.5 12.5l3 3 6-6" /></Svg>
const DownIcon = () => <Svg size={16}><path d="M12 5v14M6 13l6 6 6-6" /></Svg>

function fmtTaken(sec) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h ? `${h}h ${m}m` : `${m}m ${s}s`
}

/* Load a saved attempt for History → Review. Same shape as a fresh result. */
async function loadAttempt(attemptId) {
  const { data: attempt, error: e1 } = await supabaseClient
    .from('quiz_attempts').select('*').eq('attempt_id', attemptId).single()
  if (e1) throw e1
  const { data: rows, error: e2 } = await supabaseClient
    .from('attempt_answers').select('answer_id, mcq_id, selected')
    .eq('attempt_id', attemptId).order('answer_id', { ascending: true })
  if (e2) throw e2
  const ids = rows.map(r => r.mcq_id)
  const { data: mcqs, error: e3 } = await supabaseClient.from('mcq').select('*').in('mcq_id', ids)
  if (e3) throw e3

  const byId = new Map(mcqs.map(m => [m.mcq_id, m]))
  // Option order from the test isn't stored, so review shows the printed A-D order.
  const questions = rows.filter(r => byId.has(r.mcq_id)).map(r => normalizeQuestion(byId.get(r.mcq_id)))
  const answers = {}
  rows.forEach(r => { if (r.selected != null) answers[r.mcq_id] = r.selected })

  return {
    questions,
    answers,
    marked: {},
    timeTaken: attempt.time_taken || 0,
    test_type: attempt.test_type,
    subject: attempt.subject,
    chapter: attempt.chapter,
    section: attempt.section,
    test_label: attempt.test_label,
    count: attempt.total,
    durationSec: durationFor({ test_type: attempt.test_type, test_label: attempt.test_label, count: attempt.total }),
    saved: true,
  }
}

export default function Result() {
  const location = useLocation()
  const navigate = useNavigate()
  const st = location.state || {}
  // /result/:attemptId (History → Review) loads a saved attempt from the DB.
  // Plain /result keeps using the just-finished test passed in router state.
  const { attemptId: paramId } = useParams()
  const attemptId = paramId || st.attemptId
  const reviewMode = !!paramId || !!st.reviewMode

  const [loaded, setLoaded] = useState(reviewMode ? null : st)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    if (!reviewMode || !attemptId) return
    let alive = true
    loadAttempt(attemptId)
      .then(d => { if (alive) setLoaded(d) })
      .catch(e => { console.error('Review load failed', e); if (alive) setLoadError(true) })
    return () => { alive = false }
  }, [reviewMode, attemptId])

  const data = loaded
  const result = useMemo(
    () => (data?.questions ? computeResult(data.questions, data.answers, data.marked) : null),
    [data]
  )

  if (!reviewMode && !st.questions) return <Navigate to="/QuizSelection" replace />
  if (reviewMode && (loadError || !attemptId)) {
    return (
      <div className="rs-state">
        <p>Could not load this attempt.</p>
        <button type="button" className="rs-btn" onClick={() => navigate('/history')}>Back to History</button>
      </div>
    )
  }
  if (!data || !result) return <div className="rs-state"><p>Loading review…</p></div>

  const duration = data.durationSec || durationFor(data)
  const anotherTest = () => navigate('/QuizSelection', {
    state: {
      test_type: data.test_type, subject: data.subject, chapter: data.chapter,
      section: data.section, test_label: data.test_label, count: data.count,
    },
  })

  return (
    <div className="rs-shell">
      <AppSidebar active={reviewMode ? 'history' : 'mcq'} />

      <main className="rs-main">
        <header className="rs-head">
          <div className="rs-head-title">
            <span className="rs-done"><CheckCircle /></span>
            <div>
              <h1>{reviewMode ? 'Attempt review' : 'Test completed'}</h1>
              <p>
                {sessionTitle(data)}
                {data.autoSubmitted ? ' · submitted automatically when time ran out' : ''}
              </p>
            </div>
          </div>
          <div className="rs-head-actions">
            {reviewMode ? (
              <button type="button" className="rs-btn" onClick={() => navigate('/history')}>Back to History</button>
            ) : (
              <>
                <button type="button" className="rs-btn ghost" onClick={anotherTest}>Take another test</button>
                <button type="button" className="rs-btn" onClick={() => navigate('/dashboard')}>Back to dashboard</button>
              </>
            )}
          </div>
        </header>

        {data.saved === false && (
          <p className="rs-note" role="status">{data.saveNote || 'This attempt was not saved to your history.'}</p>
        )}

        <div className="rs-row rs-row-top">
          {/* ---------- summary ---------- */}
          <section className="rs-card rs-summary" aria-label="Summary">
            <div className="rs-stat rs-stat-score">
              <strong>{fmtMarks(result.score)} / {result.total}</strong>
              <span>Score</span>
            </div>
            <div className="rs-stat">
              <strong>{fmtMarks(result.negative)}</strong>
              <span>Marks Lost<br />(Negative)</span>
            </div>
            <div className="rs-stat">
              <strong>{fmtTaken(data.timeTaken || 0)}</strong>
              <span>Time Taken<br />(of {fmtDuration(duration)})</span>
            </div>
            <p className="rs-breakdown">
              <span className="c">{result.correct} correct</span> ·
              <span className="w"> {result.wrong} wrong</span> ·
              <span> {result.skipped} skipped</span>
            </p>
          </section>

          {/* ---------- subject performance ---------- */}
          <section className="rs-card rs-subjects" aria-labelledby="rs-subj-title">
            <h2 id="rs-subj-title">Subject-wise Performance</h2>
            <div className="rs-subj-grid">
              {result.bySubject.map(s => (
                <div key={s.subject} className="rs-subj">
                  <div className="rs-subj-top">
                    <span>{s.subject}</span>
                    <strong>{fmtMarks(s.score)} / {s.total}</strong>
                  </div>
                  <div className="rs-bar" aria-hidden="true">
                    <span style={{ width: `${Math.max(0, Math.min(100, (s.score / s.total) * 100))}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <button type="button" className="rs-btn block rs-jump"
          onClick={() => document.getElementById('rs-review')?.scrollIntoView({ behavior: 'smooth' })}>
          View Full Review <DownIcon />
        </button>

        <div className="rs-row rs-row-bottom">
          {/* ---------- weakest chapters ---------- */}
          <section className="rs-card rs-weak" aria-labelledby="rs-weak-title">
            <h2 id="rs-weak-title">Weakest Chapters</h2>
            {result.weakest.length === 0 ? (
              <p className="rs-muted">No marks lost to wrong answers. Nice work.</p>
            ) : (
              <ol>
                {result.weakest.map(c => (
                  <li key={`${c.subject}|${c.chapter}`}>
                    <span>
                      <strong>{c.chapter || 'Unknown chapter'}</strong> – {fmtMarks(c.lost)} marks lost
                      <small>{c.subject} · {c.wrong} wrong</small>
                    </span>
                    <Link to={notesLink(c.subject, c.chapter)}>Read notes</Link>
                  </li>
                ))}
              </ol>
            )}
            <p className="rs-muted rs-small">Marks lost = the mark you missed + the 0.25 penalty for each wrong answer.</p>
          </section>

          {/* ---------- review ---------- */}
          <ReviewList result={result} showMarked={!reviewMode} />
        </div>
      </main>

    </div>
  )
}
