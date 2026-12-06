import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import supabaseClient from '../../API/supabase'
import { useAuth } from '../../context/authProvider'
import AppSidebar from '../../components/AppSidebar'
import {
  SUBJECTS, ALL_SUBJECTS, MIN_SAVE_SECONDS,
  computeResult, durationFor, mockVariant, subjectSplit, fetchWeighted, fetchMixed,
  normalizeQuestion, randomOrder, fmtClock,
  loadSession, saveSession, clearSession, newId, sessionTitle,
} from '../lib/exam'
import {
  ExamWorkspace, Modal, Screen, ClockIcon, BackIcon, WarnIcon, CloseIcon,
} from '../components/exam/ExamUI'

const WARN_SECONDS = 600 // "Last 10 min!"

/* ---------- data ---------- */

// Old callers (History "Retake") may send only subject/test_type.
function normalizeConfig(st) {
  let test_type = st.test_type
  if (!test_type) test_type = st.subject === 'CEE' ? 'CEE' : st.subject === 'Weekly' ? 'weekly' : 'chapter'
  const cfg = {
    test_type,
    subject: st.subject || ALL_SUBJECTS,
    chapter: st.chapter || '',
    section: st.section || '',
    test_label: st.test_label ?? null,
    count: Number(st.count) || 50,
  }
  if (test_type === 'cee_mock') {
    const v = mockVariant(st.test_label, st.count)
    cfg.subject = 'CEE Mock'
    cfg.test_label = v.label
    cfg.count = v.questions
  }
  return cfg
}

async function fetchRows(cfg) {
  if (cfg.test_type === 'CEE' || cfg.test_type === 'weekly') {
    const { data, error } = await supabaseClient
      .from('mcq').select('*')
      .eq('test_type', cfg.test_type)
      .eq('test_label', cfg.test_label)
      .order('mcq_id', { ascending: true })
    if (error) throw error
    return data || []
  }
  if (cfg.test_type === 'cee_mock' || !SUBJECTS.includes(cfg.subject)) return fetchMixed(cfg.count)
  if (!cfg.chapter) return fetchWeighted(cfg.subject, cfg.count)
  const { data, error } = await supabaseClient.rpc('get_random_questions', {
    p_subject: cfg.subject,
    p_chapter: cfg.chapter,
    p_section: cfg.section || null,
    p_limit: cfg.count,
  })
  if (error) throw error
  return data || []
}

// Idempotent: attempt_id is generated when the test starts, so a reload or a
// second call during submit cannot create a second attempt.
async function saveAttempt(meta, result, timeTaken) {
  const cfg = meta.config
  const { error } = await supabaseClient.from('quiz_attempts').insert({
    attempt_id: meta.id,
    score: result.score,
    time_taken: timeTaken,
    test_type: cfg.test_type,
    test_label: cfg.test_label,
    total: result.total,
    subject: cfg.subject,
    chapter: cfg.chapter || null,
    section: cfg.section || null,
  })
  if (error && error.code !== '23505') throw new Error(error.message)

  if (error) {
    // Attempt row already exists (earlier try got that far). Only add answers if missing.
    const { count, error: cErr } = await supabaseClient
      .from('attempt_answers')
      .select('answer_id', { count: 'exact', head: true })
      .eq('attempt_id', meta.id)
    if (cErr) throw new Error(cErr.message)
    if (count > 0) return
  }

  const rows = result.rows.map(r => ({
    attempt_id: meta.id,
    mcq_id: r.q.mcq_id,
    selected: r.selected,
    is_correct: r.status === 'correct',
    time_taken: null,
  }))
  const { error: aErr } = await supabaseClient.from('attempt_answers').insert(rows)
  if (aErr) throw new Error(aErr.message)
}

/* ---------- page ---------- */

export default function QuizLogic() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()

  // Decide once, on mount: resume the saved test, start the requested one, or ask.
  const [init] = useState(() => {
    const st = location.state
    const existing = loadSession(user?.id)
    if (existing && (!st || st.resume || (st.nonce && st.nonce === existing.nonce))) return { kind: 'resume', existing }
    if (!st || st.resume) return { kind: 'redirect' }
    if (existing) return { kind: 'conflict', existing, st }
    return { kind: 'fresh', st }
  })
  const conflict = init.kind === 'conflict' ? init : null

  // loading | conflict | error | empty | running | submitting | submit_error
  const [phase, setPhase] = useState(init.kind === 'conflict' ? 'conflict' : 'loading')
  const [meta, setMeta] = useState(null) // static part of the saved session
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [marked, setMarked] = useState({})
  const [visited, setVisited] = useState({})
  const [current, setCurrent] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [modal, setModal] = useState(null) // 'submit' | 'exit'
  const [exitTo, setExitTo] = useState('/QuizSelection')
  const [autoSubmitted, setAutoSubmitted] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [shortfall, setShortfall] = useState([]) // [{ subject, need, got }] when the bank is short

  const submitRef = useRef(null) // in-flight submit promise: blocks double submit
  const retryRef = useRef(null)

  /* ----- start / resume ----- */

  function apply(session, qs) {
    const { answers: a, marked: m, visited: v, current: c, ...rest } = session
    setMeta(rest)
    setQuestions(qs)
    setAnswers(a || {})
    setMarked(m || {})
    const start = Math.min(Math.max(0, c || 0), qs.length - 1)
    setVisited({ ...(v || {}), [qs[start].mcq_id]: true })
    setCurrent(start)
    setNow(Date.now())
    setPhase('running')
  }

  async function resume(session, alive = () => true) {
    setPhase('loading')
    retryRef.current = () => resume(session)
    const ids = session.questions.map(x => x.id)
    const { data, error } = await supabaseClient.from('mcq').select('*').in('mcq_id', ids)
    if (!alive()) return
    if (error) { console.error('Resume failed', error); setPhase('error'); return }
    const byId = new Map((data || []).map(r => [r.mcq_id, r]))
    const qs = session.questions
      .filter(x => byId.has(x.id))
      .map(x => normalizeQuestion(byId.get(x.id), x.order))
    if (qs.length === 0) { clearSession(); setPhase('empty'); return }
    // Keep the URL state pointing at this session so a refresh resumes it.
    navigate('/Quiz', { replace: true, state: { nonce: session.nonce } })
    apply(session, qs) // if time already ran out, the timer effect auto-submits
  }

  async function startFresh(st, alive = () => true) {
    setPhase('loading')
    retryRef.current = () => startFresh(st)
    const config = normalizeConfig(st)
    try {
      const rows = await fetchRows(config)
      if (!alive()) return
      const fixed = config.test_type === 'CEE' || config.test_type === 'weekly'
      const qs = rows.map(r => normalizeQuestion(r, fixed ? 'ABCD' : randomOrder()))
      if (qs.length === 0) { setPhase('empty'); return }

      if (!fixed) {
        const expected = config.test_type === 'cee_mock' || !SUBJECTS.includes(config.subject)
          ? subjectSplit(config.count)
          : { [config.subject]: config.count }
        const short = Object.entries(expected)
          .map(([subject, need]) => ({ subject, need, got: qs.filter(q => q.Subject === subject).length }))
          .filter(x => x.got < x.need)
        if (short.length) console.warn('[exam] question bank shortfall', short)
        setShortfall(short)
      }

      const durationSec = config.test_type === 'chapter'
        ? durationFor({ ...config, count: qs.length }) // a short chapter gets time for what it has
        : durationFor(config)

      const session = {
        v: 1,
        id: newId(), // becomes quiz_attempts.attempt_id
        nonce: st.nonce || newId(),
        userId: user?.id || null,
        config,
        durationSec,
        startedAt: Date.now(),
        questions: qs.map(q => ({ id: q.mcq_id, order: q.order })),
        answers: {}, marked: {}, visited: {}, current: 0,
      }
      saveSession(session)
      navigate('/Quiz', { replace: true, state: { nonce: session.nonce } })
      apply(session, qs)
    } catch (e) {
      if (!alive()) return
      console.error('Failed to load questions', e)
      setPhase('error')
    }
  }

  useEffect(() => {
    let alive = true
    const isAlive = () => alive
    if (init.kind === 'resume') resume(init.existing, isAlive)
    else if (init.kind === 'redirect') navigate('/QuizSelection', { replace: true })
    else if (init.kind === 'fresh') startFresh(init.st, isAlive)
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ----- persist on every change ----- */

  useEffect(() => {
    if (phase !== 'running' || !meta) return
    saveSession({ ...meta, answers, marked, visited, current })
  }, [phase, meta, answers, marked, visited, current])


  /* ----- timer: always derived from started_at ----- */

  useEffect(() => {
    if (phase !== 'running') return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [phase])

  const timeLeft = meta ? Math.max(0, Math.ceil((meta.startedAt + meta.durationSec * 1000 - now) / 1000)) : 0

  useEffect(() => {
    if (phase === 'running' && meta && timeLeft <= 0) submit(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, meta, timeLeft])

  /* ----- submit ----- */

  function submit(auto) {
    if (submitRef.current) return submitRef.current
    setModal(null)
    setAutoSubmitted(auto)
    setSubmitError('')
    setPhase('submitting')

    const m = meta
    const timeTaken = Math.min(m.durationSec, Math.max(0, Math.round((Date.now() - m.startedAt) / 1000)))
    const result = computeResult(questions, answers, marked)
    const resultState = {
      ...m.config,
      questions, answers, marked, timeTaken,
      durationSec: m.durationSec,
      autoSubmitted: auto,
      attemptId: m.id,
    }

    const p = (async () => {
      if (timeTaken < MIN_SAVE_SECONDS) {
        clearSession()
        navigate('/result', {
          replace: true,
          state: { ...resultState, saved: false, saveNote: 'Tests finished in under 5 minutes are not saved to your history.' },
        })
        return
      }
      try {
        await saveAttempt(m, result, timeTaken)
      } catch (e) {
        console.error('Attempt save failed', e)
        submitRef.current = null
        setSubmitError(e.message || 'Network error')
        setPhase('submit_error')
        return
      }
      clearSession()
      navigate('/result', { replace: true, state: { ...resultState, saved: true } })
    })()
    submitRef.current = p
    return p
  }

  function viewWithoutSaving() {
    const m = meta
    const timeTaken = Math.min(m.durationSec, Math.max(0, Math.round((Date.now() - m.startedAt) / 1000)))
    clearSession()
    navigate('/result', {
      replace: true,
      state: {
        ...m.config, questions, answers, marked, timeTaken,
        durationSec: m.durationSec, autoSubmitted: autoSubmitted, attemptId: m.id,
        saved: false, saveNote: 'This attempt was not saved because the connection failed.',
      },
    })
  }

  /* ----- actions ----- */

  const q = questions[current]

  const choose = (i) => {
    if (phase !== 'running') return
    const opt = q.options[i]
    setAnswers(prev => {
      const next = { ...prev }
      if (next[q.mcq_id] === opt) delete next[q.mcq_id] // tap again to clear
      else next[q.mcq_id] = opt
      return next
    })
  }
  const clearAnswer = () => setAnswers(prev => {
    const next = { ...prev }
    delete next[q.mcq_id]
    return next
  })
  const toggleMark = () => setMarked(prev => {
    const next = { ...prev }
    if (next[q.mcq_id]) delete next[q.mcq_id]
    else next[q.mcq_id] = true
    return next
  })
  // Every move marks the destination as seen (palette: "Not Answered" vs "Not Visited")
  const moveTo = (i) => {
    const id = questions[i]?.mcq_id
    if (id == null) return
    setCurrent(i)
    setVisited(v => (v[id] ? v : { ...v, [id]: true }))
  }
  const askExit = (path = '/QuizSelection') => { setExitTo(path); setModal('exit') }

  /* ----- non-running screens ----- */

  if (phase === 'loading') {
    return <Screen spinner title="Loading questions…"><p>Getting your test ready.</p></Screen>
  }
  if (phase === 'error') {
    return (
      <Screen title="Could not load questions">
        <p>Check your connection and try again.</p>
        <div className="qz-screen-actions">
          <button type="button" className="qz-btn ghost" onClick={() => navigate('/QuizSelection')}>Go back</button>
          <button type="button" className="qz-btn" onClick={() => retryRef.current?.()}>Retry</button>
        </div>
      </Screen>
    )
  }
  if (phase === 'empty') {
    return (
      <Screen title="No questions available yet">
        <p>We're still adding questions for this one. Check back soon.</p>
        <div className="qz-screen-actions">
          <button type="button" className="qz-btn" onClick={() => navigate('/QuizSelection')}>Go back</button>
        </div>
      </Screen>
    )
  }
  if (phase === 'conflict' && conflict) {
    return (
      <Screen title="You have a test in progress">
        <p><strong>{sessionTitle(conflict.existing.config)}</strong> is still running. Starting <strong>{sessionTitle(normalizeConfig(conflict.st))}</strong> will discard it.</p>
        <div className="qz-screen-actions">
          <button type="button" className="qz-btn ghost" onClick={() => { clearSession(); startFresh(conflict.st) }}>
            Discard and start new
          </button>
          <button type="button" className="qz-btn" onClick={() => resume(conflict.existing)}>Resume that test</button>
        </div>
      </Screen>
    )
  }
  if (phase === 'submitting') {
    return (
      <Screen spinner title={autoSubmitted ? "Time's up — submitting…" : 'Submitting your test…'}>
        <p>Please wait while we submit your test.</p>
      </Screen>
    )
  }
  if (phase === 'submit_error') {
    return (
      <Screen title="We couldn't save your test">
        <p>Your answers are still saved on this device. Check your connection and retry.</p>
        <p className="qz-muted">{submitError}</p>
        <div className="qz-screen-actions">
          <button type="button" className="qz-btn ghost" onClick={viewWithoutSaving}>View result without saving</button>
          <button type="button" className="qz-btn" onClick={() => submit(autoSubmitted)}>Retry</button>
        </div>
      </Screen>
    )
  }
  if (!q || !meta) return null

  const answeredCount = questions.filter(x => answers[x.mcq_id] != null).length
  const markedCount = questions.filter(x => marked[x.mcq_id]).length
  const unanswered = questions.length - answeredCount
  const lowTime = timeLeft <= WARN_SECONDS

  const top = (
    <>
      <header className="qz-top">
        <button type="button" className="qz-exit" onClick={() => askExit()}>
          <BackIcon /><span>Exit Test</span>
        </button>
        <div className="qz-time">
          <span className={`qz-timer ${timeLeft <= 60 ? 'urgent' : ''}`} role="timer" aria-label="Time left">
            <ClockIcon /> {fmtClock(timeLeft)}
          </span>
          {lowTime && <span className="qz-warn"><WarnIcon /> Last 10 min!</span>}
        </div>
        <span className="qz-qcount">Question {current + 1} of {questions.length}</span>
      </header>

      <p className="qz-title">{sessionTitle(meta.config)}</p>

      {shortfall.length > 0 && (
        <div className="qz-shortfall" role="status">
          <span>
            Not enough questions in the bank:{' '}
            {shortfall.map(x => `${x.subject} ${x.got}/${x.need}`).join(' · ')}
          </span>
          <button type="button" aria-label="Dismiss" onClick={() => setShortfall([])}><CloseIcon /></button>
        </div>
      )}
    </>
  )

  return (
    <div className="qz-shell">
      <AppSidebar active="mcq" hideMobileBar onNavigate={askExit} />

      <ExamWorkspace
        questions={questions} current={current} answers={answers} marked={marked} visited={visited}
        selectedIndex={q.options.indexOf(answers[q.mcq_id])}
        onMove={moveTo} onChoose={choose} onClear={clearAnswer} onToggleMark={toggleMark}
        onSubmit={() => setModal('submit')} top={top}
      />

      {/* ---------- modals ---------- */}

      {modal === 'submit' && (
        <Modal title="Confirm Submission" onClose={() => setModal(null)}>
          <p className="qz-modal-stats">
            Answered: <strong>{answeredCount}</strong> • Unanswered: <strong>{unanswered}</strong> • Marked: <strong>{markedCount}</strong>
          </p>
          <p className="qz-muted">You can't change answers after submitting.</p>
          <div className="qz-modal-actions">
            <button type="button" className="qz-btn ghost" onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className="qz-btn" onClick={() => submit(false)}>Submit</button>
          </div>
        </Modal>
      )}

      {modal === 'exit' && (
        <Modal title="Exit test?" onClose={() => setModal(null)}>
          <p>Your answers are saved on this device, but the <strong>timer keeps running</strong> while you're away.
            You can resume from MCQ Practice. If time runs out, the test is submitted when you return.</p>
          <div className="qz-modal-actions">
            <button type="button" className="qz-btn ghost" onClick={() => setModal(null)}>Stay</button>
            <button type="button" className="qz-btn danger" onClick={() => navigate(exitTo)}>Exit test</button>
          </div>
        </Modal>
      )}

    </div>
  )
}
