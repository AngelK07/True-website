import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  FiCalendar, FiChevronDown, FiChevronLeft, FiChevronRight, FiChevronUp, FiCheck,
  FiFileText, FiPlay, FiCheckSquare, FiExternalLink, FiLock, FiClock, FiRadio,
} from 'react-icons/fi'
import supabaseClient from '../../API/supabase'
import { useAuth } from '../../context/authProvider'
import AppSidebar from '../../components/AppSidebar'
import { hasAccess } from '../../API/VIdeoutils'
import { useNotesLibrary, practiceTarget } from '../lib/notes'
import {
  ROUTINE_SLUG, ROUTINE_SUBJECTS, kathmanduToday, dayNumberOn, dayDate, trackableItems,
  parseRevision, resolveSyllabus,
} from '../lib/routine'
import { chapterMapping } from '../data/routineChapterMap'
import '../Css/Routines.css'

const BATCH = { DROPPER: 'Dropper Batch', FRESHER: 'Pre-Medical Batch' }
const CATCHUP_PAGE = 8
const NO_DAYS = []
const subjectClass = (s) => `rt-sub-${String(s || 'none').toLowerCase()}`

/* ------------------------------------------------------------------ */
/*  Data                                                               */
/* ------------------------------------------------------------------ */

// Re-reads Nepal's date every minute so a page left open past midnight moves to the next day.
function useKathmanduToday() {
  const [today, setToday] = useState(() => kathmanduToday())
  useEffect(() => {
    const id = setInterval(() => setToday(kathmanduToday()), 60000)
    return () => clearInterval(id)
  }, [])
  return today
}

function useRoutineData(userId) {
  const [state, setState] = useState({ status: 'loading', template: null, profile: null, done: new Set() })
  useEffect(() => {
    if (!userId) return
    let alive = true
    ;(async () => {
      const [tpl, prof] = await Promise.all([
        supabaseClient.from('routine_templates').select('id,items')
          .eq('items->>slug', ROUTINE_SLUG).eq('is_archived', false)
          .order('created_at', { ascending: true }).limit(1).maybeSingle(),
        supabaseClient.from('profiles').select('plan_expires_at,role,student_type').eq('id', userId).maybeSingle(),
      ])
      if (!alive) return
      if (tpl.error || !tpl.data) {
        if (tpl.error) console.error('routine load failed:', tpl.error.message)
        setState({ status: tpl.error ? 'error' : 'missing', template: null, profile: prof.data, done: new Set() })
        return
      }
      const prog = await supabaseClient.from('routine_progress').select('item_id')
        .eq('user_id', userId).eq('template_id', tpl.data.id)
      if (!alive) return
      if (prog.error) console.error('routine progress load failed:', prog.error.message)
      setState({
        status: 'ready',
        template: tpl.data,
        profile: prof.data,
        done: new Set((prog.data || []).map(r => r.item_id)),
      })
    })()
    return () => { alive = false }
  }, [userId])
  return [state, setState]
}

/**
 * Videos and MCQ counts for the given items, fetched in batches (one query each) and cached.
 * Notes come from the Notes library, which is loaded once.
 */
function useResources(items, enabled) {
  const [videos, setVideos] = useState({})     // `${subject}|${chapter}` -> [{id,title}] (sorted)
  const [counts, setCounts] = useState({})     // `${subject}|${mcqName}` -> number
  const requested = useRef({ video: new Set(), mcq: new Set() })

  useEffect(() => {
    if (!enabled) return
    const videoNames = new Set()
    const mcqKeys = []
    for (const it of items) {
      const map = chapterMapping(it.subject, it.chapter)
      if (map.video) {
        const parent = resolveSyllabus(it.subject, map.video)?.chapter
        for (const name of [map.video, parent]) {
          const k = `${it.subject}|${name}`
          if (name && !requested.current.video.has(k)) { requested.current.video.add(k); videoNames.add(name) }
        }
      }
      if (map.mcq) {
        const k = `${it.subject}|${map.mcq}`
        const r = resolveSyllabus(it.subject, map.mcq)
        if (r && !requested.current.mcq.has(k)) { requested.current.mcq.add(k); mcqKeys.push({ k, subject: it.subject, ...r }) }
      }
    }

    if (videoNames.size) {
      supabaseClient.from('video_sessions').select('id,title,subject,chapter,sort_order')
        .eq('is_published', true).in('chapter', [...videoNames])
        .order('sort_order', { ascending: true })
        .then(({ data, error }) => {
          if (error) { console.error('routine videos failed:', error.message); return }
          setVideos(prev => {
            const next = { ...prev }
            for (const name of videoNames) {
              // Mark every requested name as looked up, even with no match.
              for (const s of ROUTINE_SUBJECTS) if (!next[`${s}|${name}`]) next[`${s}|${name}`] = []
            }
            for (const v of data || []) {
              const k = `${v.subject}|${v.chapter}`
              next[k] = [...(next[k] || []).filter(x => x.id !== v.id), { id: v.id, title: v.title }]
            }
            return next
          })
        })
    }

    if (mcqKeys.length) {
      supabaseClient.rpc('routine_mcq_counts', {
        p_subjects: mcqKeys.map(x => x.subject),
        p_chapters: mcqKeys.map(x => x.chapter),
        p_sections: mcqKeys.map(x => x.section),
      }).then(({ data, error }) => {
        if (error) {
          console.error('routine mcq counts failed:', error.message)
          setCounts(prev => ({ ...prev, ...Object.fromEntries(mcqKeys.map(x => [x.k, 0])) }))
          return
        }
        const got = {}
        mcqKeys.forEach((x, i) => { got[x.k] = Number(data?.[i]?.n ?? 0) })
        setCounts(prev => ({ ...prev, ...got }))
      })
    }
  }, [items, enabled])

  return { videos, counts }
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function Routines() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const userId = user?.id
  const todayIso = useKathmanduToday()
  const [data, setData] = useRoutineData(userId)
  const notesLib = useNotesLibrary()

  const routine = data.template?.items
  const templateId = data.template?.id
  const days = routine?.days || NO_DAYS
  const total = days.length
  const start = routine?.start_date
  const showDates = routine?.show_dates !== false
  const routineName = routine?.name || 'Phase A'

  const todayDay = start ? dayNumberOn(start, todayIso) : 1
  const beforeStart = todayDay < 1
  const afterEnd = total > 0 && todayDay > total
  const clampDay = (n) => Math.min(Math.max(n, 1), Math.max(total, 1))

  const [selected, setSelected] = useState(null)        // null = follow today
  const selectedDay = clampDay(selected ?? todayDay)
  const [week, setWeek] = useState(null)                // null = week of the selected day
  const weekIdx = week ?? Math.floor((selectedDay - 1) / 7)
  const lastWeek = Math.max(0, Math.floor((total - 1) / 7))

  const profile = data.profile
  const paid = hasAccess({ access_level: 'paid' }, {
    user, planExpiresAt: profile?.plan_expires_at, isAdmin: profile?.role === 'admin',
  })
  const batch = BATCH[profile?.student_type] || null

  const allTrackable = useMemo(() => days.flatMap(d => trackableItems(d).map(i => ({ ...i, day: d.day }))), [days])
  const done = data.done
  const doneCount = allTrackable.filter(i => done.has(i.id)).length

  // Catch up: trackable, not done, from days before today. Oldest first (days are in order).
  const catchUp = useMemo(
    () => (paid ? allTrackable.filter(i => i.day < todayDay && !done.has(i.id)) : []),
    [paid, allTrackable, todayDay, done],
  )

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => weekIdx * 7 + i + 1),
    [weekIdx],
  )
  const dayByNumber = useMemo(() => new Map(days.map(d => [d.day, d])), [days])
  const current = dayByNumber.get(selectedDay)

  // One batch of lookups for the visible week plus catch-up items.
  const lookupItems = useMemo(() => {
    const list = weekDays.flatMap(n => trackableItems(dayByNumber.get(n)))
    return [...list, ...catchUp]
  }, [weekDays, dayByNumber, catchUp])
  const res = useResources(lookupItems, paid && data.status === 'ready')

  const resourcesFor = useCallback((item) => {
    const map = chapterMapping(item.subject, item.chapter)
    const out = { notes: null, video: null, mcq: null, loading: false }
    if (map.notes) {
      const ch = notesLib.chapters.find(c => c.subject === item.subject && c.name === map.notes)
      if (ch && ch.files.length) {
        out.notes = { name: map.notes, href: `/notes?${new URLSearchParams({ subject: item.subject, open: map.notes })}` }
      }
    }
    if (notesLib.loading) out.loading = true
    if (map.video) {
      const exact = res.videos[`${item.subject}|${map.video}`]
      const parentName = resolveSyllabus(item.subject, map.video)?.chapter
      const parent = parentName && parentName !== map.video ? res.videos[`${item.subject}|${parentName}`] : []
      if (exact === undefined) out.loading = true
      const v = exact?.[0] || parent?.[0]
      if (v) out.video = v
    }
    if (map.mcq) {
      const n = res.counts[`${item.subject}|${map.mcq}`]
      if (n === undefined) out.loading = true
      else if (n > 0) out.mcq = { count: n, href: practiceTarget(item.subject, map.mcq)?.path }
    }
    return out
  }, [notesLib.chapters, notesLib.loading, res.videos, res.counts])

  // Mark done: optimistic, rolled back with a message if the request fails.
  const [saveError, setSaveError] = useState('')
  const pending = useRef(new Set())
  useEffect(() => {
    if (!saveError) return
    const t = setTimeout(() => setSaveError(''), 4000)
    return () => clearTimeout(t)
  }, [saveError])

  const toggleDone = useCallback(async (itemId) => {
    if (!userId || !templateId || pending.current.has(itemId)) return
    pending.current.add(itemId)
    const wasDone = data.done.has(itemId)
    const flip = (on) => setData(s => {
      const next = new Set(s.done)
      on ? next.add(itemId) : next.delete(itemId)
      return { ...s, done: next }
    })
    flip(!wasDone)
    const row = { user_id: userId, template_id: templateId, item_id: itemId }
    const { error } = wasDone
      ? await supabaseClient.from('routine_progress').delete().match(row)
      : await supabaseClient.from('routine_progress').insert(row)
    // 23505 = already marked done elsewhere (another tab): the end state is what we wanted.
    if (error && error.code !== '23505') {
      console.error('routine progress save failed:', error.message)
      flip(wasDone)
      setSaveError(wasDone ? "Couldn't unmark that item. Try again." : "Couldn't save “done”. Try again.")
    }
    pending.current.delete(itemId)
  }, [userId, templateId, data.done, setData])

  const pick = (n) => { setSelected(n); setWeek(null) }
  const backToToday = () => { setSelected(null); setWeek(null) }

  /* ---------- states ---------- */

  if (data.status === 'loading') {
    return <Shell><p className="rt-state">Loading your routine…</p></Shell>
  }
  if (data.status !== 'ready' || !total) {
    return (
      <Shell>
        <p className="rt-state">
          {data.status === 'error'
            ? 'Could not load your routine. Check your connection and refresh.'
            : 'Your routine isn’t available yet. Please check back soon.'}
        </p>
      </Shell>
    )
  }

  const todayDate = dayDate(start, todayDay)
  const firstDate = dayDate(start, 1)
  const daysLeft = 1 - todayDay
  const status = beforeStart
    ? (showDates ? `Routine starts ${firstDate.bsShort}` : `Starts in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`)
    : afterEnd ? 'Routine complete' : <>Day {todayDay} <small>of</small> {total}</>
  const pct = allTrackable.length ? Math.round((doneCount / allTrackable.length) * 100) : 0

  return (
    <Shell>
      <header className="rt-head">
        <div>
          <h1>My Routine</h1>
          <p className="rt-sub">
            {batch && <>{batch} · </>}{routineName} · {status}
          </p>
        </div>
        {showDates && <p className="rt-today"><FiCalendar aria-hidden="true" /> {todayDate.bsLong} · {todayDate.adLong}</p>}
      </header>

      <div className="rt-progress">
        <span className="rt-bar" role="progressbar" aria-valuemin={0} aria-valuemax={allTrackable.length}
          aria-valuenow={doneCount} aria-label="Routine progress"><i style={{ width: `${pct}%` }} /></span>
        <span className="rt-progress-text">{doneCount} of {allTrackable.length} items marked done</span>
      </div>

      <WeekStrip
        start={start} showDates={showDates} total={total} weekDays={weekDays} dayByNumber={dayByNumber}
        todayDay={todayDay} selectedDay={selectedDay} done={done} showDots={paid}
        canPrev={weekIdx > 0} canNext={weekIdx < lastWeek}
        onPrev={() => setWeek(weekIdx - 1)} onNext={() => setWeek(weekIdx + 1)} onPick={pick}
      />

      {selectedDay !== clampDay(todayDay) && (
        <button type="button" className="rt-linkbtn rt-back" onClick={backToToday}>
          ← Back to {beforeStart ? 'Day 1' : afterEnd ? `Day ${total}` : 'today'}
        </button>
      )}

      {paid ? (
        <DayCard
          key={selectedDay}
          day={current} start={start} showDates={showDates} isToday={selectedDay === todayDay} beforeStart={beforeStart && selectedDay === 1}
          weeklyTest={routine.weekly_test} done={done} onToggle={toggleDone} resourcesFor={resourcesFor}
          onLiveTest={() => navigate('/QuizSelection?tab=live')}
        />
      ) : (
        <LockedCard day={current} start={start} showDates={showDates} total={total} isToday={selectedDay === todayDay} onEnroll={() => navigate('/payment')} />
      )}

      {paid && catchUp.length > 0 && (
        <CatchUp items={catchUp} start={start} showDates={showDates} done={done} onToggle={toggleDone} resourcesFor={resourcesFor} />
      )}

      <Phases phases={routine.phases || []} />

      <Timetable rows={routine.timetable || []} />

      {saveError && <p className="rt-toast" role="alert">{saveError}</p>}
    </Shell>
  )
}

function Shell({ children }) {
  return (
    <div className="rt-shell">
      <AppSidebar active="routines" bottomNav />
      <main className="rt-main">{children}</main>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Week strip                                                         */
/* ------------------------------------------------------------------ */

function WeekStrip({ start, showDates, total, weekDays, dayByNumber, todayDay, selectedDay, done, showDots, canPrev, canNext, onPrev, onNext, onPick }) {
  const stripRef = useRef(null)
  // Keep the selected pill in view when the strip scrolls (mobile).
  useEffect(() => {
    const strip = stripRef.current
    const pill = strip?.querySelector('.rt-pill.selected')
    if (!strip || !pill || strip.scrollWidth <= strip.clientWidth) return
    strip.scrollLeft = pill.offsetLeft - strip.offsetLeft - (strip.clientWidth - pill.offsetWidth) / 2
  }, [selectedDay, weekDays])

  return (
    <nav className="rt-week" aria-label="Routine week">
      <button type="button" className="rt-arrow" onClick={onPrev} disabled={!canPrev} aria-label="Previous week">
        <FiChevronLeft />
      </button>
      <div className="rt-pills" ref={stripRef}>
        {weekDays.map(n => {
          const d = dayDate(start, n)
          const inRange = n >= 1 && n <= total
          const day = dayByNumber.get(n)
          const items = trackableItems(day)
          let dot = null
          if (showDots && inRange && n < todayDay && items.length) {
            const k = items.filter(i => done.has(i.id)).length
            dot = k === items.length ? 'green' : k > 0 ? 'amber' : 'grey'
          }
          const cls = ['rt-pill', n === todayDay && 'today', n === selectedDay && 'selected', !inRange && 'out'].filter(Boolean).join(' ')
          return (
            <button key={n} type="button" className={cls} disabled={!inRange} onClick={() => onPick(n)}
              aria-current={n === todayDay ? 'date' : undefined} aria-pressed={n === selectedDay}
              aria-label={showDates ? `${d.weekdayLong} ${d.bsLong}, ${d.adLong}${inRange ? `, day ${n}` : ''}` : `Day ${n}`}>
              {showDates ? (
                <>
                  <span className="rt-pill-wd">{d.weekday}</span>
                  <span className="rt-pill-bs"><span className="rt-pill-month">{d.bsShort.split(' ')[0]} </span>{d.bsDay}</span>
                  <span className="rt-pill-ad">{d.adShort}</span>
                </>
              ) : (
                <>
                  <span className="rt-pill-wd">Day</span>
                  <span className="rt-pill-bs">{n}</span>
                </>
              )}
              {day?.type === 'test'
                ? <span className="rt-pill-tag">Test</span>
                : <span className={`rt-dot ${dot || 'none'}`} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <button type="button" className="rt-arrow" onClick={onNext} disabled={!canNext} aria-label="Next week">
        <FiChevronRight />
      </button>
    </nav>
  )
}

/* ------------------------------------------------------------------ */
/*  Day card                                                           */
/* ------------------------------------------------------------------ */

function cardTitle(start, day, isToday, beforeStart, showDates = true) {
  if (!showDates) return isToday ? 'Today' : `Day ${day}`
  const d = dayDate(start, day)
  const lead = isToday ? 'Today' : beforeStart ? 'Day 1' : d.weekday
  return <>{lead} · {d.bsShort} · {d.adShort}</>
}

function DayCard({ day, start, showDates, isToday, beforeStart, weeklyTest, done, onToggle, resourcesFor, onLiveTest }) {
  // "What you need": open by default on desktop, closed on mobile.
  const [wide] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 768px)').matches)
  const [flipped, setFlipped] = useState(() => new Set())
  if (!day) return null

  const isOpen = (id) => (wide ? !flipped.has(id) : flipped.has(id))
  const flip = (id) => setFlipped(prev => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })
  const rows = trackableItems(day)
  const test = day.items.find(i => i.kind === 'test')

  return (
    <section className="rt-card rt-day" aria-labelledby="rt-day-title">
      <header className="rt-card-head">
        <h2 id="rt-day-title">{cardTitle(start, day.day, isToday, beforeStart, showDates)}</h2>
        <span className="rt-daynum">Day {day.day}</span>
      </header>

      {day.type === 'test' && test && (
        <div className="rt-test">
          <div className="rt-test-text">
            <strong>{test.title} · {showDates ? `${dayDate(start, day.day).weekdayLong} ` : ''}{weeklyTest?.time || ''}</strong>
            {day.note && <span><FiClock aria-hidden="true" /> {day.note}</span>}
          </div>
          <button type="button" className="rt-btn" onClick={onLiveTest}><FiRadio aria-hidden="true" /> Go to Live Test</button>
        </div>
      )}

      {day.type === 'revision' && (
        <div className="rt-revday">
          <strong>{day.note || 'No class — dedicated revision'}</strong>
        </div>
      )}

      {rows.length > 0 && (
        <ul className="rt-rows">
          {rows.map(item => (
            <ItemRow key={item.id} item={item} isDone={done.has(item.id)} onToggle={onToggle}
              open={isOpen(item.id)} onFlip={() => flip(item.id)} res={resourcesFor(item)} />
          ))}
        </ul>
      )}

      {day.type !== 'test' && day.type !== 'revision' && day.note && <p className="rt-note">{day.note}</p>}

      {day.tasks?.length > 0 && (
        <div className="rt-revise">
          <span className="rt-revise-label">Also today</span>
          <ul className="rt-tasks">{day.tasks.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}

      {day.extra && <p className="rt-note rt-extra">Extra topics if someone is absent: <b>{day.extra}</b></p>}

      {day.revision?.length > 0 && <RevisionList entries={day.revision} label={day.type === 'revision' ? 'Revise' : 'Revise today'} />}
    </section>
  )
}

function SubjectLabel({ subject, label }) {
  return (
    <span className={`rt-subject ${subjectClass(subject)}`}>
      <i className="rt-sdot" aria-hidden="true" />{label || subject}
    </span>
  )
}

function DoneBox({ isDone, onToggle, label }) {
  return (
    <label className={`rt-done ${isDone ? 'on' : ''}`}>
      <input type="checkbox" checked={isDone} onChange={onToggle} aria-label={label} />
      <span className="rt-box" aria-hidden="true"><FiCheck strokeWidth={3.2} /></span>
      <span className="rt-done-text" aria-hidden="true">Mark done</span>
    </label>
  )
}

function ItemRow({ item, isDone, onToggle, open, onFlip, res }) {
  const panelId = `rt-need-${item.id}`
  return (
    <li className={`rt-row ${isDone ? 'is-done' : ''}`}>
      <div className="rt-row-main">
        <SubjectLabel subject={item.subject} label={item.subject_label} />
        <span className="rt-sep" aria-hidden="true" />
        <span className="rt-title">
          {item.title}
          {item.kind === 'pyq' && <span className="rt-badge">PYQs</span>}
        </span>
        <DoneBox isDone={isDone} onToggle={() => onToggle(item.id)} label={`Mark ${item.subject_label || item.subject}: ${item.title} done`} />
      </div>
      <div className={`rt-need ${open ? 'open' : ''}`}>
        <button type="button" className="rt-need-toggle" onClick={onFlip} aria-expanded={open} aria-controls={panelId}>
          What you need {open ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
        </button>
        {open && <div id={panelId}><NeedList res={res} chapter={item.chapter} /></div>}
      </div>
    </li>
  )
}

function NeedList({ res, chapter }) {
  const loadingText = <span className="rt-grey">Checking…</span>
  return (
    <ul className="rt-need-list">
      <li>
        <FiFileText aria-hidden="true" />
        {res.notes
          ? <span>Read notes: <Link to={res.notes.href}>{res.notes.name === chapter ? chapter : `${chapter} (${res.notes.name})`}</Link> <FiExternalLink className="rt-ext" aria-hidden="true" /></span>
          : res.loading ? loadingText : <span className="rt-grey">Will be updated soon</span>}
      </li>
      <li>
        <FiPlay aria-hidden="true" />
        {res.video
          ? <span>Watch: <Link to={`/videos/${res.video.id}`}>{res.video.title}</Link> <FiExternalLink className="rt-ext" aria-hidden="true" /></span>
          : res.loading ? loadingText : <span className="rt-grey">Covered by your mentor in the live Zoom class</span>}
      </li>
      <li>
        <FiCheckSquare aria-hidden="true" />
        {res.mcq
          ? <span>Practise <Link to={res.mcq.href}>{res.mcq.count} MCQs</Link> on this chapter <FiExternalLink className="rt-ext" aria-hidden="true" /></span>
          : res.loading ? loadingText : <span className="rt-grey">Will be updated soon</span>}
      </li>
    </ul>
  )
}

function RevisionList({ entries, label }) {
  const groups = entries.map(parseRevision)
  const grouped = groups.some(g => g.subject)
  return (
    <div className="rt-revise">
      <span className="rt-revise-label">{label}</span>
      {grouped ? (
        <ul className="rt-revise-groups">
          {groups.map((g, i) => (
            <li key={i}>
              {g.subject && <SubjectLabel subject={g.subject} />}
              <span className="rt-chips">{g.chapters.map(c => <span key={c} className="rt-chip">{c}</span>)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className="rt-chips">{groups.flatMap(g => g.chapters).map((c, i) => <span key={i} className="rt-chip">{c}</span>)}</span>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Locked (unpaid)                                                    */
/* ------------------------------------------------------------------ */

const FAKE_ROWS = [['Botany', 62], ['Zoology', 48], ['Physics', 55], ['Chemistry', 40]]

function LockedCard({ day, start, showDates, total, isToday, onEnroll }) {
  if (!day) return null
  return (
    <section className="rt-card rt-day rt-locked" aria-labelledby="rt-day-title">
      <header className="rt-card-head">
        <h2 id="rt-day-title">{cardTitle(start, day.day, isToday, false, showDates)}</h2>
        <span className="rt-daynum">Day {day.day}</span>
      </header>
      {/* Placeholder rows only: the real plan is never rendered for unpaid students. */}
      <ul className="rt-rows rt-fake" aria-hidden="true">
        {FAKE_ROWS.map(([s, w]) => (
          <li key={s} className="rt-row">
            <div className="rt-row-main">
              <SubjectLabel subject={s} />
              <span className="rt-sep" />
              <span className="rt-title"><span className="rt-fake-bar" style={{ width: `${w}%` }} /></span>
              <span className="rt-box" />
            </div>
          </li>
        ))}
      </ul>
      <div className="rt-lock">
        <FiLock aria-hidden="true" />
        <strong>Unlock your full {total}-day routine</strong>
        <button type="button" className="rt-btn" onClick={onEnroll}>Enroll now</button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/*  Catch up                                                           */
/* ------------------------------------------------------------------ */

function CatchUp({ items, start, showDates, done, onToggle, resourcesFor }) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(CATCHUP_PAGE)
  const bySubject = ROUTINE_SUBJECTS
    .map(s => [s, items.filter(i => i.subject === s).length])
    .filter(([, n]) => n > 0)
  const rest = items.length - shown

  return (
    <section className={`rt-card rt-catch ${open ? 'open' : ''}`}>
      <button type="button" className="rt-catch-head" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="rt-catch-list">
        <span className="rt-catch-title">
          {open ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
          Catch up · {items.length} item{items.length === 1 ? '' : 's'} from earlier days
        </span>
        <span className="rt-catch-chips">
          {bySubject.map(([s, n]) => <span key={s} className={`rt-count ${subjectClass(s)}`}>{s} <b>{n}</b></span>)}
        </span>
      </button>
      {open && (
        <div id="rt-catch-list">
          <ul className="rt-catch-list">
            {items.slice(0, shown).map(item => {
              const d = showDates ? dayDate(start, item.day) : null
              return (
                <li key={item.id} className="rt-catch-row">
                  <SubjectLabel subject={item.subject} label={item.subject_label} />
                  <span className="rt-catch-what">
                    <span className="rt-title">{item.title}{item.kind === 'pyq' && <span className="rt-badge">PYQs</span>}</span>
                    <span className="rt-catch-when">Day {item.day}{d ? ` · ${d.bsLong} (${d.adShort})` : ''}</span>
                  </span>
                  <DoneBox isDone={done.has(item.id)} onToggle={() => onToggle(item.id)} label={`Mark ${item.subject_label || item.subject}: ${item.title} done`} />
                  <CompactNeed res={resourcesFor(item)} />
                </li>
              )
            })}
          </ul>
          {rest > 0 && (
            <button type="button" className="rt-linkbtn rt-more" onClick={() => setShown(n => n + CATCHUP_PAGE)}>
              + {rest} more <FiChevronDown aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function CompactNeed({ res }) {
  const links = []
  if (res.notes) links.push(<Link key="n" to={res.notes.href}>Read notes</Link>)
  if (res.video) links.push(<Link key="v" to={`/videos/${res.video.id}`}>Watch video</Link>)
  if (res.mcq) links.push(<Link key="m" to={res.mcq.href}>Practise MCQs</Link>)
  return (
    <span className="rt-compact">
      {links.length ? links : <span className="rt-grey">{res.loading ? 'Checking…' : 'Resources coming soon'}</span>}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/*  Course plan (phases)                                               */
/* ------------------------------------------------------------------ */

function Phases({ phases }) {
  const [open, setOpen] = useState(false)
  if (!phases.length) return null
  return (
    <section className="rt-card rt-tt">
      <button type="button" className="rt-catch-head" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="rt-phase-list">
        <span className="rt-catch-title">
          {open ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
          Course plan
        </span>
      </button>
      {open && (
        <table id="rt-phase-list" className="rt-tt-table">
          <tbody>
            {phases.map(p => (
              <tr key={p.label}><th scope="row">{p.label}) {p.when}</th><td>{p.what}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/*  Timetable                                                          */
/* ------------------------------------------------------------------ */

function Timetable({ rows }) {
  const [open, setOpen] = useState(false)
  if (!rows.length) return null
  return (
    <section className="rt-card rt-tt">
      <button type="button" className="rt-catch-head" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="rt-tt-list">
        <span className="rt-catch-title">
          {open ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
          Daily timetable
        </span>
      </button>
      {open && (
        <table id="rt-tt-list" className="rt-tt-table">
          <tbody>
            {rows.map(([time, what], i) => (
              <tr key={i}><th scope="row">{time}</th><td>{what}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}