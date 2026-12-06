// "Review Your Answers": subject chips x status filters, expandable questions with the
// correct option, explanation and video solution. Shared by Result and LiveResults.
// `result` is computeResult() output from src/lib/exam.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import supabaseClient from '../../../API/supabase'
import { embedUrl } from '../../../API/VIdeoutils'
import { displayedCorrectLetter, questionImageUrl, fmtMarks, notesLink } from '../../lib/exam'
import '../../Css/result.css'

const LETTERS = ['A', 'B', 'C', 'D']

const Svg = ({ children, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const PlayIcon = () => <Svg size={14}><polygon points="7 4 20 12 7 20 7 4" /></Svg>
const CloseIcon = () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>

const STATUS_ICON = {
  correct: <Svg size={14}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>,
  wrong: <Svg size={14}><path d="M6 6l12 12M18 6L6 18" /></Svg>,
  skipped: <Svg size={14}><path d="M6 12h12" /></Svg>,
}
const STATUS_LABEL = { correct: 'Correct', wrong: 'Wrong', skipped: 'Skipped' }

function QuestionImage({ id }) {
  const [ok, setOk] = useState(true)
  if (!ok) return null
  return <img className="rs-img" src={questionImageUrl(id)} alt="Question figure" onError={() => setOk(false)} />
}

export default function ReviewList({ result, showMarked = false, title = 'Review Your Answers' }) {
  const [filter, setFilter] = useState('all')
  const [subj, setSubj] = useState('all') // subject chip
  const [open, setOpen] = useState(null) // expanded mcq_id
  const [videos, setVideos] = useState({}) // mcq_id -> bunny guid
  const [playing, setPlaying] = useState(null)

  // "Watch solution" only where a video row exists. If the table/policy is missing, show nothing.
  const idsKey = result.rows.map(r => r.q.mcq_id).join(',')
  useEffect(() => {
    if (!idsKey) return
    let alive = true
    Promise.resolve(
      supabaseClient.from('mcq_video_solutions').select('mcq_id, bunny_video_guid').in('mcq_id', idsKey.split(','))
    )
      .then(({ data: rows, error }) => {
        if (!alive || error || !Array.isArray(rows)) return
        const map = {}
        rows.forEach(r => { if (r.bunny_video_guid) map[r.mcq_id] = r.bunny_video_guid })
        setVideos(map)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [idsKey])

  useEffect(() => {
    if (!playing) return
    const onKey = (e) => { if (e.key === 'Escape') setPlaying(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [playing])

  // Numbers stay as in the test (r.index).
  const subjectChips = result.bySubject.filter(s => s.total > 0)
  const inSubj = subj === 'all' ? result.rows : result.rows.filter(r => r.q.Subject === subj)
  const countIn = (pred) => inSubj.filter(pred).length
  const filters = [
    ['all', 'All', inSubj.length],
    ['wrong', 'Wrong', countIn(r => r.status === 'wrong')],
    ['skipped', 'Skipped', countIn(r => r.status === 'skipped')],
    ...(showMarked ? [['marked', 'Marked', countIn(r => r.marked)]] : []),
  ]
  const shown = inSubj.filter(r =>
    filter === 'all' ? true : filter === 'marked' ? r.marked : r.status === filter)
  // bySubject is already in exam order (Physics, Chemistry, Botany, Zoology, MAT)
  const groups = result.bySubject
    .map(s => ({ ...s, rows: shown.filter(r => r.q.Subject === s.subject) }))
    .filter(g => g.rows.length > 0)

  return (
    <>
      <section className="rs-card rs-review" id="rs-review" aria-labelledby="rs-review-title">
        <h2 id="rs-review-title">{title}</h2>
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
    </>
  )
}
