// Shared helpers for VideoBrowser + VideoLesson.
// Env vars (Vite): VITE_BUNNY_LIBRARY_ID, VITE_BUNNY_PULL_ZONE (e.g. "vz-abc123-456")

const LIB = import.meta.env.VITE_BUNNY_LIBRARY_ID;
const PULL = import.meta.env.VITE_BUNNY_PULL_ZONE;

export const CATEGORIES = [
  { key: 'PYQ', label: 'PYQ Solutions', blurb: 'Past exam questions with explanations.' },
  { key: 'QAD', label: 'QAD', blurb: 'Daily recorded classes.' },
  { key: 'ONESHOT', label: 'One-shot', blurb: 'Fast full-chapter revision.' },
];

export const thumbUrl = (guid) =>
  guid ? `https://${PULL}.b-cdn.net/${guid}/thumbnail.jpg` : '';

export const embedUrl = (guid) =>
  `https://iframe.mediadelivery.net/embed/${LIB}/${guid}?autoplay=false&preload=true`;

export function fmtDuration(sec) {
  if (!sec) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function parseTimestamp(text) {
  const parts = text.trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

// Free video OR paid and not expired.
export function hasAccess(session, accessExpiresAt) {
  if (session?.is_free) return true;
  return !!accessExpiresAt && new Date(accessExpiresAt) > new Date();
}

// progressByPart: { [part_id]: { position_seconds, duration_seconds, is_done, updated_at } }
export function sessionStats(session, progressByPart) {
  const parts = [...(session.video_parts || [])].sort((a, b) => a.part_number - b.part_number);
  let total = 0;
  let watched = 0;
  let lastUpdated = null;
  let resumePart = parts[0] || null;

  for (const p of parts) {
    const pr = progressByPart[p.id];
    const dur = p.duration_seconds || pr?.duration_seconds || 0;
    total += dur;
    if (pr) {
      watched += pr.is_done ? dur : Math.min(pr.position_seconds || 0, dur);
      if (!lastUpdated || pr.updated_at > lastUpdated) {
        lastUpdated = pr.updated_at;
        resumePart = p;
      }
    }
  }
  const pct = total ? Math.min(100, Math.round((watched / total) * 100)) : 0;
  return { parts, total, watched, pct, lastUpdated, resumePart, minsLeft: Math.max(0, Math.round((total - watched) / 60)) };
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