import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowLeft } from 'react-icons/fi'
import AdminNotes from './AdminNotes'
import AdminVideos from './AdminVideos'
import AdminStudents from './AdminStudents'
import AdminPayments from './AdminPayments'
import { countPending } from '../../API/adminPayments'
import '../Css/Admin.css'

const TABS = [
  { id: 'notes', label: 'Notes' },
  { id: 'videos', label: 'Videos' },
  { id: 'students', label: 'Students' },
  { id: 'payments', label: 'Payments' },
]

export default function Admin() {
  const [tab, setTab] = useState('notes')
  // Pending plan payments, for the badge. The Payments tab keeps it current once opened.
  const [pending, setPending] = useState(0)

  useEffect(() => {
    let alive = true
    countPending()
      .then(n => { if (alive) setPending(n) })
      .catch(e => console.error('Pending payments count failed:', e))
    return () => { alive = false }
  }, [])

  return (
    <div className="adm">
      <header className="adm-top">
        <h1>Admin</h1>
        <span className="adm-head">
          <Link to="/admin/live-tests" className="adm-link">Live tests</Link>
          <Link to="/Home" className="adm-link"><FiArrowLeft aria-hidden="true" /> Back to site</Link>
        </span>
      </header>
      <nav className="adm-tabs">
        {TABS.map(t => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label}
            {t.id === 'payments' && pending > 0 && (
              <span className="adm-badge" aria-label={`${pending} pending`}>{pending > 99 ? '99+' : pending}</span>
            )}
          </button>
        ))}
      </nav>
      <main>
        {tab === 'notes' && <AdminNotes />}
        {tab === 'videos' && <AdminVideos />}
        {tab === 'students' && <AdminStudents />}
        {tab === 'payments' && <AdminPayments onPendingCount={setPending} />}
      </main>
    </div>
  )
}
