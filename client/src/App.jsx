import { useState } from 'react';
import { Routes, Route, Link, NavLink, Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import NotificationBell from './components/NotificationBell.jsx';
import Events from './pages/Events.jsx';
import EventDetail from './pages/EventDetail.jsx';
import EventForm from './pages/EventForm.jsx';
import Auth from './pages/Auth.jsx';
import MyEvents from './pages/MyEvents.jsx';
import MyTickets from './pages/MyTickets.jsx';
import OrganizerCheckIn from './pages/OrganizerCheckIn.jsx';
import EventAttendees from './pages/EventAttendees.jsx';
import OrganizerAnalytics from './pages/OrganizerAnalytics.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import Notifications from './pages/Notifications.jsx';

export default function App() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const isOrganizer = user?.role === 'organizer' || user?.role === 'admin';
  const isAttendee = user?.role === 'attendee';
  const isAdmin = user?.role === 'admin';

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="app-shell">
      <nav className="nav">
        <div className="nav-inner">
          <Link to="/" className="brand" onClick={closeMenu}>
            🎟️ Event Manager
          </Link>

          <div className="nav-right-mobile">
            {user && <NotificationBell />}
            <button
              type="button"
              className="menu-toggle"
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? '✕' : '☰'}
            </button>
          </div>

          <div className={`nav-links ${menuOpen ? 'open' : ''}`}>
            <NavLink to="/" end onClick={closeMenu}>
              Discover
            </NavLink>

            {user ? (
              <>
                <NavLink to="/my-events" onClick={closeMenu}>
                  My Events
                </NavLink>
                {isAttendee && (
                  <NavLink to="/my-tickets" onClick={closeMenu}>
                    My Tickets
                  </NavLink>
                )}
                {isOrganizer && (
                  <>
                    <NavLink to="/create" onClick={closeMenu}>
                      + New Event
                    </NavLink>
                    <NavLink to="/organizer/check-in" onClick={closeMenu}>
                      Check-In
                    </NavLink>
                    <NavLink to="/organizer/analytics" onClick={closeMenu}>
                      Analytics
                    </NavLink>
                  </>
                )}
                {isAdmin && (
                  <NavLink to="/admin" onClick={closeMenu}>
                    Admin
                  </NavLink>
                )}
                <div className="nav-desktop-bell">
                  <NotificationBell />
                </div>
                <span className="user-pill" title={user.email}>
                  {user.name} · <em>{user.role}</em>
                </span>
                <button
                  type="button"
                  className="btn small secondary"
                  onClick={() => {
                    closeMenu();
                    logout();
                  }}
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" onClick={closeMenu}>
                  Login
                </NavLink>
                <NavLink to="/register" className="btn small" onClick={closeMenu}>
                  Register
                </NavLink>
              </>
            )}
          </div>
        </div>
      </nav>

      <main className="container">
        <Routes>
          <Route path="/" element={<Events />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route
            path="/login"
            element={user ? <Navigate to="/" replace /> : <Auth mode="login" />}
          />
          <Route
            path="/register"
            element={user ? <Navigate to="/" replace /> : <Auth mode="register" />}
          />

          <Route
            path="/my-events"
            element={
              <ProtectedRoute>
                <MyEvents />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-tickets"
            element={
              <ProtectedRoute roles={['attendee']}>
                <MyTickets />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <Notifications />
              </ProtectedRoute>
            }
          />

          <Route
            path="/create"
            element={
              <ProtectedRoute roles={['organizer', 'admin']}>
                <EventForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/edit/:id"
            element={
              <ProtectedRoute roles={['organizer', 'admin']}>
                <EventForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/organizer/check-in"
            element={
              <ProtectedRoute roles={['organizer', 'admin']}>
                <OrganizerCheckIn />
              </ProtectedRoute>
            }
          />
          <Route
            path="/organizer/events/:id/attendees"
            element={
              <ProtectedRoute roles={['organizer', 'admin']}>
                <EventAttendees />
              </ProtectedRoute>
            }
          />
          <Route
            path="/organizer/analytics"
            element={
              <ProtectedRoute roles={['organizer', 'admin']}>
                <OrganizerAnalytics />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />

          <Route
            path="*"
            element={
              <div className="card empty-state">
                <div className="empty-icon">🧭</div>
                <h2>Page not found</h2>
                <p className="muted">The page you requested does not exist.</p>
                <Link to="/" className="btn">
                  Back to Discover
                </Link>
              </div>
            }
          />
        </Routes>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>Event Manager Platform</span>
          <span className="muted">Digital QR Ticketing · Attendance · Analytics</span>
        </div>
      </footer>
    </div>
  );
}
