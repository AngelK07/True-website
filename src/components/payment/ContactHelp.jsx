// "Need help or faster approval?" — DM links next to the in-site submit (extra, not a replacement).
import { FaTelegram, FaWhatsapp } from 'react-icons/fa6'
import { CONTACTS, telegramLink, whatsappLink } from '../../config/contacts'
import { TIER_LABEL, fmtRs } from '../../../API/payments'

export default function ContactHelp({ tier, amount, txnRef, email }) {
  const message = [
    'Hi, I paid for HighCareMentor.',
    `Plan: ${TIER_LABEL[tier] || tier || 'not chosen'}.`,
    `Amount: ${amount ? fmtRs(amount) : 'not known'}.`,
    `Transaction ID: ${txnRef || 'not submitted yet'}.`,
    email ? `Email: ${email}` : '',
  ].filter(Boolean).join(' ')

  return (
    <aside className="pay-help" aria-labelledby="pay-help-title">
      <h2 id="pay-help-title">Need help or faster approval?</h2>
      <p>Already submitted? Send your screenshot to us on WhatsApp or Telegram for faster approval.</p>
      <ul className="pay-help-list">
        {CONTACTS.map(c => (
          <li key={c.name} className="pay-help-person">
            <span className="pay-help-name">{c.name}</span>
            <div className="pay-help-btns">
              <a className="pay-help-btn" href={whatsappLink(c.whatsapp, message)}
                target="_blank" rel="noopener noreferrer" aria-label={`Message ${c.name} on WhatsApp (opens in a new tab)`}>
                <FaWhatsapp aria-hidden="true" /> WhatsApp
              </a>
              <a className="pay-help-btn" href={telegramLink(c.telegram)}
                target="_blank" rel="noopener noreferrer" aria-label={`Message ${c.name} on Telegram (opens in a new tab)`}>
                <FaTelegram aria-hidden="true" /> Telegram
              </a>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  )
}
