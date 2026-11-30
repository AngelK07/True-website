// Data layer for Admin → Notes. Every write checks that a row actually
// changed: with RLS, a blocked update returns no error and 0 rows.
import supabase from './supabase'

export const SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology', 'MAT']

const NOTE_COLS =
  'drive_file_id,raw_subject,raw_chapter,pdf_name,preview_url,display_title,sort_order,is_hidden,is_active'

function must(res, what) {
  if (res.error) throw new Error(res.error.message)
  if (Array.isArray(res.data) && res.data.length === 0) {
    throw new Error(`${what} was not saved (no permission or row not found)`)
  }
  return res.data
}

export async function loadAliases() {
  const [s, c] = await Promise.all([
    supabase.from('subject_aliases').select('raw_subject,display_subject,is_mapped').order('raw_subject'),
    supabase.from('chapter_aliases')
      .select('raw_subject,raw_chapter,display_chapter,is_mapped,has_notes')
      .order('raw_subject').order('raw_chapter'),
  ])
  if (s.error) throw new Error(s.error.message)
  if (c.error) throw new Error(c.error.message)
  return { subjects: s.data, chapters: c.data }
}

// Latest recorded sync. Returns null if none yet, or if the sync_runs
// migration hasn't been applied (then we fall back to last_synced_at).
export async function loadLastRun() {
  const r = await supabase.from('sync_runs')
    .select('finished_at,ok,summary,error')
    .order('finished_at', { ascending: false }).limit(1)
  if (!r.error && r.data.length) return r.data[0]
  const n = await supabase.from('drive_notes')
    .select('last_synced_at').order('last_synced_at', { ascending: false }).limit(1)
  if (!n.error && n.data.length) return { finished_at: n.data[0].last_synced_at, ok: true, summary: null }
  return null
}

export async function loadChapterNotes(rawSubject, rawChapter) {
  const { data, error } = await supabase.from('drive_notes').select(NOTE_COLS)
    .eq('raw_subject', rawSubject).eq('raw_chapter', rawChapter)
    .order('sort_order').order('pdf_name')
  if (error) throw new Error(error.message)
  return data
}

export async function saveTitle(id, title) {
  must(await supabase.from('drive_notes').update({ display_title: title })
    .eq('drive_file_id', id).select('drive_file_id'), 'Title')
}

export async function saveHidden(id, isHidden) {
  must(await supabase.from('drive_notes').update({ is_hidden: isHidden })
    .eq('drive_file_id', id).select('drive_file_id'), 'Visibility')
}

// rows: [{ drive_file_id, sort_order }]
export async function saveOrders(rows) {
  const results = await Promise.all(rows.map(r =>
    supabase.from('drive_notes').update({ sort_order: r.sort_order })
      .eq('drive_file_id', r.drive_file_id).select('drive_file_id')))
  results.forEach(res => must(res, 'Order'))
}

export async function mapSubject(rawSubject, displaySubject) {
  must(await supabase.from('subject_aliases')
    .update({ display_subject: displaySubject, is_mapped: true, updated_at: new Date().toISOString() })
    .eq('raw_subject', rawSubject).select('raw_subject'), 'Subject')
}

export async function mapChapter(rawSubject, rawChapter, displayChapter) {
  must(await supabase.from('chapter_aliases')
    .update({ display_chapter: displayChapter, is_mapped: true, updated_at: new Date().toISOString() })
    .eq('raw_subject', rawSubject).eq('raw_chapter', rawChapter).select('raw_chapter'), 'Chapter')
}

export async function runSync() {
  const { data, error } = await supabase.functions.invoke('sync-drive-notes', { method: 'POST' })
  if (error) {
    let msg = error.message
    try {
      const body = await error.context?.json?.()
      if (body?.error) msg = body.error
    } catch { /* body wasn't JSON */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(data.error)
  return data
}
