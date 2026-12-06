import { useState, useEffect } from 'react'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/authProvider'
import supabaseClient from '../../API/supabase'
import AppSidebar from '../../components/AppSidebar'
import LiveTestPanel from '../components/live/LiveTestPanel'
import {
  SUBJECTS, SYLLABUS, ALL_SUBJECTS, PRACTICE_COUNTS, MOCK_VARIANTS, NEGATIVE_MARKING,
  subjectSplit, durationFor, fmtDuration, loadSession, clearSession, newId, sessionTitle,
} from '../lib/exam'
import '../Css/QuizSelection.css'

const Svg = ({ children, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const BoltIcon = () => <Svg size={22}><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></Svg>
const TrophyIcon = () => <Svg size={22}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 21h8M10 17h4" /></Svg>
const FileIcon = () => <Svg size={22}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></Svg>
const ClockIcon = () => <Svg size={16}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>
const MinusIcon = () => <Svg size={16}><circle cx="12" cy="12" r="9" /><path d="M8 12h8" /></Svg>
const InfoIcon = () => <Svg size={16}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Svg>
const ArrowIcon = () => <Svg size={16}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
const BellIcon = () => <Svg><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10 21a2 2 0 0 0 4 0" /></Svg>
const LogoutIcon = () => <Svg><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></Svg>

/* ---------- past papers grouped by program ---------- */

// mcq.category -> program tab. Weekly tests have no category, so they show under every program.
const PROGRAMS = ['MBBS', 'BSc Nursing', 'BDS']
const CATEGORY_TO_PROGRAM = { CEE: 'MBBS', MBBS: 'MBBS', 'BSc Nursing': 'BSc Nursing', BDS: 'BDS' }
const programOf = (category) => (category ? CATEGORY_TO_PROGRAM[category.trim()] || category.trim() : null)
const byLabel = (a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true })

// One row per question, so page through: PostgREST caps a response at 1000 rows.
async function loadPapers() {
  const PAGE = 1000
  const map = new Map()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabaseClient
      .from('mcq')
      .select('mcq_id, test_type, test_label, category')
      .in('test_type', ['weekly', 'CEE'])
      .not('test_label', 'is', null)
      .order('mcq_id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw error
    data.forEach(r => {
      const key = `${r.test_type}|${r.test_label}`
      const cur = map.get(key)
      if (!cur) map.set(key, { type: r.test_type, label: r.test_label, program: programOf(r.category) })
      else if (!cur.program && r.category) cur.program = programOf(r.category)
    })
    if (data.length < PAGE) break
  }
  return [...map.values()]
}

const paperChipLabel = (p) =>
  p.type === 'CEE' && /^\d+$/.test(String(p.label).trim()) ? `${p.program || 'Model'} ${p.label}` : p.label

// ?subject=Physics&chapter=Rotational%20Motion (from a video lesson). The video's chapter may be a
// SYLLABUS chapter or a section (topic) inside one; anything unknown falls back to subject only.
const norm = (t) => String(t || '').trim().toLowerCase()
function prefillFromUrl(search) {
  const params = new URLSearchParams(search)
  const subject = SUBJECTS.find(s => norm(s) === norm(params.get('subject')))
  if (!subject) return null
  const want = norm(params.get('chapter'))
  if (!want) return { subject, chapter: '', section: '' }
  const tree = SYLLABUS[subject] || {}
  const chapter = Object.keys(tree).find(c => norm(c) === want)
  if (chapter) return { subject, chapter, section: '' }
  for (const [c, sections] of Object.entries(tree)) {
    const section = sections.find(x => norm(x) === want)
    if (section) return { subject, chapter: c, section }
  }
  return { subject, chapter: '', section: '' }
}

function Select({ id, label, value, onChange, disabled, children }) {
  return (
    <div className="qs-field">
      <label htmlFor={id}>{label}</label>
      <div className="qs-select">
        <select id={id} value={value} onChange={e => onChange(e.target.value)} disabled={disabled}>
          {children}
        </select>
      </div>
    </div>
  )
}

export default function QuizSelection() {
  const navigate = useNavigate()
  const location = useLocation()
  const { handleLogout, user } = useAuth()

  // Mode tabs: Practice & Mock | Live Test. ?tab=live (sidebar "Live Test") opens Live.
  const [params, setParams] = useSearchParams()
  const mode = params.get('tab') === 'live' ? 'live' : 'practice'
  const setMode = (m) => setParams(m === 'live' ? { tab: 'live' } : {}, { replace: true })

  // Restore the previous selection when coming back from Result ("Take another test")
  // ...or prefill from ?subject=&chapter= when there is no state (link from a video lesson)
  const [prevSel] = useState(() => {
    if (location.state) return location.state
    const fromUrl = prefillFromUrl(location.search)
    return fromUrl ? { test_type: 'chapter', ...fromUrl } : {}
  })
  const prevPractice = prevSel.test_type === 'chapter'
  const prevPaper = prevSel.test_type === 'weekly' || prevSel.test_type === 'CEE'

  const [subject, setSubject] = useState(prevPractice && SUBJECTS.includes(prevSel.subject) ? prevSel.subject : ALL_SUBJECTS)
  const [chapter, setChapter] = useState(prevPractice && SUBJECTS.includes(prevSel.subject) ? prevSel.chapter || '' : '')
  const [section, setSection] = useState(prevPractice && prevSel.chapter ? prevSel.section || '' : '')
  const [count, setCount] = useState(prevPractice && PRACTICE_COUNTS.includes(prevSel.count) ? prevSel.count : 50)
  const [variant, setVariant] = useState(prevSel.test_type === 'cee_mock' && MOCK_VARIANTS[prevSel.test_label] ? prevSel.test_label : 'Full')

  const [papers, setPapers] = useState(null) // [{ type, label, program }]
  const [papersError, setPapersError] = useState(false)
  const [papersTry, setPapersTry] = useState(0)
  const [program, setProgram] = useState(PROGRAMS[0])
  const [paperSel, setPaperSel] = useState(
    prevPaper && prevSel.test_label ? { type: prevSel.test_type, label: prevSel.test_label } : null
  )

  const [active, setActive] = useState(() => loadSession(user?.id))

  useEffect(() => {
    let alive = true
    loadPapers()
      .then(list => {
        if (!alive) return
        setPapers(list)
        setPapersError(false)
        // Coming back from a paper's result: open its program tab
        if (paperSel) {
          const hit = list.find(p => p.type === paperSel.type && p.label === paperSel.label)
          if (hit?.program) setProgram(hit.program)
        }
      })
      .catch(e => { console.error('Could not load papers', e); if (alive) setPapersError(true) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [papersTry])

  /* ---------- derived ---------- */

  const isAll = subject === ALL_SUBJECTS
  const chapters = isAll ? [] : Object.keys(SYLLABUS[subject] || {})
  const sections = !isAll && chapter ? (SYLLABUS[subject][chapter] || []) : []
  const practiceSec = durationFor({ test_type: 'chapter', count })
  const mock = MOCK_VARIANTS[variant]
  const split = subjectSplit(mock.questions)
  // Known programs first, then any category we don't recognise as its own tab
  const programTabs = [...PROGRAMS, ...new Set((papers || []).map(p => p.program).filter(p => p && !PROGRAMS.includes(p)))]
  const inProgram = (p) => p.program === program || !p.program
  const modelPapers = (papers || []).filter(p => p.type === 'CEE' && inProgram(p)).sort(byLabel)
  const weeklyPapers = (papers || []).filter(p => p.type === 'weekly' && inProgram(p)).sort(byLabel)
  const selInProgram = paperSel && [...modelPapers, ...weeklyPapers].some(p => p.type === paperSel.type && p.label === paperSel.label)

  /* ---------- actions ---------- */

  function start(config) {
    const current = loadSession(user?.id)
    if (current) {
      const ok = window.confirm(
        `You have a test in progress (${sessionTitle(current.config)}). Starting a new one will discard it. Continue?`
      )
      if (!ok) return
      clearSession()
      setActive(null)
    }
    navigate('/Quiz', { state: { ...config, nonce: newId() } })
  }

  const startPractice = () => start({
    test_type: 'chapter',
    subject,
    chapter: isAll ? '' : chapter,
    section: isAll || !chapter ? '' : section,
    count,
  })

  const startMock = () => start({
    test_type: 'cee_mock', subject: 'CEE Mock', test_label: variant, count: mock.questions,
  })

  const startPaper = () => selInProgram && start({
    test_type: paperSel.type, subject: paperSel.type === 'CEE' ? 'CEE' : 'Weekly', test_label: paperSel.label,
  })

  function discardActive() {
    if (!window.confirm('Discard the test in progress? Your answers will be lost.')) return
    clearSession()
    setActive(null)
  }

  async function onLogout() {
    await handleLogout()
    navigate('/Login')
  }

  const initial = (user?.email?.[0] || 'U').toUpperCase()

  /* ---------- render ---------- */

  return (
    <div className="qs-shell">
      <AppSidebar active={mode === 'live' ? 'live' : 'mcq'} />

      <main className="qs-main">
        <header className="qs-head">
          <div>
            <h1>{mode === 'live' ? 'Live Test' : 'MCQ Practice'}</h1>
            <p>{mode === 'live'
              ? 'One paper for everyone, at the same time. See where you rank.'
              : 'Sharpen your concepts with targeted practice or take a CEE mock test.'}</p>
          </div>
          <div className="qs-head-actions">
            <button type="button" className="qs-icon-btn" aria-label="Notifications"><BellIcon /></button>
            <button type="button" className="qs-icon-btn" aria-label="Log out" onClick={onLogout}><LogoutIcon /></button>
            <span className="qs-avatar" aria-hidden="true">{initial}</span>
          </div>
        </header>

        {active && (
          <div className="qs-resume" role="status">
            <div>
              <strong>Test in progress</strong>
              <span>{sessionTitle(active.config)} · the timer is still running</span>
            </div>
            <div className="qs-resume-actions">
              <button type="button" className="qs-btn ghost small" onClick={discardActive}>Discard</button>
              <button type="button" className="qs-btn small" onClick={() => navigate('/Quiz', { state: { resume: true } })}>
                Resume test <ArrowIcon />
              </button>
            </div>
          </div>
        )}

        <div className="qs-programs lt-modes" role="tablist" aria-label="Test mode">
          <button type="button" role="tab" aria-selected={mode === 'practice'}
            className={mode === 'practice' ? 'active' : ''} onClick={() => setMode('practice')}>
            Practice &amp; Mock
          </button>
          <button type="button" role="tab" aria-selected={mode === 'live'}
            className={mode === 'live' ? 'active' : ''} onClick={() => setMode('live')}>
            <span className="lt-dot-live" aria-hidden="true" />Live Test
          </button>
        </div>

        {mode === 'live' ? <LiveTestPanel /> : (<>
        <div className="qs-cards">
          {/* ---------- Practice ---------- */}
          <section className="qs-card" aria-labelledby="qs-practice-title">
            <div className="qs-card-head">
              <span className="qs-card-icon gold"><BoltIcon /></span>
              <div>
                <h2 id="qs-practice-title">Practice</h2>
                <p>Choose your preferences and start solving.</p>
              </div>
            </div>

            <Select id="qs-subject" label="Subject" value={subject}
              onChange={v => { setSubject(v); setChapter(''); setSection('') }}>
              <option value={ALL_SUBJECTS}>All Subjects</option>
              {SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>

            <Select id="qs-chapter" label="Chapter" value={chapter} disabled={isAll}
              onChange={v => { setChapter(v); setSection('') }}>
              <option value="">All Chapters</option>
              {chapters.map(c => <option key={c} value={c}>{c}</option>)}
            </Select>

            {sections.length > 1 && (
              <Select id="qs-section" label="Topic" value={section} onChange={setSection}>
                <option value="">Whole chapter</option>
                {sections.map(s => <option key={s} value={s}>{s.trim()}</option>)}
              </Select>
            )}

            <div className="qs-field">
              <span className="qs-field-label" id="qs-count-label">Questions</span>
              <div className="qs-counts" role="radiogroup" aria-labelledby="qs-count-label">
                {PRACTICE_COUNTS.map(n => (
                  <button key={n} type="button" role="radio" aria-checked={count === n}
                    className={`qs-count ${count === n ? 'active' : ''}`} onClick={() => setCount(n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <p className="qs-meta"><ClockIcon /> <strong>Time: {fmtDuration(practiceSec)}</strong> <span>(0.9 min per question)</span></p>

            <button type="button" className="qs-btn block" onClick={startPractice}>
              Start Practice <ArrowIcon />
            </button>
          </section>

          {/* ---------- Mock ---------- */}
          <section className="qs-card qs-card-mock" aria-labelledby="qs-mock-title">
            <div className="qs-card-head">
              <span className="qs-card-icon gold"><TrophyIcon /></span>
              <div>
                <h2 id="qs-mock-title">CEE Mock Test</h2>
                <p>Take a full-length CEE simulation.</p>
              </div>
            </div>

            <div className="qs-variants" role="radiogroup" aria-label="Mock length">
              {Object.values(MOCK_VARIANTS).map(v => (
                <button key={v.label} type="button" role="radio" aria-checked={variant === v.label}
                  className={`qs-variant ${variant === v.label ? 'active' : ''}`} onClick={() => setVariant(v.label)}>
                  <span className="qs-radio" aria-hidden="true" />
                  {v.label} · {v.questions} Q · {fmtDuration(v.seconds)}
                </button>
              ))}
            </div>

            <h3 className="qs-sub">Subject-wise distribution ({variant} Test)</h3>
            <div className="qs-dist">
              {SUBJECTS.map(s => (
                <div key={s} className="qs-dist-cell">
                  <span>{s}</span>
                  <strong>{split[s]}</strong>
                </div>
              ))}
            </div>

            <p className="qs-meta"><MinusIcon /> <strong>Negative Marking: −{NEGATIVE_MARKING}</strong> <span>per wrong answer</span></p>

            <button type="button" className="qs-btn block" onClick={startMock}>
              Start Mock Test <ArrowIcon />
            </button>
          </section>
        </div>

        {/* ---------- Past papers, one tab per program ---------- */}
        <section className="qs-card qs-papers" aria-labelledby="qs-papers-title">
          <div className="qs-card-head">
            <span className="qs-card-icon"><FileIcon /></span>
            <div>
              <h2 id="qs-papers-title">Model papers &amp; weekly tests</h2>
              <p>Fixed papers in printed order · 3 hours · −0.25 per wrong answer.</p>
            </div>
          </div>

          <div className="qs-programs" role="tablist" aria-label="Program">
            {programTabs.map(p => (
              <button key={p} type="button" role="tab" aria-selected={program === p}
                className={program === p ? 'active' : ''} onClick={() => setProgram(p)}>
                {p}
              </button>
            ))}
          </div>

          {papersError ? (
            <div className="qs-state-row">
              <p className="qs-state">Could not load papers. Check your connection.</p>
              <button type="button" className="qs-btn ghost small"
                onClick={() => { setPapersError(false); setPapers(null); setPapersTry(t => t + 1) }}>Retry</button>
            </div>
          ) : !papers ? <p className="qs-state">Loading…</p> : (
            <div role="tabpanel" aria-label={program} className="qs-program-body">
              {[['Model papers', modelPapers], ['Weekly tests', weeklyPapers]].map(([title, list]) => (
                <div key={title} className="qs-paper-group">
                  <h3 className="qs-sub">{title} <span>{list.length}</span></h3>
                  {list.length === 0 ? <p className="qs-state">None for {program} yet.</p> : (
                    <div className="qs-chips">
                      {list.map(p => {
                        const on = paperSel?.type === p.type && paperSel?.label === p.label
                        return (
                          <button key={`${p.type}|${p.label}`} type="button" aria-pressed={on}
                            className={`qs-chip ${on ? 'active' : ''}`} onClick={() => setPaperSel({ type: p.type, label: p.label })}>
                            {paperChipLabel(p)}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
              <button type="button" className="qs-btn qs-paper-start" disabled={!selInProgram} onClick={startPaper}>
                {selInProgram ? `Start ${paperChipLabel({ ...paperSel, program })}` : 'Pick a paper'} <ArrowIcon />
              </button>
            </div>
          )}
        </section>

        <p className="qs-info">
          <InfoIcon />
          <span>Make sure you have a <strong>stable internet connection</strong>. The timer keeps running even if you leave the page.</span>
        </p>
        </>)}
      </main>
    </div>
  )
}
