import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/authProvider'
import supabase from '../API/supabase'

export default function AdminRoute({ children }) {
  const { user, authReady, profileReady, needsProfile } = useAuth()
  const [result, setResult] = useState({ uid: null, isAdmin: false })
  const uid = user?.id

  useEffect(() => {
    if (!authReady || !uid) return
    let cancelled = false
    supabase.rpc('is_admin').then(({ data, error }) => {
      if (error) console.error('is_admin failed:', error)
      if (!cancelled) setResult({ uid, isAdmin: !error && data === true })
    })
    return () => { cancelled = true }
  }, [authReady, uid])

  if (!authReady) return <p style={{ padding: 24 }}>Checking access…</p>
  if (!user) return <Navigate to="/Login" replace />
  if (!profileReady) return <p style={{ padding: 24 }}>Checking access…</p>
  if (needsProfile) return <Navigate to="/complete-profile" replace />
  if (result.uid !== uid) return <p style={{ padding: 24 }}>Checking access…</p>
  if (!result.isAdmin) return <Navigate to="/Home" replace />
  return children
}