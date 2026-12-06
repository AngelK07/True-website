// Admin → Videos tab: session library, MCQ solutions list, edit session.
// MCQ solutions are not sessions: they never appear under "All", only under "MCQ solutions".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlertCircle, FiArrowDown, FiArrowLeft, FiArrowUp, FiEdit2, FiPlus, FiRefreshCw, FiSearch, FiTrash2,
  FiUploadCloud,
} from 'react-icons/fi'
import { useAuth } from '../../context/authProvider'
import { thumbUrl, subjectColor } from '../../API/VIdeoutils'
import {
  ADMIN_SUBJECTS, SESSION_TYPES, typeLabel, accessLabel, loadSessions, loadSession, loadSolutions,
  updateSession, deleteSession, updatePart, deletePart, swapParts, partUsage, deleteSolution,
  refreshProcessing, mmss, sessionFieldsError,
} from '../../API/adminVideos'
import { ConfirmModal, SessionFields, Switch } from './AdminVideoFields'
import UploadModal from './AdminVideoUpload'
import '../Css/AdminVideos.css'

const CATS = [{ key: 'ALL', label: 'All' }, ...SESSION_TYPES, { key: 'MCQ', label: 'MCQ solutions' }]
const RECHECK_MS = 30000
const sortParts = ps => [...(ps || [])].sort((a, b) => a.part_number - b.part_number)
const snippet = (t, n = 120) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim()
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}

function Thumb({ guid, subject }) {
  const [failed, setFailed] = useState(false)
  const src = thumbUrl(guid)
  if (!src || failed) {
    return <div className="adv-thumb adv-thumb-fb" style={{ background: subjectColor(subject) }} aria-hidden="true">{subject?.[0] || ''}</div>
  }
  return <img className="adv-thumb" src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
}

function VideoStatus({ state }) {
  if (state === 'failed') return <span className="adm-tag bad"><FiAlertCircle aria-hidden="true" /> Failed</span>
  if (state === 'processing') return <span className="adm-tag warn-tag"><FiRefreshCw aria-hidden="true" /> Processing</span>
  return <span className="adm-tag info">Ready</span>
}

// A part/solution with no duration hasn't been confirmed ready yet; Bunny decides.
function stateOf(row, bunny) {
  if (row.duration_seconds) return 'ready'
  return bunny[row.bunny_video_guid] || 'processing'
}

/* ---------------- Library rows ---------------- */

function SessionRow({ s, bunny, saving, err, onToggle, onEdit }) {
  const parts = sortParts(s.video_parts)
  const states = parts.map(p => stateOf(p, bunny))
  const failed = states.includes('failed')
  const processing = !failed && states.includes('processing')
  return (
    <tr className={err ? 'err' : ''}>
      <td className="c-thumb"><Thumb guid={parts[0]?.bunny_video_guid} subject={s.subject} /></td>
      <td className="c-title">
        <b>{s.title}</b>
        <div className="adv-badges">
          {processing && <VideoStatus state="processing" />}
          {failed && <VideoStatus state="failed" />}
          {!parts.length && <span className="adm-tag">No parts</span>}
        </div>
        {err && <div className="adm-hint adv-err">{err}</div>}
      </td>
      <td className="c-cat"><span className={`adv-cat cat-${s.category}`}>{typeLabel(s.category)}</span></td>
      <td className="c-subj">{s.subject || '—'}</td>
      <td className="c-chap">{s.chapter || <span className="adm-muted">Mixed</span>}</td>
      <td className="c-parts">{parts.length} part{parts.length === 1 ? '' : 's'}</td>
      <td className="c-access"><span className={`adv-access acc-${s.access_level}`}>{accessLabel(s.access_level)}</span></td>
      <td className="c-vis">
        <Switch checked={s.is_published} disabled={saving} onChange={v => onToggle(s.id, v)}
          label={`Published: ${s.title}`} />
        <span>{s.is_published ? 'Published' : 'Draft'}</span>
      </td>
      <td className="c-edit"><button onClick={() => onEdit(s.id)}><FiEdit2 aria-hidden="true" /> Edit</button></td>
    </tr>
  )
}

function SolutionRow({ r, bunny, onRemove }) {
  return (
    <tr>
      <td className="c-id"><span className="adm-pill">MCQ {r.mcq_id}</span></td>
      <td className="c-q" title={r.mcq?.Questions || ''}>{snippet(r.mcq?.Questions) || <span className="adm-muted">(no text)</span>}</td>
      <td className="c-subj">{r.mcq?.Subject || '—'}</td>
      <td className="c-chap">{r.mcq?.Chapter || <span className="adm-muted">—</span>}</td>
      <td className="c-status"><VideoStatus state={stateOf(r, bunny)} /></td>
      <td className="c-edit"><button onClick={() => onRemove(r)}><FiTrash2 aria-hidden="true" /> Remove</button></td>
    </tr>
  )
}

/* ---------------- Edit session ---------------- */

function PartRow({ p, first, last, busy, state, status, onTitle, onMove, onDelete }) {
  const [draft, setDraft] = useState(p.title ?? '')
  const escaping = useRef(false)
  function commit() {
    if (escaping.current) { escaping.current = false; return }
    const next = draft.trim() || null
    setDraft(next ?? '')
    if (next !== (p.title ?? null)) onTitle(p.id, next)
  }
  return (
    <tr className={status?.state === 'error' ? 'err' : ''}>
      <td className="c-num">{p.part_number}</td>
      <td className="c-title">
        <input value={draft} placeholder={`Part ${p.part_number}`} aria-label={`Title for part ${p.part_number}`}
          onChange={e => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') { escaping.current = true; setDraft(p.title ?? ''); e.currentTarget.blur() }
          }} />
        {status?.state === 'saving' && <div className="adm-hint">Saving…</div>}
        {status?.state === 'error' && <div className="adm-hint adv-err">{status.msg}</div>}
      </td>
      <td className="c-dur">{mmss(p.duration_seconds)}</td>
      <td className="c-status"><VideoStatus state={state} /></td>
      <td className="c-order">
        <button className="icon" aria-label={`Move part ${p.part_number} up`} disabled={first || busy} onClick={() => onMove(p, -1)}>
          <FiArrowUp aria-hidden="true" />
        </button>
        <button className="icon" aria-label={`Move part ${p.part_number} down`} disabled={last || busy} onClick={() => onMove(p, 1)}>
          <FiArrowDown aria-hidden="true" />
        </button>
      </td>
      <td className="c-del">
        <button className="icon danger-icon" aria-label={`Delete part ${p.part_number}`} disabled={busy} onClick={() => onDelete(p)}>
          <FiTrash2 aria-hidden="true" />
        </button>
      </td>
    </tr>
  )
}

const pickFields = s => ({
  title: s.title, category: s.category, subject: s.subject, chapter: s.chapter,
  access_level: s.access_level, is_published: s.is_published,
})

function EditSession({ id, version, bunny, onBack, onAddPart, onChanged }) {
  const [session, setSession] = useState(null)
  const [loadErr, setLoadErr] = useState('')
  const [form, setForm] = useState(null)
  const [save, setSave] = useState({ state: 'idle' })
  const [partStatus, setPartStatus] = useState({})
  const [ordering, setOrdering] = useState(false)
  const [del, setDel] = useState(null) // { part, last, state, msg }

  const reload = useCallback(async () => {
    try {
      const s = await loadSession(id)
      setSession(s)
      setForm(f => f ?? pickFields(s))
      setLoadErr('')
    } catch (e) { setLoadErr(e.message) }
  }, [id])
  useEffect(() => { reload() }, [reload, version])

  if (loadErr && !session) {
    return (
      <section className="adm-card">
        <button onClick={onBack}><FiArrowLeft aria-hidden="true" /> Back to videos</button>
        <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> Couldn't load session: {loadErr}</p>
      </section>
    )
  }
  if (!session || !form) return <p className="adm-empty">Loading…</p>

  const parts = sortParts(session.video_parts)
  const dirty = JSON.stringify(form) !== JSON.stringify(pickFields(session))
  const setPS = (pid, s) => setPartStatus(m => { const n = { ...m }; if (s) n[pid] = s; else delete n[pid]; return n })
  const patchPart = (pid, p) => setSession(s => ({ ...s, video_parts: s.video_parts.map(x => x.id === pid ? { ...x, ...p } : x) }))

  async function saveChanges() {
    const e = sessionFieldsError(form)
    if (e) { setSave({ state: 'error', msg: e }); return }
    setSave({ state: 'saving' })
    const patch = { ...form, title: form.title.trim(), chapter: form.chapter || null }
    try {
      await updateSession(id, patch)
      setSession(s => ({ ...s, ...patch }))
      setForm(patch)
      setSave({ state: 'saved' })
      onChanged()
    } catch (err) { setSave({ state: 'error', msg: err.message }) }
  }

  async function onTitle(pid, title) {
    setPS(pid, { state: 'saving' })
    try {
      await updatePart(pid, { title })
      patchPart(pid, { title })
      setPS(pid, null)
      onChanged()
    } catch (e) { setPS(pid, { state: 'error', msg: `Not saved: ${e.message}` }) }
  }

  async function onMove(p, dir) {
    const i = parts.findIndex(x => x.id === p.id)
    const q = parts[i + dir]
    if (!q) return
    setOrdering(true)
    setPS(p.id, null)
    try {
      await swapParts(p, q)
      patchPart(p.id, { part_number: q.part_number })
      patchPart(q.id, { part_number: p.part_number })
      onChanged()
    } catch (e) {
      setPS(p.id, { state: 'error', msg: `Reorder failed: ${e.message}` })
      await reload()
    } finally { setOrdering(false) }
  }

  // Deleting a part would cascade-delete students' watch progress and its timestamp
  // chapters, so check first and block if anything hangs off it.
  async function askDelete(part) {
    setDel({ part, last: parts.length === 1, state: 'checking' })
    try {
      const u = (await partUsage([part.id]))[part.id] || { progress: 0, chapters: 0 }
      if (u.progress > 0 || u.chapters > 0) {
        const why = [
          u.progress > 0 && `${u.progress} student${u.progress === 1 ? ' has' : 's have'} watch progress on it`,
          u.chapters > 0 && `it has ${u.chapters} timestamp chapter${u.chapters === 1 ? '' : 's'}`,
        ].filter(Boolean).join(' and ')
        setDel(d => ({ ...d, state: 'blocked', msg: `Can't delete this part: ${why}. Deleting it would erase that too.` }))
      } else {
        setDel(d => ({ ...d, state: 'confirm' }))
      }
    } catch (e) {
      setDel(d => ({ ...d, state: 'blocked', msg: e.message }))
    }
  }

  async function confirmDelete() {
    setDel(d => ({ ...d, state: 'deleting', msg: '' }))
    try {
      if (del.last) {
        await deleteSession(id)
        onChanged()
        onBack()
        return
      }
      await deletePart(del.part.id)
      setDel(null)
      onChanged()
      await reload()
    } catch (e) { setDel(d => ({ ...d, state: 'confirm', msg: e.message })) }
  }

  return (
    <div>
      <div className="adv-edit-top">
        <button onClick={onBack}><FiArrowLeft aria-hidden="true" /> Back to videos</button>
      </div>

      <section className="adm-card">
        <h2>Edit session</h2>
        <SessionFields f={form} set={p => { setForm(f => ({ ...f, ...p })); setSave({ state: 'idle' }) }} showCategory />
        {save.state === 'error' && <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> {save.msg}</p>}
        {save.state === 'saved' && <p className="adm-state info">Changes saved.</p>}
        <div className="adv-actions">
          <button disabled={!dirty || save.state === 'saving'} onClick={() => { setForm(pickFields(session)); setSave({ state: 'idle' }) }}>
            Cancel
          </button>
          <button className="primary" disabled={!dirty || save.state === 'saving'} onClick={saveChanges}>
            {save.state === 'saving' ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </section>

      <section className="adm-card">
        <div className="adv-section-head">
          <h2>Parts <span className="adm-pill">{parts.length}</span></h2>
          <button className="primary" onClick={() => onAddPart(session)}><FiPlus aria-hidden="true" /> Add part</button>
        </div>
        {!parts.length && <p className="adm-empty">No parts yet. Add one to upload a video.</p>}
        {parts.length > 0 && (
          <table className="adm-notes adv-parts">
            <thead>
              <tr><th>#</th><th>Title</th><th>Duration</th><th>Status</th><th>Order</th><th><span className="sr-only">Delete</span></th></tr>
            </thead>
            <tbody>
              {parts.map((p, k) => (
                <PartRow key={p.id} p={p} first={k === 0} last={k === parts.length - 1} busy={ordering}
                  state={stateOf(p, bunny)} status={partStatus[p.id]}
                  onTitle={onTitle} onMove={onMove} onDelete={askDelete} />
              ))}
            </tbody>
          </table>
        )}
      </section>

      {del && (
        <ConfirmModal
          title={del.last ? 'Delete the last part?' : `Delete part ${del.part.part_number}?`}
          busy={del.state === 'deleting' || del.state === 'checking'}
          error={del.state !== 'blocked' ? del.msg : ''}
          confirmLabel={del.last ? 'Delete part and session' : 'Delete part'}
          onConfirm={del.state === 'confirm' || del.state === 'deleting' ? confirmDelete : null}
          onClose={() => setDel(null)}>
          {del.state === 'checking' && <p>Checking whether students have watched it…</p>}
          {del.state === 'blocked' && <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> {del.msg}</p>}
          {(del.state === 'confirm' || del.state === 'deleting') && (
            <>
              <p><b>{del.part.title || `Part ${del.part.part_number}`}</b> will be removed from the site.
                The video stays in Bunny.</p>
              {del.last && <p className="adm-state bad">This is the only part, so the session "{session.title}" will be deleted too.</p>}
            </>
          )}
        </ConfirmModal>
      )}
    </div>
  )
}

/* ---------------- Page ---------------- */

export default function AdminVideos() {
  const { user } = useAuth()
  const [sessions, setSessions] = useState([])
  const [solutions, setSolutions] = useState([])
  const [boot, setBoot] = useState({ state: 'loading' })
  const [bunny, setBunny] = useState({}) // guid -> ready | processing | failed
  const [cat, setCat] = useState('ALL')
  const [subject, setSubject] = useState('')
  const [query, setQuery] = useState('')
  const [rowState, setRowState] = useState({}) // session id -> { saving, err }
  const [editId, setEditId] = useState(null)
  const [upload, setUpload] = useState(null) // { preset } when open
  const [removing, setRemoving] = useState(null) // { row, busy, msg }
  const [version, setVersion] = useState(0) // bumps on every reload so the edit screen re-reads

  const refresh = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([loadSessions(), loadSolutions()])
      setSessions(s)
      setSolutions(m)
      setVersion(v => v + 1)
      setBoot({ state: 'ready' })
    } catch (e) { setBoot({ state: 'error', msg: e.message }) }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  // Anything without a duration hasn't been confirmed ready. Ask Bunny; store the length
  // when ready. Re-check every 30s while something is still processing.
  const pending = useMemo(() => [
    ...sessions.flatMap(s => (s.video_parts || []).filter(p => !p.duration_seconds)
      .map(p => ({ guid: p.bunny_video_guid, kind: 'part', key: p.id }))),
    ...solutions.filter(r => !r.duration_seconds).map(r => ({ guid: r.bunny_video_guid, kind: 'solution', key: r.mcq_id })),
  ], [sessions, solutions])
  const pendingKey = pending.map(p => p.guid).join(',')

  useEffect(() => {
    if (!pending.length) return
    let alive = true
    let timer
    async function run() {
      const { states, lengths } = await refreshProcessing(pending)
      if (!alive) return
      setBunny(b => ({ ...b, ...states }))
      if (Object.keys(lengths).length) {
        // Patch durations in place; this changes pendingKey, which re-runs the check for the rest.
        const withLen = r => (lengths[r.bunny_video_guid] ? { ...r, duration_seconds: lengths[r.bunny_video_guid] } : r)
        setSessions(ss => ss.map(s => ({ ...s, video_parts: (s.video_parts || []).map(withLen) })))
        setSolutions(list => list.map(withLen))
        setVersion(v => v + 1)
        return
      }
      if (Object.values(states).some(v => v === 'processing')) timer = setTimeout(run, RECHECK_MS)
    }
    run()
    return () => { alive = false; clearTimeout(timer) }
  }, [pendingKey]) // eslint-disable-line react-hooks/exhaustive-deps

  async function onToggle(id, value) {
    setSessions(ss => ss.map(s => s.id === id ? { ...s, is_published: value } : s))
    setRowState(m => ({ ...m, [id]: { saving: true } }))
    try {
      await updateSession(id, { is_published: value })
      setRowState(m => { const n = { ...m }; delete n[id]; return n })
    } catch (e) {
      setSessions(ss => ss.map(s => s.id === id ? { ...s, is_published: !value } : s))
      setRowState(m => ({ ...m, [id]: { err: `Publish not saved: ${e.message}` } }))
    }
  }

  async function removeSolution() {
    setRemoving(r => ({ ...r, busy: true, msg: '' }))
    try {
      await deleteSolution(removing.row.mcq_id)
      setSolutions(list => list.filter(x => x.mcq_id !== removing.row.mcq_id))
      setRemoving(null)
    } catch (e) { setRemoving(r => ({ ...r, busy: false, msg: e.message })) }
  }

  const q = query.trim().toLowerCase()
  const shownSessions = sessions.filter(s =>
    (cat === 'ALL' || s.category === cat) &&
    (!subject || s.subject === subject) &&
    (!q || s.title.toLowerCase().includes(q)))
  const shownSolutions = solutions.filter(r =>
    (!subject || r.mcq?.Subject === subject) &&
    (!q || String(r.mcq_id).includes(q) || (r.mcq?.Questions || '').toLowerCase().includes(q)))

  const uploadModal = upload && (
    <UploadModal sessions={sessions} preset={upload.preset} userId={user?.id}
      onClose={changed => { setUpload(null); if (changed) refresh() }} />
  )

  if (boot.state === 'loading') return <p className="adm-empty">Loading…</p>
  if (boot.state === 'error') {
    return (
      <section className="adm-card">
        <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> Couldn't load videos: {boot.msg}</p>
        <button onClick={() => { setBoot({ state: 'loading' }); refresh() }}>Retry</button>
      </section>
    )
  }

  if (editId) {
    return (
      <>
        <EditSession key={editId} id={editId} version={version} bunny={bunny} onBack={() => setEditId(null)} onChanged={refresh}
          onAddPart={session => setUpload({ preset: { session } })} />
        {uploadModal}
      </>
    )
  }

  const isMcq = cat === 'MCQ'
  return (
    <div>
      <section className="adm-card">
        <div className="adv-toolbar">
          <div className="adv-upload">
            <button className="primary" onClick={() => setUpload({ preset: null })}>
              <FiUploadCloud aria-hidden="true" /> Upload video
            </button>
            <span className="adv-phone-note">Uploading works best on a laptop.</span>
          </div>
          <div className="adv-search">
            <FiSearch aria-hidden="true" />
            <input value={query} onChange={e => setQuery(e.target.value)}
              placeholder={isMcq ? 'Search by MCQ ID or question' : 'Search by title'} aria-label="Search videos" />
          </div>
        </div>

        <nav className="adv-cats" aria-label="Category">
          {CATS.map(c => (
            <button key={c.key} className={cat === c.key ? 'on' : ''} aria-pressed={cat === c.key} onClick={() => setCat(c.key)}>
              {c.label}
              <span className="adv-count">
                {c.key === 'ALL' ? sessions.length : c.key === 'MCQ' ? solutions.length
                  : sessions.filter(s => s.category === c.key).length}
              </span>
            </button>
          ))}
        </nav>

        <div className="adv-chips" role="group" aria-label="Subject">
          {ADMIN_SUBJECTS.map(s => (
            <button key={s} className={subject === s ? 'on' : ''} aria-pressed={subject === s}
              onClick={() => setSubject(cur => (cur === s ? '' : s))}>{s}</button>
          ))}
        </div>

        {!isMcq && (shownSessions.length === 0
          ? <p className="adm-empty adv-empty">{sessions.length ? 'No videos match these filters.' : 'No videos yet'}</p>
          : (
            <table className="adm-notes adv-lib">
              <thead>
                <tr>
                  <th><span className="sr-only">Thumbnail</span></th><th>Title</th><th>Category</th><th>Subject</th>
                  <th>Chapter</th><th>Parts</th><th>Access</th><th>Published</th><th><span className="sr-only">Edit</span></th>
                </tr>
              </thead>
              <tbody>
                {shownSessions.map(s => (
                  <SessionRow key={s.id} s={s} bunny={bunny} saving={rowState[s.id]?.saving} err={rowState[s.id]?.err}
                    onToggle={onToggle} onEdit={setEditId} />
                ))}
              </tbody>
            </table>
          ))}

        {isMcq && (shownSolutions.length === 0
          ? <p className="adm-empty adv-empty">{solutions.length ? 'No solutions match these filters.' : 'No MCQ solution videos yet'}</p>
          : (
            <table className="adm-notes adv-sol">
              <thead>
                <tr><th>MCQ ID</th><th>Question</th><th>Subject</th><th>Chapter</th><th>Status</th><th><span className="sr-only">Remove</span></th></tr>
              </thead>
              <tbody>
                {shownSolutions.map(r => (
                  <SolutionRow key={r.mcq_id} r={r} bunny={bunny} onRemove={row => setRemoving({ row, busy: false })} />
                ))}
              </tbody>
            </table>
          ))}
      </section>

      {removing && (
        <ConfirmModal title={`Remove solution for MCQ ${removing.row.mcq_id}?`} busy={removing.busy} error={removing.msg}
          confirmLabel="Remove" onConfirm={removeSolution} onClose={() => setRemoving(null)}>
          <p>Students will no longer see a video solution for this question. The video stays in Bunny.</p>
        </ConfirmModal>
      )}
      {uploadModal}
    </div>
  )
}
