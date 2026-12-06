// /live-test/:id — instructions -> test -> submitted.
// The server decides everything: who may start, the paper, the clock, the score.
// Timer = end_at minus SERVER now (device clock corrected by the offset from the last RPC).
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import AppSidebar from '../../components/AppSidebar'
import { ExamWorkspace, Modal, Screen, ClockIcon, BackIcon, WarnIcon } from '../components/exam/ExamUI'
import { DocIcon, CheckBig } from '../components/live/icons'
import { fmtClock } from '../lib/exam'
import {
  rpc, rpcWithClock, serverNow, liveState, paidOrFree, fmtDate, fmtTime, fmtWindow, fmtResultsAt,
  fmtCountdown, fmtNpr, loadBackup, saveBackup, clearBackup, LIVE_LETTERS,
} from '../lib/live'
import '../Css/QuizSelection.css'
import '../Css/LiveTest.css'

const SAVE_DEBOUNCE_MS = 700
const RETRY_MS = 5000
const WARN_SECONDS = 600
const FINAL = /submitted|Time is over|not found/i // save errors that retrying will not fix

const toLetter = (i) => LIVE_LETTERS[i] ?? null

export default function LiveTest() {
  const { id } = useParams()
  const navigate = useNavigate()

  // loading | gone | error | instructions | running | submitting | submit_error | submitted
  const [phase, setPhase] = useState('loading')
  const [error, setError] = useState('')
  const [test, setTest] = useState(null) // row from get_my_live_tests (or the attempt payload)
  const [offset, setOffset] = useState(0)
  const [, setTick] = useState(0)

  const [attemptId, setAttemptId] = useState(null)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({}) // mcq_id -> 'A'..'D'
  const [marked, setMarked] = useState({})
  const [visited, setVisited] = useState({})
  const [current, setCurrent] = useState(0)
  const [modal, setModal] = useState(null) // 'submit' | 'exit'
  const [exitTo, setExitTo] = useState('/QuizSelection?tab=live')
  const [syncState, setSyncState] = useState('saved') // saved | saving | offline
  const [autoSubmitted, setAutoSubmitted] = useState(false)

  // Latest values for the save loop (state updates are async).
  const answersRef = useRef({})
  const markedRef = useRef({})
  const unsyncedRef = useRef({}) // mcq_id -> change version
  const versionRef = useRef(0)
  const flushTimer = useRef(null)
  const flushing = useRef(null)
  const submitRef = useRef(null)
  const stoppedRef = useRef(false) // server says no more saves

  const now = serverNow(offset)

  /* ---------- load ---------- */

  async function begin() {
    setPhase('loading')
    try {
      const { data, offset: off } = await rpcWithClock('start_live_attempt', { p_test_id: id })
      setOffset(off)
      setTest(t => ({ ...(t || {}), ...data, id }))
      setAttemptId(data.attempt_id)
      if (data.submitted_at) { setPhase('submitted'); return }

      const qs = (data.questions || []).map(r => ({
        ...r, options: [r.option_a, r.option_b, r.option_c, r.option_d],
      }))
      if (qs.length === 0) { setError('This test has no questions yet.'); setPhase('error'); return }

      // Server copy first; anything this device changed but never got saved wins.
      const a = {}
      const m = {}
      ;(data.answers || []).forEach(x => {
        if (x.selected) a[x.mcq_id] = x.selected
        if (x.is_marked) m[x.mcq_id] = true
      })
      const backup = loadBackup(data.attempt_id)
      const unsynced = {}
      Object.keys(backup?.unsynced || {}).forEach(k => {
        if (backup.answers?.[k]) a[k] = backup.answers[k]; else delete a[k]
        if (backup.marked?.[k]) m[k] = true; else delete m[k]
        unsynced[k] = ++versionRef.current
      })
      answersRef.current = a
      markedRef.current = m
      unsyncedRef.current = unsynced
      setAnswers(a)
      setMarked(m)
      const start = Math.min(Math.max(0, backup?.current || 0), qs.length - 1)
      setVisited({ ...(backup?.visited || {}), [qs[start].mcq_id]: true })
      setCurrent(start)
      setQuestions(qs)
      setPhase('running')
    } catch (e) {
      const msg = e.message || ''
      if (/ended/i.test(msg)) { await loadInfo(); return } // went past end_at: show the right screen
      setError(msg)
      setPhase('error')
    }
  }

  async function loadInfo() {
    setPhase('loading')
    try {
      const { data, offset: off } = await rpcWithClock('get_my_live_tests')
      setOffset(off)
      const t = (data?.tests || []).find(x => x.id === id)
      if (!t) { setPhase('gone'); return }
      setTest(t)
      const st = liveState(t, serverNow(off))
      if (st === 'results') { navigate(`/live-test/${id}/results`, { replace: true }); return }
      if (st === 'submitted') { setPhase('submitted'); return }
      if (st === 'live' && t.attempt_started) { begin(); return } // refresh / come back = resume
      setPhase('instructions')
    } catch (e) {
      setError(e.message)
      setPhase('error')
    }
  }

  useEffect(() => {
    loadInfo()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // Clock for countdowns (instructions screen + test timer)
  useEffect(() => {
    if (!['instructions', 'running', 'submitted'].includes(phase)) return
    const t = setInterval(() => setTick(x => x + 1), 500)
    return () => clearInterval(t)
  }, [phase])

  /* ---------- saving ---------- */

  // The backup is merged so the save loop (answers) and navigation (current/visited)
  // can each write their part without a stale copy of the other.
  function backupNow(part) {
    if (!attemptId) return
    saveBackup(attemptId, { ...(loadBackup(attemptId) || {}), ...part })
  }
  const backupAnswers = () => backupNow({
    answers: answersRef.current, marked: markedRef.current, unsynced: unsyncedRef.current,
  })

  useEffect(() => {
    if (phase === 'running' && attemptId) {
      saveBackup(attemptId, { ...(loadBackup(attemptId) || {}), current, visited })
    }
  }, [phase, attemptId, current, visited])

  async function flush() {
    if (flushing.current) return flushing.current
    const run = (async () => {
      let failed = false
      for (const key of Object.keys(unsyncedRef.current)) {
        if (stoppedRef.current) break
        const v = unsyncedRef.current[key]
        try {
          await rpc('save_live_answer', {
            p_attempt_id: attemptId,
            p_mcq_id: Number(key),
            p_selected: answersRef.current[key] ?? null,
            p_is_marked: !!markedRef.current[key],
          })
          if (unsyncedRef.current[key] === v) {
            const rest = { ...unsyncedRef.current }
            delete rest[key]
            unsyncedRef.current = rest
          }
        } catch (e) {
          if (FINAL.test(e.message || '')) { stoppedRef.current = true; break }
          failed = true
        }
      }
      backupAnswers()
      const left = Object.keys(unsyncedRef.current).length
      setSyncState(left === 0 ? 'saved' : failed ? 'offline' : 'saving')
      return left === 0
    })()
    flushing.current = run
    try { return await run } finally { flushing.current = null }
  }

  // Debounced save; keeps retrying every few seconds while offline.
  function scheduleFlush(delay = SAVE_DEBOUNCE_MS) {
    clearTimeout(flushTimer.current)
    const tick = async () => {
      const ok = await flush()
      if (!ok && !stoppedRef.current && !submitRef.current) flushTimer.current = setTimeout(tick, RETRY_MS)
    }
    flushTimer.current = setTimeout(tick, delay)
  }

  useEffect(() => () => clearTimeout(flushTimer.current), [])
  // Resumed with unsynced changes from this device: push them now.
  useEffect(() => {
    if (phase === 'running' && Object.keys(unsyncedRef.current).length) scheduleFlush(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  function change(mcqId, nextAnswers, nextMarked) {
    answersRef.current = nextAnswers
    markedRef.current = nextMarked
    unsyncedRef.current = { ...unsyncedRef.current, [mcqId]: ++versionRef.current }
    setAnswers(nextAnswers)
    setMarked(nextMarked)
    setSyncState('saving')
    backupAnswers()
    scheduleFlush()
  }

  /* ---------- actions ---------- */

  const q = questions[current]
  const timeLeft = test?.end_at ? Math.max(0, Math.ceil((Date.parse(test.end_at) - now) / 1000)) : 0

  const choose = (i) => {
    if (phase !== 'running' || !q) return
    const letter = toLetter(i)
    const next = { ...answersRef.current }
    if (next[q.mcq_id] === letter) delete next[q.mcq_id] // tap again to clear
    else next[q.mcq_id] = letter
    change(q.mcq_id, next, markedRef.current)
  }
  const clearAnswer = () => {
    const next = { ...answersRef.current }
    delete next[q.mcq_id]
    change(q.mcq_id, next, markedRef.current)
  }
  const toggleMark = () => {
    const next = { ...markedRef.current }
    if (next[q.mcq_id]) delete next[q.mcq_id]
    else next[q.mcq_id] = true
    change(q.mcq_id, answersRef.current, next)
  }
  const moveTo = (i) => {
    const mid = questions[i]?.mcq_id
    if (mid == null) return
    setCurrent(i)
    setVisited(v => (v[mid] ? v : { ...v, [mid]: true }))
  }
  const askExit = (path = '/QuizSelection?tab=live') => { setExitTo(path); setModal('exit') }

  // Double-submit guard: one in-flight submit, reused by every caller.
  function submit(auto) {
    if (submitRef.current) return submitRef.current
    setModal(null)
    setAutoSubmitted(auto)
    setPhase('submitting')
    clearTimeout(flushTimer.current)
    const p = (async () => {
      try {
        const saved = await flush()
        if (!saved && !stoppedRef.current) throw new Error('Some answers could not be saved. Check your connection.')
        await rpc('submit_live_attempt', { p_attempt_id: attemptId })
        clearBackup(attemptId)
        setPhase('submitted')
      } catch (e) {
        submitRef.current = null
        setError(e.message || 'Network error')
        setPhase('submit_error')
      }
    })()
    submitRef.current = p
    return p
  }

  // Auto-submit at 0
  useEffect(() => {
    if (phase === 'running' && test?.end_at && timeLeft <= 0) submit(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, timeLeft])

  /* ---------- screens ---------- */

  const backToLive = () => navigate('/QuizSelection?tab=live')

  if (phase === 'loading') return <Screen spinner title="Loading…"><p>Getting the live test ready.</p></Screen>
  if (phase === 'gone') {
    return (
      <Screen title="This live test isn't available">
        <p>It may have ended, or it hasn't been published yet.</p>
        <div className="qz-screen-actions"><button type="button" className="qz-btn" onClick={backToLive}>Back to Live Tests</button></div>
      </Screen>
    )
  }
  if (phase === 'error') {
    return (
      <Screen title="Could not open the live test">
        <p>{error}</p>
        <div className="qz-screen-actions">
          <button type="button" className="qz-btn ghost" onClick={backToLive}>Go back</button>
          <button type="button" className="qz-btn" onClick={loadInfo}>Retry</button>
        </div>
      </Screen>
    )
  }
  if (phase === 'submitting') {
    return (
      <Screen spinner title={autoSubmitted ? "Time's up — submitting…" : 'Submitting your test…'}>
        <p>Please wait.</p>
      </Screen>
    )
  }
  if (phase === 'submit_error') {
    const late = /Time is over/i.test(error)
    return (
      <Screen title={late ? 'Time is over' : "We couldn't submit your test"}>
        {late ? (
          <p>The test window has closed. Every answer that reached the server is scored automatically.</p>
        ) : (
          <p>Your answers are kept on this device. Check your connection and retry before {fmtTime(new Date(Date.parse(test.end_at) + 60_000).toISOString())}.</p>
        )}
        <p className="qz-muted">{error}</p>
        <div className="qz-screen-actions">
          {late
            ? <button type="button" className="qz-btn" onClick={() => { clearBackup(attemptId); setPhase('submitted') }}>OK</button>
            : <button type="button" className="qz-btn" onClick={() => submit(autoSubmitted)}>Retry</button>}
        </div>
      </Screen>
    )
  }

  if (phase === 'submitted') {
    return (
      <div className="qs-shell">
        <AppSidebar active="live" />
        <main className="qs-main lt-center">
          <section className="lt-done">
            <span className="lt-done-icon"><CheckBig /></span>
            <h1>Test Submitted!</h1>
            <p>Results will be available at {test ? fmtResultsAt(test) : 'the end of the test'} (Nepal Time).</p>
            <button type="button" className="qs-btn" onClick={backToLive}>Back to Dashboard</button>
          </section>
        </main>
      </div>
    )
  }

  if (phase === 'instructions' && test) {
    const st = liveState(test, now)
    const start = Date.parse(test.start_at)
    const end = Date.parse(test.end_at)
    const started = now >= start
    const canStart = started && now < end && paidOrFree(test)
    const lateMin = started ? Math.floor((now - start) / 60000) : 0
    return (
      <div className="qs-shell">
        <AppSidebar active="live" />
        <main className="qs-main">
          <section className="qs-card lt-instr" aria-labelledby="lt-instr-title">
            <div className="qs-card-head">
              <span className="qs-card-icon"><DocIcon /></span>
              <div>
                <h2 id="lt-instr-title">Live Test Instructions</h2>
                <p>{test.title} · {fmtDate(test.start_at)}</p>
              </div>
            </div>
            <ul className="lt-rules">
              <li>This is a live test for all students. Everyone gets the same paper.</li>
              <li>It runs {fmtWindow(test)} (Nepal Time) on {fmtDate(test.start_at)}.</li>
              <li>{test.question_count} questions. There is no pause: the test submits itself at {fmtTime(test.end_at)} for everyone.</li>
              <li>If you join late you get less time — the timer always ends at {fmtTime(test.end_at)}.</li>
              <li>Only one attempt is allowed.</li>
              <li>+1 for a correct answer, −0.25 for a wrong one, 0 for skipped.</li>
              <li>Results, answers and the leaderboard open at {fmtResultsAt(test)}.</li>
              {test.price > 0 && <li>Entry fee: {fmtNpr(test.price)} for this test only.</li>}
            </ul>

            <div className="lt-timebox" role="timer">
              <span><ClockIcon /> {started ? 'Ends in' : 'Starts in'}</span>
              <strong>{fmtCountdown((started ? end : start) - now)}</strong>
              {started && lateMin > 0 && <small>The test started {lateMin} min ago.</small>}
            </div>

            {canStart ? (
              <button type="button" className="qs-btn block" onClick={begin}>Start Test</button>
            ) : !paidOrFree(test) ? (
              <>
                <p className="lt-status muted">
                  {st === 'pending' ? 'Payment under review.' : st === 'closed' ? 'Payment closed for this test.' : 'Pay for this test from the Live Test tab to join.'}
                </p>
                <button type="button" className="qs-btn ghost block" onClick={backToLive}>Back to Live Tests</button>
              </>
            ) : (
              <button type="button" className="qs-btn block" disabled>Start Test</button>
            )}
          </section>
        </main>
      </div>
    )
  }

  if (phase !== 'running' || !q) return null

  /* ---------- running ---------- */

  const answeredCount = questions.filter(x => answers[x.mcq_id] != null).length
  const markedCount = questions.filter(x => marked[x.mcq_id]).length
  const syncLabel = syncState === 'saved' ? 'All answers saved' : syncState === 'saving' ? 'Saving…' : 'Offline — kept on this device'

  const top = (
    <>
      <header className="qz-top">
        <button type="button" className="qz-exit" onClick={() => askExit()}>
          <BackIcon /><span>Exit</span>
        </button>
        <div className="qz-time">
          <span className="lt-live-pill">LIVE</span>
          <span className={`qz-timer ${timeLeft <= 60 ? 'urgent' : ''}`} role="timer" aria-label="Time left">
            <ClockIcon /> {fmtClock(timeLeft)}
          </span>
          {timeLeft <= WARN_SECONDS && <span className="qz-warn"><WarnIcon /> Last 10 min!</span>}
        </div>
        <span className="qz-qcount">Ends at {fmtTime(test.end_at)} <span className="lt-hide-sm">(Nepal Time)</span></span>
      </header>
      <p className="qz-title">
        {test.title} <span className={`lt-sync ${syncState}`} role="status">· {syncLabel}</span>
      </p>
    </>
  )

  return (
    <div className="qz-shell">
      <AppSidebar active="live" hideMobileBar onNavigate={askExit} />

      <ExamWorkspace
        questions={questions} current={current} answers={answers} marked={marked} visited={visited}
        selectedIndex={LIVE_LETTERS.indexOf(answers[q.mcq_id])}
        onMove={moveTo} onChoose={choose} onClear={clearAnswer} onToggleMark={toggleMark}
        onSubmit={() => setModal('submit')} top={top}
      />

      {modal === 'submit' && (
        <Modal title="Confirm Submission" onClose={() => setModal(null)}>
          <p className="qz-modal-stats">
            Answered: <strong>{answeredCount}</strong> • Unanswered: <strong>{questions.length - answeredCount}</strong> • Marked: <strong>{markedCount}</strong>
          </p>
          <p className="qz-muted">This is your only attempt. You can't change answers after submitting.</p>
          <div className="qz-modal-actions">
            <button type="button" className="qz-btn ghost" onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className="qz-btn" onClick={() => submit(false)}>Submit</button>
          </div>
        </Modal>
      )}

      {modal === 'exit' && (
        <Modal title="Leave the test?" onClose={() => setModal(null)}>
          <p>Your answers are saved, but the <strong>timer keeps running</strong>. Come back before {fmtTime(test.end_at)} to continue —
            if you don't, the answers you saved are submitted for you.</p>
          <div className="qz-modal-actions">
            <button type="button" className="qz-btn ghost" onClick={() => setModal(null)}>Stay</button>
            <button type="button" className="qz-btn danger" onClick={() => { flush(); navigate(exitTo) }}>Leave</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
