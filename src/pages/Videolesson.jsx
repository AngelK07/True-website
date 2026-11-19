import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FiCheck, FiLock, FiChevronRight } from 'react-icons/fi';
import { supabase } from '../supabaseClient';
import {
  embedUrl, thumbUrl, fmtDuration, parseTimestamp, hasAccess, loadPlayerJs, sessionStats,
} from './videoUtils';
import './VideoBrowser.css'; // shared tokens
import './VideoLesson.css';

export default function VideoLesson() {
  const { id } = useParams();

  const [session, setSession] = useState(null);
  const [related, setRelated] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [progress, setProgress] = useState({});
  const [accessExpiresAt, setAccessExpiresAt] = useState(null);
  const [partIndex, setPartIndex] = useState(0);
  const [now, setNow] = useState(0);
  const [jump, setJump] = useState('');
  const [loading, setLoading] = useState(true);

  const iframeRef = useRef(null);
  const playerRef = useRef(null);
  const userIdRef = useRef(null);
  const progressRef = useRef({});
  const cur = useRef({ seconds: 0, duration: 0 });

  progressRef.current = progress;

  // Load session + progress + access
  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      userIdRef.current = user.id;

      const { data: s } = await supabase
        .from('video_sessions')
        .select('id,title,category,subject,chapter,is_free,video_parts(id,part_number,title,bunny_video_guid,duration_seconds)')
        .eq('id', id)
        .eq('is_published', true)
        .maybeSingle();

      const [prog, prof] = await Promise.all([
        supabase.from('video_progress')
          .select('part_id,position_seconds,duration_seconds,is_done,updated_at')
          .eq('user_id', user.id),
        supabase.from('profiles').select('access_expires_at').eq('id', user.id).maybeSingle(),
      ]);

      const map = Object.fromEntries((prog.data || []).map((p) => [p.part_id, p]));
      setProgress(map);
      setAccessExpiresAt(prof.data?.access_expires_at || null);
      setSession(s || null);

      if (s) {
        const parts = [...s.video_parts].sort((a, b) => a.part_number - b.part_number);
        const stats = sessionStats(s, map);
        const idx = Math.max(0, parts.findIndex((p) => p.id === stats.resumePart?.id));
        setPartIndex(idx);

        if (s.subject) {
          const { data: rel } = await supabase
            .from('video_sessions')
            .select('id,title,is_free,video_parts(bunny_video_guid,duration_seconds,part_number)')
            .eq('is_published', true)
            .eq('subject', s.subject)
            .neq('id', s.id)
            .order('sort_order')
            .limit(3);
          setRelated(rel || []);
        }
      }
      setLoading(false);
    })();
  }, [id]);

  const parts = useMemo(
    () => (session ? [...session.video_parts].sort((a, b) => a.part_number - b.part_number) : []),
    [session]
  );
  const part = parts[partIndex];
  const allowed = session ? hasAccess(session, accessExpiresAt) : false;

  // Chapters for current part
  useEffect(() => {
    if (!part) return;
    supabase
      .from('video_chapters')
      .select('id,title,start_seconds')
      .eq('part_id', part.id)
      .order('start_seconds')
      .then(({ data }) => setChapters(data || []));
  }, [part?.id]);

  async function save(partId, seconds, duration, done) {
    if (!userIdRef.current || !partId || !duration) return;
    const prev = progressRef.current[partId];
    const row = {
      user_id: userIdRef.current,
      part_id: partId,
      position_seconds: Math.floor(seconds),
      duration_seconds: Math.floor(duration),
      is_done: done ?? prev?.is_done ?? false,
      updated_at: new Date().toISOString(),
    };
    setProgress((p) => ({ ...p, [partId]: row }));
    await supabase.from('video_progress').upsert(row, { onConflict: 'user_id,part_id' });
  }

  // Player wiring (re-runs per part)
  useEffect(() => {
    if (!part || !allowed) return;
    let alive = true;
    let lastSave = 0;
    let lastSec = -1;
    const partId = part.id;
    cur.current = { seconds: 0, duration: part.duration_seconds || 0 };

    (async () => {
      await loadPlayerJs();
      if (!alive || !iframeRef.current) return;
      const player = new window.playerjs.Player(iframeRef.current);
      playerRef.current = player;

      player.on('ready', () => {
        const p = progressRef.current[partId];
        if (p && !p.is_done && p.position_seconds > 5) player.setCurrentTime(p.position_seconds);
      });
      player.on('timeupdate', ({ seconds, duration }) => {
        cur.current = { seconds, duration };
        const sec = Math.floor(seconds);
        if (sec !== lastSec) { lastSec = sec; setNow(sec); }
        const t = Date.now();
        if (t - lastSave > 10000) { lastSave = t; save(partId, seconds, duration); }
      });
      player.on('pause', () => save(partId, cur.current.seconds, cur.current.duration));
      player.on('ended', () => save(partId, cur.current.duration, cur.current.duration, true));
    })();

    return () => {
      alive = false;
      const c = cur.current;
      if (c.duration && c.seconds > 1) save(partId, c.seconds, c.duration);
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part?.id, allowed]);

  function seek(sec) {
    const p = playerRef.current;
    if (!p) return;
    p.setCurrentTime(sec);
    p.play();
  }

  function onJump(e) {
    e.preventDefault();
    const sec = parseTimestamp(jump);
    if (sec !== null) { seek(sec); setJump(''); }
  }

  async function toggleDone() {
    const pr = progress[part.id];
    const dur = pr?.duration_seconds || part.duration_seconds || cur.current.duration || 1;
    await save(part.id, pr?.position_seconds || cur.current.seconds || 0, dur, !pr?.is_done);
  }

  if (loading) return <div className="vl-state">Loading lesson…</div>;
  if (!session) {
    return (
      <div className="vl-state">
        Lesson not found. <Link to="/videos">Back to library</Link>
      </div>
    );
  }

  const done = !!progress[part?.id]?.is_done;
  const activeChapter = [...chapters].reverse().find((c) => c.start_seconds <= now);

  return (
    <div className="vl-page">
      <nav className="vl-crumbs" aria-label="Breadcrumb">
        <Link to="/videos">Videos</Link>
        <FiChevronRight aria-hidden />
        <span>{session.category}</span>
        {session.subject && (<><FiChevronRight aria-hidden /><span>{session.subject}</span></>)}
        {session.chapter && (<><FiChevronRight aria-hidden /><span>{session.chapter}</span></>)}
      </nav>

      <div className="vl-layout">
        <main className="vl-main">
          <div className="vl-player">
            {allowed && part ? (
              <iframe
                key={part.id}
                ref={iframeRef}
                src={embedUrl(part.bunny_video_guid)}
                title={session.title}
                allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="vl-locked">
                <FiLock size={32} aria-hidden />
                <h2>This lesson is locked</h2>
                <p>Get the full-year plan to watch every lesson.</p>
                <Link to="/payment" className="vl-btn">Unlock for Rs 2,500 / year</Link>
              </div>
            )}
          </div>

          <div className="vl-titlebar">
            <div>
              <h1>{session.title}</h1>
              <p>{[session.subject, session.chapter].filter(Boolean).join(' • ')}</p>
            </div>
            {allowed && (
              <button className={`vl-done ${done ? 'is-done' : ''}`} onClick={toggleDone} aria-pressed={done}>
                <FiCheck aria-hidden /> {done ? 'Done' : 'Mark as done'}
              </button>
            )}
          </div>

          {parts.length > 1 && (
            <div className="vl-parts">
              {parts.map((p, i) => (
                <button
                  key={p.id}
                  className={`vl-part ${i === partIndex ? 'is-active' : ''}`}
                  onClick={() => setPartIndex(i)}
                >
                  <span>{p.title || `Part ${p.part_number}`}</span>
                  <small>{fmtDuration(p.duration_seconds)}{progress[p.id]?.is_done ? ' • Done' : ''}</small>
                </button>
              ))}
            </div>
          )}

          {allowed && session.subject && (
            <Link to="/QuizSelection" className="vl-practice">
              Practice {session.chapter || session.subject} questions
              <FiChevronRight aria-hidden />
            </Link>
          )}
        </main>

        <aside className="vl-side">
          {chapters.length > 0 && allowed && (
            <section className="vl-panel">
              <h2>In this lesson</h2>
              <ul className="vl-chapters">
                {chapters.map((c) => (
                  <li key={c.id}>
                    <button
                      className={activeChapter?.id === c.id ? 'is-active' : ''}
                      onClick={() => seek(c.start_seconds)}
                    >
                      <time>{fmtDuration(c.start_seconds) || '0:00'}</time>
                      <span>{c.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <form className="vl-jump" onSubmit={onJump}>
                <label htmlFor="jump">Jump to a timestamp</label>
                <div>
                  <input id="jump" value={jump} onChange={(e) => setJump(e.target.value)} placeholder="e.g. 14:32" />
                  <button type="submit">Go</button>
                </div>
              </form>
            </section>
          )}

          {related.length > 0 && (
            <section className="vl-panel">
              <h2>Related lessons</h2>
              <ul className="vl-related">
                {related.map((r) => {
                  const rp = [...r.video_parts].sort((a, b) => a.part_number - b.part_number);
                  const total = rp.reduce((n, p) => n + (p.duration_seconds || 0), 0);
                  return (
                    <li key={r.id}>
                      <Link to={`/videos/${r.id}`}>
                        <img src={thumbUrl(rp[0]?.bunny_video_guid)} alt="" loading="lazy" />
                        <div>
                          <strong>{r.title}</strong>
                          <small>{total ? `${Math.round(total / 60)} min` : ''}{r.is_free ? ' • Free' : ''}</small>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link to="/videos" className="vl-more">View more</Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}