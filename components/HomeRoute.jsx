import { Navigate } from "react-router-dom"
import { useAuth } from "../context/authProvider"

// Public landing page for visitors; logged-in students go straight to their dashboard.
// Renders nothing until the session is known, so a logged-in user never sees Home flash first.
export default function HomeRoute({ children }) {
  const { user, authReady } = useAuth()
  if (!authReady) return null
  if (user) return <Navigate to="/dashboard" replace />
  return children
}
