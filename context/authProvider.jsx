// Get the things i need for login page
import React,{useState,useEffect,useContext,createContext} from "react"
import { supabaseClient } from "../API/supabase"

// Create the authentication context
const AuthContext = createContext()

//make a default function i.e initial state
export default function AuthProvider({children}){
    const[loading,setloading] = useState(false)
    const[user,setUser] = useState(null)
     // check initial contidion if a user is logged is not?  
     const [verifyiing,setverifying] = useState(false)
     const[authError,setautherror] = useState(null)
     const[authSuccess,setauthsuccess] = useState(false)
     const [authReady, setAuthReady] = useState(false)
        useEffect(()=>{
    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((event, session) => {
        if (session) {
            setUser(session.user)
            setverifying(false)
            setauthsuccess(true)
        } else {
            setUser(null)
        }
        setAuthReady(true)
    })

    return () => subscription.unsubscribe()
}, [])

// profiles.full_name for the logged-in user. Null name -> must finish /complete-profile.
// Keyed by user id so token refreshes don't refetch.
const [profile, setProfile] = useState({ uid: null, fullName: null, error: null })
const uid = user?.id
useEffect(() => {
    if (!uid) return
    let cancelled = false
    supabaseClient.from('profiles').select('full_name').eq('id', uid).maybeSingle()
        .then(({ data, error }) => {
            if (error) console.error('profile load failed:', error.message)
            if (!cancelled) setProfile({ uid, fullName: data?.full_name ?? null, error: error?.message ?? null })
        })
    return () => { cancelled = true }
}, [uid])
const profileReady = !!uid && profile.uid === uid
// On a load error, don't trap the user on the form; the DB still enforces set-once.
const needsProfile = profileReady && !profile.error && !profile.fullName?.trim()
const markProfileComplete = (fullName) => setProfile({ uid, fullName, error: null })
const sendCode = async (email) => {
  setloading(true)
  setautherror(null)
  const { error } = await supabaseClient.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  })
  setloading(false)
  if (error) setautherror(error.message)
  return !error
}

const verifyCode = async (email, token) => {
  setloading(true)
  setautherror(null)
  const { error } = await supabaseClient.auth.verifyOtp({
    email,
    token,
    type: "email",
  })
  setloading(false)
  if (error) setautherror(error.message)
  return !error
}
const handleLogout = async () => {
    await supabaseClient.auth.signOut()
    setUser(null)
    setauthsuccess(false)
    setverifying(false)
}
return(
    <AuthContext.Provider value={{user,loading,authReady,sendCode,verifyCode,handleLogout,verifyiing,authError,authSuccess,profileReady,needsProfile,markProfileComplete}}>
{children}</AuthContext.Provider>
)
}
export const useAuth = () => {
  const context = useContext(AuthContext);
  
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  
  return context;
};