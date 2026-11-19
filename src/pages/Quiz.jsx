import React, { useEffect, useState, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import supabaseClient from "../../API/supabase";
import logo from "../assets/logo.png";
import '../Css/Quiz.css';

/* ---------- config ---------- */

const NEGATIVE_MARKING = 0.25;

// What Result gets as test_type for the 100-mark CEE mock.
// If quiz_attempts has a CHECK/enum on test_type, change this to a value it accepts.
const RESULT_TYPE_FOR_MOCK = 'cee_mock';

// 100-mark CEE mock: 20 per subject, spread across chapters by CHAPTER_WEIGHTS
const MOCK_SPLIT = { Physics: 20, Chemistry: 20, Zoology: 20, Botany: 20, MAT: 20 };

// CEE new syllabus chapter weightage. Only the ratios matter: counts are scaled to whatever total is asked for.
const CHAPTER_WEIGHTS = {
  Physics: {
    "Mechanics": 10,
    "Heat and Thermodynamics": 7,
    "Waves and Optics": 8,
    "Current Electricity and Magnetism": 9,
    "Modern Physics": 12,
  },
  Chemistry: {
    "Physical Chemistry": 17,
    "Inorganic Chemistry": 10,
    "Organic Chemistry": 17,
    "Applied Chemistry": 4,
    "Analytical chemistry": 2,
  },
  Zoology: {
    "Human Biology and Physiology": 19,
    "Study of Selected Animals": 8,
    "Animal Diversity and Classification": 6,
    "Animal Tissue and Histology": 5,
    "Evolutionary Biology": 4,
    "Microbial Diseases and Immunology": 5,
    "Medical Technology and Applied Biology": 2,
    "Biota, Environment and Conservation": 1,
  },
  Botany: {
    "Biodiversity": 11,
    "Genetics": 8,
    "Plant physiology": 8,
    "Cell Biology": 6,
    "Ecology and vegetation": 5,
    "Plant anatomy": 4,
    "Developmental botany": 4,
    "Applied botany": 3,
    "Basic component of life": 1,
  },
  MAT: {
    "Verbal Reasoning": 15,
    "Numerical reasoning": 15,
    "Logical Sequencing": 10,
    "Spatial Relation/Abstract Reasoning": 10,
  },
};

/* ---------- helpers ---------- */

// Fisher-Yates. The old sort(() => Math.random() - 0.5) is biased.
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Scale weights to exactly `total` questions (largest-remainder rounding)
function allocate(weights, total) {
  const entries = Object.entries(weights);
  const sum = entries.reduce((acc, [, w]) => acc + w, 0);
  const raw = entries.map(([k, w]) => [k, (w * total) / sum]);
  const out = raw.map(([k, r]) => [k, Math.floor(r)]);
  let remaining = total - out.reduce((acc, [, n]) => acc + n, 0);
  const order = raw
    .map(([, r], i) => [i, r - Math.floor(r)])
    .sort((a, b) => b[1] - a[1]);
  for (let j = 0; j < remaining; j++) out[order[j % order.length][0]][1] += 1;
  return Object.fromEntries(out);
}

// Random questions for one subject, spread across chapters by weight
async function fetchWeighted(subjectName, total) {
  const weights = CHAPTER_WEIGHTS[subjectName];
  if (!weights) throw new Error(`No chapter weights for ${subjectName}`);

  const plan = Object.entries(allocate(weights, total)).filter(([, n]) => n > 0);

  const results = await Promise.all(
    plan.map(([chapterName, n]) =>
      supabaseClient.rpc('get_random_questions', {
        p_subject: subjectName,
        p_chapter: chapterName,
        p_section: null,
        p_limit: n * 2, // small pool so a short chapter can be topped up from the spare rows
      })
    )
  );
  if (results.every(r => r.error)) throw results[0].error;

  const picked = [];
  const spare = [];
  results.forEach((res, i) => {
    if (res.error || !res.data) return;
    const need = plan[i][1];
    const rows = shuffle(res.data);
    picked.push(...rows.slice(0, need));
    spare.push(...rows.slice(need));
  });
  if (picked.length < total) picked.push(...shuffle(spare).slice(0, total - picked.length));
  return picked;
}

function formatTimer(s) {
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/* ---------- small pieces ---------- */

const ClockIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  </svg>
);
const SendIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4z" />
  </svg>
);
const BookmarkIcon = ({ filled }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12v18l-6-4-6 4z" />
  </svg>
);

// Question figure, same behaviour as before: hides itself if the image does not exist
function QuizImage({ mcq_id }) {
  const [hasImage, setHasImage] = useState(true);
  useEffect(() => { setHasImage(true); }, [mcq_id]);
  if (!hasImage) return null;
  return (
    <div className="qz-img-wrap">
      <img
        src={`${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/mcq_images/${mcq_id}.png`}
        alt="Question figure"
        className="qz-img"
        onError={() => setHasImage(false)}
      />
    </div>
  );
}

function Legend() {
  return (
    <div className="qz-legend">
      <div className="qz-legend-item"><span className="qz-dot answered" />Answered</div>
      <div className="qz-legend-item"><span className="qz-dot marked" />Marked for review</div>
      <div className="qz-legend-item"><span className="qz-dot skipped" />Skipped</div>
      <div className="qz-legend-item"><span className="qz-dot not_visited" />Not answered</div>
    </div>
  );
}

/* ---------- page ---------- */

export default function QuizLogic() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state || {};
  const { subject, chapter, section, test_label, username, test_type, count } = state;

  const isMock = test_type === 'cee_mock';
  const isCEE = test_type === 'CEE' || subject === 'CEE';
  const isWeekly = test_type === 'weekly' || subject === 'Weekly';
  const isFixedPaper = isCEE || isWeekly;

  const durationSec = state.durationSec ?? (isFixedPaper ? 10800 : 2700);
  const questionTarget = isMock ? 100 : (count || 50);

  const [question, setQuestion] = useState([]);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState({});
  const [questionStatuses, setQuestionStatuses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [quizStarted, setQuizStarted] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(durationSec);

  const deadlineRef = useRef(null);
  const submittedRef = useRef(false);
  const stripRef = useRef(null);

  const title = isMock
    ? 'CEE Mock Test'
    : isCEE ? `CEE Model ${test_label}`
    : isWeekly ? `Weekly Test ${test_label}`
    : `${subject}${chapter ? ` — ${chapter}` : ''}`;

  /* ----- status helpers ----- */

  const updateStatus = (index, status) => {
    setQuestionStatuses(prev => {
      const updated = [...prev];
      if (updated[index] === 'answered' && status !== 'answered') return updated;
      updated[index] = status;
      return updated;
    });
  };

  // First question used to stay "not visited" until you moved away. This marks it seen on load too.
  useEffect(() => {
    setQuestionStatuses(prev =>
      prev[current] === 'not_visited' ? prev.map((s, i) => (i === current ? 'seen' : s)) : prev
    );
  }, [current, questionStatuses.length]);

  /* ----- timer: deadline based, so a throttled background tab cannot slow it down ----- */

  useEffect(() => {
    if (!quizStarted) return;
    deadlineRef.current = Date.now() + timeLeft * 1000;
    const id = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
      setTimeLeft(left);
    }, 500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizStarted]);

  // Auto-submit at 0. Runs from the latest render, so it sees the real answers.
  useEffect(() => {
    if (quizStarted && timeLeft <= 0) finish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, quizStarted]);

  /* ----- keep the active chip visible in the mobile slider ----- */

  useEffect(() => {
    const el = stripRef.current?.querySelector('.qz-chip.current');
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [current, question.length]);

  /* ----- actions ----- */

  const jumpTo = (index) => setCurrent(index);

  const handleAnswer = (opt) => {
    if (submitted) return;
    setAnswers(prev => ({ ...prev, [question[current].mcq_id]: opt }));
    updateStatus(current, 'answered');
  };

  const toggleMark = () => {
    const id = question[current].mcq_id;
    setMarked(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleNext = () => {
    if (!answers[question[current].mcq_id]) updateStatus(current, 'skipped');
    setCurrent(c => Math.min(c + 1, question.length - 1));
  };

  const handlePrev = () => setCurrent(c => Math.max(c - 1, 0));

  function finish(auto = false) {
    if (submittedRef.current || question.length === 0) return;

    if (!auto) {
      const unanswered = question.length - Object.keys(answers).length;
      const msg = unanswered > 0
        ? `You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. Submit anyway? You can't change answers after submitting.`
        : "Submit your exam? You can't change answers after submitting.";
      if (!window.confirm(msg)) return;
    }

    submittedRef.current = true;
    setSubmitted(true);
    setQuizStarted(false);

    navigate('/result', {
      state: {
        username,
        questions: question,
        answers,
        timeTaken: durationSec - timeLeft,
        negativeMarking: NEGATIVE_MARKING,
        totalMarks: question.length,
        autoSubmitted: auto,
        subject, chapter, section, test_label,
        test_type: isMock ? RESULT_TYPE_FOR_MOCK : isCEE ? 'CEE' : isWeekly ? 'weekly' : 'chapter',
      }
    });
  }

  /* ----- loading ----- */

  async function loadQuestions() {
    setLoading(true);
    setError(false);

    try {
      let data;

      if (isCEE || isWeekly) {
        const { data: rows, error: err } = await supabaseClient
          .from('mcq')
          .select('*')
          .eq('test_type', isCEE ? 'CEE' : 'weekly')
          .eq('test_label', test_label)
          .order('mcq_id', { ascending: true });
        if (err) throw err;
        data = rows;

      } else if (isMock) {
        const parts = await Promise.all(
          Object.entries(MOCK_SPLIT).map(([subj, n]) => fetchWeighted(subj, n))
        );
        data = parts.flat(); // grouped by subject, like a real paper

      } else if (!chapter) {
        data = await fetchWeighted(subject, questionTarget);

      } else {
        const { data: rows, error: err } = await supabaseClient.rpc('get_random_questions', {
          p_subject: subject,
          p_chapter: chapter,
          p_section: section || null,
          p_limit: questionTarget,
        });
        if (err) throw err;
        data = rows;
      }

      const processed = (data || []).map(q => {
        const optionsMap = { A: q.option_a, B: q.option_b, C: q.option_c, D: q.option_d };
        const correctText = optionsMap[q.correct_answer];
        const base = [q.option_a, q.option_b, q.option_c, q.option_d];
        // Fixed papers keep the printed A/B/C/D order. Practice modes shuffle.
        const options = isFixedPaper ? base : shuffle(base);
        return { ...q, options, correct_answer: correctText };
      });

      setQuestion(processed);
      setQuestionStatuses(Array(processed.length).fill('not_visited'));
      setQuizStarted(processed.length > 0);
    } catch (e) {
      console.error('Failed to load questions', e);
      setError(true);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!location.state) {
      navigate('/QuizSelection', { replace: true });
      return;
    }
    loadQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ----- derived ----- */

  const optionLabels = ['A', 'B', 'C', 'D'];
  const q = question[current];
  const answeredCount = Object.keys(answers).length;
  const markedCount = Object.values(marked).filter(Boolean).length;

  const chipClass = (i) => {
    const isMarked = marked[question[i]?.mcq_id];
    return `qz-chip ${questionStatuses[i] || 'not_visited'} ${isMarked ? 'marked' : ''} ${i === current ? 'current' : ''}`;
  };

  /* ---------- render ---------- */

  return (
    <div className="qz-wrap">

      <header className="qz-top">
        <div className="qz-brand">
          <span className="qz-logo-chip"><img src={logo} alt="HighCareMentor" /></span>
          <div className="qz-brand-text">
            <strong>HighCareMentor</strong>
            <span>{title}</span>
          </div>
        </div>

        <div className="qz-top-right">
          {quizStarted && (
            <div className={`qz-timer ${timeLeft < 60 ? 'urgent' : ''}`} role="timer" aria-label="Time left">
              <ClockIcon />
              <span>{formatTimer(timeLeft)}</span>
            </div>
          )}
          <button type="button" className="qz-submit" onClick={() => finish(false)} disabled={!quizStarted}>
            <SendIcon />
            <span>Submit Exam</span>
          </button>
        </div>
      </header>

      <div className="qz-layout">

        <section className="qz-main">

          {loading && (
            <div className="qz-loading">
              <div className="qz-spinner" />
              <span>Loading questions…</span>
            </div>
          )}

          {error && (
            <div className="qz-empty">
              <h3>Could not load questions</h3>
              <p>Check your connection and try again.</p>
              <div className="qz-empty-actions">
                <button type="button" className="qz-btn" onClick={loadQuestions}>Retry</button>
                <button type="button" className="qz-btn ghost" onClick={() => navigate('/QuizSelection')}>Go back</button>
              </div>
            </div>
          )}

          {!loading && !error && question.length === 0 && (
            <div className="qz-empty">
              <h3>No questions available yet</h3>
              <p>We're still adding questions for this one. Check back soon.</p>
              <div className="qz-empty-actions">
                <button type="button" className="qz-btn" onClick={() => navigate('/QuizSelection')}>Go back</button>
              </div>
            </div>
          )}

          {!loading && !error && q && (
            <div className="qz-card">
              <div className="qz-card-head">
                <span className="qz-qpill">Question {current + 1} of {question.length}</span>
                <button
                  type="button"
                  className={`qz-mark ${marked[q.mcq_id] ? 'on' : ''}`}
                  onClick={toggleMark}
                  aria-pressed={!!marked[q.mcq_id]}
                >
                  <BookmarkIcon filled={!!marked[q.mcq_id]} />
                  <span>Mark for Review</span>
                </button>
              </div>

              <div className="qz-qtext">{q.Questions}</div>
              <QuizImage mcq_id={q.mcq_id} />

              <div className="qz-options" role="radiogroup" aria-label="Options">
                {q.options.map((opt, i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={answers[q.mcq_id] === opt}
                    className={`qz-opt ${answers[q.mcq_id] === opt ? 'selected' : ''}`}
                    onClick={() => handleAnswer(opt)}
                  >
                    <span className="qz-opt-label">{optionLabels[i]}</span>
                    <span className="qz-opt-text">{opt}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Prev / Next. On mobile this docks to the bottom with the question slider above it. */}
          {question.length > 0 && !error && (
            <div className="qz-dock">
              <div className="qz-strip" ref={stripRef} aria-label="Jump to question">
                {question.map((_, i) => (
                  <button key={i} type="button" className={chipClass(i)} onClick={() => jumpTo(i)}>
                    {i + 1}
                  </button>
                ))}
              </div>
              <div className="qz-nav">
                <button type="button" className="qz-btn ghost" onClick={handlePrev} disabled={current === 0}>← Previous</button>
                <button type="button" className="qz-btn" onClick={handleNext} disabled={current === question.length - 1}>Next →</button>
              </div>
            </div>
          )}
        </section>

        {/* Desktop palette */}
        {question.length > 0 && !error && (
          <aside className="qz-palette">
            <h2>Question Palette</h2>
            <div className="qz-palette-grid">
              {question.map((_, i) => (
                <button key={i} type="button" className={chipClass(i)} onClick={() => jumpTo(i)}>
                  {i + 1}
                </button>
              ))}
            </div>
            <Legend />
            <div className="qz-counts">
              <span><strong>{answeredCount}</strong> answered</span>
              <span><strong>{markedCount}</strong> marked</span>
              <span><strong>{question.length - answeredCount}</strong> left</span>
            </div>
            <p className="qz-rule">Wrong answer: −{NEGATIVE_MARKING} marks</p>
          </aside>
        )}
      </div>
    </div>
  );
}
