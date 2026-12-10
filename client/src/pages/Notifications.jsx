import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api('/notifications?limit=50');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id) => {
    try {
      await api(`/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await api('/notifications/read-all', { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const visible = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="dashboard">
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">ACTIVITY FEED</p>
          <h1>Notifications</h1>
          <p className="muted">Updates on registrations, digital tickets, check-ins, and event announcements.</p>
        </div>
        <div className="actions">
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All ({notifications.length})</option>
            <option value="unread">Unread ({unreadCount})</option>
          </select>
          {unreadCount > 0 && (
            <button type="button" className="btn secondary" onClick={markAllRead}>
              Mark all read
            </button>
          )}
        </div>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {loading ? (
        <div className="card loading-card" role="status">Loading notifications…</div>
      ) : visible.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">🔔</div>
          <h2>{filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}</h2>
          <p className="muted">Activity updates will appear here as you register for or manage events.</p>
          <Link to="/" className="btn">Explore events</Link>
        </div>
      ) : (
        <div className="notif-page-list">
          {visible.map((item) => (
            <article className={`card notif-page-card ${item.read ? '' : 'unread'}`} key={item._id}>
              <div className="notif-page-head">
                <strong>{item.title}</strong>
                <span className="muted small-text">{new Date(item.createdAt).toLocaleString()}</span>
              </div>
              <p>{item.message}</p>
              <div className="actions">
                {item.link && (
                  <Link
                    to={item.link}
                    className="btn small secondary"
                    onClick={() => !item.read && markRead(item._id)}
                  >
                    Open
                  </Link>
                )}
                {!item.read && (
                  <button
                    type="button"
                    className="btn small secondary"
                    onClick={() => markRead(item._id)}
                  >
                    Mark as read
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
