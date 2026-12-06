// Student → Messages: personal feedback from the mentor (feedback_messages).
// Not paywalled. On load it marks the messages it just showed as read, then refreshes the unread count on the sidebar.
import { useCallback, useEffect, useState } from 'react'
import { FiAlertCircle, FiMessageSquare } from 'react-icons/fi'
import AppSidebar from '../../components/AppSidebar'
import { useAuth } from '../../context/authProvider'
import { useUnreadMessages } from '../../context/unreadMessages'
import { supabaseClient } from '../../API/supabase'
import '../Css/Messages.css'

const fmtWhen = v => new Date(v).toLocaleString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
})

export default function Messages() {
  const { user } = useAuth()
  const { refresh: refreshBadge } = useUnreadMessages()
  const uid = user?.id
  const [state, setState] = useState({ status: 'loading' }) // { status, rows, msg }
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt(n => n + 1)
  }, [])

  useEffect(() => {
    if (!uid) return
    let alive = true
    ;(async () => {
      // Filter by student_id explicitly: an admin opening this page must still see only their own.
      const { data, error } = await supabaseClient.from('feedback_messages')
        .select('id,body,created_at,read_at')
        .eq('student_id', uid)
        .order('created_at', { ascending: false })
      if (!alive) return
      if (error) { setState({ status: 'error', msg: error.message }); return }
      // Rows keep their fetched read_at, so unread ones stay highlighted for this visit.
      setState({ status: 'ready', rows: data || [] })

      // Mark only the messages shown here, so one that arrives meanwhile isn't marked unseen-but-read.
      const unreadIds = (data || []).filter(m => !m.read_at).map(m => m.id)
      if (!unreadIds.length) return
      const { error: upErr } = await supabaseClient.from('feedback_messages')
        .update({ read_at: new Date().toISOString() })
        .eq('student_id', uid).is('read_at', null).in('id', unreadIds)
      if (upErr) console.error('mark read failed:', upErr.message)
      refreshBadge()
    })()
    return () => { alive = false }
  }, [uid, attempt, refreshBadge])

  return (
    <div className="msg-shell">
      <AppSidebar active="messages" bottomNav />

      <main className="msg-main">
        <header className="msg-head">
          <h1>Messages from your mentor</h1>
          <p>Personal feedback on your preparation</p>
        </header>

        {state.status === 'loading' && <p className="msg-note" role="status">Loading messages…</p>}

        {state.status === 'error' && (
          <div className="msg-error" role="alert">
            <p><FiAlertCircle aria-hidden="true" /> Couldn't load your messages: {state.msg}</p>
            <button type="button" onClick={retry}>Try again</button>
          </div>
        )}

        {state.status === 'ready' && !state.rows.length && (
          <div className="msg-empty">
            <FiMessageSquare aria-hidden="true" />
            <p>No messages yet. Your mentor will send personal feedback here.</p>
          </div>
        )}

        {state.status === 'ready' && state.rows.length > 0 && (
          <ul className="msg-list">
            {state.rows.map(m => (
              <li key={m.id} className={m.read_at ? '' : 'new'}>
                <div className="msg-meta">
                  <time dateTime={m.created_at}>{fmtWhen(m.created_at)}</time>
                  {!m.read_at && <span className="msg-new">New</span>}
                </div>
                <p className="msg-body">{m.body}</p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
