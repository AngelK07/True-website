// Shared exam engine: question selection, timing, scoring and the
// in-progress test that lives in localStorage. QuizSelection, Quiz and
// Result all read from here so their numbers cannot drift apart.
import supabaseClient from '../../API/supabase'

/* ---------- rules ---------- */

export const NEGATIVE_MARKING = 0.25
export const SECONDS_PER_QUESTION = 54 // 0.9 min
export const PAPER_SECONDS = 10800 // weekly + CEE model papers: 3 hours
export const PRACTICE_COUNTS = [25, 50, 75, 100]
export const MIN_SAVE_SECONDS = 300 // quiz_attempts has CHECK (time_taken >= 300)

export const SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology', 'MAT']

// Official CEE split for a 200-question paper. Only the ratios matter.
export const CEE_SUBJECT_WEIGHTS = { Physics: 50, Chemistry: 50, Botany: 40, Zoology: 40, MAT: 20 }

export const MOCK_VARIANTS = {
  Full: { label: 'Full', questions: 200, seconds: 10800 },
  Half: { label: 'Half', questions: 100, seconds: 5400 },
}

// CEE new syllabus chapter weightage, used to spread a subject's questions across chapters.
export const CHAPTER_WEIGHTS = {
  Physics: {
    'Mechanics': 10,
    'Heat and Thermodynamics': 7,
    'Waves and Optics': 8,
    'Current Electricity and Magnetism': 9,
    'Modern Physics': 12,
  },
  Chemistry: {
    'Physical Chemistry': 17,
    'Inorganic Chemistry': 10,
    'Organic Chemistry': 17,
    'Applied Chemistry': 4,
    'Analytical chemistry': 2,
  },
  Zoology: {
    'Human Biology and Physiology': 19,
    'Study of Selected Animals': 8,
    'Animal Diversity and Classification': 6,
    'Animal Tissue and Histology': 5,
    'Evolutionary Biology': 4,
    'Microbial Diseases and Immunology': 5,
    'Medical Technology and Applied Biology': 2,
    'Biota, Environment and Conservation': 1,
  },
  Botany: {
    'Biodiversity': 11,
    'Genetics': 8,
    'Plant physiology': 8,
    'Cell Biology': 6,
    'Ecology and vegetation': 5,
    'Plant anatomy': 4,
    'Developmental botany': 4,
    'Applied botany': 3,
    'Basic component of life': 1,
  },
  MAT: {
    'Verbal Reasoning': 15,
    'Numerical reasoning': 15,
    'Logical Sequencing': 10,
    'Spatial Relation/Abstract Reasoning': 10,
  },
}

// DO NOT edit these strings: they are matched against the Chapter / Section columns in Supabase.
export const SYLLABUS = {
  Physics: {
    'Mechanics': ['Rotational Motion', 'Simple Harmonic Motion', 'Surface Tension', 'Fluid Mechanics', 'Hydrostats', 'Units, Dimensions and Errors'],
    'Heat and Thermodynamics': ['Thermometry', 'Thermal Expansion', 'Calorimetry,Change of state and Hygrometry',
      ' theory Kinetic of gases', 'transmission of heat', 'Thermodynamics'],
    'Waves and Optics': ['Waves and its characteristics', 'Refraction and SuperposReflectionition of waves', 'Vibration of string,Rods and air columns, waves in pipes',
      'Musical Sound and Doppler Effect', 'wave nature of light,Inference,Diffraction and Polarization of light'],
    'Current Electricity and Magnetism': ['ThermoElectricity', 'Magnetic Effect of Current', 'Electromagnetic Induction', 'Alternating Current', 'Moving coil Meter'],
    'Modern Physics': ['Charged particles', 'Radioactivity', 'X-rays', 'Photoelectricity', 'Atomic Structure', 'Semiconductor devices', 'Electromagnetic waves', 'Relativity'],
    'General': ['Physics'],
  },
  Chemistry: {
    'Physical Chemistry': ['Atomic structure', 'Chemical bonding', 'Chemical Kinetics', 'Fundamental of chemistry', 'Gaseous state', 'Ionic Equilibrium',
      'Liquid state', 'Oxidation and reduction', 'Solid state', 'Stoichiometry', 'Surface chemistry', 'Volumetric Analysis'],
    'Inorganic Chemistry': ['Alkaline earth metal', 'Alkaline metal', 'Boron family', 'Carbon family', 'Co-ordination Compounds',
      'D-Block Elements', 'Halogen family', 'Hydrogen and its compounds', 'Metallurgy', 'Nitrogen family', 'Oxygen family', 'Noble gases'],
    'Organic Chemistry': ['Alcohol', 'Carbonyl Compounds', 'Carboxylic acid and Derivatives', 'Ether', 'GOC/reaction mechanism',
      'Haloalkanes and haloarennes', 'Hydrocarbon', 'Isomerism', 'Nitrogen containing compounds', 'Nomenclature', 'Phenol', 'purification'],
    'Applied Chemistry': ['Polymers and dye', 'Bio-inorganic chemistry', 'cement', 'Fundamentals of Applied Chemistry', 'Modern chemical manufactures', 'Paper and pulp'],
    'Analytical chemistry': ['Acid,base and salt'],
    'General': ['Chemistry'],
  },
  Botany: {
    'Basic component of life': ['Biomolecules'],
    'Biodiversity': ['Classification of Plants', 'Virus', 'Bacteria', 'Algae', 'Fungi', 'Lichens', 'Bryophytes', 'Pteridophytes', 'Gymnosperms', 'Morphology', 'Taxonomy'],
    'Ecology and vegetation': ['Ecology'],
    'Cell Biology': ['Cell Biology', 'Cell Division'],
    'Genetics': ['Genetics'],
    'Plant anatomy': ['Plant anatomy'],
    'Plant physiology': ['Water relation', 'Photosynthesis', 'Respiration', 'Plant growth and development'],
    'Developmental botany': ['Reproductive of plants'],
    'Applied botany': ['Application of Biology'],
  },
  Zoology: {
    'Evolutionary Biology': ['Origin of Life', 'Evolution of Life'],
    'Animal Diversity and Classification': ['Classification of Animals', 'Protozoa', 'Porifera', 'Coelenterata', 'Platyhelminthes', 'Nemathelminthes', 'Annelida', 'Arthropoda', 'Mollusca', 'Echinodermata', 'Chordata'],
    'Animal Tissue and Histology': ['Epithelial and Connective Tissue', 'Muscular and Nervous System'],
    'Study of Selected Animals': ['Plasmodium', 'Earthworm', 'Frog'],
    'Human Biology and Physiology': ['Digestive System', 'Respiratory System', 'Circulatory System', 'Excretory System', 'Nervous System', 'Sense Organ', 'Endocrinology', 'Reproductive System'],
    'Microbial Diseases and Immunology': ['Diseases', 'Immunity and Vaccines'],
    'Medical Technology and Applied Biology': ['Medical Technology', 'Applied Microbiology'],
    'Biota, Environment and Conservation': ['Animal Behaviour', 'Environmental Pollution', 'Adaptation', 'Conservation Biology'],
  },
  MAT: {
    'Verbal Reasoning': ['Analogy', 'Classification', 'Coding and Decoding', 'Series', 'Inserting the Missing Character', 'Ranking and Timer Sequence Test', 'Venn Diagram', 'Blood Relation', 'Clock', 'Calender', 'Direction and distance', 'Sitting Arrangement'],
    'Numerical reasoning': ['Number Systems', 'Percentage', 'Profit and loss', 'Simple Intrest', 'Average', 'Time and Work', 'Age', 'Permutation and Combination'],
    'Logical Sequencing': ['Statements and conclusions', 'Statements and Arguments', 'Statements and Assumptions', 'Statements and Course of Action', 'Causes and Effect'],
    'Spatial Relation/Abstract Reasoning': ['Completion of Series', 'Analogy', 'Classification', 'Counting of Figures'],
    'General': ['MAT'],
  },
}

export const ALL_SUBJECTS = 'All Subjects'

/* ---------- helpers ---------- */

// Fisher-Yates
export function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Scale weights to exactly `total` (largest-remainder rounding). Keeps key order.
export function allocate(weights, total) {
  const entries = Object.entries(weights)
  const sum = entries.reduce((acc, [, w]) => acc + w, 0)
  const raw = entries.map(([k, w]) => [k, (w * total) / sum])
  const out = raw.map(([k, r]) => [k, Math.floor(r)])
  const remaining = total - out.reduce((acc, [, n]) => acc + n, 0)
  const order = raw
    .map(([, r], i) => [i, r - Math.floor(r)])
    .sort((a, b) => b[1] - a[1])
  for (let j = 0; j < remaining; j++) out[order[j % order.length][0]][1] += 1
  return Object.fromEntries(out)
}

// Per-subject question counts for a mixed-subject test of `total` questions.
export const subjectSplit = (total) => allocate(CEE_SUBJECT_WEIGHTS, total)

export function mockVariant(testLabel, count) {
  if (MOCK_VARIANTS[testLabel]) return MOCK_VARIANTS[testLabel]
  // Legacy cee_mock attempts had no label and 100 questions.
  return count && count <= 100 ? MOCK_VARIANTS.Half : MOCK_VARIANTS.Full
}

// Duration in seconds for any test config. Used for the timer and the result page.
export function durationFor({ test_type, test_label, count }) {
  if (test_type === 'cee_mock') return mockVariant(test_label, count).seconds
  if (test_type === 'CEE' || test_type === 'weekly') return PAPER_SECONDS
  return (count || 50) * SECONDS_PER_QUESTION
}

// Random questions for one subject, spread across chapters by weight
export async function fetchWeighted(subjectName, total) {
  const weights = CHAPTER_WEIGHTS[subjectName]
  if (!weights) throw new Error(`No chapter weights for ${subjectName}`)

  const plan = Object.entries(allocate(weights, total)).filter(([, n]) => n > 0)

  const results = await Promise.all(
    plan.map(([chapterName, n]) =>
      supabaseClient.rpc('get_random_questions', {
        p_subject: subjectName,
        p_chapter: chapterName,
        p_section: null,
        p_limit: n * 2, // small pool so a short chapter can be topped up from the spare rows
      })
    )
  )
  if (results.every(r => r.error)) throw results[0].error

  const picked = []
  const spare = []
  results.forEach((res, i) => {
    const need = plan[i][1]
    const got = res.data?.length || 0
    if (res.error || got < need) {
      // Diagnostic: shows which chapter names return nothing (e.g. a name mismatch with mcq."Chapter")
      console.warn(`[exam] ${subjectName} / "${plan[i][0]}": wanted ${need}, got ${got}`, res.error || '')
    }
    if (res.error || !res.data) return
    const rows = shuffle(res.data)
    picked.push(...rows.slice(0, need))
    spare.push(...rows.slice(need))
  })
  if (picked.length < total) picked.push(...shuffle(spare).slice(0, total - picked.length))
  return picked
}

// Several subjects, grouped in SUBJECTS order like a real paper
export async function fetchMixed(total) {
  const split = subjectSplit(total)
  const parts = await Promise.all(
    SUBJECTS.filter(s => split[s] > 0).map(s => fetchWeighted(s, split[s]))
  )
  return parts.flat()
}

const LETTERS = ['A', 'B', 'C', 'D']

// DB row -> question used by the UI. `order` is the displayed letter order, e.g. "CADB".
// correct_answer becomes the option TEXT (answers are stored as text, as before).
export function normalizeQuestion(row, order = 'ABCD') {
  const byLetter = { A: row.option_a, B: row.option_b, C: row.option_c, D: row.option_d }
  return {
    ...row,
    correct_letter: row.correct_answer,
    correct_answer: byLetter[row.correct_answer],
    order,
    options: order.split('').map(l => byLetter[l]),
  }
}

export const randomOrder = () => shuffle(LETTERS).join('')

// Letter the student saw for the correct option
export function displayedCorrectLetter(q) {
  const i = (q.order || 'ABCD').indexOf(q.correct_letter)
  return i >= 0 ? LETTERS[i] : q.correct_letter
}

export const questionImageUrl = (mcqId) =>
  `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/mcq_images/${mcqId}.png`

/* ---------- scoring: the ONE place every result number comes from ---------- */

export function computeResult(questions, answers = {}, marked = {}) {
  const rows = questions.map((q, i) => {
    const selected = answers[q.mcq_id] ?? null
    const status = selected == null ? 'skipped'
      : selected === q.correct_answer ? 'correct' : 'wrong'
    return { q, index: i, selected, status, marked: !!marked[q.mcq_id] }
  })

  const tally = (list) => {
    const correct = list.filter(r => r.status === 'correct').length
    const wrong = list.filter(r => r.status === 'wrong').length
    const skipped = list.length - correct - wrong
    return {
      total: list.length,
      correct,
      wrong,
      skipped,
      score: correct - NEGATIVE_MARKING * wrong,
      negative: NEGATIVE_MARKING * wrong,
    }
  }

  const subjects = [...new Set(rows.map(r => r.q.Subject))]
    .sort((a, b) => SUBJECTS.indexOf(a) - SUBJECTS.indexOf(b))
  const bySubject = subjects.map(s => ({ subject: s, ...tally(rows.filter(r => r.q.Subject === s)) }))

  // Marks lost per chapter = the mark you could have had + the penalty = wrong x 1.25
  const lostMap = new Map()
  rows.forEach(r => {
    if (r.status !== 'wrong') return
    const key = `${r.q.Subject}|${r.q.Chapter}`
    const cur = lostMap.get(key) || { subject: r.q.Subject, chapter: r.q.Chapter, wrong: 0 }
    cur.wrong += 1
    lostMap.set(key, cur)
  })
  const weakest = [...lostMap.values()]
    .map(c => ({ ...c, lost: c.wrong * (1 + NEGATIVE_MARKING) }))
    .sort((a, b) => b.lost - a.lost)
    .slice(0, 3)

  return {
    ...tally(rows),
    markedCount: rows.filter(r => r.marked).length,
    rows,
    bySubject,
    weakest,
  }
}

// 141.75 -> "141.75", 142 -> "142"
export const fmtMarks = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''))

export function fmtClock(s) {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return [h, m, sec].map(n => String(n).padStart(2, '0')).join(':')
}

export function fmtDuration(sec) {
  const h = Math.floor(sec / 3600)
  const m = Math.round((sec % 3600) / 60)
  if (h && m) return `${h}h ${m}m`
  if (h) return `${h}h`
  return `${m} min`
}

export const notesLink = (subject, chapter) =>
  `/notes?subject=${encodeURIComponent(subject || '')}&chapter=${encodeURIComponent(chapter || '')}`

/* ---------- in-progress test (localStorage) ---------- */

const SESSION_KEY = 'hcm_active_test_v1'

export function loadSession(userId) {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
    if (!s || s.v !== 1 || !Array.isArray(s.questions)) return null
    if (userId && s.userId && s.userId !== userId) return null
    return s
  } catch {
    return null
  }
}

export function saveSession(session) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)) } catch { /* storage full or blocked */ }
}

export function clearSession() {
  try { localStorage.removeItem(SESSION_KEY) } catch { /* ignore */ }
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export function sessionTitle(cfg) {
  if (!cfg) return ''
  if (cfg.test_type === 'cee_mock') return `CEE Mock · ${mockVariant(cfg.test_label, cfg.count).label}`
  if (cfg.test_type === 'CEE') return `Model Paper ${cfg.test_label}`
  if (cfg.test_type === 'weekly') return `Weekly Test ${cfg.test_label}`
  const sec = cfg.section ? cfg.section.trim() : ''
  return [cfg.subject, cfg.chapter, sec].filter(Boolean).join(' · ')
}
