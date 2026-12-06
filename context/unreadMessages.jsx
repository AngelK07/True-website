// Unread feedback-message count for the logged-in student (drives the bell badge).
// Refetched after auth is ready, on every route change and on window focus. No realtime.
// The Messages page calls refresh() after it marks messages read.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabaseClient } from '../API/supabase'
import { useAuth } from './authProvider'

const fetchUnread = uid => supabaseClient.from('feedback_messages')
  .select('id', { count: 'exact', head: true })
  .eq('student_id', uid).is('read_at', null)

const UnreadContext = createContext({ count: 0, refresh: () => {} })

export function UnreadMessagesProvider({ children }) {
  const { user, authReady } = useAuth()
  const uid = authReady ? user?.id : null
  const { pathname } = useLocation()
  const [state, setState] = useState({ uid: null, count: 0 })
  const seq = useRef(0) // only the newest request may set the count

  const refresh = useCallback(() => {
    const mine = ++seq.current
    if (!uid) return
    fetchUnread(uid).then(({ count, error }) => {
      if (mine !== seq.current) return
      if (error) { console.error('unread count failed:', error.message); return }
      setState({ uid, count: count ?? 0 })
    })
  }, [uid])

  useEffect(() => { refresh() }, [refresh, pathname])

  useEffect(() => {
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  // A count from a previous account never shows after logout / switching users.
  const count = uid && state.uid === uid ? state.count : 0
  return <UnreadContext.Provider value={{ count, refresh }}>{children}</UnreadContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useUnreadMessages = () => useContext(UnreadContext)
