import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowLeft } from 'react-icons/fi'
import AdminNotes from './AdminNotes'
import AdminVideos from './AdminVideos'
import '../Css/Admin.css'

const TABS = [
  { id: 'notes', label: 'Notes' },
  { id: 'videos', label: 'Videos' },
]

export default function Admin() {
  const [tab, setTab] = useState('notes')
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
          </button>
        ))}
      </nav>
      <main>
        {tab === 'notes' && <AdminNotes />}
        {tab === 'videos' && <AdminVideos />}
      </main>
    </div>
  )
}