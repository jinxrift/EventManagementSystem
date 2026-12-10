import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { StarDisplay } from '../components/StarRating.jsx';

const categories = [
  'Technology',
  'Cultural',
  'Sports',
  'Business',
  'Education',
  'Entertainment',
  'Workshop',
  'Other',
];
const initialFilters = { q: '', category: '', location: '', date: 'all', sort: 'upcoming' };

export default function Events() {
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ events: [], total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [registrationNotice, setRegistrationNotice] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const { user } = useAuth();

  const queryString = useMemo(() => {
    const params = new URLSearchParams({ ...filters, page: String(page), limit: '9' });
    return params.toString();
  }, [filters, page]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const data = await api(`/events?${queryString}`);
        if (active) setResult(data);
      } catch (e) {
        if (active) setError(e.message);
      } finally {
        if (active) setLoading(false);
      }
    }, filters.q ? 250 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [queryString, filters.q, user?.id]);

  const setFilter = (name, value) => {
    setFilters((old) => ({ ...old, [name]: value }));
    setPage(1);
  };

  const reload = async () => {
    try {
      setResult(await api(`/events?${queryString}`));
    } catch (e) {
      setActionError(e.message);
    }
  };

  const register = async (id) => {
    setActionError('');
    setRegistrationNotice(null);
    setBusyId(id);
    try {
      const data = await api(`/events/${id}/register`, { method: 'POST' });
      setRegistrationNotice(data);
      await reload();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setBusyId(confirmState.id);
    setActionError('');
    setRegistrationNotice(null);
    try {
      if (confirmState.type === 'delete') {
        await api(`/events/${confirmState.id}`, { method: 'DELETE' });
      } else if (confirmState.type === 'cancelRsvp') {
        await api(`/events/${confirmState.id}/register`, { method: 'DELETE' });
      }
      setConfirmState(null);
      await reload();
    } catch (e) {
      setActionError(e.message);
      setConfirmState(null);
    } finally {
      setBusyId('');
    }
  };

  const clearFilters = () => {
    setFilters(initialFilters);
    setPage(1);
  };
  const hasFilters = Object.entries(filters).some(([key, value]) => value !== initialFilters[key]);

  return (
    <>
      <section className="hero-banner">
        <div className="hero-content">
          <p className="eyebrow">EVENT DISCOVERY &amp; DIGITAL TICKETING</p>
          <h1>Discover experiences worth attending</h1>
          <p className="muted hero-subtitle">
            Browse curated workshops, conferences, cultural showcases, and community gatherings with instant QR admission passes.
          </p>
          <div className="actions hero-actions">
            {!user && (
              <>
                <Link to="/register" className="btn">Get started</Link>
                <Link to="/login" className="btn secondary">Sign in</Link>
              </>
            )}
            {user?.role === 'organizer' && (
              <>
                <Link to="/create" className="btn">+ Create Event</Link>
                <Link to="/organizer/check-in" className="btn secondary">QR Check-In Scanner</Link>
                <Link to="/organizer/analytics" className="btn secondary">Analytics</Link>
              </>
            )}
            {user?.role === 'attendee' && (
              <>
                <Link to="/my-tickets" className="btn">My QR Tickets</Link>
                <Link to="/my-events" className="btn secondary">My Events</Link>
              </>
            )}
            {user?.role === 'admin' && (
              <Link to="/admin" className="btn">Open Admin Console</Link>
            )}
          </div>
        </div>
      </section>

      <section className="discovery-panel" aria-label="Search and filter events">
        <div className="search-row">
          <label className="search-field">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search event title, description, or venue"
              value={filters.q}
              onChange={(e) => setFilter('q', e.target.value)}
              aria-label="Search events"
            />
          </label>
          <label className="filter-control">
            <span>Location</span>
            <input
              placeholder="Any location"
              value={filters.location}
              onChange={(e) => setFilter('location', e.target.value)}
            />
          </label>
        </div>
        <div className="filter-row">
          <label className="filter-control">
            <span>Category</span>
            <select value={filters.category} onChange={(e) => setFilter('category', e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="filter-control">
            <span>When</span>
            <select value={filters.date} onChange={(e) => setFilter('date', e.target.value)}>
              <option value="all">Any date</option>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
            </select>
          </label>
          <label className="filter-control">
            <span>Sort by</span>
            <select value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)}>
              <option value="upcoming">Upcoming first</option>
              <option value="latest">Latest added</option>
              <option value="alphabetical">A–Z</option>
              <option value="popular">Most registered</option>
              <option value="rating">Highest rated</option>
            </select>
          </label>
          {hasFilters && (
            <button type="button" className="clear-filters" onClick={clearFilters}>
              Clear all
            </button>
          )}
        </div>
      </section>

      {actionError && <p className="error" role="alert">{actionError}</p>}
      {registrationNotice && (
        <p className="success" role="status">
          {registrationNotice.message}{' '}
          {registrationNotice.ticket?._id && (
            <Link to={`/my-tickets#ticket-${registrationNotice.ticket._id}`}>View ticket →</Link>
          )}
        </p>
      )}

      <div className="results-heading">
        <h2>Explore Events</h2>
        {!loading && !error && (
          <span className="muted">
            {result.total} {result.total === 1 ? 'event' : 'events'} found
          </span>
        )}
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {loading ? (
        <div className="grid" role="status" aria-label="Loading events">
          {[1, 2, 3].map((n) => (
            <div className="card skeleton-card" key={n}>
              <div className="skeleton skeleton-chip" />
              <div className="skeleton skeleton-title" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" />
            </div>
          ))}
        </div>
      ) : !error && result.events.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">🔎</div>
          <h2>No events match your search</h2>
          <p className="muted">Try another keyword or clear your active filters.</p>
          {hasFilters && (
            <button type="button" className="btn" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        !error && (
          <>
            <div className="grid">
              {result.events.map((ev) => {
                const count = ev.attendeeCount ?? (ev.attendees || []).length;
                const joined = Boolean(ev.isRegistered);
                const full = count >= ev.capacity;
                const owner = user && String(ev.createdBy?._id) === user.id;
                const past = new Date(ev.date) < new Date();
                const pct = ev.capacity > 0 ? Math.min(100, Math.round((count / ev.capacity) * 100)) : 0;

                return (
                  <article className="card event-card" key={ev._id}>
                    <div className="event-card-top">
                      <span className="category-chip">{ev.category || 'Other'}</span>
                      <div className="chip-group">
                        {joined && <span className="status status-upcoming">Registered</span>}
                        {past && <span className="past-chip">Past</span>}
                      </div>
                    </div>

                    <h3>
                      <Link to={`/events/${ev._id}`} className="card-title-link">
                        {ev.title}
                      </Link>
                    </h3>

                    <p className="muted event-meta">
                      📅 {new Date(ev.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                      <br />
                      📍 {ev.location}
                      <br />
                      👤 By {ev.createdBy?.name || 'Organizer'}
                    </p>

                    {ev.description && <p className="event-description">{ev.description}</p>}

                    {(ev.reviewCount > 0 || past) && (
                      <div className="card-rating-row">
                        <StarDisplay rating={ev.averageRating} count={ev.reviewCount} />
                      </div>
                    )}

                    <div className="capacity-widget">
                      <div className="capacity-text">
                        <span>
                          <strong>{count}</strong> / {ev.capacity} registered
                        </span>
                        <span className="muted">
                          {full ? 'Full' : `${Math.max(0, ev.capacity - count)} left`}
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="actions">
                      <Link to={`/events/${ev._id}`} className="btn small secondary">
                        Details
                      </Link>
                      {user?.role === 'attendee' && !joined && !past && (
                        <button
                          type="button"
                          className="btn small"
                          disabled={full || busyId === ev._id}
                          onClick={() => register(ev._id)}
                        >
                          {busyId === ev._id ? 'Registering…' : full ? 'Full' : 'Register'}
                        </button>
                      )}
                      {joined && (
                        <Link to="/my-tickets" className="btn small">
                          Ticket
                        </Link>
                      )}
                      {joined && !past && (
                        <button
                          type="button"
                          className="btn small secondary"
                          disabled={busyId === ev._id}
                          onClick={() =>
                            setConfirmState({
                              type: 'cancelRsvp',
                              id: ev._id,
                              title: 'Cancel registration?',
                              message: `Cancel your RSVP and invalidate your digital ticket for "${ev.title}"?`,
                              confirmLabel: 'Cancel RSVP',
                            })
                          }
                        >
                          Cancel RSVP
                        </button>
                      )}
                      {!user && !past && (
                        <Link to="/login" className="btn small">
                          Login to register
                        </Link>
                      )}
                      {owner && (
                        <>
                          <Link to={`/edit/${ev._id}`} className="btn small secondary">
                            Edit
                          </Link>
                          <button
                            type="button"
                            className="btn small danger"
                            onClick={() =>
                              setConfirmState({
                                type: 'delete',
                                id: ev._id,
                                title: 'Delete event?',
                                message: `Permanently delete "${ev.title}" and all associated tickets? This cannot be undone.`,
                                confirmLabel: 'Delete event',
                              })
                            }
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {result.pages > 1 && (
              <nav className="pagination" aria-label="Event result pages">
                <button
                  type="button"
                  className="btn small secondary"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => p - 1)}
                >
                  ← Previous
                </button>
                <span>
                  Page {page} of {result.pages}
                </span>
                <button
                  type="button"
                  className="btn small secondary"
                  disabled={page >= result.pages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next →
                </button>
              </nav>
            )}
          </>
        )
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        busy={Boolean(busyId)}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </>
  );
}
