import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

function TicketCard({ ticket }) {
  const event = ticket.event;
  const past = !event || new Date(event.date) < new Date();
  const status = ticket.status || 'active';

  const downloadPassCard = () => {
    window.print();
  };

  return (
    <article className="ticket-card" id={`ticket-${ticket._id}`}>
      <div className="ticket-main">
        <div className="ticket-header">
          <span className="ticket-kicker">DIGITAL ADMISSION</span>
          <span className={`ticket-status ticket-status-${status}`}>
            {status === 'used' ? 'Checked in' : status}
          </span>
        </div>

        <h3>
          {event?._id ? (
            <Link to={`/events/${event._id}`} className="card-title-link">
              {event.title}
            </Link>
          ) : (
            'Event no longer available'
          )}
        </h3>

        <div className="ticket-details">
          <div>
            <span>Attendee</span>
            <strong>{ticket.attendee?.name || 'Attendee'}</strong>
          </div>
          <div>
            <span>Date &amp; time</span>
            <strong>
              {event?.date ? new Date(event.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
            </strong>
          </div>
          <div>
            <span>Location</span>
            <strong>{event?.location || '—'}</strong>
          </div>
          <div>
            <span>Ticket ID</span>
            <strong className="ticket-id">{ticket.ticketId}</strong>
          </div>
        </div>

        <p className="ticket-note">
          {status === 'used' && ticket.checkedInAt
            ? `Checked in on ${new Date(ticket.checkedInAt).toLocaleString()}.`
            : status === 'cancelled'
            ? 'This ticket has been invalidated and is no longer valid for entry.'
            : 'Present this QR code at the venue entrance for instant verification.'}
        </p>
      </div>

      <div className="ticket-perforation" aria-hidden="true">
        <span />
      </div>

      <div className="ticket-qr-panel">
        {status === 'active' && ticket.qrCode ? (
          <>
            <img
              className="ticket-qr"
              src={ticket.qrCode}
              alt={`QR code for ticket ${ticket.ticketId}`}
            />
            <a
              className="btn small secondary download-qr"
              href={ticket.qrCode}
              download={`${ticket.ticketId}.png`}
            >
              Download QR
            </a>
            <button
              type="button"
              className="btn small secondary download-qr"
              onClick={downloadPassCard}
            >
              Print pass
            </button>
          </>
        ) : (
          <div className="ticket-invalid">
            {status === 'cancelled'
              ? 'Ticket cancelled'
              : status === 'used'
              ? 'Already checked in'
              : 'QR unavailable'}
          </div>
        )}
        <span className="qr-caption">
          {status === 'used' ? 'ADMITTED' : past ? 'PAST EVENT' : 'PRESENT AT ENTRY'}
        </span>
      </div>
    </article>
  );
}

export default function MyTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api('/tickets')
      .then((data) => {
        if (active) setTickets(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && window.location.hash.startsWith('#ticket-')) {
      document
        .getElementById(window.location.hash.slice(1))
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [loading, tickets]);

  const upcoming = tickets.filter((t) => t.event && new Date(t.event.date) >= new Date() && t.status !== 'cancelled');
  const past = tickets.filter((t) => !t.event || new Date(t.event.date) < new Date() || t.status === 'cancelled');

  const section = (title, items) => (
    <section className="ticket-section" key={title}>
      <div className="section-heading">
        <h2>{title}</h2>
        <span className="count-pill">{items.length}</span>
      </div>
      {items.length ? (
        <div className="ticket-list">
          {items.map((t) => (
            <TicketCard key={t._id} ticket={t} />
          ))}
        </div>
      ) : (
        <p className="muted">
          {title === 'Upcoming' ? 'No upcoming active tickets.' : 'No past or cancelled tickets.'}
        </p>
      )}
    </section>
  );

  return (
    <div className="tickets-page">
      <header className="discovery-heading">
        <p className="eyebrow">YOUR ADMISSIONS</p>
        <h1>My Tickets</h1>
        <p className="muted">Your digital QR passes and check-in history, all in one place.</p>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      {loading ? (
        <div className="card loading-card" role="status">
          Loading your tickets…
        </div>
      ) : tickets.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">🎫</div>
          <h2>No tickets yet</h2>
          <p className="muted">
            When you register for an event, your digital QR ticket will appear here.
          </p>
          <Link className="btn" to="/">
            Discover events
          </Link>
        </div>
      ) : (
        <>
          {section('Upcoming', upcoming)}
          {section('Past & Cancelled', past)}
        </>
      )}
    </div>
  );
}
