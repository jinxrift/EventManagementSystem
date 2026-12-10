import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Auth({ mode }) {
  const isRegister = mode === 'register';
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'attendee',
    organization: '',
    reason: '',
    inviteCode: '',
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const change = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const payload = isRegister
        ? {
            name: form.name,
            email: form.email,
            password: form.password,
            role: form.role,
            ...(form.role === 'organizer'
              ? {
                  organization: form.organization,
                  reason: form.reason,
                  inviteCode: form.inviteCode,
                }
              : {}),
          }
        : { email: form.email, password: form.password };

      const data = await api(`/auth/${mode}`, { method: 'POST', body: payload });
      login(data);
      if (data.message && data.user?.organizerStatus === 'pending') {
        setNotice(data.message);
        setTimeout(() => navigate('/my-events'), 1200);
      } else if (data.user?.role === 'admin') {
        navigate('/admin');
      } else {
        navigate('/');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="card form auth-form" onSubmit={submit}>
      <p className="eyebrow">{isRegister ? 'JOIN EVENT MANAGER' : 'SIGN IN'}</p>
      <h2>{isRegister ? 'Create your account' : 'Welcome back'}</h2>
      <p className="muted form-subtitle">
        {isRegister
          ? 'Discover events, claim digital QR passes, or apply to host your own.'
          : 'Access your tickets, registrations, and event dashboards.'}
      </p>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      {isRegister && (
        <label className="field-group">
          <span>Full name</span>
          <input
            name="name"
            placeholder="Alex Rivera"
            value={form.name}
            onChange={change}
            minLength={2}
            maxLength={80}
            required
          />
        </label>
      )}

      <label className="field-group">
        <span>Email address</span>
        <input
          name="email"
          type="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={change}
          required
        />
      </label>

      <label className="field-group">
        <span>Password</span>
        <input
          name="password"
          type="password"
          placeholder="Minimum 6 characters"
          value={form.password}
          onChange={change}
          required
          minLength={6}
        />
      </label>

      {isRegister && (
        <>
          <label className="field-group">
            <span>Account type</span>
            <select name="role" value={form.role} onChange={change}>
              <option value="attendee">Attendee — discover &amp; attend events</option>
              <option value="organizer">Organizer — host events (requires approval or invite)</option>
            </select>
          </label>

          {form.role === 'organizer' && (
            <div className="organizer-apply-box">
              <p className="muted small-text">
                Organizer accounts require administrator approval unless you have an invitation code.
                Your attendee features will be active immediately while reviewed.
              </p>
              <label className="field-group">
                <span>Organization / Community name</span>
                <input
                  name="organization"
                  placeholder="e.g., City Tech Meetup"
                  value={form.organization}
                  onChange={change}
                  maxLength={120}
                  required={!form.inviteCode.trim()}
                />
              </label>
              <label className="field-group">
                <span>What events do you plan to host?</span>
                <textarea
                  name="reason"
                  rows="2"
                  placeholder="Briefly describe your events"
                  value={form.reason}
                  onChange={change}
                  maxLength={500}
                />
              </label>
              <label className="field-group">
                <span>Organizer invitation code (optional)</span>
                <input
                  name="inviteCode"
                  placeholder="Leave blank to apply for admin approval"
                  value={form.inviteCode}
                  onChange={change}
                />
              </label>
            </div>
          )}
        </>
      )}

      <button className="btn" disabled={submitting}>
        {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Login'}
      </button>

      <p className="muted auth-switch">
        {isRegister ? (
          <>
            Already have an account? <Link to="/login">Sign in</Link>
          </>
        ) : (
          <>
            New here? <Link to="/register">Create an account</Link>
          </>
        )}
      </p>
    </form>
  );
}
