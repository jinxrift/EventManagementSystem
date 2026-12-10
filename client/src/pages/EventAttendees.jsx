import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmModal from '../components/ConfirmModal.jsx';

export default function EventAttendees() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [checkInTarget, setCheckInTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (status !== 'all') params.set('status', status);
      const res = await api(`/events/${id}/attendees?${params.toString()}`);
      setData(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id, q, status]);

  useEffect(() => {
    const timer = setTimeout(load, q ? 200 : 0);
    return () => clearTimeout(timer);
  }, [load, q]);

  const confirmManualCheckIn = async () => {
    if (!checkInTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api('/tickets/verify', {
        method: 'POST',
        body: { ticketId: checkInTarget.ticketId, eventId: id },
      });
      setNotice(`${checkInTarget.attendee?.name || 'Attendee'} checked in (${res.ticket.ticketId}).`);
      setCheckInTarget(null);
      await load();
    } catch (e) {
      setError(e.message);
      setCheckInTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (!data?.attendees?.length) return;
    const headers = ['Ticket ID', 'Attendee Name', 'Email', 'Status', 'Issued At', 'Checked In At'];
    const rows = data.attendees.map((row) => [
      row.ticketId,
      row.attendee?.name || '',
      row.attendee?.email || '',
      row.status,
      row.issuedAt ? new Date(row.issuedAt).toISOString() : '',
      row.checkedInAt ? new Date(row.checkedInAt).toISOString() : '',
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendees-${id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="dashboard">
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">ATTENDANCE MANAGEMENT</p>
          <h1>{data?.event?.title || 'Event Attendees'}</h1>
          {data?.event && (
            <p className="muted">
              {new Date(data.event.date).toLocaleString()} · {data.event.location}
            </p>
          )}
        </div>
        <div className="actions">
          <Link to={`/organizer/check-in?eventId=${id}`} className="btn">
            Open QR Scanner
          </Link>
          <button
            type="button"
            className="btn secondary"
            disabled={!data?.attendees?.length}
            onClick={exportCsv}
          >
            Export CSV
          </button>
          <Link to="/my-events" className="btn secondary">
            My Events
          </Link>
        </div>
      </div>

      {data?.summary && (
        <div className="kpi-grid">
          <div className="card kpi-card">
            <span className="kpi-label">Registered</span>
            <strong className="kpi-value">
              {data.summary.registered} / {data.summary.capacity}
            </strong>
          </div>
          <div className="card kpi-card">
            <span className="kpi-label">Checked In</span>
            <strong className="kpi-value kpi-good">{data.summary.checkedIn}</strong>
          </div>
          <div className="card kpi-card">
            <span className="kpi-label">Pending Check-In</span>
            <strong className="kpi-value">{data.summary.pending}</strong>
          </div>
          <div className="card kpi-card">
            <span className="kpi-label">Attendance Rate</span>
            <strong className="kpi-value">{data.summary.attendanceRate}%</strong>
          </div>
        </div>
      )}

      <div className="card discovery-panel">
        <div className="search-row">
          <label className="search-field">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search attendee name, email, or Ticket ID"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <label className="filter-control">
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All tickets</option>
              <option value="used">Checked in</option>
              <option value="pending">Pending check-in</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
        </div>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      {loading ? (
        <div className="card loading-card" role="status">
          Loading attendance roster…
        </div>
      ) : !data?.attendees?.length ? (
        <div className="card empty-state">
          <h2>No attendees match this filter</h2>
          <p className="muted">Registrations and check-ins for this event will appear here.</p>
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Attendee</th>
                <th>Ticket ID</th>
                <th>Status</th>
                <th>Issued</th>
                <th>Checked In</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.attendees.map((row) => (
                <tr key={row._id}>
                  <td>
                    <strong>{row.attendee?.name}</strong>
                    <div className="muted small-text">{row.attendee?.email}</div>
                  </td>
                  <td className="ticket-id">{row.ticketId}</td>
                  <td>
                    <span className={`ticket-status ticket-status-${row.status}`}>
                      {row.status === 'used' ? 'Checked in' : row.status}
                    </span>
                  </td>
                  <td>{row.issuedAt ? new Date(row.issuedAt).toLocaleDateString() : '—'}</td>
                  <td>
                    {row.checkedInAt ? new Date(row.checkedInAt).toLocaleString() : '—'}
                  </td>
                  <td>
                    {row.status === 'active' ? (
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => setCheckInTarget(row)}
                      >
                        Check in
                      </button>
                    ) : (
                      <span className="muted small-text">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={Boolean(checkInTarget)}
        title="Check in attendee?"
        message={`Mark ${checkInTarget?.attendee?.name} (${checkInTarget?.ticketId}) as checked in?`}
        confirmLabel="Confirm check-in"
        variant="primary"
        busy={busy}
        onConfirm={confirmManualCheckIn}
        onCancel={() => setCheckInTarget(null)}
      />
    </div>
  );
}
