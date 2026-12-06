// Small pieces shared by Admin → Videos screens (library, edit, upload modal).
import { useEffect, useId, useRef } from 'react'
import { FiX } from 'react-icons/fi'
import { SYLLABUS } from '../lib/exam'
import { ADMIN_SUBJECTS, ACCESS_LEVELS, SESSION_TYPES } from '../../API/adminVideos'

export function Modal({ title, onClose, children, wide = false, closeDisabled = false }) {
  const titleId = useId()
  const boxRef = useRef(null)
  const latest = useRef({ onClose, closeDisabled })
  useEffect(() => { latest.current = { onClose, closeDisabled } })
  // Mount only: focus the dialog, close on Escape, give focus back on unmount.
  useEffect(() => {
    const prev = document.activeElement
    boxRef.current?.focus()
    const onKey = e => { if (e.key === 'Escape' && !latest.current.closeDisabled) latest.current.onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [])
  return (
    <div className="adv-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !closeDisabled) onClose() }}>
      <div className={`adv-modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}
        tabIndex={-1} ref={boxRef}>
        <div className="adv-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon" aria-label="Close" onClick={onClose} disabled={closeDisabled}><FiX aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ConfirmModal({ title, children, confirmLabel = 'Delete', busy, error, onConfirm, onClose, danger = true }) {
  return (
    <Modal title={title} onClose={onClose} closeDisabled={busy}>
      <div className="adv-confirm-body">{children}</div>
      {error && <p className="adm-state bad">{error}</p>}
      <div className="adv-actions">
        <button onClick={onClose} disabled={busy}>Cancel</button>
        {onConfirm && (
          <button className={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        )}
      </div>
    </Modal>
  )
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="adm-switch" aria-label={label}
      disabled={disabled} onClick={() => onChange(!checked)}>
      <span aria-hidden="true" />
    </button>
  )
}

// Options come from SYLLABUS (src/lib/exam.js), the same list the "Practise MCQs" prefill
// on /QuizSelection matches against, so a video's chapter always links through.
// Each group is a syllabus chapter; its options are the chapter itself plus its sections.
export function ChapterSelect({ subject, value, onChange, allowMixed, id, required }) {
  const tree = SYLLABUS[subject] || {}
  const known = Object.entries(tree).some(([c, secs]) => c === value || secs.includes(value))
  return (
    <select id={id} value={value ?? ''} onChange={e => onChange(e.target.value || null)} disabled={!subject}
      required={required}>
      <option value="">{allowMixed ? 'Mixed (no chapter)' : subject ? 'Select chapter…' : 'Pick a subject first'}</option>
      {value && !known && <option value={value}>{value} (not in syllabus)</option>}
      {Object.entries(tree).map(([chapter, sections]) => (
        <optgroup key={chapter} label={chapter}>
          <option value={chapter}>{chapter} (whole chapter)</option>
          {sections.map(s => <option key={s} value={s}>{s.trim()}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

// Session form fields. f = { title, category, subject, chapter, access_level, is_published }.
// showCategory: the edit screen lets you change it; the upload modal picks it in step 1.
export function SessionFields({ f, set, showCategory = false }) {
  const uid = useId()
  const isPyq = f.category === 'PYQ'
  return (
    <div className="adv-form">
      <label className="adv-field full" htmlFor={`${uid}-t`}>
        <span>Session title *</span>
        <input id={`${uid}-t`} value={f.title} onChange={e => set({ title: e.target.value })}
          placeholder="e.g. Rotational Motion one-shot" />
      </label>
      {showCategory && (
        <label className="adv-field" htmlFor={`${uid}-c`}>
          <span>Category *</span>
          <select id={`${uid}-c`} value={f.category} onChange={e => set({ category: e.target.value })}>
            {SESSION_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
      )}
      <label className="adv-field" htmlFor={`${uid}-s`}>
        <span>Subject *</span>
        <select id={`${uid}-s`} value={f.subject ?? ''}
          onChange={e => set({ subject: e.target.value || null, chapter: null })}>
          <option value="">Select subject…</option>
          {ADMIN_SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <label className="adv-field" htmlFor={`${uid}-ch`}>
        <span>Chapter{isPyq ? ' (optional)' : ' *'}</span>
        <ChapterSelect id={`${uid}-ch`} subject={f.subject} value={f.chapter} allowMixed={isPyq}
          onChange={chapter => set({ chapter })} />
      </label>
      <label className="adv-field" htmlFor={`${uid}-a`}>
        <span>Access</span>
        <select id={`${uid}-a`} value={f.access_level} onChange={e => set({ access_level: e.target.value })}>
          {ACCESS_LEVELS.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
        </select>
      </label>
      <div className="adv-field adv-switch-field">
        <span>Published</span>
        <div className="c-vis">
          <Switch checked={f.is_published} onChange={v => set({ is_published: v })} label="Published" />
          <span>{f.is_published ? 'Visible to students' : 'Draft'}</span>
        </div>
      </div>
    </div>
  )
}
