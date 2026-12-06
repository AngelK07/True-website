// /admin/live-tests — create a live test, upload its paper (CSV), publish, review payments.
// Gated by AdminRoute (is_admin()); every write is also checked on the server.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowLeft, FiUpload, FiCheck, FiX, FiImage, FiRefreshCw } from 'react-icons/fi'
import supabaseClient from '../../API/supabase'
import { SUBJECTS } from '../lib/exam'
import { validateLiveCsv } from '../lib/liveCsv'
import {
  rpc, nptToIso, isoToNptDate, fmtDate, fmtShortDate, fmtWindow, fmtNpr, fmtTime,
} from '../lib/live'
import '../Css/Admin.css'
import '../Css/AdminLiveTests.css'

// Next Saturday (Nepal date) as YYYY-MM-DD; today if today is Saturday.
function nextSaturday() {
  const npt = new Date(Date.now() + (5 * 60 + 45) * 60_000)
  const add = (6 - npt.getUTCDay() + 7) % 7
  npt.setUTCDate(npt.getUTCDate() + add)
  return npt.toISOString().slice(0, 10)
}

function statusOf(t, now) {
  const start = Date.parse(t.start_at)
  const end = Date.parse(t.end_at)
  if (now < start) return ['Upcoming', 'up']
  if (now < end) return ['Live', 'live']
  return ['Completed', 'done']
}

/* ---------- create ---------- */

function CreateForm({ onCreated }) {
  const [date, setDate] = useState(nextSaturday)
  const [title, setTitle] = useState('')
  const [start, setStart] = useState('12:00')
  const [end, setEnd] = useState('14:00')
  const [price, setPrice] = useState('0')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const autoTitle = `Live Test - ${date ? fmtShortDate(nptToIso(date, '12:00')) : ''}`

  async function submit(e) {
    e.preventDefault()
    setMsg(null)
    const startIso = nptToIso(date, start)
    const endIso = nptToIso(date, end)
    const p = Number(price)
    if (!date || !start || !end) return setMsg(['bad', 'Pick a date, start and end time.'])
    if (Date.parse(endIso) <= Date.parse(startIso)) return setMsg(['bad', 'End time must be after the start time.'])
    if (Date.parse(startIso) <= Date.now()) return setMsg(['bad', 'Start time is in the past.'])
    if (!Number.isInteger(p) || p < 0) return setMsg(['bad', 'Price must be a whole number of rupees (0 = free).'])

    setBusy(true)
    const { data, error } = await supabaseClient.from('live_tests')
      .insert({ title: title.trim() || autoTitle, start_at: startIso, end_at: endIso, price: p })
      .select().single()
    setBusy(false)
    if (error) return setMsg(['bad', error.message])
    setTitle('')
    setMsg(['info', `Created. Payment deadline: ${fmtTime(data.payment_deadline)}, ${fmtShortDate(data.payment_deadline)}. Now upload its questions.`])
    onCreated(data)
  }

  return (
    <form className="adm-card alt-create" onSubmit={submit}>
      <h2>Create Live Test</h2>
      <div className="alt-grid">
        <label className="alt-wide"><span>Title</span>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder={autoTitle} maxLength={120} />
        </label>
        <label><span>Date (Nepal)</span>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} required />
        </label>
        <label><span>Price (NPR, 0 = free)</span>
          <input type="number" min="0" step="1" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value)} required />
        </label>
        <label><span>Start time</span>
          <input type="time" value={start} onChange={e => setStart(e.target.value)} required />
        </label>
        <label><span>End time</span>
          <input type="time" value={end} onChange={e => setEnd(e.target.value)} required />
        </label>
      </div>
      <p className="adm-muted adm-small">Payments close 2 hours before the start. The test stays hidden until you publish it.</p>
      {msg && <p className={`adm-state ${msg[0]}`} role="status">{msg[1]}</p>}
      <button type="submit" className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create test'}</button>
    </form>
  )
}

/* ---------- upload ---------- */

function UploadQuestions({ test, count, now, onUploaded }) {
  const [parsed, setParsed] = useState(null) // { rows, errors, name }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const locked = test.is_published || Date.parse(test.start_at) <= now

  async function pick(file) {
    setMsg(null)
    setParsed(null)
    if (!file) return
    const text = await file.text()
    setParsed({ ...validateLiveCsv(text), name: file.name })
  }

  async function upload() {
    if (!parsed?.rows.length) return
    if (count > 0 && !window.confirm(`This replaces the ${count} questions already uploaded for this test. Continue?`)) return
    setBusy(true)
    try {
      const n = await rpc('admin_upload_live_questions', { p_test_id: test.id, p_rows: parsed.rows })
      setMsg(['info', `${n} questions saved for this test.`])
      setParsed(null)
      onUploaded()
    } catch (e) {
      setMsg(['bad', e.message])
    }
    setBusy(false)
  }

  const bySubject = parsed?.rows.length
    ? SUBJECTS.map(s => [s, parsed.rows.filter(r => r.Subject === s).length]).filter(([, n]) => n)
    : []

  return (
    <section className="alt-block">
      <h3>Questions <span className="adm-pill">{count}</span></h3>
      {locked ? (
        <p className="adm-muted adm-small">
          {test.is_published ? 'Unpublish the test to change its questions.' : 'The test has started; its questions can no longer change.'}
        </p>
      ) : (
        <>
          <p className="adm-muted adm-small">
            CSV columns: Subject, Chapter, Section, Difficulty, Question, option_a, option_b, option_c, option_d,
            correct_answer (A/B/C/D). Optional: Explanation. Row order = question order.
          </p>
          <label className="alt-file">
            <FiUpload aria-hidden="true" /> <span>{parsed?.name || 'Choose CSV file'}</span>
            <input type="file" accept=".csv,text/csv" onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </>
      )}

      {parsed?.errors.length > 0 && (
        <div className="alt-errors" role="alert">
          <p><strong>{parsed.errors.length} problem{parsed.errors.length === 1 ? '' : 's'} — fix the file and choose it again. Nothing was saved.</strong></p>
          <ul>
            {parsed.errors.slice(0, 50).map((e, i) => <li key={i}>Row {e.line}: {e.message}</li>)}
          </ul>
          {parsed.errors.length > 50 && <p className="adm-small">…and {parsed.errors.length - 50} more.</p>}
        </div>
      )}

      {parsed?.rows.length > 0 && (
        <div className="alt-preview">
          <p><strong>{parsed.rows.length} questions, all valid.</strong> {bySubject.map(([s, n]) => `${s} ${n}`).join(' · ')}</p>
          <h4>Preview (first 3)</h4>
          <ol>
            {parsed.rows.slice(0, 3).map((r, i) => (
              <li key={i}>
                <p>{r.Questions}</p>
                <ul className="alt-opts">
                  {['A', 'B', 'C', 'D'].map(l => (
                    <li key={l} className={r.correct_answer === l ? 'ok' : ''}>{l}. {r[`option_${l.toLowerCase()}`]}</li>
                  ))}
                </ul>
                <small>{r.Subject} · {r.Chapter}{r.Section ? ` · ${r.Section}` : ''}{r.Difficulty ? ` · ${r.Difficulty}` : ''}</small>
              </li>
            ))}
          </ol>
          <button type="button" className="primary" onClick={upload} disabled={busy}>
            {busy ? 'Saving…' : `Save ${parsed.rows.length} questions`}
          </button>
        </div>
      )}
      {msg && <p className={`adm-state ${msg[0]}`} role="status">{msg[1]}</p>}
    </section>
  )
}

/* ---------- payments ---------- */

function Payments({ test, onChanged }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [shot, setShot] = useState(null) // { url, name }

  const [reload, setReload] = useState(0)
  const load = () => setReload(n => n + 1)
  useEffect(() => {
    let alive = true
    rpc('admin_list_live_payments', { p_test_id: test.id })
      .then(d => { if (alive) { setList(d); setErr('') } })
      .catch(e => { if (alive) setErr(e.message) })
    return () => { alive = false }
  }, [test.id, reload])

  async function view(p) {
    const { data, error } = await supabaseClient.storage.from('payment-proofs').createSignedUrl(p.screenshot_path, 300)
    if (error) return setErr(error.message)
    setShot({ url: data.signedUrl, name: p.student_name || p.student_email })
  }

  async function review(p, status) {
    setBusyId(p.id)
    try {
      await rpc('review_live_payment', { p_payment_id: p.id, p_status: status })
      load()
      onChanged()
    } catch (e) { setErr(e.message) }
    setBusyId(null)
  }

  if (test.price <= 0) return <section className="alt-block"><h3>Payments</h3><p className="adm-muted adm-small">Free test — no payments.</p></section>

  return (
    <section className="alt-block">
      <h3>
        Payments
        <span className="adm-pill">{list ? list.filter(p => p.status === 'pending').length : '…'} pending</span>
        <button type="button" className="icon" onClick={load} aria-label="Refresh payments"><FiRefreshCw /></button>
      </h3>
      {err && <p className="adm-state bad">{err}</p>}
      {!list ? <p className="adm-empty">Loading…</p> : list.length === 0 ? <p className="adm-empty">No payments yet.</p> : (
        <ul className="alt-pays">
          {list.map(p => (
            <li key={p.id} className={p.status}>
              <div className="alt-pay-who">
                <strong>{p.student_name || 'No name'}</strong>
                <span>{p.student_email}</span>
              </div>
              <div className="alt-pay-meta">
                <span>{fmtNpr(p.amount)}</span>
                <span>Txn: <code>{p.txn_ref}</code></span>
                <span>{fmtShortDate(p.created_at)} {fmtTime(p.created_at)}</span>
              </div>
              <span className={`alt-st ${p.status}`}>{p.status}</span>
              <div className="alt-pay-actions">
                <button type="button" className="adm-link-btn" onClick={() => view(p)}><FiImage /> Screenshot</button>
                {p.status !== 'approved' && (
                  <button type="button" className="primary" disabled={busyId === p.id} onClick={() => review(p, 'approved')}><FiCheck /> Approve</button>
                )}
                {p.status !== 'rejected' && (
                  <button type="button" disabled={busyId === p.id} onClick={() => review(p, 'rejected')}><FiX /> Reject</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {shot && (
        <div className="alt-overlay" onClick={() => setShot(null)}>
          <figure className="alt-shot" onClick={e => e.stopPropagation()}>
            <button type="button" className="icon" aria-label="Close" onClick={() => setShot(null)}><FiX /></button>
            <img src={shot.url} alt={`Payment screenshot from ${shot.name}`} />
            <figcaption>{shot.name}</figcaption>
          </figure>
        </div>
      )}
    </section>
  )
}

/* ---------- page ---------- */

export default function AdminLiveTests() {
  const [tests, setTests] = useState(null)
  const [counts, setCounts] = useState({}) // test id -> question count
  const [pending, setPending] = useState({}) // test id -> pending payments
  const [selId, setSelId] = useState(null)
  const [err, setErr] = useState('')
  const [pubBusy, setPubBusy] = useState(false)

  const [now, setNow] = useState(() => Date.now())
  const [reload, setReload] = useState(0)
  const load = useCallback(() => setReload(n => n + 1), [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data, error } = await supabaseClient.from('live_tests').select('*').order('start_at', { ascending: false })
      if (!alive) return
      if (error) { setErr(error.message); return }
      const c = {}
      await Promise.all(data.map(async t => {
        const { count } = await supabaseClient.from('mcq').select('mcq_id', { count: 'exact', head: true }).eq('live_test_id', t.id)
        c[t.id] = count || 0
      }))
      const { data: pays } = await supabaseClient.from('live_test_payments').select('live_test_id').eq('status', 'pending')
      if (!alive) return
      const pc = {}
      ;(pays || []).forEach(p => { pc[p.live_test_id] = (pc[p.live_test_id] || 0) + 1 })
      setTests(data)
      setCounts(c)
      setPending(pc)
      setNow(Date.now())
      setErr('')
    })()
    return () => { alive = false }
  }, [reload])

  const sel = useMemo(() => tests?.find(t => t.id === selId) || null, [tests, selId])

  async function togglePublish() {
    if (!sel) return
    const next = !sel.is_published
    if (next && !counts[sel.id]) { setErr('Upload questions before publishing.'); return }
    if (!next && Date.parse(sel.start_at) <= now &&
      !window.confirm('This test has already started. Unpublishing hides it from students. Continue?')) return
    setPubBusy(true)
    const { error } = await supabaseClient.from('live_tests').update({ is_published: next }).eq('id', sel.id)
    setPubBusy(false)
    if (error) { setErr(error.message); return }
    load()
  }

  return (
    <div className="adm alt">
      <header className="adm-top">
        <h1>Live Tests</h1>
        <Link to="/admin" className="adm-link"><FiArrowLeft aria-hidden="true" /> Admin</Link>
      </header>

      {err && <p className="adm-state bad" role="alert">{err}</p>}

      <div className="alt-layout">
        <div>
          <CreateForm onCreated={t => { setSelId(t.id); load() }} />

          <section className="adm-card">
            <h2>Past / Upcoming Tests</h2>
            {!tests ? <p className="adm-empty">Loading…</p> : tests.length === 0 ? <p className="adm-empty">No live tests yet.</p> : (
              <ul className="alt-list">
                {tests.map(t => {
                  const [label, cls] = statusOf(t, now)
                  return (
                    <li key={t.id}>
                      <button type="button" className={`alt-item ${selId === t.id ? 'on' : ''}`} onClick={() => setSelId(t.id)}>
                        <span className={`alt-dot ${cls}`} aria-hidden="true" />
                        <span className="alt-item-main">
                          <strong>{t.title}</strong>
                          <small>{fmtShortDate(t.start_at)} · {fmtWindow(t)} · {t.price > 0 ? fmtNpr(t.price) : 'Free'} · {counts[t.id] ?? '…'} Q</small>
                        </span>
                        {pending[t.id] > 0 && <span className="alt-badge">{pending[t.id]} to review</span>}
                        <span className={`alt-tag ${t.is_published ? cls : 'draft'}`}>{t.is_published ? label : 'Draft'}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>

        <div>
          {!sel ? (
            <section className="adm-card"><p className="adm-empty">Pick a test to upload questions, publish it or review payments.</p></section>
          ) : (
            <section className="adm-card alt-detail">
              <div className="alt-detail-head">
                <div>
                  <h2>{sel.title}</h2>
                  <p className="adm-muted adm-small">
                    {fmtDate(sel.start_at)} ({isoToNptDate(sel.start_at)}) · {fmtWindow(sel)} Nepal time ·{' '}
                    {sel.price > 0 ? `${fmtNpr(sel.price)} · pay by ${fmtTime(sel.payment_deadline)}, ${fmtShortDate(sel.payment_deadline)}` : 'Free'}
                  </p>
                </div>
                <label className="alt-switch">
                  <span>Publish</span>
                  <input type="checkbox" role="switch" checked={sel.is_published} disabled={pubBusy} onChange={togglePublish} />
                  <i aria-hidden="true" />
                </label>
              </div>

              <UploadQuestions test={sel} count={counts[sel.id] || 0} now={now} onUploaded={load} />
              <Payments key={sel.id} test={sel} onChanged={load} />
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
