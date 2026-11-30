import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FiCheck, FiLock, FiChevronRight, FiArrowLeft, FiArrowRight, FiFileText, FiBookOpen } from 'react-icons/fi';
import supabaseClient from '../../API/supabase';
import { useAuth } from '../../context/authProvider';
import AppSidebar from '../../components/AppSidebar';
import {
  embedUrl, fmtDuration, fmtMinutes, parseTimestamp, hasAccess, unlockRoute,
  loadPlayerJs, sessionStats, sortParts, categoryLabel, subjectColor,
} from '../../API/VIdeoutils';
import { SUBJECTS } from '../lib/exam';
import '../Css/VideoBrowser.css'; // shared tokens + shell
import '../Css/Videolesson.css';

// /QuizSelection?subject=&chapter=  (chapter omitted when null, e.g. mixed PYQ)
function practiceLink(subject, chapter) {
  const p = new URLSearchParams({ subject });
  if (chapter) p.set('chapter', chapter);
  return `/QuizSelection?${p}`;
}

export default function VideoLesson() {
  const { id } = useParams();
  const { user, authReady } = useAuth();
  const userId = user?.id;

  const [session, setSession] = useState(null);
  const [chapterData, setChapterData] = useState({ partId: null, list: [] });
  const [progress, setProgress] = useState({});
  const [profile, setProfile] = useState(null);
  const [partIndex, setPartIndex] = useState(0);
  const [now, setNow] = useState(0);
  const [jump, setJump] = useState('');
  const [loading, setLoading] = useState(true);

  const iframeRef = useRef(null);
  const playerRef = useRef(null);
  const userIdRef = useRef(null);
  const progressRef = useRef({});
  const cur = useRef({ seconds: 0, duration: 0 });

  // Latest values for player callbacks (declared first so they run before the effects below).
  useEffect(() => { userIdRef.current = userId || null; }, [userId]);
  useEffect(() => { progressRef.current = progress; }, [progress]);

  // Load session + progress + access
  useEffect(() => {
    if (!authReady) return;
    let alive = true;
    (async () => {
      setLoading(true);
      // RLS: anon sees only public sessions; parts come back empty when the viewer lacks access.
      const { data: s } = await supabaseClient
        .from('video_sessions')
        .select('id,title,category,subject,chapter,access_level,video_parts(id,part_number,title,bunny_video_guid,duration_seconds)')
        .eq('id', id)
        .eq('is_published', true)
        .maybeSingle();

      const [prog, prof] = userId
        ? await Promise.all([
          supabaseClient.from('video_progress')
            .select('part_id,position_seconds,duration_seconds,is_done,updated_at')
            .eq('user_id', userId),
          supabaseClient.from('profiles').select('access_expires_at,role').eq('id', userId).maybeSingle(),
        ])
        : [{ data: [] }, { data: null }];
      if (!alive) return;

      const map = Object.fromEntries((prog.data || []).map((p) => [p.part_id, p]));
      setProgress(map);
      setProfile(prof.data || null);
      setSession(s || null);
      // Default part: first part not done, else part 1.
      if (s) setPartIndex(sessionStats(s, map).defaultIndex);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [id, authReady, userId]);

  const parts = useMemo(() => (session ? sortParts(session.video_parts) : []), [session]);
  const part = parts[partIndex];
  const viewer = { user, accessExpiresAt: profile?.access_expires_at, isAdmin: profile?.role === 'admin' };
  const access = session ? hasAccess(session, viewer) : false;
  const allowed = access && parts.length > 0;
  const stats = useMemo(() => (session ? sessionStats(session, progress) : null), [session, progress]);

  // Timestamp chapters for the current part (video_chapters)
  useEffect(() => {
    if (!part || !allowed) return;
    const partId = part.id;
    supabaseClient
      .from('video_chapters')
      .select('id,title,start_seconds')
      .eq('part_id', partId)
      .order('start_seconds')
      .then(({ data }) => setChapterData({ partId, list: data || [] }));
  }, [part?.id, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  const chapters = allowed && chapterData.partId === part?.id ? chapterData.list : [];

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
    progressRef.current = { ...progressRef.current, [partId]: row };
    setProgress((p) => ({ ...p, [partId]: row }));
    await supabaseClient.from('video_progress').upsert(row, { onConflict: 'user_id,part_id' });
  }

  // Player wiring (re-runs per part). Resume = setCurrentTime once the player is ready.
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

  async function markDone() {
    if (!allowed || !part) return;
    const pr = progress[part.id];
    const dur = part.duration_seconds || pr?.duration_seconds || cur.current.duration || 1;
    const pos = cur.current.seconds || pr?.position_seconds || 0;
    await save(part.id, pos, dur, true);
  }

  /* ---------- render ---------- */

  const shell = (children) => (
    <div className="vl-shell">
      <AppSidebar active="videos" bottomNav />
      <main className="vl-main">{children}</main>
    </div>
  );

  if (loading) return shell(<p className="vb-state">Loading lesson…</p>);
  if (!session) {
    return shell(
      <div className="vl-missing">
        {user ? (
          <p>This lesson isn&apos;t available. <Link to="/videos">Back to Videos</Link></p>
        ) : (
          <>
            <FiLock size={28} aria-hidden />
            <p>Log in to watch this lesson.</p>
            <Link to="/Login" className="vb-btn">Log in</Link>
          </>
        )}
      </div>
    );
  }

  const done = !!(part && progress[part.id]?.is_done);
  const isLast = parts.length > 0 && partIndex === parts.length - 1;
  const activeChapter = [...chapters].reverse().find((c) => c.start_seconds <= now);
  const unlockTo = unlockRoute(session, viewer);
  const needsLogin = unlockTo === '/Login';
  const meta = [session.subject, session.chapter, fmtMinutes(part?.duration_seconds)].filter(Boolean).join(' · ');
  const canPractise = SUBJECTS.includes(session.subject);

  return shell(
    <>
      <nav className="vl-crumbs" aria-label="Breadcrumb">
        <Link to="/videos" className="vl-back" aria-label="Back to Videos"><FiArrowLeft /></Link>
        <Link to="/videos">Videos</Link>
        {session.subject && (<><span aria-hidden>/</span><span>{session.subject}</span></>)}
        <span aria-hidden>/</span>
        <span className="vl-crumb-current" aria-current="page">{session.title}</span>
      </nav>

      <div className={`vl-layout ${access ? '' : 'is-locked'}`}>
        <div className="vl-player">
          {allowed && part ? (
            <iframe
              key={part.id}
              ref={iframeRef}
              src={embedUrl(part.bunny_video_guid)}
              title={`${session.title} · Part ${partIndex + 1}`}
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          ) : access ? (
            <div className="vl-locked">
              <h2>No video uploaded for this lesson yet.</h2>
            </div>
          ) : (
            <div className="vl-locked">
              <span className="vl-locked-icon"><FiLock size={26} aria-hidden /></span>
              <h2>{needsLogin ? 'Log in to watch this video' : 'This video is in the full plan'}</h2>
              <Link to={unlockTo} className="vb-btn">{needsLogin ? 'Log in' : 'Unlock full plan'}</Link>
            </div>
          )}
        </div>

        <section className="vl-info">
          <div className="vl-tags">
            <span className="vl-tag" style={{ background: access ? undefined : subjectColor(session.subject) }}>
              {allowed && parts.length
                ? `${categoryLabel(session.category)} · Part ${partIndex + 1} of ${parts.length}`
                : (session.subject || categoryLabel(session.category))}
            </span>
          </div>
          <div className="vl-titlebar">
            <div className="vl-titles">
              <h1>{session.title}</h1>
              {meta && <p>{meta}</p>}
            </div>
            <div className="vl-actions">
              <button
                type="button"
                className={`vl-btn ghost ${done ? 'is-done' : ''}`}
                onClick={markDone}
                disabled={!allowed || !user || done}
                title={allowed && !user ? 'Log in to save progress' : undefined}
              >
                {done ? <><FiCheck aria-hidden /> Done</> : 'Mark as done'}
              </button>
              {!isLast && (
                <button
                  type="button"
                  className="vl-btn"
                  onClick={() => setPartIndex(partIndex + 1)}
                  disabled={!allowed}
                >
                  {allowed ? `Next: Part ${partIndex + 2}` : 'Next part'} <FiArrowRight aria-hidden />
                </button>
              )}
            </div>
          </div>
          {allowed && stats && (
            <div className="vb-progress vl-session-progress">
              <div className="vb-bar" role="progressbar" aria-valuenow={stats.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Lesson watched">
                <i style={{ width: `${stats.pct}%` }} />
              </div>
              <small>{stats.pct}% watched{stats.minsLeft > 0 && !stats.allDone ? ` · ${stats.minsLeft} min left` : ''}</small>
            </div>
          )}
        </section>

        <aside className="vl-side">
          <section className="vl-panel" aria-labelledby="vl-parts-title">
            <h2 id="vl-parts-title">
              In this lesson
              {parts.length > 0 && <span> ({stats.doneCount} of {parts.length} done)</span>}
            </h2>
            {parts.length === 0 ? (
              <p className="vl-panel-note">
                {access ? 'No parts yet.'
                  : needsLogin ? 'Log in to see the parts in this lesson.'
                    : 'Unlock the full plan to see the parts in this lesson.'}
              </p>
            ) : (
              <ol className="vl-parts">
                {parts.map((p, i) => {
                  const isDone = !!progress[p.id]?.is_done;
                  const current = i === partIndex;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        className={`vl-part ${current ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                        onClick={() => setPartIndex(i)}
                        disabled={!allowed}
                        aria-current={current ? 'true' : undefined}
                      >
                        <span className="vl-part-mark" aria-hidden>{isDone ? <FiCheck /> : i + 1}</span>
                        <span className="vl-part-text">
                          <strong>{p.title || `Part ${p.part_number}`}</strong>
                          <small>
                            {[fmtMinutes(p.duration_seconds), current ? 'Now playing' : isDone ? 'Done' : '']
                              .filter(Boolean).join(' · ')}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {allowed && chapters.length > 0 && (
            <section className="vl-panel" aria-labelledby="vl-chapters-title">
              <h2 id="vl-chapters-title">Chapters in this part</h2>
              <ul className="vl-chapters">
                {chapters.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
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
                <label htmlFor="vl-jump">Jump to a timestamp</label>
                <div>
                  <input id="vl-jump" value={jump} onChange={(e) => setJump(e.target.value)} placeholder="e.g. 14:32" />
                  <button type="submit">Go</button>
                </div>
              </form>
            </section>
          )}
        </aside>

        {(canPractise || session.chapter) && (
          <section className="vl-after" aria-labelledby="vl-after-title">
            <h2 id="vl-after-title">After this lesson</h2>
            <div className="vl-after-grid">
              {canPractise && (
                <Link to={practiceLink(session.subject, session.chapter)} className="vl-after-card">
                  <span className="vl-after-icon"><FiFileText aria-hidden /></span>
                  <span>
                    <strong>Practise MCQs · {session.chapter || session.subject}</strong>
                    <small>Test your understanding</small>
                  </span>
                  <FiChevronRight aria-hidden />
                </Link>
              )}
              {/* No notes page exists yet, so this links to /notes plain. */}
              <Link to="/notes" className="vl-after-card">
                <span className="vl-after-icon"><FiBookOpen aria-hidden /></span>
                <span>
                  <strong>Read notes · {session.chapter || session.subject}</strong>
                  <small>Quick revision</small>
                </span>
                <FiChevronRight aria-hidden />
              </Link>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
