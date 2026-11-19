import React, { useState, useEffect } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import { useAuth } from "../../context/authProvider"
import logo from "../assets/logo.png"
import '../Css/QuizSelection.css'
import supabaseClient from "../../API/supabase"

/* ---------- config ---------- */

// Same rate as the old code: 2700s for 50 questions = 54s per question
const SECONDS_PER_QUESTION = 54
const PAPER_SECONDS = 10800 // weekly + CEE model papers: 3 hours
const MOCK_QUESTIONS = 100  // CEE mock: 100 questions x 1 mark = 100 marks

const COUNTS = [25, 50, 75, 100]

const SUBJECTS = [
  { key: 'Physics', icon: 'physics' },
  { key: 'Chemistry', icon: 'chemistry' },
  { key: 'MAT', icon: 'mat' },
  { key: 'Zoology', icon: 'zoology' },
  { key: 'Botany', icon: 'botany' },
]

const EXAM_TYPES = [
  { id: 'mock', label: 'CEE Mock (100 marks)', icon: 'trophy' },
  { id: 'subject', label: 'Subject Wise', icon: 'book' },
  { id: 'topic', label: 'Topic Wise', icon: 'target' },
  { id: 'weekly', label: 'Weekly Test', icon: 'calendar' },
  { id: 'model', label: 'Model Paper', icon: 'file' },
]

// TODO: replace placeholder paths with your real routes
const NAV = [
  { label: 'Home', icon: 'home', path: '/dashboard' },
  { label: 'MCQ Practice', icon: 'check', path: '/QuizSelection', active: true },
  { label: 'Videos', icon: 'play', path: '/videos' },
  { label: 'Notes', icon: 'notes', path: '/notes' },
  { label: 'Results', icon: 'chart', path: '/results' },
  { label: 'History', icon: 'history', path: '/history' },
]

/* ---------- icons (inline svg, no extra dependency) ---------- */

const ICONS = {
  home: <><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /></>,
  check: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
  play: <polygon points="6 4 20 12 6 20 6 4" />,
  notes: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10 21a2 2 0 0 0 4 0" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  crown: <path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z" />,
  trophy: <><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 21h8M10 17h4" /></>,
  book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>,
  physics: <><circle cx="12" cy="12" r="1.5" /><ellipse cx="12" cy="12" rx="10" ry="4" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" /></>,
  chemistry: <path d="M9 3h6M10 3v6L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3" />,
  mat: <path d="M5 7h14M9 7v11M15 7v8a3 3 0 0 0 3 3" />,
  zoology: <><circle cx="7" cy="10" r="1.6" /><circle cx="12" cy="7" r="1.6" /><circle cx="17" cy="10" r="1.6" /><path d="M12 12c-3 0-5 3-5 5 0 2 2 2 5 1 3 1 5 1 5-1 0-2-2-5-5-5z" /></>,
  botany: <><path d="M5 19C5 10 10 5 20 4c0 10-5 15-14 15z" /><path d="M5 19L14 10" /></>,
}

const Icon = ({ name, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ICONS[name]}
  </svg>
)

function formatDuration(sec) {
  const h = Math.floor(sec / 3600)
  const m = Math.round((sec % 3600) / 60)
  if (h && m) return `${h} h ${m} min`
  if (h) return `${h} ${h > 1 ? 'hours' : 'hour'}`
  return `${m} min`
}

/* ---------- component ---------- */

export default function QuizSelection() {
  const navigate = useNavigate()
  const location = useLocation()
  const { handleLogout } = useAuth()

  const [username, setUsername] = useState('')
  const [examType, setExamType] = useState('subject')
  const [subject, setSubject] = useState('Physics')
  const [chapter, setChapter] = useState('')
  const [section, setSection] = useState('')
  const [count, setCount] = useState(50)
  const [selWeek, setSelWeek] = useState(null)
  const [selCee, setSelCee] = useState(null)
  const [weekLabels, setWeekLabels] = useState([])
  const [ceeLabels, setCeeLabels] = useState([])
  const [labelLoading, setLabelLoading] = useState(false)
  const [labelError, setLabelError] = useState(false)

  // DO NOT edit the strings below: they are matched against the Chapter / Section columns in Supabase.
  const syllabus = {
    Physics: {
      "Mechanics": ["Rotational Motion", "Simple Harmonic Motion","Surface Tension", "Fluid Mechanics", "Hydrostats"],
      "Heat and Thermodynamics": ["Thermometry","Thermal Expansion", "Calorimetry,Change of state and Hygrometry",
                                  " theory Kinetic of gases", "transmission of heat", "Thermodynamics"
      ],
      "Waves and Optics": ["Waves and its characteristics", "Refraction and SuperposReflectionition of waves", "Vibration of string,Rods and air columns, waves in pipes"
                           ,"Musical Sound and Doppler Effect", "wave nature of light,Inference,Diffraction and Polarization of light"
      ],
      "Current Electricity and Magnetism": ["ThermoElectricity", "Magnetic Effect of Current","Electromagnetic Induction","Alternating Current","Moving coil Meter"],
      "Modern Physics": ["Charged particles","Radioactivity","X-rays","Photoelectricity","Atomic Structure","Semiconductor devices","Electromagnetic waves","Relativity"]
    },
    Chemistry: {
      "Physical Chemistry": ["Atomic structure","Chemical bonding","Chemical Kinetics","Fundamental of chemistry","Gaseous state","Ionic Equilibrium",
                             "Liquid state","Oxidation and reduction","Solid state","Stoichiometry","Surface chemistry","Volumetric Analysis"
      ],
      "Inorganic Chemistry": ["Alkaline earth metal","Alkaline metal","Boron family","Carbon family","Co-ordination Compounds",
                              "D-Block Elements","Halogen family","Hydrogen and its compounds", "Metallurgy","Nitrogen family","Oxygen family","Noble gases"
      ],
      "Organic Chemistry": ["Alcohol","Carbonyl Compounds","Carboxylic acid and Derivatives","Ether","GOC/reaction mechanism",
                            "Haloalkanes and haloarennes","Hydrocarbon","Isomerism","Nitrogen containing compounds","Nomenclature","Phenol","purification"
      ],
      "Applied Chemistry": ["Polymers and dye","Bio-inorganic chemistry","cement","Fundamentals of Applied Chemistry","Modern chemical manufactures","Paper and pulp"],
      "Analytical chemistry": ["Acid,base and salt"]
    },
    Zoology: {
      "Evolutionary Biology": ["Origin of Life", "Evolution of Life"],
      "Animal Diversity and Classification": ["Classification of Animals", "Protozoa", "Porifera", "Coelenterata", "Platyhelminthes", "Nemathelminthes", "Annelida", "Arthropoda", "Mollusca", "Echinodermata", "Chordata"],
      "Animal Tissue and Histology": ["Epithelial and Connective Tissue", "Muscular and Nervous System"],
      "Study of Selected Animals": ["Plasmodium", "Earthworm", "Frog"],
      "Human Biology and Physiology": ["Digestive System", "Respiratory System", "Circulatory System", "Excretory System", "Nervous System", "Sense Organ", "Endocrinology", "Reproductive System"],
      "Microbial Diseases and Immunology": ["Diseases", "Immunity and Vaccines"],
      "Medical Technology and Applied Biology": ["Medical Technology", "Applied Microbiology"],
      "Biota, Environment and Conservation": ["Animal Behaviour", "Environmental Pollution", "Adaptation", "Conservation Biology"],
    },
    Botany: {
      "Basic component of life": ["Biomolecules"],
      "Biodiversity": ["Classification of Plants", "Virus", "Bacteria", "Algae", "Fungi", "Lichens", "Bryophytes", "Pteridophytes", "Gymnosperms", "Morphology", "Taxonomy"],
      "Ecology and vegetation": ["Ecology"],
      "Cell Biology": ["Cell Biology", "Cell Division"],
      "Genetics": ["Genetics"],
      "Plant anatomy": ["Plant anatomy"],
      "Plant physiology": ["Water relation", "Photosynthesis", "Respiration", "Plant growth and development"],
      "Developmental botany": ["Reproductive of plants"],
      "Applied botany": ["Application of Biology"],
    },
    MAT: {
      "Verbal Reasoning": ["Analogy","Classification","Coding and Decoding","Series","Inserting the Missing Character","Ranking and Timer Sequence Test", "Venn Diagram" , "Blood Relation","Clock","Calender","Direction and distance","Sitting Arrangement"],
      "Numerical reasoning": ["Number Systems","Percentage","Profit and loss","Simple Intrest","Average","Time and Work","Age","Permutation and Combination",],
      "Logical Sequencing": ["Statements and conclusions","Statements and Arguments","Statements and Assumptions","Statements and Course of Action","Causes and Effect"],
      "Spatial Relation/Abstract Reasoning": ["Completion of Series","Analogy","Classification","Counting of Figures"
        //,"Dice","Embedded Figures","Paper Folding","Paper Cutting","Mirror Image","Water Image","Dot Situation","Figure Matrix"
      ],
    }
  }

  const chapters = Object.keys(syllabus[subject] || {})
  const sections = chapter ? syllabus[subject][chapter] : []

  /* restore selection when coming back from Quiz / Result */
  useEffect(() => {
    const s = location.state
    if (!s?.test_type) return
    if (s.test_type === 'chapter') {
      if (s.subject) setSubject(s.subject)
      setChapter(s.chapter || '')
      setSection(s.section || '')
      setExamType(s.chapter ? 'topic' : 'subject')
    } else if (s.test_type === 'weekly') {
      setExamType('weekly')
      setSelWeek(s.test_label || null)
    } else if (s.test_type === 'CEE') {
      setExamType('model')
      setSelCee(s.test_label || null)
    } else if (s.test_type === 'cee_mock') {
      setExamType('mock')
    }
    if (s.count && COUNTS.includes(s.count)) setCount(s.count)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (examType === 'weekly' && weekLabels.length === 0) fetchLabels('weekly', setWeekLabels)
    if (examType === 'model' && ceeLabels.length === 0) fetchLabels('CEE', setCeeLabels)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examType])

  async function fetchLabels(testType, setter) {
    setLabelLoading(true)
    setLabelError(false)
    const { data, error } = await supabaseClient
      .from('mcq')
      .select('test_label')
      .eq('test_type', testType)
      .not('test_label', 'is', null)

    if (error || !data) {
      setLabelError(true)
    } else {
      const unique = [...new Set(data.map(r => r.test_label))]
        .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }))
      setter(unique)
    }
    setLabelLoading(false)
  }

  async function onLogout() {
    await handleLogout()
    navigate('/Login')
  }

  /* ---------- derived values ---------- */

  const isPaper = examType === 'weekly' || examType === 'model'
  const usesSubject = examType === 'subject' || examType === 'topic'
  const usesCount = usesSubject

  const questionCount = examType === 'mock' ? MOCK_QUESTIONS : usesCount ? count : null
  const durationSec = isPaper ? PAPER_SECONDS : questionCount * SECONDS_PER_QUESTION

  const canStart =
    examType === 'mock' ||
    examType === 'subject' ||
    (examType === 'topic' && !!chapter) ||
    (examType === 'weekly' && !!selWeek) ||
    (examType === 'model' && !!selCee)

  let cardTitle = ''
  if (examType === 'mock') cardTitle = 'CEE Mock Test'
  if (examType === 'subject') cardTitle = `${subject} Subject Test`
  if (examType === 'topic') cardTitle = chapter ? `${section ? section.trim() : chapter}` : `${subject} Topic Test`
  if (examType === 'weekly') cardTitle = selWeek ? `Weekly Test ${selWeek}` : 'Weekly Test'
  if (examType === 'model') cardTitle = selCee ? `CEE Model ${selCee}` : 'CEE Model Paper'

  const cardMeta = questionCount
    ? `${questionCount} CEE-level questions • −0.25 negative marking`
    : 'Full paper • −0.25 negative marking'

  /* ---------- handlers ---------- */

  function pickSubject(key) {
    if (!usesSubject) return
    setSubject(key)
    setChapter('')
    setSection('')
  }

  function handleStart() {
    if (!canStart) return
    const base = { username, negativeMarking: 0.25, durationSec }

    if (examType === 'mock') {
      navigate('/Quiz', { state: { ...base, subject: 'CEE Mock', test_type: 'cee_mock', count: MOCK_QUESTIONS } })
    } else if (examType === 'subject') {
      navigate('/Quiz', { state: { ...base, subject, chapter: '', section: '', test_type: 'chapter', count } })
    } else if (examType === 'topic') {
      navigate('/Quiz', { state: { ...base, subject, chapter, section, test_type: 'chapter', count } })
    } else if (examType === 'weekly') {
      navigate('/Quiz', { state: { ...base, subject: 'Weekly', test_type: 'weekly', test_label: selWeek } })
    } else {
      navigate('/Quiz', { state: { ...base, subject: 'CEE', test_type: 'CEE', test_label: selCee } })
    }
  }

  const initial = (username.trim()[0] || 'U').toUpperCase()

  /* ---------- render ---------- */

  return (
    <div className="qs-shell">

      {/* Sidebar (becomes a bottom bar on mobile) */}
      <aside className="qs-side">
        <div className="qs-brand">
          <span className="qs-logo-chip"><img src={logo} alt="HighCareMentor" /></span>
          <span className="qs-brand-name">HighCareMentor</span>
        </div>

        <nav className="qs-nav" aria-label="Main">
          {NAV.map(item => (
            <button
              key={item.label}
              type="button"
              className={`qs-nav-item ${item.active ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
              aria-current={item.active ? 'page' : undefined}
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Visual only for now, gating logic comes later */}
        <div className="qs-upgrade">
          <Icon name="crown" size={22} />
          <strong>Upgrade</strong>
          <span>for unlimited access</span>
        </div>
      </aside>

      <main className="qs-main">

        <header className="qs-head">
          <div>
            <h1>MCQ Practice</h1>
            <p>Choose a test and start your preparation</p>
          </div>
          <div className="qs-head-actions">
            <button type="button" className="qs-icon-btn" aria-label="Notifications"><Icon name="bell" size={18} /></button>
            <button type="button" className="qs-icon-btn" aria-label="Log out" onClick={onLogout}><Icon name="logout" size={18} /></button>
            <span className="qs-avatar" aria-hidden="true">{initial}</span>
          </div>
        </header>

        {/* Subject */}
        <section className="qs-block">
          <div className={`qs-tabs ${usesSubject ? '' : 'disabled'}`} role="tablist" aria-label="Subject">
            {SUBJECTS.map(s => (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={usesSubject && subject === s.key}
                disabled={!usesSubject}
                className={`qs-tab ${usesSubject && subject === s.key ? 'active' : ''}`}
                onClick={() => pickSubject(s.key)}
              >
                <Icon name={s.icon} size={20} />
                <span>{s.key}</span>
              </button>
            ))}
          </div>
          {!usesSubject && (
            <p className="qs-hint">
              {examType === 'mock'
                ? 'The mock covers all five subjects, so there is nothing to pick here.'
                : 'Papers are fixed, so there is no subject to pick.'}
            </p>
          )}
        </section>

        {/* Exam type */}
        <section className="qs-block">
          <h2 className="qs-label">Select examination type</h2>
          <div className="qs-types">
            {EXAM_TYPES.map(t => (
              <button
                key={t.id}
                type="button"
                className={`qs-type ${examType === t.id ? 'active' : ''}`}
                onClick={() => setExamType(t.id)}
              >
                <Icon name={t.icon} size={20} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Type-specific config */}
        {examType === 'topic' && (
          <section className="qs-block">
            <h2 className="qs-label">Chapter</h2>
            <div className="qs-chips">
              {chapters.map(c => (
                <button
                  key={c}
                  type="button"
                  className={`qs-chip ${chapter === c ? 'active' : ''}`}
                  onClick={() => { setChapter(c); setSection('') }}
                >
                  {c}
                </button>
              ))}
            </div>

            {chapter && sections.length > 0 && (
              <>
                <h2 className="qs-label qs-label-gap">Section</h2>
                <div className="qs-chips">
                  <button
                    type="button"
                    className={`qs-chip ${section === '' ? 'active' : ''}`}
                    onClick={() => setSection('')}
                  >
                    Whole chapter
                  </button>
                  {sections.map(s => (
                    <button
                      key={s}
                      type="button"
                      className={`qs-chip ${section === s ? 'active' : ''}`}
                      onClick={() => setSection(s)}
                    >
                      {s.trim()}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {examType === 'subject' && (
          <p className="qs-note">
            Questions are drawn from every {subject} chapter, weighted the way the CEE weights them.
          </p>
        )}

        {examType === 'mock' && (
          <p className="qs-note">
            100 questions, 1 mark each. 20 questions each from Physics, Chemistry, Zoology, Botany and MAT.
          </p>
        )}

        {examType === 'weekly' && (
          <section className="qs-block">
            <h2 className="qs-label">Select week</h2>
            {labelLoading ? <p className="qs-state">Loading…</p>
              : labelError ? <p className="qs-state">Could not load tests. Check your connection and switch tabs to retry.</p>
              : weekLabels.length === 0 ? <p className="qs-state">No weekly tests available yet.</p>
              : (
                <div className="qs-chips">
                  {weekLabels.map(label => (
                    <button
                      key={label}
                      type="button"
                      className={`qs-chip ${selWeek === label ? 'active' : ''}`}
                      onClick={() => setSelWeek(label)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
          </section>
        )}

        {examType === 'model' && (
          <section className="qs-block">
            <h2 className="qs-label">Select model paper</h2>
            {labelLoading ? <p className="qs-state">Loading…</p>
              : labelError ? <p className="qs-state">Could not load papers. Check your connection and switch tabs to retry.</p>
              : ceeLabels.length === 0 ? <p className="qs-state">No CEE papers available yet.</p>
              : (
                <div className="qs-chips">
                  {ceeLabels.map(label => (
                    <button
                      key={label}
                      type="button"
                      className={`qs-chip ${selCee === label ? 'active' : ''}`}
                      onClick={() => setSelCee(label)}
                    >
                      CEE {label}
                    </button>
                  ))}
                </div>
              )}
          </section>
        )}

        {/* Number of questions */}
        {usesCount && (
          <section className="qs-block">
            <h2 className="qs-label">Number of questions</h2>
            <div className="qs-counts">
              {COUNTS.map(n => (
                <button
                  key={n}
                  type="button"
                  className={`qs-count ${count === n ? 'active' : ''}`}
                  onClick={() => setCount(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="qs-block qs-name">
          <label htmlFor="qs-username">Name on result (optional)</label>
          <input
            id="qs-username"
            type="text"
            placeholder="Your name"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </section>

        {/* Start card */}
        <section className="qs-start">
          <span className="qs-start-icon"><Icon name="trophy" size={30} /></span>
          <div className="qs-start-body">
            <h3>{cardTitle}</h3>
            <p>{cardMeta}</p>
            <span className="qs-start-time"><Icon name="clock" size={15} /> {formatDuration(durationSec)}</span>
          </div>
          <button type="button" className="qs-start-btn" onClick={handleStart} disabled={!canStart}>
            Start test
          </button>
        </section>

      </main>
    </div>
  )
}
