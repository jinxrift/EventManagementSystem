import { Routes, Route, Link, Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import Events from './pages/Events.jsx';
import EventForm from './pages/EventForm.jsx';
import Auth from './pages/Auth.jsx';

export default function App() {
  const { user, logout } = useAuth();
  const isOrganizer = user?.role === 'organizer';

  return (
    <>
      <nav className="nav">
        <Link to="/" className="brand">🎟️ Event Manager</Link>
        <div className="nav-links">
          {isOrganizer && <Link to="/create">+ New Event</Link>}
          {user ? (
            <>
              <span className="muted">{user.name} ({user.role})</span>
              <button className="btn small" onClick={logout}>Logout</button>
            </>
          ) : (
            <>
              <Link to="/login">Login</Link>
              <Link to="/register">Register</Link>
            </>
          )}
        </div>
      </nav>

      <main className="container">
        <Routes>
          <Route path="/" element={<Events />} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/register" element={<Auth mode="register" />} />
          <Route path="/create" element={isOrganizer ? <EventForm /> : <Navigate to="/login" />} />
          <Route path="/edit/:id" element={isOrganizer ? <EventForm /> : <Navigate to="/login" />} />
        </Routes>
      </main>
    </>
  );
}
