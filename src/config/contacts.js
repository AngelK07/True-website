// Single source of truth for how to reach HighCareMentor: site email, social pages,
// and the people students can message about payments. Any value left as 'TODO' is
// hidden on the site, so no broken links ship.
//
// whatsapp: full number with country code, digits only (no +, spaces or dashes), e.g. '9779800000000'.
// telegram (site): full URL, e.g. 'https://t.me/highcarementor'.

export const TODO = 'TODO'
export const isSet = v => !!v && v !== TODO

export const EMAIL = 'highcarementor31@gmail.com'

export const SOCIALS = {
  facebook: 'https://www.facebook.com/profile.php?id=61586528352169',
  instagram: 'https://www.instagram.com/highcarementor',
  youtube: 'https://www.youtube.com/@highcarementor',
  telegram: 'https://t.me/+9779813402023',
  whatsapp: '9779813402023',
}

// People students can message (payment help). telegram: phone digits or a username.
export const CONTACTS = [
  { name: 'Anjal', whatsapp: '9779801998209', telegram: '9779801998209' },
  { name: 'Omraj', whatsapp: '9779813402033', telegram: '9779813402033' },
]

export const whatsappLink = (number, text) =>
  `https://wa.me/${String(number).replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`

// All digits -> phone link (t.me/+<digits>), otherwise a username (t.me/<username>).
export function telegramLink(value) {
  const v = String(value).trim()
  return /^\+?\d+$/.test(v) ? `https://t.me/+${v.replace(/\D/g, '')}` : `https://t.me/${v.replace(/^@/, '')}`
}

// Footer order + labels. Entries still set to 'TODO' are left out.
export const SOCIAL_LIST = [
  { key: 'facebook', label: 'Facebook', value: SOCIALS.facebook, href: SOCIALS.facebook },
  { key: 'instagram', label: 'Instagram', value: SOCIALS.instagram, href: SOCIALS.instagram },
  { key: 'youtube', label: 'YouTube', value: SOCIALS.youtube, href: SOCIALS.youtube },
  { key: 'whatsapp', label: 'WhatsApp', value: SOCIALS.whatsapp, href: whatsappLink(SOCIALS.whatsapp) },
  { key: 'telegram', label: 'Telegram', value: SOCIALS.telegram, href: SOCIALS.telegram },
].filter(s => isSet(s.value))
