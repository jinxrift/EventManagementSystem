import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';

const empty = { title: '', description: '', date: '', location: '', capacity: 100 };

export default function EventForm() {
  const { id } = useParams();
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (!id) return;
    api(`/events/${id}`).then((ev) =>
      setForm({
        title: ev.title,
        description: ev.description,
        date: new Date(ev.date).toISOString().slice(0, 16), // for datetime-local input
        location: ev.location,
        capacity: ev.capacity,
      })
    );
  }, [id]);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(id ? `/events/${id}` : '/events', {
        method: id ? 'PUT' : 'POST',
        body: { ...form, capacity: Number(form.capacity) },
      });
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{id ? 'Edit event' : 'Create event'}</h2>
      {error && <p className="error">{error}</p>}
      <input name="title" placeholder="Title" value={form.title} onChange={change} required />
      <textarea name="description" placeholder="Description" rows="4" value={form.description} onChange={change} />
      <input name="date" type="datetime-local" value={form.date} onChange={change} required />
      <input name="location" placeholder="Location" value={form.location} onChange={change} required />
      <input name="capacity" type="number" min="1" placeholder="Capacity" value={form.capacity} onChange={change} required />
      <button className="btn">{id ? 'Update' : 'Create'}</button>
    </form>
  );
}
