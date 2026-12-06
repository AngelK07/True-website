import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { FiArrowLeft, FiBookmark, FiCheck } from 'react-icons/fi'
import AppSidebar from '../../components/AppSidebar'
import { useNotesLibrary, practiceTarget } from '../lib/notes'
import { PdfIcon, DoneDot, BookmarkButton } from './NotesBrowser'
import '../Css/NotesBrowser.css' // shared tokens + shell
import '../Css/NoteViewer.css'

export default function NoteViewer() {
  const { fileId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const lib = useNotesLibrary()

  const file = lib.files.get(fileId)
  const chapter = file && lib.chapters.find(c => c.key === file.chapterKey)

  const shell = (body) => (
    <div className="nb-shell">
      <AppSidebar active="notes" hideMobileBar />
      <main className="nv-main">{body}</main>
    </div>
  )

  if (lib.loading) return shell(<p className="nb-state">Loading note…</p>)
  if (lib.error) return shell(<p className="nb-state">Could not load note: {lib.error}</p>)
  if (!file || !chapter) {
    return shell(<p className="nb-state">This note isn&apos;t available. <Link to="/notes">Back to Notes</Link></p>)
  }

  const backParams = new URLSearchParams({ subject: chapter.subject, open: chapter.name })
  const backTo = `/notes?${params.get('subject') ? params : backParams}`
  const done = lib.isDone(fileId)
  const marked = lib.isBookmarked(fileId)
  const practice = practiceTarget(chapter.subject, chapter.name)
  const toggleDone = () => lib.toggle(fileId, 'is_done')
  const toggleMark = () => lib.toggle(fileId, 'is_bookmarked')

  return shell(
    <>
      <header className="nv-head">
        <Link to={backTo} className="nv-back" aria-label={`Back to ${chapter.name}`}><FiArrowLeft /></Link>
        <h1 className="nv-chapter">{chapter.name}</h1>
        <div className="nv-actions">
          <BookmarkButton on={marked} title={file.title} onClick={toggleMark} />
          <DoneButton done={done} onClick={toggleDone} />
        </div>
      </header>

      <div className="nv-title">
        <PdfIcon />
        <h2>{file.title}</h2>
      </div>

      {lib.saveError && <p className="nb-toast" role="alert">{lib.saveError}</p>}

      <div className="nv-layout">
        <div className="nv-frame">
          {/* Drive's own viewer: toolbar, zoom and download are Google's, not ours. */}
          <iframe key={fileId} src={file.preview_url} title={file.title} allow="autoplay" />
        </div>

        <aside className="nv-side" aria-labelledby="nv-side-title">
          <div className="nv-side-card">
            <h3 id="nv-side-title">In this chapter</h3>
            <ul>
              {chapter.files.map(f => {
                const current = f.drive_file_id === fileId
                return (
                  <li key={f.drive_file_id}>
                    <Link to={`/notes/${encodeURIComponent(f.drive_file_id)}?${backParams}`} replace
                      className={`nv-side-file ${current ? 'current' : ''} ${lib.isDone(f.drive_file_id) ? 'is-done' : ''}`}
                      aria-current={current ? 'page' : undefined}>
                      {lib.isDone(f.drive_file_id) ? <DoneDot /> : <PdfIcon />}
                      <span>{f.title}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
          {practice && (
            <button type="button" className="nv-practice" onClick={() => navigate(practice.path)}>
              {practice.exact ? 'Practise MCQs on this chapter' : `Practise ${chapter.subject} MCQs`}
            </button>
          )}
        </aside>
      </div>

      <div className="nv-bar">
        <button type="button" className={`nv-bar-mark ${marked ? 'on' : ''}`} aria-pressed={marked}
          aria-label={marked ? 'Remove bookmark' : 'Bookmark'} onClick={toggleMark}>
          <FiBookmark aria-hidden="true" />
        </button>
        <button type="button" className={`nv-bar-done ${done ? 'is-done' : ''}`} aria-pressed={done} onClick={toggleDone}>
          <FiCheck aria-hidden="true" strokeWidth={3} /> {done ? 'Done' : 'Mark done'}
        </button>
      </div>
    </>
  )
}

function DoneButton({ done, onClick }) {
  return (
    <button type="button" className={`nv-done-btn ${done ? 'is-done' : ''}`} aria-pressed={done} onClick={onClick}>
      <span className="nb-box" aria-hidden="true"><FiCheck strokeWidth={3.2} /></span>
      {done ? 'Done' : 'Mark done'}
    </button>
  )
}
