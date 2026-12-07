import React from 'react'
import {BrowserRouter,Route,Routes,Navigate} from "react-router-dom"
import Login from './pages/Login'
import AuthProvider from '../context/authProvider'
import ProtectedRoute from '../components/ProtectedRoute'
import HomeRoute from '../components/HomeRoute'
import QuizSelection from './pages/QuizSelction'
import QuizLogic from './pages/Quiz'
import Result from './pages/result'
import Payment from './pages/payment'
import History from './pages/History'
import Home from './pages/Home'  // adjust path if needed
import Videos from './pages/VideoBrowser'
import VideoLesson from './pages/Videolesson'
import AdminRoute from '../components/AdminRoute'
import Admin from './pages/Admin'
import LiveTest from './pages/LiveTest'
import LiveResults from './pages/LiveResults'
import AdminLiveTests from './pages/AdminLiveTests'
import NotesBrowser from './pages/NotesBrowser'
import NoteViewer from './pages/NoteViewer'
import CompleteProfile from './pages/CompleteProfile'
import ProfileGate from '../components/ProfileGate'
import Routines from './pages/Routines'
import Messages from './pages/Messages'
import Dashboard from './pages/Dashboard'
import { UnreadMessagesProvider } from '../context/unreadMessages'
function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <UnreadMessagesProvider>
        <ProfileGate />
        <Routes>  
        <Route path="/" element={<Navigate to="/Home" />} />
          <Route path="/Home" element={<HomeRoute><Home /></HomeRoute>} />
          <Route path="/Login" element={<Login />} />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/complete-profile" element={<CompleteProfile />} />
          <Route path="/QuizSelection" element={
            <ProtectedRoute>
              <QuizSelection />
            </ProtectedRoute>
          } />
          <Route path="/Quiz" element={
            <ProtectedRoute>
              <QuizLogic/>
              </ProtectedRoute>
          }/>
          <Route path="/result" element={
            <ProtectedRoute>
              <Result/>
              </ProtectedRoute>
          }/>
          <Route path="/result/:attemptId" element={
            <ProtectedRoute>
              <Result/>
              </ProtectedRoute>
          }/>
          <Route path="/payment" element={
              <Payment/>
          }/>
          <Route path="/history" element={
            <ProtectedRoute>
              <History/>
            </ProtectedRoute>
          } />
          {/* Public: RLS limits logged-out viewers to access_level = 'public' sessions. */}
          <Route path="/videos" element={<Videos/>} />
          <Route path="/videos/:id" element={<VideoLesson/>} />
          <Route path="/notes" element={<ProtectedRoute><NotesBrowser /></ProtectedRoute>} />
          <Route path="/routines" element={<ProtectedRoute><Routines /></ProtectedRoute>} />
          <Route path="/messages" element={<ProtectedRoute><Messages /></ProtectedRoute>} />
          <Route path="/notes/:fileId"element={<ProtectedRoute><NoteViewer /></ProtectedRoute>} />
          <Route path="/live-test/:id" element={<ProtectedRoute><LiveTest /></ProtectedRoute>} />
          <Route path="/live-test/:id/results" element={<ProtectedRoute><LiveResults /></ProtectedRoute>} />
          <Route path="/admin" element={<AdminRoute><Admin/></AdminRoute>} /> 
          <Route path="/admin/live-tests" element={<AdminRoute><AdminLiveTests /></AdminRoute>} />
        </Routes>
        </UnreadMessagesProvider>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
