// Social icons for footers. Links come only from src/config/contacts.js;
// anything still 'TODO' there is already filtered out of SOCIAL_LIST.
import { FaFacebook, FaInstagram, FaTelegram, FaWhatsapp, FaYoutube } from 'react-icons/fa6'
import { SOCIAL_LIST } from '../src/config/contacts'

const ICONS = { facebook: FaFacebook, instagram: FaInstagram, youtube: FaYoutube, whatsapp: FaWhatsapp, telegram: FaTelegram }

export default function SocialLinks({ className = '', linkClassName = '' }) {
  if (!SOCIAL_LIST.length) return null
  return (
    <div className={className}>
      {SOCIAL_LIST.map(({ key, label, href }) => {
        const Icon = ICONS[key]
        return (
          <a key={key} href={href} className={linkClassName} aria-label={`${label} (opens in a new tab)`}
            target="_blank" rel="noopener noreferrer">
            <Icon aria-hidden="true" />
          </a>
        )
      })}
    </div>
  )
}
