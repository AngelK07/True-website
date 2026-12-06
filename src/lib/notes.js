// Student Notes: read the Drive-synced library and the user's bookmark/done marks.
// Tables: subject_aliases, chapter_aliases, drive_notes (written by sync-drive-notes + Admin → Notes)
// and user_note_status (one row per user + drive_file_id; no row = not bookmarked, not done).
import { useCallback, useEffect, useMemo, useState } from 'react'
import supabaseClient from '../../API/supabase'
import { useAuth } from '../../context/authProvider'
import { SYLLABUS } from './exam'

// Chips always shown, in this order. MAT appears only if it actually has notes.
export const NOTE_SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology']

export const noteTitle = (n) => (n.display_title && n.display_title.trim()) || n.pdf_name
export const chapterKey = (subject, chapter) => `${subject}::${chapter}`

const byOrder = (a, b) =>
  a.sort_order - b.sort_order || noteTitle(a).localeCompare(noteTitle(b), undefined, { numeric: true })

async function fetchLibrary(userId) {
  const [subs, chaps, notes, marks] = await Promise.all([
    supabaseClient.from('subject_aliases').select('raw_subject,display_subject').eq('is_mapped', true),
    supabaseClient.from('chapter_aliases')
      .select('raw_subject,raw_chapter,display_chapter,has_notes').eq('is_mapped', true),
    supabaseClient.from('drive_notes')
      .select('drive_file_id,raw_subject,raw_chapter,pdf_name,display_title,preview_url,sort_order')
      .eq('is_active', true).eq('is_hidden', false),
    userId
      ? supabaseClient.from('user_note_status')
        .select('drive_file_id,is_bookmarked,is_done').eq('user_id', userId)
      : Promise.resolve({ data: [] }),
  ])
  for (const r of [subs, chaps, notes, marks]) if (r.error) throw new Error(r.error.message)

  const subjectOf = new Map(subs.data.filter(s => s.display_subject).map(s => [s.raw_subject, s.display_subject]))

  // Several raw Drive folders can map to one display chapter: merge them.
  const chapters = new Map()
  const chapterOfRaw = new Map()
  for (const c of chaps.data) {
    const subject = subjectOf.get(c.raw_subject)
    const name = c.display_chapter?.trim()
    if (!subject || !name) continue
    const key = chapterKey(subject, name)
    if (!chapters.has(key)) chapters.set(key, { key, subject, name, files: [] })
    chapterOfRaw.set(`${c.raw_subject}::${c.raw_chapter}`, key)
  }

  const files = new Map()
  for (const n of notes.data) {
    const key = chapterOfRaw.get(`${n.raw_subject}::${n.raw_chapter}`)
    if (!key) continue // unmapped subject or chapter: hidden from students
    const file = { ...n, title: noteTitle(n), chapterKey: key }
    chapters.get(key).files.push(file)
    files.set(n.drive_file_id, file)
  }
  chapters.forEach(c => c.files.sort(byOrder))

  const status = Object.fromEntries(marks.data.map(m => [m.drive_file_id, m]))
  return { chapters: [...chapters.values()], files, status }
}

/**
 * Loads the whole library once (it is small) plus the user's marks.
 * toggle(fileId, 'is_bookmarked' | 'is_done') saves optimistically and rolls back on failure.
 */
export function useNotesLibrary() {
  const { user, authReady } = useAuth()
  const userId = user?.id
  const [lib, setLib] = useState({ chapters: [], files: new Map() })
  const [status, setStatus] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    if (!authReady) return
    let alive = true
    fetchLibrary(userId)
      .then(r => { if (alive) { setLib({ chapters: r.chapters, files: r.files }); setStatus(r.status); setError('') } })
      .catch(e => { if (alive) setError(e.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [authReady, userId])

  useEffect(() => {
    if (!saveError) return
    const t = setTimeout(() => setSaveError(''), 4000)
    return () => clearTimeout(t)
  }, [saveError])

  const toggle = useCallback(async (fileId, field) => {
    if (!userId) return
    const prev = status[fileId] || { drive_file_id: fileId, is_bookmarked: false, is_done: false }
    const next = { ...prev, [field]: !prev[field] }
    setStatus(s => ({ ...s, [fileId]: next }))
    const { data, error: err } = await supabaseClient.from('user_note_status')
      .upsert({
        user_id: userId,
        drive_file_id: fileId,
        is_bookmarked: next.is_bookmarked,
        is_done: next.is_done,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,drive_file_id' })
      .select('drive_file_id')
    // With RLS a blocked write can come back as no error and no rows.
    if (err || !data?.length) {
      setStatus(s => ({ ...s, [fileId]: prev }))
      setSaveError(field === 'is_done' ? "Couldn't save “done”. Try again." : "Couldn't save bookmark. Try again.")
    }
  }, [status, userId])

  const isDone = useCallback(id => !!status[id]?.is_done, [status])
  const isBookmarked = useCallback(id => !!status[id]?.is_bookmarked, [status])

  return useMemo(() => ({
    ...lib, loading, error, saveError, toggle, isDone, isBookmarked,
  }), [lib, loading, error, saveError, toggle, isDone, isBookmarked])
}

// QuizSelection reads ?subject=&chapter= and matches the chapter (or a section inside one)
// against SYLLABUS, which mirrors the mcq table. Returns whether that match will succeed,
// so the button can say what it will actually open.
const norm = (t) => String(t || '').trim().toLowerCase()
export function practiceTarget(subject, chapter) {
  const tree = SYLLABUS[subject]
  if (!tree) return null
  const p = new URLSearchParams({ subject })
  const want = norm(chapter)
  const hit = Object.keys(tree).some(c => norm(c) === want) ||
    Object.values(tree).some(secs => secs.some(s => norm(s) === want))
  if (hit) p.set('chapter', chapter)
  return { path: `/QuizSelection?${p}`, exact: hit }
}
