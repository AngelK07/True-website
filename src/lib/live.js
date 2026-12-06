// Live test helpers: server calls, server-time clock, Nepal-time formatting,
// card state and the on-device answer backup. All rules live on the server
// (see supabase/migrations/20261203000000_live_tests.sql); this only displays them.
import supabaseClient from '../../API/supabase'

export const TZ = 'Asia/Kathmandu'
export const RESULTS_GRACE_MS = 60_000 // results/answers open at end_at + 60 s (server rule)
export const LIVE_LETTERS = ['A', 'B', 'C', 'D']

/* ---------- server calls ---------- */

export async function rpc(name, args) {
  const { data, error } = await supabaseClient.rpc(name, args)
  if (error) throw new Error(error.message || 'Request failed')
  return data
}

// Calls an RPC that returns { server_now } and works out how far this device's clock is
// off from the server's. Timers use Date.now() + offset, never the device clock alone.
export async function rpcWithClock(name, args) {
  const t0 = Date.now()
  const data = await rpc(name, args)
  const t1 = Date.now()
  const offset = data?.server_now ? Date.parse(data.server_now) - (t0 + t1) / 2 : 0
  return { data, offset }
}

export const serverNow = (offset) => Date.now() + (offset || 0)

/* ---------- formatting (always Nepal time) ---------- */

const dateFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
const shortDateFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })

export const fmtDate = (iso) => dateFmt.format(new Date(iso))
export const fmtShortDate = (iso) => shortDateFmt.format(new Date(iso))
export const fmtTime = (iso) => timeFmt.format(new Date(iso))
export const fmtWindow = (t) => `${fmtTime(t.start_at)} – ${fmtTime(t.end_at)}`
export const resultsAtMs = (t) => Date.parse(t.end_at) + RESULTS_GRACE_MS
export const fmtResultsAt = (t) => fmtTime(new Date(resultsAtMs(t)).toISOString())
export const fmtNpr = (n) => `NPR ${Number(n || 0).toLocaleString('en-IN')}`

// "2d 4h", "1h 12m", "8m 05s", "42s"
export function fmtCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d) return `${d}d ${h}h`
  if (h) return `${h}h ${m}m`
  if (m >= 10) return `${m}m`
  if (m) return `${m}m ${String(sec).padStart(2, '0')}s`
  return `${sec}s`
}

// Nepal has no DST: always UTC+05:45. "2026-12-12" + "12:00" -> ISO instant.
export const nptToIso = (date, time) => new Date(`${date}T${time}:00+05:45`).toISOString()
const nptParts = (iso) => {
  const d = new Date(Date.parse(iso) + (5 * 60 + 45) * 60_000)
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) }
}
export const isoToNptDate = (iso) => nptParts(iso).date
export const isoToNptTime = (iso) => nptParts(iso).time

/* ---------- card state ---------- */

export const paidOrFree = (t) => t.price <= 0 || t.payment_status === 'approved'

/**
 * One of: unpaid | pending | rejected | closed | upcoming | live | submitted | missed | results
 * `t` is a row from get_my_live_tests.
 */
export function liveState(t, now) {
  const start = Date.parse(t.start_at)
  const end = Date.parse(t.end_at)
  const ok = paidOrFree(t)

  if (t.attempt_started && (t.results_open || now >= end + RESULTS_GRACE_MS)) return 'results'
  if (t.submitted) return 'submitted'
  if (now >= end) return t.attempt_started ? 'submitted' : 'missed' // unsubmitted attempts are scored at the end
  if (ok) return now >= start ? 'live' : 'upcoming'
  if (t.payment_status === 'pending') return 'pending'
  if (now >= Date.parse(t.payment_deadline)) return 'closed'
  if (t.payment_status === 'rejected') return 'rejected'
  return 'unpaid'
}

/* ---------- on-device backup of answers ---------- */

const backupKey = (attemptId) => `hcm_live_${attemptId}`

// { answers: {id: 'A'}, marked: {id: true}, current, unsynced: {id: true} }
export function loadBackup(attemptId) {
  try { return JSON.parse(localStorage.getItem(backupKey(attemptId)) || 'null') } catch { return null }
}
export function saveBackup(attemptId, data) {
  try { localStorage.setItem(backupKey(attemptId), JSON.stringify(data)) } catch { /* storage full or blocked */ }
}
export function clearBackup(attemptId) {
  try { localStorage.removeItem(backupKey(attemptId)) } catch { /* ignore */ }
}
