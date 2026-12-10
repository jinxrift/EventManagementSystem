import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { CategoryBreakdownChart, EventPerformanceChart } from '../components/AnalyticsCharts.jsx';

export default function OrganizerAnalytics() {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/analytics/organizer')
      .then((data) => setAnalytics(data))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="card loading-card" role="status">
        Calculating organizer analytics…
      </div>
    );
  }

  if (error) {
    return <p className="error" role="alert">{error}</p>;
  }

  const { summary, upcomingSummary, pastSummary, categoryBreakdown, events } = analytics;

  return (
    <div className="dashboard">
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">PERFORMANCE INSIGHTS</p>
          <h1>Organizer Analytics</h1>
          <p className="muted">Live registration, capacity utilization, and check-in performance from your database.</p>
        </div>
        <div className="actions">
          <Link to="/my-events" className="btn secondary">My Events</Link>
          <Link to="/create" className="btn">+ New Event</Link>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="card kpi-card">
          <span className="kpi-label">Events Created</span>
          <strong className="kpi-value">{summary.totalEvents}</strong>
          <span className="muted small-text">
            {summary.upcomingEvents} upcoming · {summary.pastEvents} past
          </span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Total Registrations</span>
          <strong className="kpi-value">{summary.totalRegistrations}</strong>
          <span className="muted small-text">Out of {summary.totalCapacity} total seats</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Attendees Checked In</span>
          <strong className="kpi-value kpi-good">{summary.totalCheckedIn}</strong>
          <span className="muted small-text">{summary.pendingCheckIns} pending</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">Attendance Rate</span>
          <strong className="kpi-value">{summary.attendancePercentage}%</strong>
          <span className="muted small-text">Capacity utilization: {summary.capacityUtilization}%</span>
        </div>
      </div>

      <div className="analytics-two-col">
        <section className="card">
          <h2>Upcoming Events Snapshot</h2>
          <p className="muted">
            {upcomingSummary.count} active upcoming events · {upcomingSummary.registrations} /{' '}
            {upcomingSummary.capacity} seats filled
          </p>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${
                  upcomingSummary.capacity > 0
                    ? Math.round((upcomingSummary.registrations / upcomingSummary.capacity) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
        </section>

        <section className="card">
          <h2>Historical Event Performance</h2>
          <p className="muted">
            {pastSummary.count} completed events · {pastSummary.checkedIn} /{' '}
            {pastSummary.registrations} attendees checked in ({pastSummary.attendancePercentage}%)
          </p>
          <div className="progress-track">
            <div
              className="progress-fill fill-checkedin"
              style={{ width: `${pastSummary.attendancePercentage}%` }}
            />
          </div>
        </section>
      </div>

      <div className="analytics-two-col">
        <section className="card">
          <h2>Event-Wise Registration &amp; Check-In</h2>
          <EventPerformanceChart events={events} />
        </section>

        <section className="card">
          <h2>Performance by Category</h2>
          <CategoryBreakdownChart categories={categoryBreakdown} />
        </section>
      </div>

      <section className="card">
        <h2>Event Breakdown</h2>
        {events.length === 0 ? (
          <p className="muted">Create your first event to see event-wise metrics.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Registrations</th>
                  <th>Utilization</th>
                  <th>Checked In</th>
                  <th>Attendance %</th>
                  <th>Rating</th>
                  <th>Manage</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev._id}>
                    <td>
                      <Link to={`/events/${ev._id}`} className="card-title-link">
                        <strong>{ev.title}</strong>
                      </Link>
                    </td>
                    <td>{new Date(ev.date).toLocaleDateString()}</td>
                    <td>
                      <span
                        className={`status ${
                          ev.status === 'cancelled'
                            ? 'status-cancelled'
                            : ev.isPast
                            ? 'status-past'
                            : 'status-upcoming'
                        }`}
                      >
                        {ev.status === 'cancelled' ? 'Cancelled' : ev.isPast ? 'Past' : 'Upcoming'}
                      </span>
                    </td>
                    <td>{ev.registered} / {ev.capacity}</td>
                    <td>{ev.capacityUtilization}%</td>
                    <td>{ev.checkedIn}</td>
                    <td>{ev.attendanceRate}%</td>
                    <td>{ev.reviewCount > 0 ? `${ev.averageRating} ★ (${ev.reviewCount})` : '—'}</td>
                    <td>
                      <Link to={`/organizer/events/${ev._id}/attendees`} className="btn small secondary">
                        Roster
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
