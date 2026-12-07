import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/authProvider'
import { useUnreadMessages } from '../context/unreadMessages'
import Logo from './Logo'
import '../src/Css/AppSidebar.css'

const ICONS = {
  home: <><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  play: <><rect x="3" y="5" width="18" height="14" rx="2" /><polygon points="10 9 15 12 10 15 10 9" /></>,
  notes: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M7.5 14h2M11 14h2M14.5 14h2M7.5 17.5h2M11 17.5h2" /></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
  live: <><circle cx="12" cy="12" r="2.5" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" /></>,
  crown: <path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z" />,
  more: <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>,
}

export const Icon = ({ name, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ICONS[name]}
  </svg>
)

const NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: 'home', path: '/dashboard' },
  { key: 'mcq', label: 'MCQ Practice', icon: 'grid', path: '/QuizSelection' },
  { key: 'live', label: 'Live Test', icon: 'live', path: '/QuizSelection?tab=live' },
  { key: 'videos', label: 'Videos', icon: 'play', path: '/Videos' },
  { key: 'notes', label: 'Notes', icon: 'notes', path: '/notes' },
  { key: 'routines', label: 'Routines', icon: 'calendar', path: '/routines' },
  { key: 'history', label: 'History', icon: 'history', path: '/history' },
  { key: 'messages', label: 'Messages', icon: 'chat', path: '/messages', badge: true },
]

/**
 * Desktop: fixed green sidebar. Mobile (<= 900px): a top bar with a drawer,
 * unless hideMobileBar is set (the test screen has its own header).
 * onNavigate(path) lets a page intercept navigation (e.g. confirm leaving a test).
 */
// Mobile bottom tab bar (opt-in via bottomNav). "More" opens the drawer.
const BOTTOM = ['dashboard', 'mcq', 'videos', 'notes', 'routines']

export default function AppSidebar({ active = 'mcq', onNavigate, hideMobileBar = false, bottomNav = false }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { count: unread } = useUnreadMessages()
  const [open, setOpen] = useState(false)
  // Unread mentor messages: shown on the Messages item, hidden at 0, "9+" above 9.
  const unreadBadge = user && unread > 0 ? (unread > 9 ? '9+' : String(unread)) : ''

  const go = (path) => {
    setOpen(false)
    if (onNavigate) onNavigate(path)
    else navigate(path)
  }

  const brand = <Logo size={34} className="sb-brand" />

  return (
    <>
      <aside className={`sb-side ${open ? 'open' : ''}`} aria-label="Main navigation">
        <div className="sb-side-head">
          {brand}
          <button type="button" className="sb-close" aria-label="Close menu" onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
        </div>
        <nav className="sb-nav">
          {NAV.map(item => (
            <button
              key={item.key}
              type="button"
              className={`sb-item ${active === item.key ? 'active' : ''}`}
              aria-current={active === item.key ? 'page' : undefined}
              onClick={() => go(item.path)}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
              {item.badge && unreadBadge && (
                <span className="sb-item-badge" aria-label={`${unread} unread`}>{unreadBadge}</span>
              )}
            </button>
          ))}
        </nav>
        <button type="button" className="sb-upgrade" onClick={() => go('/payment')}>
          <Icon name="crown" size={20} />
          <strong>Upgrade</strong>
          <span>for unlimited access</span>
        </button>
      </aside>

      {open && <div className="sb-scrim" onClick={() => setOpen(false)} />}

      {!hideMobileBar && (
        <header className="sb-mobilebar">
          {brand}
          <span className="sb-bar-actions">
            <button type="button" className="sb-menu" aria-label="Open menu" onClick={() => setOpen(true)}>
              <Icon name="menu" />
            </button>
          </span>
        </header>
      )}

      {bottomNav && (
        <nav className="sb-bottom" aria-label="Quick navigation">
          {NAV.filter(n => BOTTOM.includes(n.key)).map(item => (
            <button
              key={item.key}
              type="button"
              className={active === item.key ? 'active' : ''}
              aria-current={active === item.key ? 'page' : undefined}
              onClick={() => go(item.path)}
            >
              <Icon name={item.icon} size={20} />
              <span>{item.key === 'mcq' ? 'MCQ' : item.label}</span>
            </button>
          ))}
          <button type="button" onClick={() => setOpen(true)}>
            <Icon name="more" size={20} />
            <span>More</span>
          </button>
        </nav>
      )}
    </>
  )
}
