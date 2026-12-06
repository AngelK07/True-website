// Admin → Videos upload modal. One file at a time.
// Order: create the Bunny video (Edge Function) -> TUS upload straight to Bunny ->
// insert the DB row -> poll Bunny every 10s until ready -> store duration.
// The DB row is written only after the upload finishes, so a cancelled upload leaves nothing.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Upload } from 'tus-js-client'
import {
  FiAlertCircle, FiBookOpen, FiCheckCircle, FiFileText, FiHelpCircle, FiLayers, FiRefreshCw, FiSearch,
  FiUploadCloud, FiVideo,
} from 'react-icons/fi'
import {
  typeLabel, GUID_RE, bunnyCreate, bunnyStatus, createSession, deleteSession, insertPart,
  lookupMcq, saveSolution, updatePart, updateSolution, fmtBytes, sessionFieldsError, EMPTY_SESSION,
} from '../../API/adminVideos'
import { Modal, SessionFields } from './AdminVideoFields'

const TUS_ENDPOINT = 'https://video.bunnycdn.com/tusupload'
const POLL_MS = 10000

const TYPE_CARDS = [
  { key: 'ONESHOT', label: 'Chapter-wise', hint: 'One-shot of a chapter', icon: FiBookOpen },
  { key: 'PYQ', label: 'PYQ', hint: 'Past-year questions', icon: FiFileText },
  { key: 'QAD', label: 'QAD', hint: 'Question a day', icon: FiLayers },
  { key: 'MCQ', label: 'MCQ solution', hint: 'Video for one question', icon: FiHelpCircle },
]

function SessionPicker({ sessions, value, onChange }) {
  const [q, setQ] = useState('')
  const picked = sessions.find(s => s.id === value)
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    return sessions.filter(s => !t || s.title.toLowerCase().includes(t)).slice(0, 8)
  }, [sessions, q])

  if (picked) {
    return (
      <div className="adv-picked">
        <div>
          <b>{picked.title}</b>
          <div className="adm-hint">
            {[picked.subject, picked.chapter || 'Mixed', `${picked.video_parts?.length || 0} parts`].join(' · ')}
          </div>
        </div>
        <button className="adm-link-btn" onClick={() => onChange(null)}>Change</button>
      </div>
    )
  }
  return (
    <div className="adv-picker">
      <div className="adv-search">
        <FiSearch aria-hidden="true" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search sessions by title"
          aria-label="Search sessions" />
      </div>
      <ul className="adv-picker-list" role="listbox" aria-label="Sessions">
        {matches.map(s => (
          <li key={s.id}>
            <button role="option" aria-selected="false" onClick={() => onChange(s.id)}>
              <span>{s.title}</span>
              <span className="adm-hint">{[s.subject, s.chapter || 'Mixed'].join(' · ')}</span>
            </button>
          </li>
        ))}
        {!matches.length && <li className="adm-empty">No {sessions.length ? 'matching ' : ''}sessions of this type.</li>}
      </ul>
    </div>
  )
}

function McqConfirm({ mcq, setMcq }) {
  const [input, setInput] = useState(mcq.input)
  const look = mcq.lookup

  async function find() {
    const id = Number(input.trim())
    if (!Number.isInteger(id) || id <= 0) {
      setMcq({ input, lookup: { state: 'error', msg: 'Enter a numeric MCQ ID.' }, replace: false })
      return
    }
    setMcq({ input, lookup: { state: 'loading' }, replace: false })
    try {
      const r = await lookupMcq(id)
      if (!r.mcq) setMcq({ input, lookup: { state: 'error', msg: `No MCQ with ID ${id}.` }, replace: false })
      else setMcq({ input, lookup: { state: 'ok', ...r }, replace: false })
    } catch (e) {
      setMcq({ input, lookup: { state: 'error', msg: e.message }, replace: false })
    }
  }

  return (
    <div className="adv-form">
      <label className="adv-field full" htmlFor="adv-mcq">
        <span>MCQ ID *</span>
        <div className="adv-inline">
          <input id="adv-mcq" inputMode="numeric" value={input} placeholder="e.g. 4821"
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') find() }} />
          <button onClick={find} disabled={!input.trim() || look?.state === 'loading'}>
            {look?.state === 'loading' ? 'Looking…' : 'Find'}
          </button>
        </div>
      </label>
      {look?.state === 'error' && <p className="adm-state bad full"><FiAlertCircle aria-hidden="true" /> {look.msg}</p>}
      {look?.state === 'ok' && (
        <div className="adv-mcq-card full">
          <div className="adv-mcq-meta">
            <span className="adm-pill">MCQ {look.mcq.mcq_id}</span>
            <span>{look.mcq.Subject || '—'}</span>
            <span className="adm-muted">{look.mcq.Chapter || 'No chapter'}</span>
          </div>
          <p className="adv-mcq-q">{look.mcq.Questions || '(no question text)'}</p>
          {look.hasSolution && (
            <div className="adm-state bad">
              <FiAlertCircle aria-hidden="true" /> This question already has a video solution.
              {!mcq.replace
                ? <button className="adm-link-btn" onClick={() => setMcq({ ...mcq, replace: true })}>Replace it</button>
                : <b>The new video will replace it.</b>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Progress({ pct }) {
  return (
    <div className="adv-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}

/**
 * props:
 *   sessions: all sessions (for "Add to existing")
 *   preset:   { session } to add a part to that session (from Edit), or null
 *   userId:   for mcq_video_solutions.added_by
 *   onClose(changed: boolean)
 */
export default function UploadModal({ sessions, preset, userId, onClose }) {
  const [step, setStep] = useState(preset ? 'details' : 'type')
  const [kind, setKind] = useState(preset?.session.category ?? null)
  const [sessMode, setSessMode] = useState(preset ? 'existing' : 'new')
  const [form, setForm] = useState(EMPTY_SESSION)
  const [existingId, setExistingId] = useState(preset?.session.id ?? null)
  const [partTitle, setPartTitle] = useState('')
  const [mcq, setMcq] = useState({ input: '', lookup: null, replace: false })
  const [detailErr, setDetailErr] = useState('')

  const [file, setFile] = useState(null)
  const [drag, setDrag] = useState(false)
  const [guidMode, setGuidMode] = useState(false)
  const [guid, setGuid] = useState('')
  const [guidCheck, setGuidCheck] = useState(null) // { state: 'checking'|'ok'|'error', msg, status }

  // progress screen
  const [phase, setPhase] = useState(null) // uploading | saving | processing | ready | failed
  const [prog, setProg] = useState({ pct: 0, sent: 0, total: 0, speed: 0 })
  const [fail, setFail] = useState(null) // { stage: 'create'|'upload'|'save'|'bunny', msg }
  const [encode, setEncode] = useState(null)

  const tusRef = useRef(null)
  const signedRef = useRef(null) // { guid, libraryId, expire, signature }
  const newSessionRef = useRef(null) // id of a session this modal created
  const savedRef = useRef(null) // { kind: 'part'|'solution', key }
  const speedRef = useRef({ t: 0, bytes: 0 })

  const isMcq = kind === 'MCQ'
  const existing = sessions.find(s => s.id === existingId) ?? (preset?.session.id === existingId ? preset.session : null)
  const sameType = useMemo(() => sessions.filter(s => s.category === kind), [sessions, kind])
  const busy = phase === 'uploading' || phase === 'saving'

  // Warn before leaving while bytes are going up or the row is being written.
  useEffect(() => {
    if (!busy) return
    const h = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [busy])

  useEffect(() => () => { tusRef.current?.abort() }, [])

  /* ---------- step 2 ---------- */

  function detailsError() {
    if (isMcq) {
      const l = mcq.lookup
      if (l?.state !== 'ok') return 'Find the MCQ first.'
      if (l.hasSolution && !mcq.replace) return 'This question already has a solution. Choose "Replace it" to continue.'
      return ''
    }
    if (sessMode === 'new') {
      const e = sessionFieldsError({ ...form, category: kind })
      if (e) return e
    } else if (!existingId) return 'Pick a session.'
    if (!partTitle.trim()) return 'Add a part title.'
    return ''
  }

  function nextFromDetails() {
    const e = detailsError()
    setDetailErr(e)
    if (!e) setStep('file')
  }

  const bunnyTitle = () => {
    if (isMcq) return `MCQ ${mcq.lookup.mcq.mcq_id} solution`
    const st = sessMode === 'new' ? form.title.trim() : existing?.title
    return `${st} – ${partTitle.trim()}`
  }

  /* ---------- save row, then poll ---------- */

  const save = useCallback(async (videoGuid, readyStatus) => {
    setPhase('saving')
    setFail(null)
    try {
      if (!savedRef.current) {
        if (isMcq) {
          await saveSolution({ mcqId: mcq.lookup.mcq.mcq_id, guid: videoGuid, replace: mcq.replace, userId })
          savedRef.current = { kind: 'solution', key: mcq.lookup.mcq.mcq_id }
        } else {
          let sid = sessMode === 'existing' ? existingId : newSessionRef.current
          if (!sid) {
            sid = await createSession({
              title: form.title.trim(), category: kind, subject: form.subject, chapter: form.chapter || null,
              access_level: form.access_level, is_published: form.is_published,
            })
            newSessionRef.current = sid
          }
          const part = await insertPart({ sessionId: sid, title: partTitle.trim(), guid: videoGuid })
          savedRef.current = { kind: 'part', key: part.id }
        }
      }
      if (readyStatus?.ready) {
        await storeDuration(readyStatus.length)
        setPhase('ready')
      } else {
        setPhase('processing')
      }
    } catch (e) {
      setFail({ stage: 'save', msg: `Video uploaded, but saving it failed: ${e.message}`, guid: videoGuid })
      setPhase('failed')
    }
  }, [isMcq, mcq, userId, sessMode, existingId, form, kind, partTitle])

  async function storeDuration(length) {
    const s = savedRef.current
    if (!s || !(length > 0)) return
    if (s.kind === 'part') await updatePart(s.key, { duration_seconds: length })
    else await updateSolution(s.key, { duration_seconds: length })
  }

  // Poll Bunny every 10s while processing.
  const activeGuid = guidMode ? guid.trim() : signedRef.current?.guid
  useEffect(() => {
    if (phase !== 'processing' || !activeGuid) return
    let alive = true
    let timer
    async function tick() {
      try {
        const s = await bunnyStatus(activeGuid)
        if (!alive) return
        setEncode(s.encodeProgress)
        if (s.ready) {
          await storeDuration(s.length).catch(() => {}) // the library fills it in later if this fails
          if (alive) setPhase('ready')
          return
        }
        if (s.failed) {
          setFail({ stage: 'bunny', msg: "Bunny couldn't process this video. Delete it and upload the file again." })
          setPhase('failed')
          return
        }
      } catch { /* network blip: keep polling */ }
      if (alive) timer = setTimeout(tick, POLL_MS)
    }
    tick()
    return () => { alive = false; clearTimeout(timer) }
  }, [phase, activeGuid])

  /* ---------- upload ---------- */

  async function startUpload() {
    setStep('progress')
    setFail(null)

    if (guidMode) {
      return save(guid.trim(), guidCheck?.status)
    }

    setPhase('uploading')
    // Re-use the current Bunny video + TUS upload (it resumes) while its signature is still valid.
    const now = Math.floor(Date.now() / 1000)
    if (tusRef.current && signedRef.current && signedRef.current.expire - now > 300) {
      speedRef.current = { t: Date.now(), bytes: prog.sent }
      tusRef.current.start()
      return
    }

    let signed
    try {
      signed = await bunnyCreate(bunnyTitle())
      signedRef.current = signed
    } catch (e) {
      setFail({ stage: 'create', msg: `Couldn't start the upload: ${e.message}` })
      setPhase('failed')
      return
    }

    speedRef.current = { t: Date.now(), bytes: 0 }
    setProg({ pct: 0, sent: 0, total: file.size, speed: 0 })
    const upload = new Upload(file, {
      endpoint: TUS_ENDPOINT,
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      chunkSize: 50 * 1024 * 1024,
      removeFingerprintOnSuccess: true,
      headers: {
        AuthorizationSignature: signed.signature,
        AuthorizationExpire: String(signed.expire),
        VideoId: signed.guid,
        LibraryId: String(signed.libraryId),
      },
      metadata: { filetype: file.type || 'video/mp4', title: bunnyTitle() },
      onProgress(sent, total) {
        const now = Date.now()
        const prev = speedRef.current
        const dt = (now - prev.t) / 1000
        setProg(p => {
          let speed = p.speed
          if (dt >= 1) {
            const inst = (sent - prev.bytes) / dt
            speed = p.speed ? p.speed * 0.6 + inst * 0.4 : inst
            speedRef.current = { t: now, bytes: sent }
          }
          return { pct: Math.floor((sent / total) * 100), sent, total, speed }
        })
      },
      onError(err) {
        setFail({ stage: 'upload', msg: `Upload failed: ${err?.message || err}` })
        setPhase('failed')
      },
      onSuccess() {
        setProg(p => ({ ...p, pct: 100, sent: p.total }))
        save(signed.guid)
      },
    })
    tusRef.current = upload
    upload.start()
  }

  function retry() {
    if (!fail) return
    if (fail.stage === 'save') return save(fail.guid, guidMode ? guidCheck?.status : null)
    if (fail.stage === 'bunny') { setFail(null); setPhase('processing'); return }
    startUpload()
  }

  async function checkGuid() {
    const g = guid.trim()
    if (!GUID_RE.test(g)) {
      setGuidCheck({ state: 'error', msg: "That doesn't look like a Bunny video GUID." })
      return
    }
    setGuidCheck({ state: 'checking' })
    try {
      const s = await bunnyStatus(g)
      if (s.failed) setGuidCheck({ state: 'error', msg: 'Bunny says this video failed to process. Upload it again.' })
      else setGuidCheck({ state: 'ok', status: s })
    } catch (e) {
      setGuidCheck({ state: 'error', msg: e.message })
    }
  }

  /* ---------- close ---------- */

  async function close() {
    if (phase === 'uploading') {
      if (!window.confirm('Cancel this upload? Nothing will be saved.')) return
      tusRef.current?.abort()
    }
    if (phase === 'saving') return
    // A session we created whose part never saved would be an empty session: remove it.
    if (newSessionRef.current && !savedRef.current) {
      await deleteSession(newSessionRef.current).catch(() => {})
    }
    onClose(!!savedRef.current)
  }

  function pickFile(f) {
    if (!f) return
    if (f.type && !f.type.startsWith('video/')) {
      setDetailErr('That file is not a video.')
      return
    }
    setDetailErr('')
    setFile(f)
  }

  /* ---------- render ---------- */

  const title = preset ? `Add part to "${preset.session.title}"` : 'Upload video'

  return (
    <Modal title={title} onClose={close} wide closeDisabled={phase === 'saving'}>
      {step !== 'progress' && !preset && (
        <ol className="adv-steps" aria-label="Steps">
          {['Type', 'Details', 'File'].map((s, i) => (
            <li key={s} className={['type', 'details', 'file'].indexOf(step) >= i ? 'on' : ''}>{i + 1}. {s}</li>
          ))}
        </ol>
      )}

      {step === 'type' && (
        <div className="adv-types">
          {TYPE_CARDS.map(t => (
            <button key={t.key} className={`adv-type${kind === t.key ? ' on' : ''}`}
              onClick={() => { setKind(t.key); setExistingId(null); setStep('details'); setDetailErr('') }}>
              <t.icon aria-hidden="true" />
              <b>{t.label}</b>
              <span>{t.hint}</span>
            </button>
          ))}
        </div>
      )}

      {step === 'details' && (
        <div className="adv-step">
          {!preset && <p className="adm-muted">Type: <b>{isMcq ? 'MCQ solution' : typeLabel(kind)}</b></p>}

          {isMcq && <McqConfirm mcq={mcq} setMcq={setMcq} />}

          {!isMcq && !preset && (
            <div className="adv-seg" role="radiogroup" aria-label="Session">
              <button role="radio" aria-checked={sessMode === 'new'} className={sessMode === 'new' ? 'on' : ''}
                onClick={() => setSessMode('new')}>New session</button>
              <button role="radio" aria-checked={sessMode === 'existing'} className={sessMode === 'existing' ? 'on' : ''}
                onClick={() => setSessMode('existing')}>Add to existing session</button>
            </div>
          )}

          {!isMcq && sessMode === 'new' && (
            <SessionFields f={{ ...form, category: kind }} set={p => setForm(f => ({ ...f, ...p }))} />
          )}
          {!isMcq && sessMode === 'existing' && !preset && (
            <SessionPicker sessions={sameType} value={existingId} onChange={setExistingId} />
          )}
          {!isMcq && (
            <label className="adv-field" htmlFor="adv-part">
              <span>Part title *</span>
              <input id="adv-part" value={partTitle} onChange={e => setPartTitle(e.target.value)}
                placeholder="e.g. Part 1: Torque and angular momentum" />
              <span className="adm-hint">
                {sessMode === 'new'
                  ? 'This will be part 1.'
                  : `This will be part ${(existing?.video_parts?.reduce((m, p) => Math.max(m, p.part_number), 0) ?? 0) + 1}.`}
              </span>
            </label>
          )}

          {detailErr && <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> {detailErr}</p>}
          <div className="adv-actions">
            {!preset && <button onClick={() => setStep('type')}>Back</button>}
            <button className="primary" onClick={nextFromDetails}>Next</button>
          </div>
        </div>
      )}

      {step === 'file' && (
        <div className="adv-step">
          {!guidMode && (
            <label className={`adv-drop${drag ? ' over' : ''}`}
              onDragOver={e => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); pickFile(e.dataTransfer.files?.[0]) }}>
              <input type="file" accept="video/*" className="sr-only" onChange={e => pickFile(e.target.files?.[0])} />
              <FiUploadCloud aria-hidden="true" className="adv-drop-icon" />
              {file
                ? <><b>{file.name}</b><span className="adm-muted">{fmtBytes(file.size)} · click to choose a different file</span></>
                : <><b>Drop a video file here</b><span className="adm-muted">or click to choose one (one file only)</span></>}
            </label>
          )}

          {guidMode && (
            <div className="adv-form">
              <label className="adv-field full" htmlFor="adv-guid">
                <span>Bunny video GUID</span>
                <div className="adv-inline">
                  <input id="adv-guid" value={guid} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    onChange={e => { setGuid(e.target.value); setGuidCheck(null) }}
                    onKeyDown={e => { if (e.key === 'Enter') checkGuid() }} />
                  <button onClick={checkGuid} disabled={!guid.trim() || guidCheck?.state === 'checking'}>
                    {guidCheck?.state === 'checking' ? 'Checking…' : 'Check'}
                  </button>
                </div>
              </label>
              {guidCheck?.state === 'error' && <p className="adm-state bad full"><FiAlertCircle aria-hidden="true" /> {guidCheck.msg}</p>}
              {guidCheck?.state === 'ok' && (
                <p className="adm-state info full">
                  <FiCheckCircle aria-hidden="true" /> Found in Bunny · {guidCheck.status.ready ? 'Ready' : 'Still processing'}
                </p>
              )}
            </div>
          )}

          <button className="adm-link-btn adv-guid-link" onClick={() => { setGuidMode(g => !g); setDetailErr('') }}>
            {guidMode ? 'Upload a file instead' : 'Already in Bunny? Paste video GUID instead'}
          </button>

          {detailErr && <p className="adm-state bad"><FiAlertCircle aria-hidden="true" /> {detailErr}</p>}
          <div className="adv-actions">
            <button onClick={() => setStep('details')}>Back</button>
            <button className="primary" onClick={startUpload}
              disabled={guidMode ? guidCheck?.state !== 'ok' : !file}>
              {guidMode ? 'Save video' : 'Upload'}
            </button>
          </div>
        </div>
      )}

      {step === 'progress' && (
        <div className="adv-step adv-status" aria-live="polite">
          {phase === 'uploading' && (
            <>
              <div className="adv-file"><FiVideo aria-hidden="true" /><div><b>{file?.name}</b>
                <div className="adm-hint">{fmtBytes(prog.sent)} of {fmtBytes(file?.size)}</div></div></div>
              <Progress pct={prog.pct} />
              <div className="adv-prog-meta">
                <b>{prog.pct}%</b>
                <span>{prog.speed ? `${fmtBytes(prog.speed)}/s` : 'Starting…'}</span>
              </div>
              <p className="adm-state info"><FiAlertCircle aria-hidden="true" /> Keep this tab open until the upload finishes.</p>
              <div className="adv-actions"><button onClick={close}>Cancel upload</button></div>
            </>
          )}
          {phase === 'saving' && (
            <p className="adm-state info"><FiRefreshCw className="spin" aria-hidden="true" /> Saving…</p>
          )}
          {phase === 'processing' && (
            <>
              <div className="adv-big"><FiRefreshCw className="spin" aria-hidden="true" /></div>
              <h3>Processing on Bunny…</h3>
              <p className="adm-muted">
                This usually takes a few minutes{encode ? ` (${encode}% encoded)` : ''}. The video is saved; you can close this
                window and it will show as Processing in the list until it's ready.
              </p>
              <div className="adv-actions"><button onClick={close}>Close</button></div>
            </>
          )}
          {phase === 'ready' && (
            <>
              <div className="adv-big ok"><FiCheckCircle aria-hidden="true" /></div>
              <h3>Ready</h3>
              <p className="adm-muted">{isMcq ? 'The solution video is live for this question.' : 'The part is saved and ready to watch.'}</p>
              <div className="adv-actions"><button className="primary" onClick={close}>Done</button></div>
            </>
          )}
          {phase === 'failed' && (
            <>
              <div className="adv-big bad"><FiAlertCircle aria-hidden="true" /></div>
              <h3>Something went wrong</h3>
              <p className="adm-state bad">{fail?.msg}</p>
              <div className="adv-actions">
                <button onClick={close}>Close</button>
                <button className="primary" onClick={retry}><FiRefreshCw aria-hidden="true" /> Retry</button>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

