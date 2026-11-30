import React from "react"
import { Navigate } from "react-router-dom"
import { useAuth } from "../context/authProvider"
export default function ProtectedRoute({children}){
    const { user, authReady } = useAuth()

if (!authReady) return <p style={{ padding: 24 }}>Loading…</p>
if (!user) return <Navigate to="/Login" replace />
return children
}