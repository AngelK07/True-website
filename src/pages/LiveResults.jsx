// /live-test/:id/results — only after the server opens results (end_at + 60 s).
// Scores, rank and leaderboard come from get_live_results (scored on the server);
// the review list reuses the normal Result review.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import AppSidebar from '../../components/AppSidebar'
import ReviewList from '../components/exam/ReviewList'
import { computeResult, normalizeQuestion, fmtMarks } from '../lib/exam'
import { rpc, fmtDate, fmtWindow, fmtResultsAt } from '../lib/live'
import { BackIcon } from '../components/live/icons'
import '../Css/QuizSelection.css'
import '../Css/LiveTest.css'

export default function LiveResults() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tryN, setTryN] = useState(0)

  useEffect(() => {
    let alive = true
    rpc('get_live_results', { p_test_id: id })
      .then(d => { if (alive) { setData(d); setError('') } })
      .catch(e => { if (alive) setError(e.message || 'Could not load results') })
    return () => { alive = false }
  }, [id, tryN])

  // Review rows in paper order, through the same scoring/normalising as every other test.
  const review = useMemo(() => {
    if (!data?.review?.length) return null
    const questions = data.review.map(r => normalizeQuestion(r, 'ABCD'))
    const answers = {}
    const marked = {}
    data.review.forEach(r => {
      if (r.selected) answers[r.mcq_id] = { A: r.option_a, B: r.option_b, C: r.option_c, D: r.option_d }[r.selected]
      if (r.is_marked) marked[r.mcq_id] = true
    })
    return computeResult(questions, answers, marked)
  }, [data])

  const back = () => navigate('/QuizSelection?tab=live')

  if (error) {
    const notYet = /not out yet/i.test(error)
    return (
      <div className="qs-shell">
        <AppSidebar active="live" />
        <main className="qs-main lt-center">
          <section className="lt-done">
            <h1>{notYet ? 'Results are not out yet' : 'Could not load results'}</h1>
            <p>{notYet ? 'Results open a minute after the test ends.' : error}</p>
            <div className="lt-row-actions">
              <button type="button" className="qs-btn ghost" onClick={back}>Back to Live Tests</button>
              <button type="button" className="qs-btn" onClick={() => setTryN(n => n + 1)}>Try again</button>
            </div>
          </section>
        </main>
      </div>
    )
  }
  if (!data) {
    return (
      <div className="qs-shell">
        <AppSidebar active="live" />
        <main className="qs-main"><p className="qs-state">Loading results…</p></main>
      </div>
    )
  }

  const me = data.me
  const total = data.review?.length || 0
  const top = data.top || []
  const meInTop = top.some(r => r.is_me)

  return (
    <div className="qs-shell">
      <AppSidebar active="live" />
      <main className="qs-main lt-results">
        <header className="lt-res-head">
          <button type="button" className="lt-back" onClick={back} aria-label="Back"><BackIcon /></button>
          <div>
            <h1>Live Test Results</h1>
            <p>{data.test.title} · {fmtDate(data.test.start_at)} · {fmtWindow(data.test)}</p>
          </div>
          {me && <span className="lt-rank-pill">Rank: {me.rank} / {data.participants}</span>}
        </header>

        {!data.attempted ? (
          <p className="lt-empty">You didn't take this test.</p>
        ) : (
          <>
            {me.auto_submitted && (
              <p className="lt-note-bar">You didn't press Submit, so your saved answers were scored when the test ended.</p>
            )}

            <div className="lt-tiles">
              <div className="lt-tile main"><span>Your Score</span><strong>{fmtMarks(Number(me.score))} / {total}</strong></div>
              <div className="lt-tile mobile-only"><span>Rank</span><strong>{me.rank} / {data.participants}</strong></div>
              <div className="lt-tile"><span>Correct</span><strong>{me.correct}</strong></div>
              <div className="lt-tile"><span>Wrong</span><strong>{me.wrong}</strong></div>
              <div className="lt-tile"><span>Skipped</span><strong>{me.skipped}</strong></div>
            </div>

            <div className="lt-two">
              <section className="lt-box" aria-labelledby="lt-subj-title">
                <h2 id="lt-subj-title">Subject-wise Scores</h2>
                <table className="lt-table">
                  <tbody>
                    {(data.subjects || []).map(s => (
                      <tr key={s.subject}>
                        <td>{s.subject}</td>
                        <td className="num">{fmtMarks(Number(s.score))} / {s.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="lt-box" aria-labelledby="lt-lb-title">
                <h2 id="lt-lb-title">Leaderboard <small>(Top 10)</small></h2>
                <table className="lt-table lt-lb">
                  <thead><tr><th>#</th><th>Name</th><th className="num">Score</th></tr></thead>
                  <tbody>
                    {top.map((r, i) => (
                      <tr key={i} className={r.is_me ? 'me' : ''}>
                        <td>{r.rank}</td><td>{r.is_me ? `${r.name} (You)` : r.name}</td><td className="num">{fmtMarks(Number(r.score))}</td>
                      </tr>
                    ))}
                    {!meInTop && me && (
                      <>
                        <tr className="gap"><td>…</td><td /><td /></tr>
                        <tr className="me"><td>{me.rank}</td><td>You</td><td className="num">{fmtMarks(Number(me.score))}</td></tr>
                      </>
                    )}
                  </tbody>
                </table>
                <p className="lt-muted">{data.participants} participants · ties share a rank.</p>
              </section>
            </div>

            {review && <ReviewList result={review} title="Question Review" />}
          </>
        )}
        <p className="lt-muted lt-foot">Results opened at {fmtResultsAt(data.test)} (Nepal Time).</p>
      </main>
    </div>
  )
}
