import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';

export default function MyEvents() {
  const { user, login, refreshUser } = useAuth();
  const [events, setEvents] = useState([]);
  const [role, setRole] = useState(user?.role);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const [confirmAction, setConfirmAction] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyForm, setApplyForm] = useState({ organization: '', reason: '', inviteCode: '' });
  const [applying, setApplying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api('/events/mine');
      setEvents(data.events || []);
      setRole(data.role);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const organizer = role === 'organizer' || role === 'admin';
  const upcoming = events.filter((e) => new Date(e.date) >= new Date() && e.status !== 'cancelled');
  const pastOrCancelled = events.filter(
    (e) => new Date(e.date) < new Date() || e.status === 'cancelled'
  );

  const executeConfirm = async () => {
    if (!confirmAction) return;
    const { type, event } = confirmAction;
    setBusy(event._id);
    setError('');
    setNotice('');
    try {
      if (type === 'cancelRsvp') {
        await api(`/events/${event._id}/register`, { method: 'DELETE' });
        setNotice(`Registration cancelled for "${event.title}".`);
      } else if (type === 'cancelEvent') {
        await api(`/events/${event._id}/cancel`, {
          method: 'POST',
          body: { reason: cancelReason },
        });
        setNotice(`Event "${event.title}" cancelled and attendees notified.`);
      } else if (type === 'deleteEvent') {
        await api(`/events/${event._id}`, { method: 'DELETE' });
        setNotice(`Event "${event.title}" deleted.`);
      }
      setConfirmAction(null);
      setCancelReason('');
      await load();
    } catch (e) {
      setError(e.message);
      setConfirmAction(null);
    } finally {
      setBusy('');
    }
  };

  const submitOrganizerApplication = async (e) => {
    e.preventDefault();
    setApplying(true);
    setError('');
    setNotice('');
    try {
      const res = await api('/auth/apply-organizer', { method: 'POST', body: applyForm });
      if (res.token) {
        login(res);
      } else {
        await refreshUser();
      }
      setNotice(res.message || 'Organizer application submitted.');
      setApplyOpen(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setApplying(false);
    }
  };

  const renderSection = (title, list, isPastSection) => (
    <section className="my-events-section" key={title}>
      <div className="section-heading">
        <h2>{title}</h2>
        <span className="count-pill">{list.length}</span>
      </div>
      {!list.length ? (
        <p className="muted">
          {title === 'Upcoming' ? 'Nothing scheduled here yet.' : 'No past or cancelled events.'}
        </p>
      ) : (
        <div className="grid">
          {list.map((ev) => {
            const date = new Date(ev.date);
            const isPast = date < new Date();
            const isCancelled = ev.status === 'cancelled';
            const count = ev.attendeeCount ?? 0;

            return (
              <article className="card dashboard-card" key={ev._id}>
                <div className="event-topline">
                  <span
                    className={`status ${
                      isCancelled
                        ? 'status-cancelled'
                        : isPast || isPastSection
                        ? 'status-past'
                        : 'status-upcoming'
                    }`}
                  >
                    {isCancelled ? 'Cancelled' : isPast ? 'Past' : organizer ? 'Hosting' : 'Registered'}
                  </span>
                  <span className="category-chip">{ev.category || 'Other'}</span>
                </div>

                <h3>
                  <Link to={`/events/${ev._id}`} className="card-title-link">
                    {ev.title}
                  </Link>
                </h3>

                <p className="muted event-meta">
                  📅 {date.toLocaleDateString(undefined, { dateStyle: 'medium' })} ·{' '}
                  {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                  <br />
                  📍 {ev.location}
                  {organizer ? (
                    <>
                      <br />
                      👤 {count} / {ev.capacity} registered · {ev.checkedInCount || 0} checked in
                    </>
                  ) : (
                    <>
                      <br />
                      👤 Organizer: {ev.createdBy?.name || 'Organizer'}
                    </>
                  )}
                </p>

                {!organizer && ev.ticket && (
                  <p className="capacity-line">
                    Ticket: <span className="ticket-id">{ev.ticket.ticketId}</span> (
                    <strong>{ev.ticket.status}</strong>)
                  </p>
                )}

                <div className="actions">
                  <Link className="btn small secondary" to={`/events/${ev._id}`}>
                    Details
                  </Link>
                  {organizer ? (
                    <>
                      <Link className="btn small" to={`/organizer/events/${ev._id}/attendees`}>
                        Attendees
                      </Link>
                      {!isCancelled && (
                        <>
                          <Link
                            className="btn small secondary"
                            to={`/organizer/check-in?eventId=${ev._id}`}
                          >
                            Scan QR
                          </Link>
                          <Link className="btn small secondary" to={`/edit/${ev._id}`}>
                            Edit
                          </Link>
                          <button
                            type="button"
                            className="btn small secondary"
                            disabled={busy === ev._id}
                            onClick={() => setConfirmAction({ type: 'cancelEvent', event: ev })}
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn small danger"
                        disabled={busy === ev._id}
                        onClick={() => setConfirmAction({ type: 'deleteEvent', event: ev })}
                      >
                        Delete
                      </button>
                    </>
                  ) : (
                    <>
                      {ev.ticket && (
                        <Link className="btn small" to={`/my-tickets#ticket-${ev.ticket._id}`}>
                          View Ticket
                        </Link>
                      )}
                      {!isPast && !isCancelled && ev.ticket?.status !== 'used' && (
                        <button
                          type="button"
                          className="btn small secondary"
                          disabled={busy === ev._id}
                          onClick={() => setConfirmAction({ type: 'cancelRsvp', event: ev })}
                        >
                          Cancel RSVP
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="dashboard">
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">YOUR DASHBOARD</p>
          <h1>My Events</h1>
          <p className="muted">
            {organizer
              ? 'Manage the events you host, track attendance, and launch QR check-in.'
              : 'Track your upcoming registrations, digital tickets, and past events.'}
          </p>
        </div>
        {organizer && (
          <div className="actions">
            <Link to="/organizer/check-in" className="btn secondary">
              QR Check-In
            </Link>
            <Link to="/organizer/analytics" className="btn secondary">
              Analytics
            </Link>
            <Link to="/create" className="btn">
              + New Event
            </Link>
          </div>
        )}
      </div>

      {!organizer && user?.organizerStatus === 'pending' && (
        <div className="card info-banner">
          <strong>Organizer application under review</strong>
          <p className="muted">
            Your request to become an event organizer is awaiting administrator approval. You will receive a notification once reviewed.
          </p>
        </div>
      )}

      {!organizer && user?.organizerStatus !== 'pending' && (
        <div className="card info-banner banner-split">
          <div>
            <strong>Want to host your own events?</strong>
            <p className="muted">
              {user?.organizerStatus === 'rejected'
                ? 'Your previous application was declined. You can submit an updated request or enter an invitation code.'
                : 'Apply for organizer access or unlock immediately with an invitation code.'}
            </p>
          </div>
          <button
            type="button"
            className="btn small secondary"
            onClick={() => setApplyOpen((v) => !v)}
          >
            {applyOpen ? 'Close form' : 'Apply as Organizer'}
          </button>
        </div>
      )}

      {applyOpen && !organizer && (
        <form className="card apply-card" onSubmit={submitOrganizerApplication}>
          <h3>Apply for Organizer Access</h3>
          <div className="form-two-col">
            <label className="field-group">
              <span>Organization / Group</span>
              <input
                value={applyForm.organization}
                onChange={(e) => setApplyForm({ ...applyForm, organization: e.target.value })}
                placeholder="e.g., Campus Robotics Club"
              />
            </label>
            <label className="field-group">
              <span>Invitation code (optional)</span>
              <input
                value={applyForm.inviteCode}
                onChange={(e) => setApplyForm({ ...applyForm, inviteCode: e.target.value })}
                placeholder="Enter invite code if provided"
              />
            </label>
          </div>
          <label className="field-group">
            <span>Why do you want to host events?</span>
            <textarea
              rows="2"
              value={applyForm.reason}
              onChange={(e) => setApplyForm({ ...applyForm, reason: e.target.value })}
              placeholder="Briefly describe the events you plan to organize"
            />
          </label>
          <button className="btn small" disabled={applying}>
            {applying ? 'Submitting…' : 'Submit application'}
          </button>
        </form>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      {loading ? (
        <div className="card loading-card" role="status">
          Loading your events…
        </div>
      ) : events.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">🎟️</div>
          <h2>{organizer ? 'No events created yet' : 'No registrations yet'}</h2>
          <p className="muted">
            {organizer
              ? 'Create your first event and it will appear here.'
              : 'Browse upcoming events and register to receive your digital ticket.'}
          </p>
          <Link className="btn" to={organizer ? '/create' : '/'}>
            {organizer ? 'Create an event' : 'Explore events'}
          </Link>
        </div>
      ) : (
        <>
          {renderSection('Upcoming', upcoming, false)}
          {renderSection('Past & Cancelled', pastOrCancelled, true)}
        </>
      )}

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'cancelRsvp'
            ? 'Cancel registration?'
            : confirmAction?.type === 'cancelEvent'
            ? 'Cancel event?'
            : 'Delete event?'
        }
        message={
          confirmAction?.type === 'cancelRsvp'
            ? `Cancel your registration for “${confirmAction?.event?.title}”? Your digital ticket will be invalidated.`
            : confirmAction?.type === 'cancelEvent'
            ? `Cancel “${confirmAction?.event?.title}”? All active tickets will be invalidated and registered attendees will be notified.`
            : `Permanently delete “${confirmAction?.event?.title}”? This cannot be undone.`
        }
        confirmLabel={
          confirmAction?.type === 'deleteEvent'
            ? 'Delete permanently'
            : confirmAction?.type === 'cancelEvent'
            ? 'Cancel event'
            : 'Cancel RSVP'
        }
        busy={Boolean(busy)}
        onConfirm={executeConfirm}
        onCancel={() => {
          setConfirmAction(null);
          setCancelReason('');
        }}
      >
        {confirmAction?.type === 'cancelEvent' && (
          <textarea
            rows="2"
            className="modal-textarea"
            placeholder="Optional cancellation reason for attendees..."
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            maxLength={400}
          />
        )}
      </ConfirmModal>
    </div>
  );
}
