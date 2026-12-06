// Live-test question CSV: parse + validate every row before anything is sent.
// Columns (same as mcq): Subject, Chapter, Section, Difficulty, Question, option_a..option_d,
// correct_answer (A/B/C/D). Optional: Explanation. Header names are matched loosely.
import { SUBJECTS } from './exam'

const DIFFICULTIES = ['easy', 'medium', 'hard'] // mcq."Difficulty" enum

// RFC 4180: quoted fields, "" escapes, commas/newlines inside quotes, CRLF or LF.
export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text // Excel BOM
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows.filter(r => r.some(v => v.trim() !== ''))
}

const key = (h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_')
const ALIASES = {
  subject: 'Subject',
  chapter: 'Chapter',
  section: 'Section',
  topic: 'Section',
  difficulty: 'Difficulty',
  question: 'Questions',
  questions: 'Questions',
  option_a: 'option_a', optiona: 'option_a', a: 'option_a',
  option_b: 'option_b', optionb: 'option_b', b: 'option_b',
  option_c: 'option_c', optionc: 'option_c', c: 'option_c',
  option_d: 'option_d', optiond: 'option_d', d: 'option_d',
  correct_answer: 'correct_answer', answer: 'correct_answer', correct: 'correct_answer',
  explanation: 'Explanation',
}
const REQUIRED = ['Subject', 'Chapter', 'Questions', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_answer']

/**
 * -> { rows: [mcq-shaped objects in paper order], errors: [{ line, message }] }
 * `line` is the spreadsheet row number (header = 1). rows is empty when there are errors.
 */
export function validateLiveCsv(text) {
  const table = parseCsv(text)
  if (table.length < 2) return { rows: [], errors: [{ line: 1, message: 'The file has no question rows.' }] }

  const header = table[0].map(h => ALIASES[key(h)] || null)
  const errors = []
  const missing = REQUIRED.filter(col => !header.includes(col))
  if (missing.length) {
    return { rows: [], errors: [{ line: 1, message: `Missing column(s): ${missing.join(', ')}. Found: ${table[0].join(', ')}` }] }
  }

  const rows = []
  const seen = new Map()
  table.slice(1).forEach((cells, i) => {
    const line = i + 2
    const raw = {}
    header.forEach((col, j) => { if (col) raw[col] = (cells[j] ?? '').trim() })
    const bad = (m) => errors.push({ line, message: m })

    const subject = SUBJECTS.find(s => s.toLowerCase() === (raw.Subject || '').toLowerCase())
    if (!subject) bad(`Subject "${raw.Subject}" must be one of ${SUBJECTS.join(', ')}.`)
    if (!raw.Chapter) bad('Chapter is empty.')
    if (!raw.Questions) bad('Question is empty.')
    ;['option_a', 'option_b', 'option_c', 'option_d'].forEach(o => { if (!raw[o]) bad(`${o} is empty.`) })

    const answer = (raw.correct_answer || '').toUpperCase().replace(/^OPTION[_\s]?/, '')
    if (!['A', 'B', 'C', 'D'].includes(answer)) bad(`correct_answer "${raw.correct_answer}" must be A, B, C or D.`)

    let difficulty = null
    if (raw.Difficulty) {
      difficulty = raw.Difficulty.toLowerCase()
      if (!DIFFICULTIES.includes(difficulty)) bad(`Difficulty "${raw.Difficulty}" must be easy, medium or hard (or empty).`)
    }

    const opts = [raw.option_a, raw.option_b, raw.option_c, raw.option_d].map(o => (o || '').toLowerCase())
    if (opts.every(Boolean) && new Set(opts).size < 4) bad('Two options have the same text.')

    const dupKey = (raw.Questions || '').toLowerCase()
    if (dupKey && seen.has(dupKey)) bad(`Same question as row ${seen.get(dupKey)}.`)
    else if (dupKey) seen.set(dupKey, line)

    rows.push({
      Subject: subject || raw.Subject,
      Chapter: raw.Chapter,
      Section: raw.Section || null,
      Difficulty: difficulty,
      Questions: raw.Questions,
      option_a: raw.option_a, option_b: raw.option_b, option_c: raw.option_c, option_d: raw.option_d,
      correct_answer: answer,
      ...(raw.Explanation ? { Explanation: raw.Explanation } : {}),
    })
  })

  return errors.length ? { rows: [], errors } : { rows, errors: [] }
}
