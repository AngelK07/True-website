// Data layer for Admin → Students. Writes go through security definer RPCs
// (migration 20261208000000_admin_students); each raises on failure, so a missing row
// can't pass silently. Reads of quiz_attempts / feedback_messages use the admin SELECT policies.
import supabase from './supabase'

export const TIERS = [
  { key: 'DROPPER', label: 'Dropper' },
  { key: 'FRESHER', label: 'Fresher' },
  { key: 'WEAK', label: 'Weak' }, // in the enum; not one of the filter chips
]
export const tierLabel = key => TIERS.find(t => t.key === key)?.label || '—'
export const NO_NAME = '(no name yet)'
export const PAGE_SIZE = 50
export const INACTIVE_DAYS = 7

function rpcError(error, fn) {
  if (error.code === 'PGRST202') {
    return new Error(`${fn} doesn't exist yet. Run the admin_students migration first.`)
  }
  return new Error(error.message)
}

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw rpcError(error, fn)
  return data
}

// Paid = plan_expires_at > now, Expired = set and <= now, Unpaid = null.
export function accessOf(s, now = Date.now()) {
  if (!s.plan_expires_at) return 'unpaid'
  return new Date(s.plan_expires_at).getTime() > now ? 'paid' : 'expired'
}

export function isInactive(s, now = Date.now()) {
  if (!s.last_active) return true
  return now - new Date(s.last_active).getTime() >= INACTIVE_DAYS * 86400e3
}

/* ---------- List ---------- */

export const loadStudents = () => rpc('admin_list_students').then(rows => rows || [])

// -> new plan_expires_at
export const setPaid = (userId, paid) => rpc('admin_set_paid', { p_user_id: userId, p_paid: paid })
// -> number of students changed
export const endAllPaid = () => rpc('admin_end_all_paid')
export const setTier = (userId, tier) => rpc('admin_set_tier', { p_user_id: userId, p_tier: tier })
// -> the saved (trimmed) name
export const setName = (userId, name) => rpc('admin_set_name', { p_user_id: userId, p_full_name: name })

/* ---------- Detail ---------- */

// Weakest first (the RPC sorts by accuracy ascending).
export const loadWeakChapters = userId => rpc('admin_student_topic_stats', { p_user_id: userId })
  .then(rows => rows || [])

export async function loadRecentTests(userId) {
  const { data, error } = await supabase.from('quiz_attempts')
    .select('attempt_id,attempted_at,score,total,time_taken,test_type,test_label')
    .eq('user_id', userId).order('attempted_at', { ascending: false }).limit(10)
  if (error) throw new Error(error.message)
  return data
}

export const FEEDBACK_MAX = 2000

// Oldest first: the admin view reads like a chat, newest at the bottom.
export async function loadFeedback(userId) {
  const { data, error } = await supabase.from('feedback_messages')
    .select('id,body,created_at,read_at')
    .eq('student_id', userId).order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return data
}

export async function sendFeedback({ studentId, sentBy, body }) {
  const { data, error } = await supabase.from('feedback_messages')
    .insert({ student_id: studentId, sent_by: sentBy, body })
    .select('id,body,created_at,read_at')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error('Message was not saved (no permission)')
  return data[0]
}

export async function deleteFeedback(id) {
  const { data, error } = await supabase.from('feedback_messages').delete().eq('id', id).select('id')
  if (error) throw new Error(error.message)
  // RLS turns a forbidden delete into "0 rows" rather than an error.
  if (!data?.length) throw new Error('Message was not deleted (no permission or already gone)')
}

/* ---------- Formatting ---------- */

export function fmtDate(v) {
  if (!v) return '—'
  return new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// "Dec 7, 2026, 3:05 PM"
export function fmtDateTime(v) {
  if (!v) return '—'
  return new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// "Just now", "5 min ago", "3 hours ago", "Yesterday", "3 days ago", "2 months ago", "Never"
export function timeAgo(v, now = Date.now()) {
  if (!v) return 'Never'
  const sec = Math.max(0, (now - new Date(v).getTime()) / 1000)
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`
  if (sec < 60) return 'Just now'
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`
  if (sec < 86400) return plural(Math.floor(sec / 3600), 'hour')
  const days = Math.floor(sec / 86400)
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days} days ago`
  if (days < 365) return plural(Math.floor(days / 30), 'month')
  return plural(Math.floor(days / 365), 'year')
}

// 6720 -> "1h 52m", 2880 -> "48m", 45 -> "45s"
export function fmtDuration(sec) {
  if (sec == null) return '—'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h) return m ? `${h}h ${m}m` : `${h}h`
  return m ? `${m}m` : `${Math.round(sec)}s`
}

export const fmtPct = v => (v == null ? '—' : `${Number(v).toFixed(1)}%`)
export const fmtNum = v => (v == null ? '—' : String(Math.round(Number(v) * 100) / 100))
