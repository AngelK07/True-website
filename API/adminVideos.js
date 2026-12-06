// Data layer for Admin → Videos. Same rule as adminNotes.js: with RLS a blocked
// write returns no error and 0 rows, so every write checks a row came back.
import supabase from './supabase'

export const INSTITUTE_ID = 'highcarementor' // video_sessions.institute_id is NOT NULL, no default
export const ADMIN_SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology']
export const SESSION_TYPES = [
  { key: 'ONESHOT', label: 'Chapter-wise' },
  { key: 'PYQ', label: 'PYQ' },
  { key: 'QAD', label: 'QAD' },
]
export const typeLabel = key => SESSION_TYPES.find(t => t.key === key)?.label || key
export const ACCESS_LEVELS = [
  { key: 'public', label: 'Public' },
  { key: 'login', label: 'Login' },
  { key: 'paid', label: 'Paid' },
]
export const accessLabel = key => ACCESS_LEVELS.find(a => a.key === key)?.label || key

const SESSION_COLS =
  'id,title,category,subject,chapter,access_level,is_published,sort_order,created_at,' +
  'video_parts(id,part_number,title,bunny_video_guid,duration_seconds)'

function must(res, what) {
  if (res.error) throw new Error(res.error.message)
  if (Array.isArray(res.data) && res.data.length === 0) {
    throw new Error(`${what} was not saved (no permission or row not found)`)
  }
  return res.data
}

// Returns an error message, or '' when the session fields are valid.
export function sessionFieldsError(f) {
  if (!f.title.trim()) return 'Add a session title.'
  if (!f.subject) return 'Pick a subject.'
  if (!f.chapter && f.category !== 'PYQ') return 'Pick a chapter.'
  return ''
}

export const EMPTY_SESSION = {
  title: '', category: 'ONESHOT', subject: null, chapter: null, access_level: 'paid', is_published: false,
}

/* ---------- Sessions ---------- */

export async function loadSessions() {
  const { data, error } = await supabase.from('video_sessions').select(SESSION_COLS)
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data
}

export async function loadSession(id) {
  const { data, error } = await supabase.from('video_sessions').select(SESSION_COLS).eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Session not found')
  return data
}

// fields: { title, category, subject, chapter, access_level, is_published }
export async function createSession(fields) {
  const rows = must(await supabase.from('video_sessions')
    .insert({ ...fields, institute_id: INSTITUTE_ID }).select('id'), 'Session')
  return rows[0].id
}

export async function updateSession(id, patch) {
  must(await supabase.from('video_sessions').update(patch).eq('id', id).select('id'), 'Session')
}

// Parts cascade with the session (video_parts_session_id_fkey ON DELETE CASCADE).
export async function deleteSession(id) {
  must(await supabase.from('video_sessions').delete().eq('id', id).select('id'), 'Session delete')
}

/* ---------- Parts ---------- */

async function nextPartNumber(sessionId) {
  const { data, error } = await supabase.from('video_parts').select('part_number')
    .eq('session_id', sessionId).order('part_number', { ascending: false }).limit(1)
  if (error) throw new Error(error.message)
  return (data[0]?.part_number ?? 0) + 1
}

// part_number = max existing + 1. (session_id, part_number) is UNIQUE, so if two
// uploads land at once, the loser re-reads the max and tries again.
export async function insertPart({ sessionId, title, guid }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const part_number = await nextPartNumber(sessionId)
    const res = await supabase.from('video_parts')
      .insert({ session_id: sessionId, part_number, title, bunny_video_guid: guid })
      .select('id,part_number')
    if (res.error?.code === '23505') continue
    return must(res, 'Part')[0]
  }
  throw new Error('Could not pick a part number. Try again.')
}

export async function updatePart(id, patch) {
  must(await supabase.from('video_parts').update(patch).eq('id', id).select('id'), 'Part')
}

export async function deletePart(id) {
  must(await supabase.from('video_parts').delete().eq('id', id).select('id'), 'Part delete')
}

// Swap two parts' numbers. (session_id, part_number) is UNIQUE and not deferrable,
// so park `a` on a temporary negative number first. Rolls back on failure.
export async function swapParts(a, b) {
  const temp = -(Math.floor(Math.random() * 1e9) + 1)
  const set = async (id, n) => updatePart(id, { part_number: n })
  await set(a.id, temp)
  try {
    await set(b.id, a.part_number)
  } catch (e) {
    await set(a.id, a.part_number).catch(() => {})
    throw e
  }
  try {
    await set(a.id, b.part_number)
  } catch (e) {
    await set(b.id, b.part_number).catch(() => {})
    await set(a.id, a.part_number).catch(() => {})
    throw e
  }
}

// { [part_id]: { progress, chapters } }. Needs migration 20261207000000_admin_video_part_usage.
export async function partUsage(partIds) {
  const { data, error } = await supabase.rpc('admin_video_part_usage', { p_part_ids: partIds })
  if (error) {
    if (error.code === 'PGRST202' || /admin_video_part_usage/.test(error.message)) {
      throw new Error("Can't check whether students have watched this part yet. Run the admin_video_part_usage migration first.")
    }
    throw new Error(error.message)
  }
  return Object.fromEntries(data.map(r => [r.part_id, {
    progress: Number(r.progress_count), chapters: Number(r.chapter_count),
  }]))
}

/* ---------- MCQ solutions ---------- */

export async function loadSolutions() {
  const { data, error } = await supabase.from('mcq_video_solutions')
    .select('mcq_id,bunny_video_guid,duration_seconds,created_at,mcq(Questions,Subject,Chapter)')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data
}

// -> { mcq: {mcq_id, Questions, Subject, Chapter} | null, hasSolution }
export async function lookupMcq(mcqId) {
  const [q, s] = await Promise.all([
    supabase.from('mcq').select('mcq_id,Questions,Subject,Chapter').eq('mcq_id', mcqId).maybeSingle(),
    supabase.from('mcq_video_solutions').select('mcq_id').eq('mcq_id', mcqId).maybeSingle(),
  ])
  if (q.error) throw new Error(q.error.message)
  if (s.error) throw new Error(s.error.message)
  return { mcq: q.data, hasSolution: !!s.data }
}

// mcq_id is the primary key: one solution per question. replace -> update the row.
export async function saveSolution({ mcqId, guid, replace, userId }) {
  const row = { bunny_video_guid: guid, duration_seconds: null, added_by: userId ?? null }
  if (replace) {
    must(await supabase.from('mcq_video_solutions').update(row).eq('mcq_id', mcqId).select('mcq_id'), 'Solution')
  } else {
    must(await supabase.from('mcq_video_solutions').insert({ mcq_id: mcqId, ...row }).select('mcq_id'), 'Solution')
  }
}

export async function updateSolution(mcqId, patch) {
  must(await supabase.from('mcq_video_solutions').update(patch).eq('mcq_id', mcqId).select('mcq_id'), 'Solution')
}

export async function deleteSolution(mcqId) {
  must(await supabase.from('mcq_video_solutions').delete().eq('mcq_id', mcqId).select('mcq_id'), 'Solution delete')
}

/* ---------- Bunny (via the bunny-video Edge Function) ---------- */

async function callBunny(body) {
  const { data, error } = await supabase.functions.invoke('bunny-video', { body })
  if (error) {
    if (error.name === 'FunctionsFetchError') {
      // The browser got no usable response: usually the function isn't deployed (the 404
      // preflight fails CORS), or the network is down.
      throw new Error("Couldn't reach the bunny-video Edge Function. Check it is deployed and you're online.")
    }
    let msg = error.message
    let status = error.context?.status
    try {
      const json = await error.context?.json?.()
      if (json?.error) msg = json.error
    } catch { /* body wasn't JSON */ }
    const err = new Error(msg)
    err.status = status
    throw err
  }
  if (data?.error) throw new Error(data.error)
  return data
}

// -> { guid, libraryId, expire, signature }
export const bunnyCreate = title => callBunny({ action: 'create', title })
// -> { status, ready, failed, length, encodeProgress }; throws with err.status 404 for unknown GUID
export const bunnyStatus = guid => callBunny({ action: 'status', guid })

export const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Check Bunny for every guid in `items` ({ guid, kind: 'part'|'solution', key }) that has no
// duration yet. When one is ready, store its length.
// Returns { states: { [guid]: 'ready'|'processing'|'failed' }, lengths: { [guid]: seconds } }.
export async function refreshProcessing(items, limit = 4) {
  const out = {}
  const lengths = {}
  const queue = [...items]
  async function worker() {
    while (queue.length) {
      const it = queue.shift()
      try {
        const s = await bunnyStatus(it.guid)
        out[it.guid] = s.ready ? 'ready' : s.failed ? 'failed' : 'processing'
        if (s.ready && s.length > 0) {
          if (it.kind === 'part') await updatePart(it.key, { duration_seconds: s.length })
          else await updateSolution(it.key, { duration_seconds: s.length })
          lengths[it.guid] = s.length
        }
      } catch (e) {
        out[it.guid] = e.status === 404 ? 'failed' : 'processing'
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker))
  return { states: out, lengths }
}

/* ---------- Formatting ---------- */

// 125 -> "2:05", 3725 -> "1:02:05", null -> "—"
export function mmss(sec) {
  if (!sec && sec !== 0) return '—'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  const pad = n => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export function fmtBytes(n) {
  if (!n && n !== 0) return ''
  const u = ['B', 'KB', 'MB', 'GB']
  let i = 0
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++ }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`
}
