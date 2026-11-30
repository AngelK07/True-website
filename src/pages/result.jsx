import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import supabaseClient from '../../API/supabase'
import AppSidebar from '../../components/AppSidebar'
import { embedUrl } from '../../API/VIdeoutils'
import {
  computeResult, durationFor, normalizeQuestion, displayedCorrectLetter,
  questionImageUrl, fmtMarks, fmtDuration, notesLink, sessionTitle,
} from '../lib/exam'
import '../Css/result.css'

const LETTERS = ['A', 'B', 'C', 'D']

const Svg = ({ children, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const CheckCircle = () => <Svg size={26}><circle cx="12" cy="12" r="10" /><path d="M7.5 12.5l3 3 6-6" /></Svg>
const PlayIcon = () => <Svg size={14}><polygon points="7 4 20 12 7 20 7 4" /></Svg>
const DownIcon = () => <Svg size={16}><path d="M12 5v14M6 13l6 6 6-6" /></Svg>
const CloseIcon = () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>

const STATUS_ICON = {
  correct: <Svg size={14}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>,
  wrong: <Svg size={14}><path d="M6 6l12 12M18 6L6 18" /></Svg>,
  skipped: <Svg size={14}><path d="M6 12h12" /></Svg>,
}
const STATUS_LABEL = { correct: 'Correct', wrong: 'Wrong', skipped: 'Skipped' }

function fmtTaken(sec) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h ? `${h}h ${m}m` : `${m}m ${s}s`
}

function QuestionImage({ id }) {
  const [ok, setOk] = useState(true)
  if (!ok) return null
  return <img className="rs-img" src={questionImageUrl(id)} alt="Question figure" onError={() => setOk(false)} />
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
  const reviewMode = !!st.reviewMode

  const [loaded, setLoaded] = useState(reviewMode ? null : st)
  const [loadError, setLoadError] = useState(false)
  const [filter, setFilter] = useState('all')
  const [subj, setSubj] = useState('all') // subject chip in the review list
  const [open, setOpen] = useState(null) // expanded mcq_id
  const [videos, setVideos] = useState({}) // mcq_id -> bunny guid
  const [playing, setPlaying] = useState(null)

  useEffect(() => {
    if (!reviewMode || !st.attemptId) return
    let alive = true
    loadAttempt(st.attemptId)
      .then(d => { if (alive) setLoaded(d) })
      .catch(e => { console.error('Review load failed', e); if (alive) setLoadError(true) })
    return () => { alive = false }
  }, [reviewMode, st.attemptId])

  const data = loaded
  const result = useMemo(
    () => (data?.questions ? computeResult(data.questions, data.answers, data.marked) : null),
    [data]
  )

  // "Watch solution" only where a video row exists. If the table/policy is missing, show nothing.
  useEffect(() => {
    if (!data?.questions?.length) return
    let alive = true
    const ids = data.questions.map(q => q.mcq_id)
    Promise.resolve(
      supabaseClient.from('mcq_video_solutions').select('mcq_id, bunny_video_guid').in('mcq_id', ids)
    )
      .then(({ data: rows, error }) => {
        if (!alive || error || !Array.isArray(rows)) return
        const map = {}
        rows.forEach(r => { if (r.bunny_video_guid) map[r.mcq_id] = r.bunny_video_guid })
        setVideos(map)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [data])

  useEffect(() => {
    if (!playing) return
    const onKey = (e) => { if (e.key === 'Escape') setPlaying(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [playing])

  if (!reviewMode && !st.questions) return <Navigate to="/QuizSelection" replace />
  if (reviewMode && loadError) {
    return (
      <div className="rs-state">
        <p>Could not load this attempt.</p>
        <button type="button" className="rs-btn" onClick={() => navigate('/history')}>Back to History</button>
      </div>
    )
  }
  if (!data || !result) return <div className="rs-state"><p>Loading review…</p></div>

  const duration = data.durationSec || durationFor(data)
  // Review list: subject chip x status filter. Numbers stay as in the test (r.index).
  const subjectChips = result.bySubject.filter(s => s.total > 0)
  const inSubj = subj === 'all' ? result.rows : result.rows.filter(r => r.q.Subject === subj)
  const countIn = (pred) => inSubj.filter(pred).length
  const filters = [
    ['all', 'All', inSubj.length],
    ['wrong', 'Wrong', countIn(r => r.status === 'wrong')],
    ['skipped', 'Skipped', countIn(r => r.status === 'skipped')],
    ...(reviewMode ? [] : [['marked', 'Marked', countIn(r => r.marked)]]),
  ]
  const shown = inSubj.filter(r =>
    filter === 'all' ? true : filter === 'marked' ? r.marked : r.status === filter)
  // bySubject is already in exam order (Physics, Chemistry, Botany, Zoology, MAT)
  const groups = result.bySubject
    .map(s => ({ ...s, rows: shown.filter(r => r.q.Subject === s.subject) }))
    .filter(g => g.rows.length > 0)

  const anotherTest = () => navigate('/QuizSelection', {
    state: {
      test_type: data.test_type, subject: data.subject, chapter: data.chapter,
      section: data.section, test_label: data.test_label, count: data.count,
    },
  })

  return (
    <div className="rs-shell">
      <AppSidebar active="mcq" />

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
                <button type="button" className="rs-btn" onClick={() => navigate('/Home')}>Back to dashboard</button>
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
          <section className="rs-card rs-review" id="rs-review" aria-labelledby="rs-review-title">
            <h2 id="rs-review-title">Review Your Answers</h2>
            <div className="rs-toolbar">
              {subjectChips.length > 1 && (
                <div className="rs-subjchips" role="tablist" aria-label="Filter by subject">
                  {[{ subject: 'all', total: result.total }, ...subjectChips].map(s => (
                    <button key={s.subject} type="button" role="tab" aria-selected={subj === s.subject}
                      className={subj === s.subject ? 'active' : ''} onClick={() => setSubj(s.subject)}>
                      {s.subject === 'all' ? 'All' : s.subject} <span>{s.total}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="rs-filters" role="tablist" aria-label="Filter answers">
                {filters.map(([k, label, n]) => (
                  <button key={k} type="button" role="tab" aria-selected={filter === k}
                    className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
                    {label} <span>{n}</span>
                  </button>
                ))}
              </div>
            </div>

            {shown.length === 0 ? (
              <p className="rs-muted rs-empty">Nothing here.</p>
            ) : (
              <div className="rs-groups">
                {groups.map(g => (
                <div key={g.subject} className="rs-group">
                <h3 className="rs-group-head">
                  <span>{g.subject}</span>
                  <small>— {fmtMarks(g.correct)}/{g.total} correct, {g.wrong} wrong, {g.skipped} skipped</small>
                </h3>
                <ul className="rs-list">
                {g.rows.map(r => {
                  const q = r.q
                  const isOpen = open === q.mcq_id
                  const guid = videos[q.mcq_id]
                  return (
                    <li key={q.mcq_id} className={`rs-item ${r.status}`}>
                      <div className="rs-item-row">
                        <span className={`rs-icon ${r.status}`} title={STATUS_LABEL[r.status]}>
                          {STATUS_ICON[r.status]}
                          <span className="rs-sr">{STATUS_LABEL[r.status]}</span>
                        </span>
                        <span className="rs-qno">{r.index + 1}</span>
                        <button type="button" className="rs-qtext" aria-expanded={isOpen}
                          onClick={() => setOpen(isOpen ? null : q.mcq_id)}>
                          {q.Questions}
                        </button>
                        <span className="rs-ans" title={q.correct_answer || ''}>{displayedCorrectLetter(q)}</span>
                        <span className="rs-links">
                          <Link to={notesLink(q.Subject, q.Chapter)}>Read notes: {q.Chapter || q.Subject}</Link>
                          {guid && (
                            <button type="button" className="rs-watch" onClick={() => setPlaying(guid)}>
                              <PlayIcon /> Watch solution
                            </button>
                          )}
                        </span>
                      </div>

                      {isOpen && (
                        <div className="rs-detail">
                          <p className="rs-full">{q.Questions}</p>
                          <QuestionImage id={q.mcq_id} />
                          <ul className="rs-opts">
                            {q.options.map((opt, i) => {
                              const isCorrect = opt === q.correct_answer
                              const isMine = opt === r.selected
                              return (
                                <li key={i} className={`${isCorrect ? 'correct' : ''} ${isMine && !isCorrect ? 'mine' : ''}`}>
                                  <b>{LETTERS[i]}</b> {opt}
                                  {isCorrect && <em>Correct</em>}
                                  {isMine && !isCorrect && <em>Your answer</em>}
                                </li>
                              )
                            })}
                          </ul>
                          {r.status === 'skipped' && <p className="rs-muted">You skipped this question.</p>}
                          {q.Explanation && (
                            <div className="rs-expl"><strong>Explanation</strong><p>{q.Explanation}</p></div>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
                </ul>
                </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {playing && (
        <div className="rs-overlay" onClick={() => setPlaying(null)}>
          <div className="rs-video" role="dialog" aria-modal="true" aria-label="Video solution" onClick={e => e.stopPropagation()}>
            <button type="button" className="rs-video-x" aria-label="Close" onClick={() => setPlaying(null)}><CloseIcon /></button>
            <div className="rs-video-frame">
              <iframe src={embedUrl(playing)} title="Video solution" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
