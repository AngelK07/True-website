// Student dashboard. Read-only except "Open" on the mentor message, which sets read_at.
// Every section loads in parallel and fails / empties on its own; the global
// "No progress yet" screen only shows when the student has no tests, videos or notes at all.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FiBell, FiMessageCircle, FiChevronRight, FiChevronDown, FiBarChart2, FiFileText, FiPlay } from 'react-icons/fi'
import { useAuth } from '../../context/authProvider'
import { useUnreadMessages } from '../../context/unreadMessages'
import supabaseClient from '../../API/supabase'
import AppSidebar from '../../components/AppSidebar'
import { SUBJECTS, SYLLABUS, fmtMarks, notesLink } from '../lib/exam'
import { practiceTarget } from '../lib/notes'
import { FULL_PAPER_TYPES, isFullMock, badgeOf, fmtTime } from '../lib/attempts'
import { hasAccess, pickContinue, thumbUrl } from '../../API/VIdeoutils'
import '../Css/Dashboard.css'

const PAGE = 1000 // PostgREST caps a response at 1000 rows
const WEAK_MIN_ATTEMPTED = 20
const TIER = { DROPPER: 'Dropper', FRESHER: 'Fresher' }
const DAY = 86400000

const norm = (t) => String(t || '').trim().toLowerCase()
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const fmtDate = (s) => new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/* ---------- data ---------- */

async function pageAll(build) {
  const out = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    out.push(...data)
    if (data.length < PAGE) return out
  }
}

const one = async (q) => {
  const { data, error, count } = await q
  if (error) throw new Error(error.message)
  return count ?? data
}

const loaders = {
  profile: (uid) => one(supabaseClient.from('profiles')
    .select('full_name,student_type,plan_expires_at,role').eq('id', uid).maybeSingle()),

  mocks: (uid) => pageAll(() => supabaseClient.from('quiz_attempts')
    .select('attempt_id,score,total,attempted_at,test_type,test_label')
    .eq('user_id', uid).in('test_type', FULL_PAPER_TYPES)
    .order('attempted_at', { ascending: true }).order('attempt_id', { ascending: true }))
    .then(rows => rows.filter(isFullMock)),

  topics: (uid) => pageAll(() => supabaseClient.from('student_topic_stats')
    .select('subject,chapter,attempted,correct').eq('user_id', uid)
    .order('subject').order('chapter')),

  sessions: () => one(supabaseClient.from('video_sessions')
    .select('id,title,subject,chapter,access_level,video_parts(id,part_number,bunny_video_guid,duration_seconds)')
    .eq('is_published', true)),

  progress: (uid) => pageAll(() => supabaseClient.from('video_progress')
    .select('part_id,position_seconds,duration_seconds,is_done,updated_at').eq('user_id', uid)
    .order('part_id')),

  noteMarks: (uid) => pageAll(() => supabaseClient.from('user_note_status')
    .select('drive_file_id,is_done,is_bookmarked').eq('user_id', uid).order('drive_file_id')),

  noteTotal: () => one(supabaseClient.from('drive_notes')
    .select('drive_file_id', { count: 'exact', head: true })
    .eq('is_active', true).eq('is_hidden', false)),

  recent: (uid) => one(supabaseClient.from('quiz_attempts')
    .select('attempt_id,score,total,time_taken,attempted_at,test_type')
    .eq('user_id', uid).order('attempted_at', { ascending: false }).limit(3)),

  message: (uid) => one(supabaseClient.from('feedback_messages')
    .select('id,body,created_at,read_at').eq('student_id', uid)
    .order('created_at', { ascending: false }).limit(1)),
}

// { key: { status: 'loading' | 'ready' | 'error', data, error } }
const LOADING = Object.fromEntries(Object.keys(loaders).map(k => [k, { status: 'loading' }]))

function useDashboardData(uid) {
  const [res, setRes] = useState({ uid: null, data: LOADING })
  useEffect(() => {
    if (!uid) return
    let alive = true
    const keys = Object.keys(loaders)
    Promise.all(keys.map(k => loaders[k](uid).then(
      data => ({ status: 'ready', data }),
      e => { console.error(`dashboard ${k} failed:`, e.message); return { status: 'error', error: e.message } },
    ))).then(results => {
      if (alive) setRes({ uid, data: Object.fromEntries(keys.map((k, i) => [k, results[i]])) })
    })
    return () => { alive = false }
  }, [uid])
  return res.uid === uid ? res.data : LOADING
}

/* ---------- derived ---------- */

function accessBadge(planExpiresAt) {
  if (!planExpiresAt) return { label: 'Unpaid', tone: 'muted' }
  const ms = new Date(planExpiresAt).getTime() - Date.now()
  if (ms <= 0) return { label: 'Expired', tone: 'bad' }
  const days = Math.ceil(ms / DAY)
  return { label: `${days} ${days === 1 ? 'day' : 'days'} left`, tone: 'ok' }
}

// SYLLABUS chapter for a stats row: the chapter itself, or the chapter a section belongs to.
function syllabusChapter(subject, chapter) {
  const tree = SYLLABUS[subject] || {}
  const want = norm(chapter)
  const hit = Object.keys(tree).find(c => norm(c) === want)
  if (hit) return hit
  return Object.keys(tree).find(c => tree[c].some(s => norm(s) === want)) || null
}

function subjectRows(topics) {
  return SUBJECTS.map(subject => {
    const rows = topics.filter(t => t.subject === subject)
    const attempted = rows.reduce((n, r) => n + (r.attempted || 0), 0)
    const correct = rows.reduce((n, r) => n + (r.correct || 0), 0)
    const touched = new Set(rows.filter(r => r.attempted > 0)
      .map(r => syllabusChapter(subject, r.chapter)).filter(Boolean))
    return {
      subject,
      attempted,
      accuracy: attempted ? Math.round((correct / attempted) * 100) : null,
      touched: touched.size,
      chapters: Object.keys(SYLLABUS[subject] || {}).length,
    }
  })
}

function weakChapters(topics) {
  const byChapter = new Map()
  for (const t of topics) {
    if (!t.chapter) continue
    const key = `${t.subject}|${t.chapter}`
    const cur = byChapter.get(key) || { subject: t.subject, chapter: t.chapter, attempted: 0, correct: 0 }
    cur.attempted += t.attempted || 0
    cur.correct += t.correct || 0
    byChapter.set(key, cur)
  }
  return [...byChapter.values()]
    .filter(c => c.attempted >= WEAK_MIN_ATTEMPTED)
    .map(c => ({ ...c, accuracy: (c.correct / c.attempted) * 100 }))
    .sort((a, b) => a.accuracy - b.accuracy || b.attempted - a.attempted)
    .slice(0, 5)
}

function videoSummary(sessions, progress, viewer) {
  const open = sessions.filter(s => hasAccess(s, viewer))
  const openParts = new Set(open.flatMap(s => (s.video_parts || []).map(p => p.id)))
  const done = progress.filter(r => r.is_done && openParts.has(r.part_id)).length
  const pct = openParts.size ? Math.round((done / openParts.size) * 100) : 0
  const hit = pickContinue(sessions, progress, s => hasAccess(s, viewer))
  let cont = null
  if (hit) {
    const row = progress.find(r => r.part_id === hit.part.id)
    const dur = hit.part.duration_seconds || row?.duration_seconds || 0
    cont = { ...hit, pct: dur ? clamp(Math.round(((row?.position_seconds || 0) / dur) * 100), 0, 100) : 0 }
  }
  return { pct, done, total: openParts.size, cont }
}

/* ---------- pieces ---------- */

const Skel = ({ lines = 3 }) => (
  <div className="db-skel" aria-hidden="true">
    {Array.from({ length: lines }).map((_, i) => <span key={i} />)}
  </div>
)

function Card({ title, action, className = '', state, errorText, children }) {
  return (
    <section className={`db-card ${className}`} aria-busy={state?.status === 'loading' || undefined}>
      {(title || action) && (
        <header className="db-card-head">
          {title && <h2>{title}</h2>}
          {action}
        </header>
      )}
      {state?.status === 'loading' ? <Skel />
        : state?.status === 'error' ? <p className="db-error">{errorText}</p>
          : children}
    </section>
  )
}

function MockChart({ mocks }) {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pts = mocks.slice(-10)
  const n = pts.length
  const H = 170
  const pad = { l: 34, r: 12, t: 10, b: 24 }
  const plotW = Math.max(0, width - pad.l - pad.r)
  const plotH = H - pad.t - pad.b
  const x = (i) => pad.l + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1))
  const y = (v) => pad.t + (1 - clamp(v, 0, 200) / 200) * plotH

  return (
    <div className="db-chart" ref={ref}>
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img"
          aria-label={`Scores out of 200 for your last ${n} full mock tests, oldest to newest`}>
          {[0, 50, 100, 150, 200].map(g => (
            <g key={g}>
              <line className="db-gridline" x1={pad.l} x2={width - pad.r} y1={y(g)} y2={y(g)} />
              <text className="db-axis" x={pad.l - 8} y={y(g)} dy="0.32em" textAnchor="end">{g}</text>
            </g>
          ))}
          {pts.map((p, i) => (
            <text key={p.attempt_id} className="db-axis" x={x(i)} y={H - 6} textAnchor="middle">T{i + 1}</text>
          ))}
          <polyline className="db-line" points={pts.map((p, i) => `${x(i)},${y(p.score)}`).join(' ')} />
          {pts.map((p, i) => (
            <circle key={p.attempt_id} className="db-dot" cx={x(i)} cy={y(p.score)} r="4.5" tabIndex={0}
              aria-label={`T${i + 1}: ${fmtDate(p.attempted_at)}, ${fmtMarks(p.score)} out of ${p.total}`}>
              <title>{`T${i + 1} · ${fmtDate(p.attempted_at)} · ${fmtMarks(p.score)} / ${p.total}`}</title>
            </circle>
          ))}
        </svg>
      )}
    </div>
  )
}

function ScoreSection({ state }) {
  const navigate = useNavigate()
  if (state.status !== 'ready') {
    return (
      <>
        <Card className="db-stats" state={state} errorText="Couldn't load your mock scores." />
        <Card className="db-trend" title="Mock Scores (Last 10 Tests)" state={state}
          errorText="Couldn't load your mock scores." />
      </>
    )
  }
  const mocks = state.data
  if (!mocks.length) {
    return (
      <section className="db-card db-stats db-stats-empty">
        <span className="db-empty-icon" aria-hidden="true"><FiBarChart2 /></span>
        <p>Take your first full mock test to see your score here.</p>
        <button type="button" className="db-btn" onClick={() => navigate('/QuizSelection')}>Go to MCQ Practice</button>
      </section>
    )
  }
  const latest = mocks[mocks.length - 1]
  const avg = mocks.reduce((s, m) => s + m.score, 0) / mocks.length
  return (
    <>
      <section className="db-card db-stats" aria-label="Full mock scores">
        <div className="db-stat">
          <span>Latest Mock Score</span>
          <strong>{fmtMarks(latest.score)}<small> / 200</small></strong>
        </div>
        <div className="db-stat">
          <span>Average Score</span>
          <strong>{avg.toFixed(1)}<small> / 200</small></strong>
        </div>
        <div className="db-stat">
          <span>Full Mocks Taken</span>
          <strong>{mocks.length}</strong>
        </div>
      </section>
      <section className="db-card db-trend">
        <header className="db-card-head"><h2>Mock Scores (Last {Math.min(10, mocks.length)} Tests)</h2></header>
        <MockChart mocks={mocks} />
      </section>
    </>
  )
}

function SubjectProgress({ state }) {
  const rows = useMemo(() => (state.status === 'ready' ? subjectRows(state.data) : []), [state])
  return (
    <Card title="Subject Progress" className="db-subjects" state={state}
      errorText="Couldn't load subject progress.">
      <ul className="db-subj-list">
        {rows.map(r => (
          <li key={r.subject}>
            <span className="db-subj-name">{r.subject}</span>
            <span className="db-bar" aria-hidden="true"><span style={{ width: `${r.accuracy ?? 0}%` }} /></span>
            {r.accuracy == null
              ? <span className="db-subj-pct db-muted">Not started</span>
              : <span className="db-subj-pct">{r.accuracy}%</span>}
            <span className="db-subj-ch" title="Chapters attempted / total chapters">
              {r.touched} <i>/</i> {r.chapters}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function WeakChapters({ state }) {
  const rows = useMemo(() => (state.status === 'ready' ? weakChapters(state.data) : []), [state])
  return (
    <Card title="Weakest Chapters" className="db-weak" state={state}
      errorText="Couldn't load your weakest chapters.">
      {rows.length === 0 ? (
        <p className="db-muted db-pad">Attempt {WEAK_MIN_ATTEMPTED}+ questions in a chapter to see your weak spots.</p>
      ) : (
        <ol className="db-weak-list">
          {rows.map((c, i) => {
            const practice = practiceTarget(c.subject, c.chapter)
            return (
              <li key={`${c.subject}|${c.chapter}`}>
                <span className="db-weak-n">{i + 1}.</span>
                <span className="db-weak-name">
                  {c.chapter}
                  <small>{c.subject} · {c.attempted} attempted</small>
                </span>
                <span className="db-weak-pct">{Math.round(c.accuracy)}%</span>
                <span className="db-weak-actions">
                  <Link className="db-btn ghost small" to={notesLink(c.subject, c.chapter)}>Read notes</Link>
                  <Link className="db-btn small" to={practice?.path || '/QuizSelection'}>Practise MCQs</Link>
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </Card>
  )
}

function Videos({ sessions, progress, profile, user }) {
  const navigate = useNavigate()
  const status = [sessions, progress, profile].some(s => s.status === 'loading') ? 'loading'
    : [sessions, progress].some(s => s.status === 'error') ? 'error' : 'ready'
  const summary = useMemo(() => {
    if (status !== 'ready') return null
    const viewer = { user, planExpiresAt: profile.data?.plan_expires_at, isAdmin: profile.data?.role === 'admin' }
    return videoSummary(sessions.data || [], progress.data, viewer)
  }, [status, sessions, progress, profile, user])

  return (
    <Card title="Videos" className="db-videos" state={{ status }} errorText="Couldn't load your video progress.">
      {summary && (progress.data.length === 0 ? (
        <div className="db-videos-empty">
          <p className="db-muted">Start your first video.</p>
          <button type="button" className="db-btn" onClick={() => navigate('/videos')}>
            <FiPlay aria-hidden /> Browse videos
          </button>
        </div>
      ) : (
        <div className="db-videos-body">
          <div className="db-videos-overall">
            <span>Overall Progress</span>
            <strong>{summary.pct}%</strong>
            <small>{summary.done} / {summary.total} parts done</small>
          </div>
          {summary.cont ? (
            <div className="db-continue">
              <span className="db-continue-label">Continue watching</span>
              <div className="db-continue-box">
                {thumbUrl(summary.cont.part.bunny_video_guid)
                  ? <img src={thumbUrl(summary.cont.part.bunny_video_guid)} alt="" loading="lazy" />
                  : <span className="db-thumb-ph" aria-hidden="true"><FiPlay /></span>}
                <div>
                  <strong>{summary.cont.session.title}</strong>
                  <small>
                    {[summary.cont.session.subject, summary.cont.session.chapter].filter(Boolean).join(' – ')}
                  </small>
                  <small>Part {summary.cont.partNumber} of {summary.cont.partCount}</small>
                  <span className="db-bar thin" aria-label={`${summary.cont.pct}% watched`}>
                    <span style={{ width: `${summary.cont.pct}%` }} />
                  </span>
                </div>
              </div>
              <button type="button" className="db-btn block" onClick={() => navigate(`/videos/${summary.cont.session.id}`)}>
                Resume
              </button>
            </div>
          ) : (
            <div className="db-continue">
              <p className="db-muted">Nothing in progress.</p>
              <button type="button" className="db-btn block" onClick={() => navigate('/videos')}>Browse videos</button>
            </div>
          )}
        </div>
      ))}
    </Card>
  )
}

function Notes({ marks, total }) {
  const status = [marks, total].some(s => s.status === 'loading') ? 'loading'
    : [marks, total].some(s => s.status === 'error') ? 'error' : 'ready'
  const done = status === 'ready' ? marks.data.filter(m => m.is_done).length : 0
  const saved = status === 'ready' ? marks.data.filter(m => m.is_bookmarked).length : 0
  return (
    <Card title={<><FiFileText aria-hidden /> Notes</>} className="db-notes" state={{ status }}
      errorText="Couldn't load your notes progress."
      action={<Link className="db-link" to="/notes">Open</Link>}>
      <div className="db-notes-body">
        <div><strong>{done} <i>/</i> {total.data ?? 0}</strong><span>Done</span></div>
        <div><strong>{saved}</strong><span>Bookmarked</span></div>
      </div>
    </Card>
  )
}

function RecentTests({ state }) {
  return (
    <Card title="Recent Tests" className="db-recent" state={state} errorText="Couldn't load your recent tests."
      action={<Link className="db-link" to="/history">View all</Link>}>
      {state.data?.length === 0 ? (
        <p className="db-muted db-pad">No tests yet.</p>
      ) : (
        <ul className="db-recent-list">
          {state.data?.map(a => (
            <li key={a.attempt_id}>
              <span>{fmtDate(a.attempted_at)}</span>
              <span>{badgeOf(a.test_type).label}</span>
              <strong>{fmtMarks(a.score)} / {a.total}</strong>
              <span>{fmtTime(a.time_taken)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function MentorMessage({ state, uid, onRead }) {
  const [open, setOpen] = useState(false)
  const [readAt, setReadAt] = useState(null)
  const [err, setErr] = useState('')
  const msg = state.data?.[0]
  if (state.status === 'error') {
    return <section className="db-card db-msg"><p className="db-error">Couldn't load mentor messages.</p></section>
  }
  if (state.status !== 'ready' || !msg) return null // hidden while loading and when there are none

  const unread = !msg.read_at && !readAt
  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || !unread) return
    setErr('')
    const now = new Date().toISOString()
    const { error } = await supabaseClient.from('feedback_messages')
      .update({ read_at: now })
      .eq('id', msg.id).eq('student_id', uid).is('read_at', null)
    if (error) { console.error('mark read failed:', error.message); setErr("Couldn't mark as read."); return }
    setReadAt(now)
    onRead()
  }

  return (
    <section className={`db-card db-msg ${open ? 'open' : ''}`} aria-label="Mentor messages">
      <span className="db-msg-icon" aria-hidden="true"><FiMessageCircle /></span>
      <div className="db-msg-body">
        <h2>
          Mentor Messages
          {unread && <span className="db-dot-unread" aria-label="Unread" />}
        </h2>
        <p className={open ? '' : 'db-trunc'}>{msg.body}</p>
        {open && <small className="db-muted">{fmtDate(msg.created_at)} · <Link to="/messages">All messages</Link></small>}
        {err && <p className="db-error">{err}</p>}
      </div>
      <button type="button" className="db-link db-msg-btn" aria-expanded={open} onClick={toggle}>
        {open ? 'Close' : 'Open'} {open ? <FiChevronDown aria-hidden /> : <FiChevronRight aria-hidden />}
      </button>
    </section>
  )
}

/* ---------- page ---------- */

export default function Dashboard() {
  const navigate = useNavigate()
  const { user, authReady } = useAuth()
  const uid = authReady ? user?.id : null
  const { count: unread, refresh } = useUnreadMessages()
  const d = useDashboardData(uid)
  const onRead = useCallback(() => refresh(), [refresh])

  const profile = d.profile.data
  const name = profile?.full_name?.trim()
  const tier = TIER[profile?.student_type]
  const access = d.profile.status === 'ready' ? accessBadge(profile?.plan_expires_at) : null

  const nothingYet = d.recent.status === 'ready' && d.recent.data.length === 0
    && d.progress.status === 'ready' && d.progress.data.length === 0
    && d.noteMarks.status === 'ready' && !d.noteMarks.data.some(m => m.is_done)

  return (
    <div className="db-shell">
      <AppSidebar active="dashboard" bottomNav />

      <main className="db-main">
        <header className="db-head">
          <h1>{d.profile.status === 'loading' ? <span className="db-skel-inline" /> : `Hi, ${name || 'there'}`}</h1>
          <div className="db-badges">
            {tier && <span className="db-badge tier">{tier}</span>}
            {access && <span className={`db-badge access ${access.tone}`}>{access.label}</span>}
          </div>
          <Link to="/messages" className="db-bell" aria-label={unread ? `Messages, ${unread} unread` : 'Messages'}>
            <FiBell aria-hidden />
            {unread > 0 && <span className="db-bell-count">{unread > 9 ? '9+' : unread}</span>}
          </Link>
        </header>
        {d.profile.status === 'error' && <p className="db-error db-head-error">Couldn't load your profile.</p>}

        {nothingYet ? (
          <section className="db-card db-global-empty">
            <span className="db-empty-icon big" aria-hidden="true"><FiBarChart2 /></span>
            <h2>No progress yet</h2>
            <p>Take your first mock test to see your score here.</p>
            <button type="button" className="db-btn" onClick={() => navigate('/QuizSelection')}>Go to MCQ Practice</button>
          </section>
        ) : (
          <div className="db-grid">
            <ScoreSection state={d.mocks} />
            <SubjectProgress state={d.topics} />
            <WeakChapters state={d.topics} />
            <Videos sessions={d.sessions} progress={d.progress} profile={d.profile} user={user} />
            <Notes marks={d.noteMarks} total={d.noteTotal} />
            <RecentTests state={d.recent} />
            <MentorMessage key={d.message.data?.[0]?.id} state={d.message} uid={uid} onRead={onRead} />
          </div>
        )}
      </main>
    </div>
  )
}
