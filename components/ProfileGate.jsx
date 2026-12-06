import { Navigate, useLocation } from "react-router-dom"
import { useAuth } from "../context/authProvider"

// Public pages (/Home, /videos, /payment) aren't wrapped in ProtectedRoute, so this sends a
// logged-in user who still has no full_name to /complete-profile from anywhere.
const ALLOWED = ["/complete-profile", "/login"]

export default function ProfileGate() {
  const { user, needsProfile } = useAuth()
  const { pathname } = useLocation()
  if (user && needsProfile && !ALLOWED.includes(pathname.toLowerCase())) {
    return <Navigate to="/complete-profile" replace />
  }
  return null
}
