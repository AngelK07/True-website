// Shared helpers for VideoBrowser + VideoLesson.
// Env vars (Vite): VITE_BUNNY_LIBRARY_ID, VITE_BUNNY_PULL_ZONE (e.g. "vz-abc123-456")

const LIB = import.meta.env.VITE_BUNNY_LIBRARY_ID;
const PULL = import.meta.env.VITE_BUNNY_PULL_ZONE;

// Tab order for the library. Keys are video_sessions.category values.
export const CATEGORIES = [
  { key: 'ONESHOT', label: 'One-shot' },
  { key: 'PYQ', label: 'PYQ' },
  { key: 'QAD', label: 'QAD' },
];
export const categoryLabel = (key) => CATEGORIES.find((c) => c.key === key)?.label || key || '';

export const VIDEO_SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology'];

// Badge / fallback-thumbnail colours per subject.
export const SUBJECT_COLORS = {
  Physics: '#1f6f43',
  Chemistry: '#2563a8',
  Botany: '#4d7c0f',
  Zoology: '#7c3aed',
  MAT: '#b45309',
};
export const subjectColor = (s) => SUBJECT_COLORS[s] || '#143d26';

export const thumbUrl = (guid) =>
  guid && PULL ? `https://${PULL}.b-cdn.net/${guid}/thumbnail.jpg` : '';

export const embedUrl = (guid) =>
  `https://iframe.mediadelivery.net/embed/${LIB}/${guid}?autoplay=false&preload=true`;

// 2640 -> "44:00", 3725 -> "1:02:05"
export function fmtDuration(sec) {
  if (!sec) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// 2640 -> "44 min", 3900 -> "1h 5m"
export function fmtMinutes(sec) {
  if (!sec) return '';
  const total = Math.round(sec / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function parseTimestamp(text) {
  const parts = text.trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/**
 * Mirrors the RLS on video_parts:
 *   public -> everyone, login -> any signed-in user,
 *   paid   -> admin or profiles.plan_expires_at in the future (has_paid_access()).
 * viewer = { user, planExpiresAt, isAdmin }
 */
export function hasAccess(session, viewer = {}) {
  const level = session?.access_level || 'paid';
  if (level === 'public') return true;
  if (!viewer.user) return false;
  if (level === 'login') return true;
  if (viewer.isAdmin) return true;
  return !!viewer.planExpiresAt && new Date(viewer.planExpiresAt) > new Date();
}

// Where the unlock button should send a viewer who lacks access.
export const unlockRoute = (session, viewer = {}) =>
  session?.access_level === 'login' || !viewer.user ? '/Login' : '/payment';

export const sortParts = (parts) =>
  [...(parts || [])].sort((a, b) => a.part_number - b.part_number);

/**
 * THE progress math. Both pages read from here.
 *   pct      = sum(min(position, duration)) / sum(duration), done parts count as full
 *   minsLeft = round((total - watched) / 60)
 * progressByPart: { [part_id]: { position_seconds, duration_seconds, is_done, updated_at } }
 */
export function sessionStats(session, progressByPart = {}) {
  const parts = sortParts(session.video_parts);
  let total = 0;
  let watched = 0;
  let doneCount = 0;
  let started = false;
  let lastUpdated = null;

  for (const p of parts) {
    const pr = progressByPart[p.id];
    const dur = p.duration_seconds || pr?.duration_seconds || 0;
    total += dur;
    if (!pr) continue;
    started = true;
    if (pr.is_done) doneCount += 1;
    watched += pr.is_done ? dur : Math.min(pr.position_seconds || 0, dur);
    if (!lastUpdated || pr.updated_at > lastUpdated) lastUpdated = pr.updated_at;
  }

  const allDone = parts.length > 0 && doneCount === parts.length;
  const pct = allDone ? 100 : total ? Math.min(99, Math.round((watched / total) * 100)) : 0;
  // Default part on open: first part not done, else part 1.
  const firstUndone = parts.findIndex((p) => !progressByPart[p.id]?.is_done);

  return {
    parts,
    total,
    watched,
    pct,
    doneCount,
    allDone,
    started,
    lastUpdated,
    defaultIndex: firstUndone === -1 ? 0 : firstUndone,
    minsLeft: Math.max(0, Math.round((total - watched) / 60)),
  };
}

// Continue watching: the most recently updated progress row with is_done = false,
// restricted to sessions the viewer can still open.
export function pickContinue(sessions, progressRows, isOpen) {
  const rows = progressRows
    .filter((r) => !r.is_done)
    .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  for (const row of rows) {
    const session = sessions.find((s) => s.video_parts?.some((p) => p.id === row.part_id));
    if (!session || !isOpen(session)) continue;
    const parts = sortParts(session.video_parts);
    const index = parts.findIndex((p) => p.id === row.part_id);
    return { session, part: parts[index], partNumber: index + 1, partCount: parts.length };
  }
  return null;
}

export function loadPlayerJs() {
  return new Promise((resolve) => {
    if (window.playerjs) return resolve();
    const s = document.createElement('script');
    s.src = 'https://assets.mediadelivery.net/playerjs/player-0.1.0.min.js';
    s.onload = resolve;
    document.head.appendChild(s);
  });
}
