import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmModal from '../components/ConfirmModal.jsx';

export default function AdminDashboard() {
  const [tab, setTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [applications, setApplications] = useState([]);
  const [appFilter, setAppFilter] = useState('pending');
  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [events, setEvents] = useState([]);
  const [eventFilter, setEventFilter] = useState('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, apps, usr, evs] = await Promise.all([
        api('/admin/stats'),
        api(`/admin/organizer-applications?status=${appFilter}`),
        api(`/admin/users?q=${encodeURIComponent(userSearch)}`),
        api(`/admin/events?filter=${eventFilter}`),
      ]);
      setStats(s);
      setApplications(apps.applications || []);
      setUsers(usr.users || []);
      setEvents(evs.events || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [appFilter, userSearch, eventFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConfirm = async () => {
    if (!modal) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (modal.type === 'organizer') {
        const res = await api(`/admin/organizer-applications/${modal.id}`, {
          method: 'PATCH',
          body: { action: modal.action, rejectionReason: reason },
        });
        setNotice(res.message);
      } else if (modal.type === 'userStatus') {
        const res = await api(`/admin/users/${modal.id}/status`, {
          method: 'PATCH',
          body: { isActive: modal.nextActive },
        });
        setNotice(res.message);
      } else if (modal.type === 'moderateEvent') {
        const res = await api(`/admin/events/${modal.id}/moderate`, {
          method: 'PATCH',
          body: { action: modal.action, reason },
        });
        setNotice(res.message);
      }
      setModal(null);
      setReason('');
      await loadData();
    } catch (e) {
      setError(e.message);
      setModal(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dashboard">
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">PLATFORM GOVERNANCE</p>
          <h1>Administrator Console</h1>
          <p className="muted">Review organizer applications, moderate reported events, and monitor platform health.</p>
        </div>
      </div>

      <div className="tab-row" role="tablist">
        {[
          { id: 'overview', label: 'Platform Overview' },
          {
            id: 'applications',
            label: `Organizer Applications${stats?.users?.pendingOrganizers ? ` (${stats.users.pendingOrganizers})` : ''}`,
          },
          { id: 'users', label: 'Users & Organizers' },
          {
            id: 'events',
            label: `Event Moderation${stats?.events?.reported ? ` (${stats.events.reported})` : ''}`,
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      {loading && !stats ? (
        <div className="card loading-card" role="status">Loading administrator data…</div>
      ) : (
        <>
          {tab === 'overview' && stats && (
            <div className="kpi-grid">
              <div className="card kpi-card">
                <span className="kpi-label">Total Users</span>
                <strong className="kpi-value">{stats.users.total}</strong>
                <span className="muted small-text">
                  {stats.users.attendees} attendees · {stats.users.organizers} organizers · {stats.users.admins} admins
                </span>
              </div>
              <div className="card kpi-card">
                <span className="kpi-label">Pending Organizer Requests</span>
                <strong className="kpi-value">{stats.users.pendingOrganizers}</strong>
                <button type="button" className="link-btn" onClick={() => setTab('applications')}>
                  Review applications →
                </button>
              </div>
              <div className="card kpi-card">
                <span className="kpi-label">Platform Events</span>
                <strong className="kpi-value">{stats.events.total}</strong>
                <span className="muted small-text">
                  {stats.events.upcoming} upcoming · {stats.events.cancelled} cancelled · {stats.events.reported} reported
                </span>
              </div>
              <div className="card kpi-card">
                <span className="kpi-label">Digital Tickets</span>
                <strong className="kpi-value">{stats.tickets.totalIssued}</strong>
                <span className="muted small-text">
                  {stats.tickets.active} active · {stats.tickets.used} checked in · {stats.reviews.total} reviews
                </span>
              </div>
            </div>
          )}

          {tab === 'applications' && (
            <section className="card">
              <div className="section-heading space-between">
                <h2>Organizer Applications</h2>
                <select value={appFilter} onChange={(e) => setAppFilter(e.target.value)}>
                  <option value="pending">Pending review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="all">All</option>
                </select>
              </div>
              {applications.length === 0 ? (
                <p className="muted">No organizer applications in this state.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Applicant</th>
                        <th>Organization</th>
                        <th>Reason</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applications.map((app) => (
                        <tr key={app._id}>
                          <td>
                            <strong>{app.name}</strong>
                            <div className="muted small-text">{app.email}</div>
                          </td>
                          <td>{app.organizerApplication?.organization || '—'}</td>
                          <td>{app.organizerApplication?.reason || '—'}</td>
                          <td>
                            <span className={`status status-${app.organizerStatus === 'approved' ? 'upcoming' : app.organizerStatus === 'rejected' ? 'cancelled' : 'past'}`}>
                              {app.organizerStatus}
                            </span>
                          </td>
                          <td>
                            <div className="actions">
                              {app.organizerStatus !== 'approved' && (
                                <button
                                  type="button"
                                  className="btn small"
                                  onClick={() =>
                                    setModal({
                                      type: 'organizer',
                                      id: app._id,
                                      action: 'approve',
                                      title: 'Approve organizer?',
                                      message: `Grant organizer privileges to ${app.name} (${app.email})?`,
                                    })
                                  }
                                >
                                  Approve
                                </button>
                              )}
                              {app.organizerStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  className="btn small danger"
                                  onClick={() =>
                                    setModal({
                                      type: 'organizer',
                                      id: app._id,
                                      action: 'reject',
                                      title: 'Reject organizer application?',
                                      message: `Decline organizer privileges for ${app.name}?`,
                                      needsReason: true,
                                    })
                                  }
                                >
                                  Reject
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === 'users' && (
            <section className="card">
              <div className="section-heading space-between">
                <h2>Registered Users</h2>
                <input
                  type="search"
                  placeholder="Search name or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Account Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u._id}>
                        <td><strong>{u.name}</strong></td>
                        <td>{u.email}</td>
                        <td><span className="category-chip">{u.role}</span></td>
                        <td>
                          <span className={`status ${u.isActive !== false ? 'status-upcoming' : 'status-cancelled'}`}>
                            {u.isActive !== false ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td>
                          {u.role !== 'admin' ? (
                            <button
                              type="button"
                              className={`btn small ${u.isActive !== false ? 'danger' : 'secondary'}`}
                              onClick={() =>
                                setModal({
                                  type: 'userStatus',
                                  id: u._id,
                                  nextActive: u.isActive === false,
                                  title: u.isActive !== false ? 'Suspend user?' : 'Reactivate user?',
                                  message: `${u.isActive !== false ? 'Suspend' : 'Reactivate'} account for ${u.name} (${u.email})?`,
                                })
                              }
                            >
                              {u.isActive !== false ? 'Suspend' : 'Activate'}
                            </button>
                          ) : (
                            <span className="muted small-text">Admin</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'events' && (
            <section className="card">
              <div className="section-heading space-between">
                <h2>Event Moderation</h2>
                <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
                  <option value="all">All events</option>
                  <option value="reported">Reported events only</option>
                  <option value="cancelled">Cancelled events</option>
                  <option value="removed">Removed events</option>
                </select>
              </div>
              {events.length === 0 ? (
                <p className="muted">No events match this filter.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Organizer</th>
                        <th>Status</th>
                        <th>Open Reports</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {events.map((ev) => (
                        <tr key={ev._id}>
                          <td>
                            <Link to={`/events/${ev._id}`} className="card-title-link">
                              <strong>{ev.title}</strong>
                            </Link>
                            <div className="muted small-text">
                              {new Date(ev.date).toLocaleDateString()} · {ev.location}
                            </div>
                          </td>
                          <td>
                            {ev.createdBy?.name || 'Unknown'}
                            <div className="muted small-text">{ev.createdBy?.email}</div>
                          </td>
                          <td>
                            <span className={`status ${ev.status === 'published' || !ev.status ? 'status-upcoming' : 'status-cancelled'}`}>
                              {ev.status || 'published'}
                            </span>
                          </td>
                          <td>
                            {ev.reportCount || 0}
                            {ev.reports?.filter((r) => r.status === 'open').map((r) => (
                              <div key={r._id} className="muted small-text">• {r.reason}</div>
                            ))}
                          </td>
                          <td>
                            <div className="actions">
                              {ev.reportCount > 0 && (
                                <button
                                  type="button"
                                  className="btn small secondary"
                                  onClick={() =>
                                    setModal({
                                      type: 'moderateEvent',
                                      id: ev._id,
                                      action: 'dismiss_reports',
                                      title: 'Dismiss reports?',
                                      message: `Dismiss open reports for "${ev.title}"?`,
                                    })
                                  }
                                >
                                  Dismiss
                                </button>
                              )}
                              {ev.status !== 'removed' && (
                                <button
                                  type="button"
                                  className="btn small danger"
                                  onClick={() =>
                                    setModal({
                                      type: 'moderateEvent',
                                      id: ev._id,
                                      action: 'remove',
                                      title: 'Remove event?',
                                      message: `Remove "${ev.title}" from the platform and invalidate active tickets?`,
                                      needsReason: true,
                                    })
                                  }
                                >
                                  Remove
                                </button>
                              )}
                              {(ev.status === 'cancelled' || ev.status === 'removed') && (
                                <button
                                  type="button"
                                  className="btn small secondary"
                                  onClick={() =>
                                    setModal({
                                      type: 'moderateEvent',
                                      id: ev._id,
                                      action: 'restore',
                                      title: 'Restore event?',
                                      message: `Restore "${ev.title}" to published status?`,
                                    })
                                  }
                                >
                                  Restore
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      <ConfirmModal
        open={Boolean(modal)}
        title={modal?.title}
        message={modal?.message}
        confirmLabel="Confirm"
        variant={modal?.action === 'approve' || modal?.action === 'restore' ? 'primary' : 'danger'}
        busy={busy}
        onConfirm={handleConfirm}
        onCancel={() => {
          setModal(null);
          setReason('');
        }}
      >
        {modal?.needsReason && (
          <textarea
            rows="2"
            className="modal-textarea"
            placeholder="Reason (optional)..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
          />
        )}
      </ConfirmModal>
    </div>
  );
}
