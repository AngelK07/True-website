// The one HighCareMentor logo used across the site.
// size: mark size in px (pages may override it per breakpoint in CSS). name / tagline: show the wordmark text next to the mark.
// to: wrap in a router Link (home link in headers). Text colour and fonts come from the
// parent (pass className and style .hcm-logo__name / .hcm-logo__tagline per page), so each
// page keeps its own colour scheme.
import { Link } from 'react-router-dom'
import mark from '../src/assets/logo-mark.webp'
import '../src/Css/Logo.css'

export default function Logo({ size = 40, name = true, tagline = false, to, className = '', label = 'HighCareMentor home' }) {
  const body = (
    <>
      <img src={mark} alt={name ? '' : 'HighCareMentor'} width={size} height={size} className="hcm-logo__mark" />
      {name && (
        <span className="hcm-logo__text">
          <span className="hcm-logo__name">HighCareMentor</span>
          {tagline && <span className="hcm-logo__tagline">Learn · Practice · Excel</span>}
        </span>
      )}
    </>
  )
  const cls = `hcm-logo ${className}`.trim()
  return to
    ? <Link to={to} className={cls} aria-label={label}>{body}</Link>
    : <span className={cls}>{body}</span>
}
