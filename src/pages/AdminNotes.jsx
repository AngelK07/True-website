import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FaGoogleDrive } from 'react-icons/fa'
import {
  FiAlertCircle, FiAlertTriangle, FiArrowDown, FiArrowUp, FiBookOpen, FiCheckCircle,
  FiChevronRight, FiExternalLink, FiFileText, FiFolder, FiHome, FiInfo, FiLayers, FiRefreshCw,
} from 'react-icons/fi'
import {
  SUBJECTS, loadAliases, loadLastRun, loadChapterNotes, saveTitle, saveHidden, saveOrders,
  mapSubject, mapChapter, runSync,
} from '../../API/adminNotes'

const NEW_CHAPTER = '__new__'

const fmtDate = iso => iso
  ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  : 'Never'

const sortNotes = list => [...list].sort((a, b) =>
  a.sort_order - b.sort_order || a.pdf_name.localeCompare(b.pdf_name))

const nothingNew = s => s && !(s.notes_new || s.notes_updated || s.notes_deactivated ||
  s.new_unmapped_subjects || s.new_unmapped_chapters)

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/* ---------------- Sync card ---------------- */

function SyncCard({ sync, lastRun, unmappedS, unmappedC, onSync }) {
  const running = sync.state === 'running'
  const summary = sync.summary ?? lastRun?.summary ?? null
  const failed = sync.state === 'error' || (sync.state === 'idle' && lastRun && !lastRun.ok)
  const failMsg = sync.state === 'error' ? sync.msg : lastRun?.error

  return (
    <section className="adm-card adm-sync">
      <div className="adm-sync-main">
        <FaGoogleDrive className="adm-drive" aria-hidden="true" />
        <div className="adm-sync-text">
          <h2>Sync from Drive</h2>
          <p>Pulls new and removed PDFs from the notes folder.</p>
        </div>
        <button className="primary adm-sync-btn" onClick={onSync} disabled={running}>
          <FiRefreshCw className={running ? 'spin' : ''} aria-hidden="true" />
          {running ? 'Syncing…' : 'Sync now'}
        </button>
      </div>

      <div className="adm-sync-status" role="status" aria-live="polite">
        {running && <p className="adm-state info">Syncing from Drive. This can take a minute.</p>}
        {!running && failed && (
          <p className="adm-state bad">
            <FiAlertCircle aria-hidden="true" /> Sync failed: {failMsg || 'unknown error'}
            <button className="adm-link-btn" onClick={onSync}>Retry</button>
          </p>
        )}
        {!running && !failed && (
          <div className="adm-last">
            <FiCheckCircle className="ok" aria-hidden="true" />
            <div>
              <div className="adm-muted">Last synced</div>
              <div>{fmtDate(sync.finishedAt ?? lastRun?.finished_at)}</div>
            </div>
          </div>
        )}
        {!running && sync.state === 'done' && nothingNew(sync.summary) && (
          <p className="adm-state info">Nothing new in Drive. Everything is up to date.</p>
        )}
        {!running && summary && (summary.notes_updated > 0 || summary.notes_deactivated > 0) && (
          <p className="adm-muted adm-small">
            {plural(summary.notes_updated, 'note')} updated · {summary.notes_deactivated} removed from Drive
          </p>
        )}
      </div>

      <div className="adm-stats">
        <div className="adm-stat green">
          <FiFileText aria-hidden="true" />
          <div><b>{summary ? summary.notes_new : '—'}</b><span>New notes</span></div>
        </div>
        <div className="adm-stat amber">
          <FiAlertCircle aria-hidden="true" />
          <div><b>{unmappedS}</b><span>Unmapped subjects</span></div>
        </div>
        <div className="adm-stat blue">
          <FiAlertCircle aria-hidden="true" />
          <div><b>{unmappedC}</b><span>Unmapped chapters</span></div>
        </div>
      </div>
    </section>
  )
}

/* ---------------- Unmapped folders ---------------- */

function MapRow({ name, options, allowNew, onSave }) {
  const [val, setVal] = useState('')
  const [custom, setCustom] = useState('')
  const [st, setSt] = useState({ state: 'idle' })
  const value = val === NEW_CHAPTER ? custom.trim() : val

  async function save() {
    setSt({ state: 'saving' })
    try { await onSave(value) } // on success the parent removes this row
    catch (e) { setSt({ state: 'error', msg: e.message }) }
  }

  return (
    <div className="adm-map-row">
      <div className="adm-map-name"><FiFolder aria-hidden="true" /> {name}</div>
      <div className="adm-map-ctrl">
        <select value={val} onChange={e => setVal(e.target.value)} aria-label={`Map ${name} to`}>
          <option value="">Select…</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
          {allowNew && <option value={NEW_CHAPTER}>New chapter name…</option>}
        </select>
        {val === NEW_CHAPTER && (
          <input value={custom} onChange={e => setCustom(e.target.value)}
            placeholder="Chapter name" aria-label="New chapter name" />
        )}
        <button className="primary" disabled={!value || st.state === 'saving'} onClick={save}>
          {st.state === 'saving' ? 'Saving…' : 'Save'}
        </button>
      </div>
      {st.state === 'error' && <p className="adm-state bad adm-small"><FiAlertCircle aria-hidden="true" /> {st.msg}</p>}
    </div>
  )
}

function Unmapped({ unmappedS, unmappedC, subjects, chapters, onMapSubject, onMapChapter }) {
  const subjOf = useMemo(() => Object.fromEntries(subjects.map(s => [s.raw_subject, s])), [subjects])

  const chapterOptions = rawSubject => {
    const disp = subjOf[rawSubject]?.is_mapped ? subjOf[rawSubject].display_subject : null
    const names = chapters
      .filter(c => c.is_mapped && c.display_chapter &&
        (disp ? subjOf[c.raw_subject]?.display_subject === disp : c.raw_subject === rawSubject))
      .map(c => c.display_chapter)
    return [...new Set(names)].sort()
  }

  if (!unmappedS.length && !unmappedC.length) return null
  return (
    <section className="adm-card">
      <div className="adm-head">
        <h2><FiAlertTriangle className="warn" aria-hidden="true" /> Unmapped Folders</h2>
        <span className="adm-pill">
          {plural(unmappedS.length, 'subject')} · {plural(unmappedC.length, 'chapter')}
        </span>
      </div>
      <p className="adm-muted">
        These Drive folders aren't linked to a subject or chapter yet. Students won't see them until you map them.
      </p>
      <div className="adm-map-cols">
        {unmappedS.length > 0 && (
          <div className="adm-map-col">
            <h3><FiBookOpen aria-hidden="true" /> Unmapped Subjects</h3>
            {unmappedS.map(s => (
              <MapRow key={s.raw_subject} name={s.raw_subject} options={SUBJECTS}
                onSave={v => onMapSubject(s.raw_subject, v)} />
            ))}
          </div>
        )}
        {unmappedC.length > 0 && (
          <div className="adm-map-col">
            <h3><FiLayers aria-hidden="true" /> Unmapped Chapters</h3>
            {unmappedC.map(c => (
              <MapRow key={c.raw_subject + '::' + c.raw_chapter}
                name={`${c.raw_subject} / ${c.raw_chapter}`}
                options={chapterOptions(c.raw_subject)} allowNew
                onSave={v => onMapChapter(c.raw_subject, c.raw_chapter, v)} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

/* ---------------- Notes table / cards ---------------- */

function NoteRow({ note, first, last, status, ordering, onTitle, onToggle, onMove }) {
  const [draft, setDraft] = useState(note.display_title ?? '')
  const escaping = useRef(false)
  const id = note.drive_file_id
  const saving = status?.state === 'saving'

  function commit() {
    if (escaping.current) { escaping.current = false; return }
    const next = draft.trim() || null
    setDraft(next ?? '')
    if (next !== (note.display_title ?? null)) onTitle(id, next)
  }

  return (
    <tr className={status?.state === 'error' ? 'err' : note.is_hidden ? 'hid' : ''}>
      <td className="c-title">
        <input value={draft} placeholder={note.pdf_name} aria-label={`Title for ${note.pdf_name}`}
          onChange={e => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') { escaping.current = true; setDraft(note.display_title ?? ''); e.currentTarget.blur() }
          }} />
        <div className="adm-hint">Drive: {note.pdf_name}</div>
      </td>
      <td className="c-order">
        <button className="icon" aria-label="Move up" disabled={first || ordering} onClick={() => onMove(id, -1)}>
          <FiArrowUp aria-hidden="true" />
        </button>
        <button className="icon" aria-label="Move down" disabled={last || ordering} onClick={() => onMove(id, 1)}>
          <FiArrowDown aria-hidden="true" />
        </button>
      </td>
      <td className="c-vis">
        <button role="switch" aria-checked={!note.is_hidden} className="adm-switch"
          aria-label={`Visible to students: ${note.pdf_name}`}
          disabled={saving} onClick={() => onToggle(id, !note.is_hidden)}>
          <span aria-hidden="true" />
        </button>
        <span>{note.is_hidden ? 'Hidden' : 'Visible'}</span>
      </td>
      <td className="c-prev">
        <a href={note.preview_url} target="_blank" rel="noreferrer">
          <FiExternalLink aria-hidden="true" /> Preview PDF
        </a>
      </td>
      <td className="c-status" aria-live="polite">
        {saving && <span className="adm-tag info"><FiRefreshCw className="spin" aria-hidden="true" /> Saving…</span>}
        {status?.state === 'error' && (
          <span className="adm-tag bad" title={status.msg}>
            <FiAlertCircle aria-hidden="true" /> Save failed
            <button className="adm-link-btn" onClick={status.retry}>Retry</button>
          </span>
        )}
        {!status && note.is_hidden && <span className="adm-tag">Hidden</span>}
      </td>
    </tr>
  )
}

function subjectLabel(s) {
  if (!s.is_mapped) return `${s.raw_subject} (unmapped)`
  return s.display_subject === s.raw_subject ? s.raw_subject : `${s.display_subject} (${s.raw_subject})`
}
function chapterLabel(c) {
  if (!c.is_mapped) return `${c.raw_chapter} (unmapped)`
  return c.display_chapter || c.raw_chapter
}

function NotesPanel({ subjects, chapters, reloadKey }) {
  const [pickS, setPickS] = useState('')
  const [pickC, setPickC] = useState('')

  // Derive the selection so it stays valid after a sync or mapping change.
  const withChapters = subjects.filter(s => chapters.some(c => c.raw_subject === s.raw_subject))
  const subject = subjects.find(s => s.raw_subject === pickS) ?? withChapters[0] ?? subjects[0]
  const subjChapters = subject ? chapters.filter(c => c.raw_subject === subject.raw_subject) : []
  const chapter = subjChapters.find(c => c.raw_chapter === pickC) ?? subjChapters[0]

  const key = subject && chapter ? `${subject.raw_subject}\u0000${chapter.raw_chapter}\u0000${reloadKey}` : ''
  const [data, setData] = useState({ key: null, notes: [], error: null })
  const [status, setStatusMap] = useState({})
  const [ordering, setOrdering] = useState(false)
  const notesRef = useRef([])
  useEffect(() => { notesRef.current = data.notes }, [data.notes])

  const fetchNotes = useCallback(async (k, rs, rc) => {
    try {
      const notes = await loadChapterNotes(rs, rc)
      setData(d => (d.key === k || d.pending === k) ? { key: k, notes, error: null } : d)
    } catch (e) {
      setData(d => (d.key === k || d.pending === k) ? { key: k, notes: [], error: e.message } : d)
    }
  }, [])

  useEffect(() => {
    if (!key) return
    setData(d => ({ ...d, pending: key }))
    fetchNotes(key, subject.raw_subject, chapter.raw_chapter)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const loading = key && data.key !== key
  const setNotes = fn => setData(d => ({ ...d, notes: fn(d.notes) }))
  const patch = (id, p) => setNotes(ns => ns.map(n => n.drive_file_id === id ? { ...n, ...p } : n))
  const setStatus = (id, s) => setStatusMap(m => {
    const next = { ...m }
    if (s) next[id] = s; else delete next[id]
    return next
  })

  async function onTitle(id, title) {
    setStatus(id, { state: 'saving' })
    try {
      await saveTitle(id, title)
      patch(id, { display_title: title })
      setStatus(id, null)
    } catch (e) {
      setStatus(id, { state: 'error', msg: e.message, retry: () => onTitle(id, title) })
    }
  }

  async function onToggle(id, hidden) {
    patch(id, { is_hidden: hidden })
    setStatus(id, { state: 'saving' })
    try {
      await saveHidden(id, hidden)
      setStatus(id, null)
    } catch (e) {
      patch(id, { is_hidden: !hidden })
      setStatus(id, { state: 'error', msg: e.message, retry: () => onToggle(id, hidden) })
    }
  }

  async function onMove(id, dir) {
    const all = notesRef.current
    const list = sortNotes(all.filter(n => n.is_active))
    const i = list.findIndex(n => n.drive_file_id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return

    // Every note starts at sort_order 0, so swapping would do nothing.
    // If the orders aren't distinct, renumber the chapter 1..n first.
    const distinct = new Set(list.map(n => n.sort_order)).size === list.length
    const next = list.map((n, k) => ({ ...n, sort_order: distinct ? n.sort_order : k + 1 }))
    const a = next[i].sort_order
    next[i] = { ...next[i], sort_order: next[j].sort_order }
    next[j] = { ...next[j], sort_order: a }
    const writes = next
      .filter((n, k) => n.sort_order !== list[k].sort_order)
      .map(n => ({ drive_file_id: n.drive_file_id, sort_order: n.sort_order }))
    const byId = Object.fromEntries(next.map(n => [n.drive_file_id, n.sort_order]))

    setNotes(ns => ns.map(n => n.drive_file_id in byId ? { ...n, sort_order: byId[n.drive_file_id] } : n))
    setOrdering(true)
    setStatus(id, { state: 'saving' })
    try {
      await saveOrders(writes)
      setStatus(id, null)
    } catch (e) {
      // Revert, then reload: some of the writes may have landed.
      setNotes(() => all)
      setStatus(id, { state: 'error', msg: e.message, retry: () => onMove(id, dir) })
      try {
        const fresh = await loadChapterNotes(subject.raw_subject, chapter.raw_chapter)
        setNotes(() => fresh)
      } catch { /* keep the reverted list */ }
    } finally {
      setOrdering(false)
    }
  }

  if (!subjects.length) {
    return (
      <section className="adm-card">
        <p className="adm-empty">No folders yet. Run a sync to pull them from Drive.</p>
      </section>
    )
  }

  const active = sortNotes(data.notes.filter(n => n.is_active))
  const removed = data.notes.length - active.length

  return (
    <section className="adm-card">
      <div className="adm-crumbs">
        <FiHome aria-hidden="true" />
        <FiChevronRight aria-hidden="true" className="sep" />
        <select value={subject.raw_subject} aria-label="Subject folder"
          onChange={e => { setPickS(e.target.value); setPickC('') }}>
          {subjects.map(s => <option key={s.raw_subject} value={s.raw_subject}>{subjectLabel(s)}</option>)}
        </select>
        <FiChevronRight aria-hidden="true" className="sep" />
        <select value={chapter?.raw_chapter ?? ''} aria-label="Chapter folder"
          disabled={!subjChapters.length} onChange={e => setPickC(e.target.value)}>
          {!subjChapters.length && <option value="">No chapters</option>}
          {subjChapters.map(c => <option key={c.raw_chapter} value={c.raw_chapter}>{chapterLabel(c)}</option>)}
        </select>
        {chapter && !loading && <span className="adm-count">{plural(active.length, 'note')}</span>}
      </div>

      {chapter && (
        <div className="adm-chapter-head">
          <div className="adm-chapter-icon"><FiBookOpen aria-hidden="true" /></div>
          <div>
            <h2>{subject.is_mapped ? subject.display_subject : subject.raw_subject}</h2>
            <p className="adm-muted">{chapterLabel(chapter)}</p>
          </div>
        </div>
      )}

      {!chapter && <p className="adm-empty">This subject folder has no chapter folders in Drive.</p>}
      {chapter && loading && <p className="adm-empty">Loading notes…</p>}
      {chapter && !loading && data.error && (
        <p className="adm-state bad">
          <FiAlertCircle aria-hidden="true" /> Couldn't load notes: {data.error}
          <button className="adm-link-btn" onClick={() => {
            setData(d => ({ ...d, pending: key }))
            fetchNotes(key, subject.raw_subject, chapter.raw_chapter)
          }}>Retry</button>
        </p>
      )}
      {chapter && !loading && !data.error && active.length === 0 && (
        <p className="adm-empty">No notes in this chapter yet. Add PDFs to its Drive folder, then sync.</p>
      )}

      {chapter && !loading && !data.error && active.length > 0 && (
        <table className="adm-notes">
          <thead>
            <tr><th>Title</th><th>Order</th><th>Visibility</th><th>Preview</th><th><span className="sr-only">Status</span></th></tr>
          </thead>
          <tbody>
            {active.map((n, k) => (
              <NoteRow key={n.drive_file_id} note={n} first={k === 0} last={k === active.length - 1}
                status={status[n.drive_file_id]} ordering={ordering}
                onTitle={onTitle} onToggle={onToggle} onMove={onMove} />
            ))}
          </tbody>
        </table>
      )}

      {chapter && !loading && (
        <div className="adm-foot">
          <span><FiInfo aria-hidden="true" /> Hidden notes are not visible to students.</span>
          {removed > 0 && <span className="adm-muted">{plural(removed, 'note')} removed from Drive (not shown).</span>}
        </div>
      )}
    </section>
  )
}

/* ---------------- Page ---------------- */

export default function AdminNotes() {
  const [aliases, setAliases] = useState({ subjects: [], chapters: [] })
  const [boot, setBoot] = useState({ state: 'loading' })
  const [lastRun, setLastRun] = useState(null)
  const [sync, setSync] = useState({ state: 'idle' })
  const [reloadKey, setReloadKey] = useState(0)

  const refresh = useCallback(() => Promise.all([loadAliases(), loadLastRun()]).then(
    ([a, r]) => {
      setAliases(a)
      setLastRun(r)
      setReloadKey(k => k + 1)
      setBoot({ state: 'ready' })
    },
    e => setBoot({ state: 'error', msg: e.message }),
  ), [])

  useEffect(() => {
    let off = false
    Promise.all([loadAliases(), loadLastRun()]).then(
      ([a, r]) => { if (!off) { setAliases(a); setLastRun(r); setBoot({ state: 'ready' }) } },
      e => { if (!off) setBoot({ state: 'error', msg: e.message }) },
    )
    return () => { off = true }
  }, [])

  // One source for both the stat cards and the Unmapped section.
  const unmappedS = aliases.subjects.filter(s => !s.is_mapped)
  const unmappedC = aliases.chapters.filter(c => !c.is_mapped)

  async function onSync() {
    setSync({ state: 'running' })
    try {
      const summary = await runSync()
      setSync({ state: 'done', summary, finishedAt: new Date().toISOString() })
      await refresh()
    } catch (e) {
      setSync({ state: 'error', msg: e.message })
    }
  }

  async function onMapSubject(raw, display) {
    await mapSubject(raw, display)
    setAliases(a => ({
      ...a,
      subjects: a.subjects.map(s => s.raw_subject === raw ? { ...s, display_subject: display, is_mapped: true } : s),
    }))
  }

  async function onMapChapter(rawS, rawC, display) {
    await mapChapter(rawS, rawC, display)
    setAliases(a => ({
      ...a,
      chapters: a.chapters.map(c => c.raw_subject === rawS && c.raw_chapter === rawC
        ? { ...c, display_chapter: display, is_mapped: true } : c),
    }))
  }

  if (boot.state === 'loading') return <p className="adm-empty">Loading…</p>
  if (boot.state === 'error') {
    return (
      <section className="adm-card">
        <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> Couldn't load admin data: {boot.msg}</p>
        <button onClick={() => { setBoot({ state: 'loading' }); refresh() }}>Retry</button>
      </section>
    )
  }

  return (
    <div>
      <SyncCard sync={sync} lastRun={lastRun} unmappedS={unmappedS.length} unmappedC={unmappedC.length} onSync={onSync} />
      <Unmapped unmappedS={unmappedS} unmappedC={unmappedC} subjects={aliases.subjects} chapters={aliases.chapters}
        onMapSubject={onMapSubject} onMapChapter={onMapChapter} />
      <NotesPanel subjects={aliases.subjects} chapters={aliases.chapters} reloadKey={reloadKey} />
    </div>
  )
}
