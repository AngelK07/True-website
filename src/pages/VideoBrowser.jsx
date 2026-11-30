import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiSearch, FiPlay, FiLock, FiCheckCircle, FiClock } from 'react-icons/fi';
import supabaseClient from '../../API/supabase';
import { useAuth } from '../../context/authProvider';
import AppSidebar from '../../components/AppSidebar';
import {
  CATEGORIES, VIDEO_SUBJECTS, thumbUrl, fmtDuration, subjectColor,
  hasAccess, sessionStats, pickContinue,
} from '../../API/VIdeoutils';
import '../Css/VideoBrowser.css';

// Bunny auto-thumbnail, or a plain subject-coloured block if it is missing / fails.
export function Thumb({ guid, subject }) {
  const src = thumbUrl(guid);
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="vb-thumb-fallback" style={{ background: subjectColor(subject) }} aria-hidden="true">
        <span>{subject || ''}</span>
      </div>
    );
  }
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

const SubjectBadge = ({ subject }) =>
  subject ? <span className="vb-subject" style={{ background: subjectColor(subject) }}>{subject}</span> : null;

export default function VideoBrowser() {
  const navigate = useNavigate();
  const { user, authReady } = useAuth();

  const [sessions, setSessions] = useState([]);
  const [progressRows, setProgressRows] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [subject, setSubject] = useState('ALL');

  const userId = user?.id;

  useEffect(() => {
    if (!authReady) return;
    let alive = true;
    (async () => {
      // Logged-out viewers only get public sessions (RLS); progress/profile need a user.
      const [sess, prog, prof] = await Promise.all([
        supabaseClient
          .from('video_sessions')
          .select('id,title,category,subject,chapter,sort_order,access_level,video_parts(id,part_number,bunny_video_guid,duration_seconds)')
          .eq('is_published', true)
          .order('sort_order'),
        userId
          ? supabaseClient
            .from('video_progress')
            .select('part_id,position_seconds,duration_seconds,is_done,updated_at')
            .eq('user_id', userId)
          : Promise.resolve({ data: [] }),
        userId
          ? supabaseClient.from('profiles').select('access_expires_at,role').eq('id', userId).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      if (!alive) return;
      if (sess.error) setError(sess.error.message);
      setSessions(sess.data || []);
      setProgressRows(prog.data || []);
      setProfile(prof.data || null);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [authReady, userId]);

  const viewer = useMemo(
    () => ({ user, accessExpiresAt: profile?.access_expires_at, isAdmin: profile?.role === 'admin' }),
    [user, profile]
  );
  const progress = useMemo(
    () => Object.fromEntries(progressRows.map((p) => [p.part_id, p])),
    [progressRows]
  );

  const enriched = useMemo(
    () => sessions.map((s) => ({ ...s, stats: sessionStats(s, progress), open: hasAccess(s, viewer) })),
    [sessions, progress, viewer]
  );

  const resume = useMemo(() => {
    const hit = pickContinue(enriched, progressRows, (s) => s.open);
    return hit && { ...hit, stats: enriched.find((s) => s.id === hit.session.id).stats };
  }, [enriched, progressRows]);

  const q = query.trim().toLowerCase();
  const filtered = enriched.filter((s) => {
    if (category !== 'ALL' && s.category !== category) return false;
    if (subject !== 'ALL' && s.subject !== subject) return false;
    if (q && !`${s.title} ${s.chapter || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div className="vb-shell">
      <AppSidebar active="videos" bottomNav />

      <main className="vb-main">
        <header className="vb-head">
          <div>
            <h1>Videos</h1>
            <p>Learn key concepts with video lessons.</p>
          </div>
          <label className="vb-search">
            <FiSearch aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title or chapter…"
              aria-label="Search videos by title or chapter"
            />
          </label>
        </header>

        {loading ? (
          <p className="vb-state">Loading videos…</p>
        ) : error ? (
          <p className="vb-state">Could not load videos: {error}</p>
        ) : (
          <>
            {resume && (
              <section className="vb-continue" aria-labelledby="vb-continue-title">
                <h2 id="vb-continue-title">Continue watching</h2>
                <div className="vb-continue-row">
                  <Link to={`/videos/${resume.session.id}`} className="vb-continue-thumb" tabIndex={-1} aria-hidden="true">
                    <Thumb key={resume.part?.id} guid={resume.part?.bunny_video_guid} subject={resume.session.subject} />
                    {resume.part?.duration_seconds > 0 && <span className="vb-dur">{fmtDuration(resume.part.duration_seconds)}</span>}
                  </Link>
                  <div className="vb-continue-body">
                    <h3>{resume.session.title}</h3>
                    <p>Part {resume.partNumber} of {resume.partCount}</p>
                    <div className="vb-progress">
                      <div className="vb-bar" role="progressbar" aria-valuenow={resume.stats.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Lesson progress">
                        <i style={{ width: `${resume.stats.pct}%` }} />
                      </div>
                      <small>{resume.stats.pct}% · {resume.stats.minsLeft} min left</small>
                    </div>
                  </div>
                  <button type="button" className="vb-btn" onClick={() => navigate(`/videos/${resume.session.id}`)}>
                    Resume <FiPlay aria-hidden />
                  </button>
                </div>
              </section>
            )}

            <div className="vb-tabs" role="tablist" aria-label="Video type">
              {[{ key: 'ALL', label: 'All' }, ...CATEGORIES].map((c) => (
                <button
                  key={c.key}
                  type="button"
                  role="tab"
                  aria-selected={category === c.key}
                  className={category === c.key ? 'active' : ''}
                  onClick={() => setCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="vb-chips" aria-label="Subject">
              {['ALL', ...VIDEO_SUBJECTS].map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={subject === s}
                  className={`vb-chip ${subject === s ? 'active' : ''}`}
                  onClick={() => setSubject(s)}
                >
                  {s === 'ALL' ? 'All' : s}
                </button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <p className="vb-state">
                {sessions.length === 0
                  ? (user ? 'No videos published yet.' : 'No free videos yet. Log in to see all lessons.')
                  : 'No lessons match. Clear the search or pick another filter.'}
              </p>
            ) : (
              <div className="vb-grid">
                {filtered.map((s) => <SessionCard key={s.id} s={s} loggedIn={!!user} />)}
              </div>
            )}

            {!user && sessions.length > 0 && (
              <p className="vb-state small">
                Showing free lessons. <Link to="/Login">Log in</Link> to see the full library.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function SessionCard({ s, loggedIn }) {
  const { stats } = s;
  const meta = [s.subject, s.chapter, stats.parts.length ? `${stats.parts.length} part${stats.parts.length > 1 ? 's' : ''}` : '']
    .filter(Boolean).join(' · ');

  let status;
  if (!s.open) {
    status = (
      <span className="vb-status locked">
        <FiLock aria-hidden />
        {s.access_level === 'login' || !loggedIn ? 'Log in · Unlock' : 'Full plan · Unlock'}
      </span>
    );
  } else if (stats.allDone) {
    status = <span className="vb-status done"><FiCheckCircle aria-hidden /> Completed</span>;
  } else if (stats.started && stats.pct > 0) {
    status = (
      <span className="vb-progress">
        <span className="vb-bar" aria-hidden="true"><i style={{ width: `${stats.pct}%` }} /></span>
        <small>{stats.pct}%</small>
      </span>
    );
  } else {
    status = <span className="vb-status"><FiClock aria-hidden /> Not started</span>;
  }

  return (
    <Link to={`/videos/${s.id}`} className={`vb-card ${s.open ? '' : 'is-locked'}`}>
      <div className="vb-card-thumb">
        <Thumb guid={stats.parts[0]?.bunny_video_guid} subject={s.subject} />
        <div className="vb-card-tags">
          <SubjectBadge subject={s.subject} />
          {s.access_level === 'public' && <span className="vb-free">Free</span>}
        </div>
        {!s.open && <span className="vb-lock"><FiLock aria-label="Locked" /></span>}
        {stats.total > 0 && <span className="vb-dur">{fmtDuration(stats.total)}</span>}
      </div>
      <div className="vb-card-body">
        <h3>{s.title}</h3>
        <p>{meta}</p>
        {status}
      </div>
    </Link>
  );
}
