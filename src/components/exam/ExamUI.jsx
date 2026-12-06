// Test-screen building blocks shared by Quiz (practice/mock/papers) and LiveQuiz.
// Markup and class names are the ones Quiz.jsx always used, styled by Css/Quiz.css.
import { useEffect, useRef, useState } from 'react'
import { SUBJECTS, questionImageUrl } from '../../lib/exam'
import '../../Css/Quiz.css'

const LETTERS = ['A', 'B', 'C', 'D']

/* ---------- icons ---------- */

const Svg = ({ children, size = 18, fill = 'none' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
export const ClockIcon = () => <Svg size={20}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>
export const BackIcon = () => <Svg><path d="M19 12H5M11 6l-6 6 6 6" /></Svg>
export const NextIcon = () => <Svg size={16}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
export const WarnIcon = () => <Svg size={14}><path d="M12 3l10 18H2z" /><path d="M12 10v4M12 17h.01" /></Svg>
export const CloseIcon = () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>
export const ChevronIcon = () => <Svg size={16}><path d="M6 9l6 6 6-6" /></Svg>
const BookmarkIcon = ({ filled }) => <Svg size={16} fill={filled ? 'currentColor' : 'none'}><path d="M6 3h12v18l-6-4-6 4z" /></Svg>

/* ---------- small pieces ---------- */

export function QuestionImage({ id }) {
  const [ok, setOk] = useState(true)
  if (!ok) return null
  return (
    <div className="qz-img-wrap">
      <img src={questionImageUrl(id)} alt="Question figure" className="qz-img" onError={() => setOk(false)} />
    </div>
  )
}

export function Modal({ title, children, onClose, labelledBy = 'qz-modal-title' }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="qz-overlay" onClick={onClose}>
      <div className="qz-modal" role="dialog" aria-modal="true" aria-labelledby={labelledBy} onClick={e => e.stopPropagation()}>
        {onClose && (
          <button type="button" className="qz-modal-x" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        )}
        <h2 id={labelledBy}>{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function Screen({ title, children, spinner }) {
  return (
    <div className="qz-screen">
      <div className="qz-screen-card">
        {spinner && <div className="qz-spinner" aria-hidden="true" />}
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  )
}

/* ---------- the test workspace ---------- */

/**
 * Subject tabs, question card, palette, desktop nav and mobile dock.
 * The parent owns the state; this only renders it.
 *
 * questions:  [{ mcq_id, Subject, Questions, options: [text x4] }]
 * answers:    { [mcq_id]: anything non-null when answered }
 * selectedIndex: index into the current question's options, or -1
 * onMove(i):  go to question i (parent marks it visited)
 */
export function ExamWorkspace({
  questions, current, answers, marked, visited, selectedIndex,
  onMove, onChoose, onClear, onToggleMark, onSubmit, top, children,
}) {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const stripRef = useRef(null)

  // Keep the current chip visible in the mobile strip
  useEffect(() => {
    const el = stripRef.current?.querySelector('.qz-chip.current')
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [current])

  const q = questions[current]
  if (!q) return null

  const goTo = (i) => { onMove(i); setPaletteOpen(false) }
  const prev = () => onMove(Math.max(0, current - 1))
  const next = () => onMove(Math.min(questions.length - 1, current + 1))

  const rank = (s) => (SUBJECTS.includes(s) ? SUBJECTS.indexOf(s) : SUBJECTS.length)
  const subjects = [...new Set(questions.map(x => x.Subject))].sort((a, b) => rank(a) - rank(b))
  const subjectStats = subjects.map(s => {
    const list = questions.filter(x => x.Subject === s)
    return { subject: s, total: list.length, answered: list.filter(x => answers[x.mcq_id] != null).length }
  })
  const currentSubject = q.Subject
  const paletteIdx = questions.map((x, i) => (x.Subject === currentSubject ? i : -1)).filter(i => i >= 0)

  const switchSubject = (s) => {
    const idx = questions.findIndex(x => x.Subject === s && answers[x.mcq_id] == null)
    goTo(idx >= 0 ? idx : questions.findIndex(x => x.Subject === s))
  }

  const chipClass = (i) => {
    const id = questions[i].mcq_id
    const st = marked[id] ? 'marked' : answers[id] != null ? 'answered' : visited[id] ? 'unanswered' : 'not-visited'
    return `qz-chip ${st} ${i === current ? 'current' : ''}`
  }

  const isMarked = !!marked[q.mcq_id]
  const statLabel = (s) => `${s.subject} ${s.answered}/${s.total}`

  const legend = (
    <ul className="qz-legend">
      <li><span className="qz-dot answered" />Answered</li>
      <li><span className="qz-dot unanswered" />Not Answered</li>
      <li><span className="qz-dot marked" />Marked</li>
      <li><span className="qz-dot not-visited" />Not Visited</li>
    </ul>
  )
  const grid = (
    <div className="qz-grid" aria-label={`${currentSubject} questions`}>
      {paletteIdx.map(i => (
        <button key={i} type="button" className={chipClass(i)} onClick={() => goTo(i)}
          aria-label={`Question ${i + 1}`} aria-current={i === current ? 'true' : undefined}>
          {i + 1}
        </button>
      ))}
    </div>
  )

  return (
    <>
      <div className="qz-page">
        {top}

        <div className="qz-layout">
          <section className="qz-main">
            {/* subject tabs (desktop) */}
            <div className="qz-tabs" role="tablist" aria-label="Subjects">
              {subjectStats.map(s => (
                <button key={s.subject} type="button" role="tab" aria-selected={s.subject === currentSubject}
                  className={`qz-tab ${s.subject === currentSubject ? 'active' : ''}`} onClick={() => switchSubject(s.subject)}>
                  <strong>{s.subject}</strong> <span>{s.answered}/{s.total}</span>
                </button>
              ))}
            </div>

            {/* subject picker (mobile) */}
            <div className="qz-subject-select">
              <select value={currentSubject} onChange={e => switchSubject(e.target.value)} aria-label="Subject">
                {subjectStats.map(s => <option key={s.subject} value={s.subject}>{statLabel(s)}</option>)}
              </select>
              <ChevronIcon />
            </div>

            <article className="qz-card">
              <div className="qz-qhead">
                <span className="qz-qnum">{current + 1}.</span>
                <div className="qz-qtext">{q.Questions}</div>
              </div>
              <QuestionImage key={q.mcq_id} id={q.mcq_id} />

              <div className="qz-options" role="radiogroup" aria-label="Options">
                {q.options.map((opt, i) => (
                  <button key={i} type="button" role="radio" aria-checked={selectedIndex === i}
                    className={`qz-opt ${selectedIndex === i ? 'selected' : ''}`} onClick={() => onChoose(i)}>
                    <span className="qz-opt-label">{LETTERS[i]}</span>
                    <span className="qz-opt-text">{opt}</span>
                  </button>
                ))}
              </div>

              <div className="qz-card-foot">
                <button type="button" className={`qz-mark ${isMarked ? 'on' : ''}`} onClick={onToggleMark} aria-pressed={isMarked}>
                  <BookmarkIcon filled={isMarked} /> {isMarked ? 'Marked for Review' : 'Mark for Review'}
                </button>
                {selectedIndex >= 0 && (
                  <button type="button" className="qz-clear" onClick={onClear}>Clear response</button>
                )}
              </div>
            </article>
          </section>

          {/* desktop palette */}
          <aside className="qz-palette" aria-label="Question palette">
            <h2>Question Palette</h2>
            {legend}
            <p className="qz-palette-sub">{currentSubject} · {paletteIdx.length} questions</p>
            {grid}
          </aside>
        </div>

        {/* desktop nav */}
        <div className="qz-nav">
          <button type="button" className="qz-btn ghost" onClick={prev} disabled={current === 0}><BackIcon /> Previous</button>
          <button type="button" className="qz-btn" onClick={next} disabled={current === questions.length - 1}>Next <NextIcon /></button>
          <button type="button" className="qz-btn" onClick={onSubmit}>Submit Test <NextIcon /></button>
        </div>

        {/* mobile dock */}
        <div className="qz-dock">
          <div className="qz-strip" ref={stripRef} aria-label={`${currentSubject} questions`}>
            {paletteIdx.map(i => (
              <button key={i} type="button" className={chipClass(i)} onClick={() => goTo(i)}>{i + 1}</button>
            ))}
          </div>
          <div className="qz-dock-row">
            <button type="button" className="qz-btn ghost" onClick={prev} disabled={current === 0} aria-label="Previous"><BackIcon /></button>
            <button type="button" className="qz-btn ghost grow" onClick={() => setPaletteOpen(true)}>View Palette <ChevronIcon /></button>
            <button type="button" className="qz-btn" onClick={next} disabled={current === questions.length - 1} aria-label="Next"><NextIcon /></button>
          </div>
          <button type="button" className="qz-btn block" onClick={onSubmit}>Submit Test</button>
        </div>
      </div>

      {paletteOpen && (
        <div className="qz-sheet-wrap" onClick={() => setPaletteOpen(false)}>
          <div className="qz-sheet" role="dialog" aria-modal="true" aria-label="Question palette" onClick={e => e.stopPropagation()}>
            <div className="qz-sheet-head">
              <h2>Question Palette</h2>
              <button type="button" className="qz-modal-x static" aria-label="Close" onClick={() => setPaletteOpen(false)}><CloseIcon /></button>
            </div>
            <div className="qz-sheet-tabs">
              {subjectStats.map(s => (
                <button key={s.subject} type="button" className={s.subject === currentSubject ? 'active' : ''}
                  onClick={() => onMove(questions.findIndex(x => x.Subject === s.subject))}>
                  {statLabel(s)}
                </button>
              ))}
            </div>
            {legend}
            {grid}
          </div>
        </div>
      )}

      {children}
    </>
  )
}
