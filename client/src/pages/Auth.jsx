import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Auth({ mode }) {
  const isRegister = mode === 'register';
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'attendee' });
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const data = await api(`/auth/${mode}`, { method: 'POST', body: form });
      login(data);
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{isRegister ? 'Create account' : 'Welcome back'}</h2>
      {error && <p className="error">{error}</p>}
      {isRegister && (
        <input name="name" placeholder="Full name" value={form.name} onChange={change} required />
      )}
      <input name="email" type="email" placeholder="Email" value={form.email} onChange={change} required />
      <input name="password" type="password" placeholder="Password (min 6 chars)" value={form.password} onChange={change} required minLength={6} />
      {isRegister && (
        <select name="role" value={form.role} onChange={change}>
          <option value="attendee">Attendee</option>
          <option value="organizer">Organizer</option>
        </select>
      )}
      <button className="btn">{isRegister ? 'Register' : 'Login'}</button>
    </form>
  );
}
