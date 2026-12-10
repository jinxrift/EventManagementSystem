import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function NotificationBell() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api('/notifications?limit=8');
      setItems(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Ignore silent background poll failures
    }
  }, [user]);

  useEffect(() => {
    load();
    if (!user) return undefined;
    const timer = setInterval(load, 45000);
    return () => clearInterval(timer);
  }, [load, user]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  if (!user) return null;

  const markRead = async (id) => {
    try {
      await api(`/notifications/${id}/read`, { method: 'PATCH' });
      setItems((prev) => prev.map((n) => (n._id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await api('/notifications/read-all', { method: 'PATCH' });
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  return (
    <div className="notif-wrapper" ref={containerRef}>
      <button
        type="button"
        className="notif-bell"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 && <span className="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-dropdown" role="region" aria-label="Recent notifications">
          <div className="notif-dropdown-header">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button type="button" className="link-btn" onClick={markAllRead}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="muted notif-empty">You are all caught up.</p>
          ) : (
            <ul className="notif-list">
              {items.map((item) => (
                <li key={item._id} className={item.read ? 'notif-item' : 'notif-item unread'}>
                  <div className="notif-item-body">
                    <div className="notif-item-title">{item.title}</div>
                    <p className="notif-item-msg">{item.message}</p>
                    <div className="notif-item-meta">
                      <span>{new Date(item.createdAt).toLocaleString()}</span>
                      <div className="notif-item-actions">
                        {item.link && (
                          <Link
                            to={item.link}
                            onClick={() => {
                              if (!item.read) markRead(item._id);
                              setOpen(false);
                            }}
                          >
                            View
                          </Link>
                        )}
                        {!item.read && (
                          <button type="button" className="link-btn" onClick={() => markRead(item._id)}>
                            Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="notif-dropdown-footer">
            <Link to="/notifications" onClick={() => setOpen(false)}>
              See all notifications →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
