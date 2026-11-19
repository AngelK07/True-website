import React from 'react'
import {BrowserRouter,Route,Routes,Navigate} from "react-router-dom"
import Login from './pages/Login'
import AuthProvider from '../context/authProvider'
import ProtectedRoute from '../components/ProtectedRoute'
import QuizSelection from './pages/QuizSelction'
import QuizLogic from './pages/Quiz'
import Result from './pages/result'
import Payment from './pages/payment'
import History from './pages/History'
import Home from './pages/Home'  // adjust path if needed
import Videos from './pages/VideoBrowser'  // adjust path if needed
function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
        <Route path="/" element={<Navigate to="/Home" />} />
          <Route path="/Home" element={<Home />} />
          <Route path="/Login" element={<Login />} />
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
          <Route path="/payment" element={
              <Payment/>
          }/>
          <Route path="/history" element={
            <ProtectedRoute>
              <History/>
            </ProtectedRoute>
          } />
           <Route path="/Videos" element={
            <ProtectedRoute>
              <Videos/>
            </ProtectedRoute>
          } />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
