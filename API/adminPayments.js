// Data layer for Admin → Payments. List via admin_list_payments
// (migration 20261210000400_admin_list_payments); approve/reject via the RPCs in
// 20261209000000_plan_payments. Every rule (admin only, pending only, reason required)
// is enforced by the server; this file only calls it and words the errors.
// Live test payments are not handled here.
import supabase from './supabase'

const BUCKET = 'payment-proofs'
const SIGNED_URL_SECONDS = 60 * 60

export const STATUSES = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: '', label: 'All' },
]
export const REJECT_REASONS = [
  'Transaction ID not found',
  'Wrong amount paid',
  'Screenshot unclear',
  'Duplicate payment',
]
export const REASON_MAX = 500

// The server's raw messages, in words an admin can act on. `stale` = someone else got there first.
const ERRORS = [
  [/not found or not pending/i, 'Already reviewed by someone else. Refreshing the list…', true],
  [/admin only|admins only|42501/i, 'Only admins can do this. Log in again with an admin account.'],
  [/give a reason/i, 'Write a reason the student can act on.'],
  [/failed to fetch|network/i, 'No internet connection. Check your connection and try again.'],
  [/jwt|not authenticated/i, 'Your session expired. Log in again.'],
]

export class PaymentError extends Error {
  constructor(message, stale = false) { super(message); this.stale = stale }
}

function toError(error, fn) {
  if (error?.code === 'PGRST202') {
    return new PaymentError(`${fn} doesn't exist yet. Run the admin_list_payments migration first.`)
  }
  const raw = error?.message || String(error || '')
  const hit = ERRORS.find(([re]) => re.test(raw) || re.test(error?.code || ''))
  return hit ? new PaymentError(hit[1], !!hit[2]) : new PaymentError(raw || 'Something went wrong. Try again.')
}

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw toError(error, fn)
  return data
}

// All payments; the tab filters by status client-side (like Students).
export const loadPayments = () => rpc('admin_list_payments', {}).then(rows => rows || [])

// For the tab badge: pending plan payments only (RLS: admins see all rows).
export async function countPending() {
  const { count, error } = await supabase.from('payments')
    .select('id', { count: 'exact', head: true }).eq('status', 'pending')
  if (error) throw toError(error, 'payments')
  return count || 0
}

// [{ tier, full_price, offer_price, seat_limit, seats_left }]
export const loadOffer = () => rpc('get_plan_offer').then(rows => rows || [])

export const approvePayment = id => rpc('approve_payment', { p_payment_id: id })
export const rejectPayment = (id, note) => rpc('reject_payment', { p_payment_id: id, p_note: note })

export async function proofUrl(path) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS)
  if (error) throw toError(error, 'storage')
  if (!data?.signedUrl) throw new PaymentError('No link came back for this screenshot.')
  return data.signedUrl
}

// "2026-12-07" in Nepal time, to decide "approved today".
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' })
export const nepalDay = v => dayFmt.format(new Date(v))

// Price the student should have paid for this row, or null if the tier has no price.
export function expectedPrice(p, offerRows) {
  const row = offerRows.find(o => o.tier === p.tier)
  if (!row) return null
  return p.is_offer ? row.offer_price : row.full_price
}

// Offer payments that hold a seat (pending/approved), oldest first, numbered 1..n.
// A row whose number is above the seat limit came in over the limit (price lock).
export function offerSeatNumbers(payments) {
  const held = payments
    .filter(p => p.is_offer && (p.status === 'pending' || p.status === 'approved'))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  return new Map(held.map((p, i) => [p.id, i + 1]))
}
