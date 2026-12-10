import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { StarDisplay, StarInput } from '../components/StarRating.jsx';

export default function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [reviewsData, setReviewsData] = useState({
    averageRating: 0,
    reviewCount: 0,
    distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    reviews: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [confirmCancelRsvp, setConfirmCancelRsvp] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ev, rev] = await Promise.all([api(`/events/${id}`), api(`/events/${id}/reviews`)]);
      setEvent(ev);
      setReviewsData(rev);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRegister = async () => {
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const data = await api(`/events/${id}/register`, { method: 'POST' });
      setFeedback({ type: 'success', text: data.message });
      await loadAll();
    } catch (e) {
      setFeedback({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRsvp = async () => {
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const data = await api(`/events/${id}/register`, { method: 'DELETE' });
      setFeedback({ type: 'success', text: data.message });
      setConfirmCancelRsvp(false);
      await loadAll();
    } catch (e) {
      setFeedback({ type: 'error', text: e.message });
      setConfirmCancelRsvp(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEvent = async () => {
    setBusy(true);
    try {
      await api(`/events/${id}`, { method: 'DELETE' });
      navigate('/my-events');
    } catch (e) {
      setFeedback({ type: 'error', text: e.message });
      setConfirmDelete(false);
      setBusy(false);
    }
  };

  const submitReview = async (e) => {
    e.preventDefault();
    setSubmittingReview(true);
    setFeedback({ type: '', text: '' });
    try {
      await api(`/events/${id}/reviews`, {
        method: 'POST',
        body: { rating, comment },
      });
      setComment('');
      setFeedback({ type: 'success', text: 'Thank you! Your review has been published.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmittingReview(false);
    }
  };

  const deleteReview = async (reviewId) => {
    try {
      await api(`/events/${id}/reviews/${reviewId}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const submitReport = async () => {
    setBusy(true);
    try {
      const res = await api(`/events/${id}/report`, {
        method: 'POST',
        body: { reason: reportReason },
      });
      setReportOpen(false);
      setReportReason('');
      setFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
      setReportOpen(false);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="card loading-card" role="status">
        Loading event details…
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="card empty-state">
        <h2>Event unavailable</h2>
        <p className="error">{error || 'Event not found'}</p>
        <Link to="/" className="btn">Back to events</Link>
      </div>
    );
  }

  const past = new Date(event.date) < new Date();
  const isCancelled = event.status === 'cancelled';
  const isOwner = user && (String(event.createdBy?._id) === user.id || user.role === 'admin');
  const full = event.attendeeCount >= event.capacity;
  const pct = event.capacity > 0 ? Math.min(100, Math.round((event.attendeeCount / event.capacity) * 100)) : 0;

  return (
    <div className="detail-page">
      <div className="breadcrumb-row">
        <Link to="/" className="muted">← Back to events</Link>
      </div>

      {isCancelled && (
        <div className="error" role="alert">
          <strong>This event has been cancelled.</strong>
          {event.cancellationReason ? ` Reason: ${event.cancellationReason}` : ''}
        </div>
      )}

      {feedback.text && (
        <p className={feedback.type === 'error' ? 'error' : 'success'} role="status">
          {feedback.text}
        </p>
      )}

      <article className="card detail-hero-card">
        <div className="event-card-top">
          <div className="chip-group">
            <span className="category-chip">{event.category || 'Other'}</span>
            {isCancelled ? (
              <span className="ticket-status ticket-status-cancelled">Cancelled</span>
            ) : past ? (
              <span className="past-chip">Completed</span>
            ) : (
              <span className="status status-upcoming">Upcoming</span>
            )}
          </div>
          <StarDisplay rating={reviewsData.averageRating} count={reviewsData.reviewCount} />
        </div>

        <h1>{event.title}</h1>

        <div className="detail-meta-grid">
          <div>
            <span className="meta-label">Date &amp; Time</span>
            <strong>{new Date(event.date).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}</strong>
          </div>
          <div>
            <span className="meta-label">Location</span>
            <strong>{event.location}</strong>
          </div>
          <div>
            <span className="meta-label">Organizer</span>
            <strong>{event.createdBy?.name || 'Organizer'}</strong>
          </div>
          <div>
            <span className="meta-label">Availability</span>
            <strong>
              {event.attendeeCount} / {event.capacity} registered ({Math.max(0, event.capacity - event.attendeeCount)} spots left)
            </strong>
          </div>
        </div>

        <div className="progress-track detail-progress">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="detail-description">
          <h3>About this event</h3>
          <p>{event.description || 'No additional description provided by the organizer.'}</p>
        </div>

        <div className="actions detail-actions">
          {!user && !past && !isCancelled && (
            <Link to="/login" className="btn">Login to register</Link>
          )}
          {user?.role === 'attendee' && !event.isRegistered && !past && !isCancelled && (
            <button type="button" className="btn" disabled={full || busy} onClick={handleRegister}>
              {busy ? 'Registering…' : full ? 'Event is full' : 'Register & get QR ticket'}
            </button>
          )}
          {event.userTicket && (
            <Link to={`/my-tickets#ticket-${event.userTicket._id}`} className="btn">
              View Digital Ticket ({event.userTicket.status})
            </Link>
          )}
          {event.isRegistered && !past && !isCancelled && event.userTicket?.status !== 'used' && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => setConfirmCancelRsvp(true)}
            >
              Cancel registration
            </button>
          )}

          {isOwner && (
            <>
              <Link to={`/organizer/events/${event._id}/attendees`} className="btn">
                Manage Attendees
              </Link>
              <Link to={`/organizer/check-in?eventId=${event._id}`} className="btn secondary">
                QR Check-In
              </Link>
              {!isCancelled && (
                <Link to={`/edit/${event._id}`} className="btn secondary">
                  Edit Event
                </Link>
              )}
              <button
                type="button"
                className="btn danger"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </button>
            </>
          )}

          {user && String(event.createdBy?._id) !== user.id && (
            <button
              type="button"
              className="clear-filters"
              onClick={() => setReportOpen(true)}
            >
              Report event
            </button>
          )}
        </div>
      </article>

      <section className="card reviews-section">
        <div className="reviews-header">
          <div>
            <h2>Reviews &amp; Ratings</h2>
            <p className="muted">Feedback from verified attendees after the event completes.</p>
          </div>
          <div className="rating-summary-box">
            <span className="big-rating">
              {reviewsData.averageRating > 0 ? reviewsData.averageRating.toFixed(1) : '—'}
            </span>
            <div>
              <StarDisplay rating={reviewsData.averageRating} />
              <div className="muted small-text">
                {reviewsData.reviewCount} {reviewsData.reviewCount === 1 ? 'review' : 'reviews'}
              </div>
            </div>
          </div>
        </div>

        {reviewsData.reviewCount > 0 && (
          <div className="rating-dist">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = reviewsData.distribution?.[star] || 0;
              const width = Math.round((count / reviewsData.reviewCount) * 100);
              return (
                <div className="dist-row" key={star}>
                  <span>{star} ★</span>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${width}%` }} />
                  </div>
                  <span className="muted">{count}</span>
                </div>
              );
            })}
          </div>
        )}

        {event.canReview && (
          <form className="review-form" onSubmit={submitReview}>
            <h3>Leave a review</h3>
            <div className="field-group">
              <span>Your rating</span>
              <StarInput value={rating} onChange={setRating} />
            </div>
            <label className="field-group">
              <span>Your review (optional)</span>
              <textarea
                rows="3"
                placeholder="Share what you liked or what could be improved..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={1000}
              />
            </label>
            <button className="btn small" disabled={submittingReview}>
              {submittingReview ? 'Submitting…' : 'Submit review'}
            </button>
          </form>
        )}

        {!event.canReview && past && event.hasReviewed && (
          <p className="muted review-hint">You have already submitted a review for this event.</p>
        )}
        {!past && (
          <p className="muted review-hint">Reviews open once this event has taken place.</p>
        )}

        {reviewsData.reviews.length === 0 ? (
          <p className="muted">No reviews yet.</p>
        ) : (
          <div className="review-list">
            {reviewsData.reviews.map((rev) => {
              const canDelete = user && (String(rev.attendee?._id) === user.id || user.role === 'admin');
              return (
                <article className="review-item" key={rev._id}>
                  <div className="review-item-head">
                    <div>
                      <strong>{rev.attendee?.name || 'Attendee'}</strong>
                      <span className="muted"> · {new Date(rev.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className="actions">
                      <StarDisplay rating={rev.rating} />
                      {canDelete && (
                        <button
                          type="button"
                          className="link-btn danger-link"
                          onClick={() => deleteReview(rev._id)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                  {rev.comment && <p className="review-comment">{rev.comment}</p>}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmModal
        open={confirmCancelRsvp}
        title="Cancel registration?"
        message={`Cancel your RSVP and invalidate your digital ticket for "${event.title}"?`}
        confirmLabel="Cancel RSVP"
        busy={busy}
        onConfirm={handleCancelRsvp}
        onCancel={() => setConfirmCancelRsvp(false)}
      />

      <ConfirmModal
        open={confirmDelete}
        title="Delete event?"
        message={`Permanently delete "${event.title}" and all associated tickets?`}
        confirmLabel="Delete event"
        busy={busy}
        onConfirm={handleDeleteEvent}
        onCancel={() => setConfirmDelete(false)}
      />

      <ConfirmModal
        open={reportOpen}
        title="Report event"
        message="Let our administrators know why this event violates guidelines."
        confirmLabel="Submit report"
        busy={busy}
        onConfirm={submitReport}
        onCancel={() => setReportOpen(false)}
      >
        <textarea
          rows="3"
          className="modal-textarea"
          placeholder="Describe the issue (at least 5 characters)..."
          value={reportReason}
          onChange={(e) => setReportReason(e.target.value)}
          maxLength={500}
        />
      </ConfirmModal>
    </div>
  );
}
