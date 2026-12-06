// Plan payments: offer/prices, the student's current state, submit, signed screenshot URL.
// Every rule (price, seats, one pending, duplicate txn) is enforced by the server in
// supabase/migrations/20261209000000_plan_payments.sql; this file only calls it.
import supabaseClient from './supabase'

const BUCKET = 'payment-proofs'
export const MAX_PROOF_BYTES = 5 * 1024 * 1024
// Must match the bucket's allowed_mime_types.
export const PROOF_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export const TIER_LABEL = { DROPPER: 'Dropper', FRESHER: 'Fresher', WEAK: 'Weak' }

const TZ = 'Asia/Kathmandu'
const dateFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
})
export const fmtDate = (iso) => (iso ? dateFmt.format(new Date(iso)) : '')
export const fmtDateTime = (iso) => (iso ? dateTimeFmt.format(new Date(iso)) : '')
export const fmtRs = (n) => `Rs ${Number(n || 0).toLocaleString('en-IN')}`

// Server messages that aren't already written for students.
const FRIENDLY = [
  [/payments_txn_ref_key|already been submitted/i, 'This transaction ID has already been submitted. Check the ID in your eSewa or bank app.'],
  [/payments_one_pending_per_user|under review/i, 'You already have a payment under review. Wait for it to be checked.'],
  [/active plan/i, 'You already have an active plan.'],
  [/maximum allowed size|payload too large|413/i, 'Screenshot must be under 5 MB.'],
  [/mime|invalid_mime_type/i, 'Upload a PNG, JPG or WEBP image.'],
  [/failed to fetch|network/i, 'No internet connection. Check your connection and try again.'],
  [/jwt|log in|not authenticated/i, 'Your session expired. Please log in again.'],
]
export function friendlyError(err) {
  const msg = err?.message || String(err || '')
  const hit = FRIENDLY.find(([re]) => re.test(msg))
  return hit ? hit[1] : msg || 'Something went wrong. Please try again.'
}

// [{ tier, full_price, offer_price, seat_limit, seats_left }], most expensive first.
export async function getPlanOffer() {
  const { data, error } = await supabaseClient.rpc('get_plan_offer')
  if (error) throw error
  return data || []
}

// { planExpiresAt, studentType, latest } for the logged-in student.
export async function getMyPaymentState(userId) {
  const [prof, pay] = await Promise.all([
    supabaseClient.from('profiles').select('plan_expires_at,student_type').eq('id', userId).maybeSingle(),
    supabaseClient.from('payments')
      .select('id,tier,amount,is_offer,txn_ref,screenshot_path,status,rejection_reason,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (prof.error) throw prof.error
  if (pay.error) throw pay.error
  return {
    planExpiresAt: prof.data?.plan_expires_at ?? null,
    studentType: prof.data?.student_type ?? null,
    latest: pay.data ?? null,
  }
}

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

// Upload to payment-proofs/<uid>/<uuid>.<ext>, then submit_payment. If the RPC fails the
// file is deleted again. Returns the new payments row (its amount is the real price).
export async function submitPayment({ userId, tier, txnRef, file }) {
  const ext = PROOF_TYPES[file.type]
  if (!ext) throw new Error('Upload a PNG, JPG or WEBP image.')
  const path = `${userId}/${newId()}.${ext}`

  const up = await supabaseClient.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (up.error) throw up.error

  const { data, error } = await supabaseClient.rpc('submit_payment', {
    p_tier: tier, p_txn_ref: txnRef.trim(), p_screenshot_path: path,
  })
  if (error) {
    await supabaseClient.storage.from(BUCKET).remove([path]).catch(() => {})
    throw error
  }
  return data
}

export async function proofUrl(path) {
  const { data, error } = await supabaseClient.storage.from(BUCKET).createSignedUrl(path, 600)
  if (error) throw error
  return data.signedUrl
}
