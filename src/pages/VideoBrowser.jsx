import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiSearch, FiPlay, FiLock } from 'react-icons/fi';
import supabaseClient from "../../API/supabase";
import { CATEGORIES, thumbUrl, fmtDuration, hasAccess, sessionStats } from '../../API/VIdeoutils';
import '../Css/VideoBrowser.css';

export default function VideoBrowser() {
  const [sessions, setSessions] = useState([]);
  const [progress, setProgress] = useState({});
  const [accessExpiresAt, setAccessExpiresAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [subject, setSubject] = useState('ALL');

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabaseClient.auth.getUser();
      const [sess, prog, prof] = await Promise.all([
        supabaseClient
          .from('video_sessions')
          .select('id,title,category,subject,chapter,sort_order,is_free,video_parts(id,part_number,bunny_video_guid,duration_seconds)')
          .eq('is_published', true)
          .order('sort_order'),
        supabaseClient
          .from('video_progress')
          .select('part_id,position_seconds,duration_seconds,is_done,updated_at')
          .eq('user_id', user.id),
        supabaseClient.from('profiles').select('access_expires_at').eq('id', user.id).maybeSingle(),
      ]);

      if (sess.error) setError(sess.error.message);
      setSessions(sess.data || []);
      setProgress(Object.fromEntries((prog.data || []).map((p) => [p.part_id, p])));
      setAccessExpiresAt(prof.data?.access_expires_at || null);
      setLoading(false);
    })();
  }, []);

  const subjects = useMemo(
    () => [...new Set(sessions.map((s) => s.subject).filter(Boolean))],
    [sessions]
  );

  const counts = useMemo(() => {
    const c = {};
    sessions.forEach((s) => { c[s.category] = (c[s.category] || 0) + 1; });
    return c;
  }, [sessions]);

  const enriched = useMemo(
    () => sessions.map((s) => ({ ...s, stats: sessionStats(s, progress), open: hasAccess(s, accessExpiresAt) })),
    [sessions, progress, accessExpiresAt]
  );

  const filtered = enriched.filter((s) => {
    if (category !== 'ALL' && s.category !== category) return false;
    if (subject !== 'ALL' && s.subject !== subject) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${s.title} ${s.chapter || ''} ${s.subject || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  // Most recently watched, not finished.
  const resume = enriched
    .filter((s) => s.open && s.stats.lastUpdated && s.stats.pct > 0 && s.stats.pct < 100)
    .sort((a, b) => (a.stats.lastUpdated < b.stats.lastUpdated ? 1 : -1))[0];

  if (loading) return <div className="vb-state">Loading videos…</div>;
  if (error) return <div className="vb-state">Could not load videos: {error}</div>;

  return (
    <div className="vb-page">
      <header className="vb-hero">
        <h1>Your Learning Library</h1>
        <p>Find the right lesson, topic or question.</p>
        <label className="vb-search">
          <FiSearch aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lessons, chapters or topics…"
            aria-label="Search videos"
          />
        </label>
      </header>

      <section className="vb-tiles" aria-label="Video categories">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            className={`vb-tile ${category === c.key ? 'is-active' : ''}`}
            onClick={() => setCategory(category === c.key ? 'ALL' : c.key)}
          >
            <strong>{c.label}</strong>
            <span>{c.blurb}</span>
            <em><FiPlay aria-hidden /> {counts[c.key] || 0} sessions</em>
          </button>
        ))}
      </section>

      <div className="vb-pills" role="tablist" aria-label="Subjects">
        <button className={`vb-pill ${subject === 'ALL' ? 'is-active' : ''}`} onClick={() => setSubject('ALL')}>All</button>
        {subjects.map((s) => (
          <button key={s} className={`vb-pill ${subject === s ? 'is-active' : ''}`} onClick={() => setSubject(s)}>{s}</button>
        ))}
      </div>

      {resume && (
        <section className="vb-section">
          <h2>Continue learning</h2>
          <Link to={`/videos/${resume.id}`} className="vb-resume">
            <div className="vb-resume-thumb">
              <img src={thumbUrl(resume.stats.resumePart?.bunny_video_guid)} alt="" />
              <FiPlay aria-hidden />
            </div>
            <div className="vb-resume-body">
              <h3>{resume.title}</h3>
              <p>{[resume.subject, resume.chapter].filter(Boolean).join(' • ')}</p>
              <div className="vb-bar"><i style={{ width: `${resume.stats.pct}%` }} /></div>
              <small>{resume.stats.pct}% • {resume.stats.minsLeft} min left</small>
            </div>
            <span className="vb-btn">Resume</span>
          </Link>
        </section>
      )}

      <section className="vb-section">
        <h2>{subject === 'ALL' ? 'All lessons' : `Explore ${subject}`}</h2>
        {filtered.length === 0 ? (
          <p className="vb-empty">No lessons match. Clear the search or pick another subject.</p>
        ) : (
          <div className="vb-grid">
            {filtered.map((s) => (
              <Link key={s.id} to={`/videos/${s.id}`} className="vb-card">
                <div className="vb-card-thumb">
                  <img src={thumbUrl(s.stats.parts[0]?.bunny_video_guid)} alt="" loading="lazy" />
                  {s.is_free && <span className="vb-badge">Free</span>}
                  {!s.open && <span className="vb-lock"><FiLock aria-label="Locked" /></span>}
                  {s.stats.total > 0 && <span className="vb-dur">{fmtDuration(s.stats.total)}</span>}
                  {s.stats.pct > 0 && <div className="vb-bar vb-bar-thumb"><i style={{ width: `${s.stats.pct}%` }} /></div>}
                </div>
                <div className="vb-card-body">
                  <h3>{s.title}</h3>
                  <p>
                    {[s.subject, s.chapter].filter(Boolean).join(' • ')}
                    {s.stats.parts.length > 1 ? ` • ${s.stats.parts.length} parts` : ''}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}