import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FiSearch, FiChevronDown, FiChevronRight, FiBookmark, FiCheck } from 'react-icons/fi'
import AppSidebar from '../../components/AppSidebar'
import { NOTE_SUBJECTS, useNotesLibrary } from '../lib/notes'
import '../Css/NotesBrowser.css'

const TABS = [
  { key: 'all', label: 'All Notes' },
  { key: 'bookmarked', label: 'Bookmarked' },
  { key: 'done', label: 'Done' },
]

export const PdfIcon = () => (
  <svg className="nb-pdf" width="18" height="20" viewBox="0 0 18 20" aria-hidden="true">
    <path d="M3 0h8l5 5v13a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" fill="currentColor" />
    <path d="M11 0v4a1 1 0 0 0 1 1h4" fill="#fff" fillOpacity=".45" />
    <text x="8.5" y="15" textAnchor="middle" fontSize="5.2" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">PDF</text>
  </svg>
)

export const DoneDot = () => (
  <span className="nb-done-dot" aria-hidden="true"><FiCheck strokeWidth={3.2} /></span>
)

export function BookmarkButton({ on, onClick, title, className = 'nb-icon-btn' }) {
  return (
    <button type="button" className={`${className} ${on ? 'on' : ''}`} aria-pressed={on}
      aria-label={`${on ? 'Remove bookmark' : 'Bookmark'}: ${title}`} onClick={onClick}>
      <FiBookmark aria-hidden="true" />
    </button>
  )
}

export function DoneCheckbox({ done, onChange, title, compact = false }) {
  return (
    <label className={`nb-done ${done ? 'is-done' : ''} ${compact ? 'compact' : ''}`}>
      <input type="checkbox" checked={done} onChange={onChange} aria-label={`Mark done: ${title}`} />
      <span className="nb-box" aria-hidden="true"><FiCheck strokeWidth={3.2} /></span>
      <span className="nb-done-text" aria-hidden="true">{done ? 'Done' : 'Mark done'}</span>
    </label>
  )
}

export default function NotesBrowser() {
  const lib = useNotesLibrary()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('all')
  const [open, setOpen] = useState(() => new Set(params.get('open') ? [params.get('open')] : []))

  const available = useMemo(() => {
    const has = new Set(lib.chapters.map(c => c.subject))
    return has.has('MAT') ? [...NOTE_SUBJECTS, 'MAT'] : NOTE_SUBJECTS
  }, [lib.chapters])
  const subject = available.includes(params.get('subject')) ? params.get('subject') : 'Physics'
  const pickSubject = (s) => setParams({ subject: s }, { replace: true })

  const q = query.trim().toLowerCase()
  const filterChapter = (c) => {
    let files = c.files
    if (tab === 'bookmarked') files = files.filter(f => lib.isBookmarked(f.drive_file_id))
    if (tab === 'done') files = files.filter(f => lib.isDone(f.drive_file_id))
    if (q && !c.name.toLowerCase().includes(q)) files = files.filter(f => f.title.toLowerCase().includes(q))
    return files
  }
  // In "All" with no search, keep empty chapters (shown as "no notes yet").
  const narrowing = tab !== 'all' || !!q
  const visible = lib.chapters
    .filter(c => c.subject === subject)
    .map(c => ({ ...c, shown: filterChapter(c) }))
    .filter(c => (narrowing ? c.shown.length > 0 : true))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

  // Nothing here, but the search hits another subject: offer to jump there.
  const elsewhere = narrowing && visible.length === 0
    ? available.filter(s => s !== subject && lib.chapters.some(c => c.subject === s && filterChapter(c).length))
    : []

  const toggleOpen = (key) => setOpen(prev => {
    const next = new Set(prev)
    next.has(key) ? next.delete(key) : next.add(key)
    return next
  })

  return (
    <div className="nb-shell">
      <AppSidebar active="notes" bottomNav />

      <main className="nb-main">
        <header className="nb-head">
          <div>
            <h1>Notes</h1>
            <p>Your study notes for CEE preparation</p>
          </div>
          <label className="nb-search">
            <FiSearch aria-hidden="true" />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Search chapters or notes" aria-label="Search chapters or notes" />
          </label>
        </header>

        {lib.saveError && <p className="nb-toast" role="alert">{lib.saveError}</p>}

        <div className="nb-tabs" role="tablist" aria-label="Filter notes">
          {TABS.map(t => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
              className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="nb-chips" aria-label="Subject">
          {available.map(s => (
            <button key={s} type="button" aria-pressed={subject === s}
              className={`nb-chip ${subject === s ? 'active' : ''}`} onClick={() => pickSubject(s)}>
              {s}
            </button>
          ))}
        </div>

        {lib.loading ? (
          <p className="nb-state">Loading notes…</p>
        ) : lib.error ? (
          <p className="nb-state">Could not load notes: {lib.error}</p>
        ) : visible.length === 0 ? (
          <div className="nb-state">
            <p>{emptyText(tab, q, subject)}</p>
            {elsewhere.length > 0 && (
              <p className="nb-elsewhere">
                Found in{' '}
                {elsewhere.map(s => (
                  <button key={s} type="button" className="nb-chip" onClick={() => pickSubject(s)}>{s}</button>
                ))}
              </p>
            )}
          </div>
        ) : (
          <div className="nb-list">
            {visible.map(c => (
              <Chapter key={c.key} chapter={c} lib={lib}
                isOpen={narrowing || open.has(c.name)} forced={narrowing}
                onToggle={() => toggleOpen(c.name)} />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}

function emptyText(tab, q, subject) {
  if (q) return `No ${subject} chapters or notes match “${q}”.`
  if (tab === 'bookmarked') return `No bookmarked ${subject} notes yet. Tap the bookmark icon on a note to save it here.`
  if (tab === 'done') return `No ${subject} notes marked done yet.`
  return `No ${subject} notes yet.`
}

function Chapter({ chapter, lib, isOpen, forced, onToggle }) {
  const total = chapter.files.length
  const done = chapter.files.filter(f => lib.isDone(f.drive_file_id)).length
  const pct = total ? Math.round((done / total) * 100) : 0
  const bodyId = `nb-ch-${chapter.key.replace(/[^a-z0-9]+/gi, '-')}`

  return (
    <section className={`nb-chapter ${isOpen ? 'open' : ''}`}>
      <button type="button" className="nb-chapter-head" onClick={onToggle} disabled={forced}
        aria-expanded={isOpen} aria-controls={bodyId}>
        <span className="nb-caret" aria-hidden="true">{isOpen ? <FiChevronDown /> : <FiChevronRight />}</span>
        <span className="nb-chapter-name">{chapter.name}</span>
        {total === 0 ? (
          <span className="nb-chapter-meta">No notes yet</span>
        ) : isOpen ? (
          <span className="nb-chapter-meta nb-progress">
            <span>{done} / {total} done</span>
            <span className="nb-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
              aria-label={`${chapter.name} progress`}><i style={{ width: `${pct}%` }} /></span>
          </span>
        ) : (
          <span className="nb-chapter-meta">{total} file{total === 1 ? '' : 's'}</span>
        )}
      </button>

      {isOpen && (
        <ul className="nb-files" id={bodyId}>
          {total === 0 && <li className="nb-file-empty">Notes for this chapter aren&apos;t uploaded yet. Ask your admin.</li>}
          {chapter.shown.map(f => (
            <FileRow key={f.drive_file_id} file={f} subject={chapter.subject} lib={lib} chapterName={chapter.name} />
          ))}
        </ul>
      )}
    </section>
  )
}

function FileRow({ file, lib, subject, chapterName }) {
  const id = file.drive_file_id
  const done = lib.isDone(id)
  const back = new URLSearchParams({ subject, open: chapterName })
  return (
    <li className={`nb-file ${done ? 'is-done' : ''}`}>
      <Link to={`/notes/${encodeURIComponent(id)}?${back}`} className="nb-file-link">
        {done ? <DoneDot /> : <PdfIcon />}
        <span className="nb-file-title">{file.title}</span>
      </Link>
      <BookmarkButton on={lib.isBookmarked(id)} title={file.title} onClick={() => lib.toggle(id, 'is_bookmarked')} />
      <DoneCheckbox done={done} title={file.title} onChange={() => lib.toggle(id, 'is_done')} />
    </li>
  )
}
