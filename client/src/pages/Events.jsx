import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Events() {
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const { user } = useAuth();

  const load = () => api('/events').then(setEvents).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const act = async (fn) => {
    setError('');
    try { await fn(); await load(); } catch (e) { setError(e.message); }
  };

  const remove = (id) =>
    window.confirm('Delete this event?') && act(() => api(`/events/${id}`, { method: 'DELETE' }));

  return (
    <>
      <h1>Upcoming Events</h1>
      {error && <p className="error">{error}</p>}
      {events.length === 0 && <p className="muted">No events yet.</p>}

      <div className="grid">
        {events.map((ev) => {
          const joined = user && ev.attendees.includes(user.id);
          const full = ev.attendees.length >= ev.capacity;
          const owner = user && ev.createdBy?._id === user.id;

          return (
            <div className="card" key={ev._id}>
              <h3>{ev.title}</h3>
              <p className="muted">
                📅 {new Date(ev.date).toLocaleString()}<br />
                📍 {ev.location}<br />
                👤 By {ev.createdBy?.name}
              </p>
              <p>{ev.description}</p>
              <p><strong>{ev.attendees.length}</strong> / {ev.capacity} registered</p>

              <div className="actions">
                {user && !joined && (
                  <button className="btn small" disabled={full}
                    onClick={() => act(() => api(`/events/${ev._id}/register`, { method: 'POST' }))}>
                    {full ? 'Full' : 'Register'}
                  </button>
                )}
                {joined && (
                  <button className="btn small secondary"
                    onClick={() => act(() => api(`/events/${ev._id}/register`, { method: 'DELETE' }))}>
                    Cancel RSVP
                  </button>
                )}
                {!user && <Link to="/login" className="muted">Login to register</Link>}
                {owner && (
                  <>
                    <Link to={`/edit/${ev._id}`} className="btn small secondary">Edit</Link>
                    <button className="btn small danger" onClick={() => remove(ev._id)}>Delete</button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
