// Routines page helpers: dates (BS + AD, Asia/Kathmandu), routine shape, chapter lookups.
import NepaliDate from 'nepali-date-converter'
import { SYLLABUS } from './exam'

export const ROUTINE_SLUG = 'phase-a'
export const ROUTINE_SUBJECTS = ['Botany', 'Zoology', 'Physics', 'Chemistry', 'MAT']

const DAY_MS = 86400000
const TZ = 'Asia/Kathmandu'
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const AD_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Today's calendar date in Nepal as 'YYYY-MM-DD', whatever the device timezone is.
export const kathmanduToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

const utcOf = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

// Day 1 = start_date. Can be <= 0 (before start) or > number of days (after the end).
export const dayNumberOn = (startIso, iso) => Math.round((utcOf(iso) - utcOf(startIso)) / DAY_MS) + 1

// Everything the UI shows about a routine day's date. Weekday comes from the real calendar.
const cache = new Map()
export function dayDate(startIso, n) {
  const key = `${startIso}|${n}`
  if (cache.has(key)) return cache.get(key)
  const t = new Date(utcOf(startIso) + (n - 1) * DAY_MS)
  const y = t.getUTCFullYear(), m = t.getUTCMonth(), d = t.getUTCDate(), wd = t.getUTCDay()
  // The converter reads local date parts, so build a local date with the same Y/M/D.
  const nd = new NepaliDate(new Date(y, m, d))
  const bs = nd.getBS()
  const bsMonth = nd.format('MMMM', 'en')
  const out = {
    weekday: WEEKDAYS[wd],
    weekdayLong: WEEKDAYS_LONG[wd],
    isSaturday: wd === 6,
    bsDay: bs.date,
    bsShort: `${bsMonth} ${bs.date}`,
    bsLong: `${bsMonth} ${bs.date}, ${bs.year}`,
    adShort: `${AD_MONTHS[m]} ${d}`,
    adLong: `${AD_MONTHS[m]} ${d}, ${y}`,
  }
  cache.set(key, out)
  return out
}

export const trackableItems = (day) => (day?.items || []).filter(i => i.trackable)

// "Zoology: Origin and Evolution, Animal Tissue" -> { subject: 'Zoology', chapters: [...] }
// A plain chapter name -> { subject: null, chapters: [name] }
const GROUPED = new RegExp(`^(${ROUTINE_SUBJECTS.join('|')}):\\s*(.+)$`)
export function parseRevision(entry) {
  const m = GROUPED.exec(entry)
  if (!m) return { subject: null, chapters: [entry] }
  return { subject: m[1], chapters: m[2].split(/,\s*/).filter(Boolean) }
}

// A SYLLABUS name is either a chapter or a section inside one. Chapter wins when a name is both,
// matching how QuizSelection resolves ?chapter=. Returns { chapter, section } or null.
export function resolveSyllabus(subject, name) {
  const tree = SYLLABUS[subject]
  if (!tree || !name) return null
  if (tree[name]) return { chapter: name, section: null }
  for (const [chapter, sections] of Object.entries(tree)) {
    if (sections.includes(name)) return { chapter, section: name }
  }
  return null
}
