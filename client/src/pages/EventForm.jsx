import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';

const categories = [
  'Technology',
  'Cultural',
  'Sports',
  'Business',
  'Education',
  'Entertainment',
  'Workshop',
  'Other',
];

const empty = {
  title: '',
  description: '',
  date: '',
  location: '',
  capacity: 100,
  category: 'Other',
};

function toLocalDatetimeInput(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export default function EventForm() {
  const { id } = useParams();
  const [form, setForm] = useState(empty);
  const [registeredCount, setRegisteredCount] = useState(0);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    setLoading(true);
    api(`/events/${id}`)
      .then((ev) => {
        if (!active) return;
        setRegisteredCount(ev.attendeeCount || 0);
        setForm({
          title: ev.title || '',
          description: ev.description || '',
          date: toLocalDatetimeInput(ev.date),
          location: ev.location || '',
          capacity: ev.capacity || 100,
          category: ev.category || 'Other',
        });
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const change = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const parsedDate = new Date(form.date);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Please select a valid date and time.');
      return;
    }
    if (!id && parsedDate <= new Date()) {
      setError('New events must be scheduled in the future.');
      return;
    }
    const capacityNum = Number(form.capacity);
    if (!Number.isInteger(capacityNum) || capacityNum < Math.max(1, registeredCount)) {
      setError(
        registeredCount > 0
          ? `Capacity must be at least ${registeredCount} (current registrations).`
          : 'Capacity must be a whole number of at least 1.'
      );
      return;
    }

    setSaving(true);
    try {
      const saved = await api(id ? `/events/${id}` : '/events', {
        method: id ? 'PUT' : 'POST',
        body: {
          title: form.title.trim(),
          description: form.description.trim(),
          date: parsedDate.toISOString(),
          location: form.location.trim(),
          category: form.category,
          capacity: capacityNum,
        },
      });
      navigate(`/events/${saved._id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="card loading-card" role="status">
        Loading event details…
      </div>
    );
  }

  return (
    <form className="card form event-form" onSubmit={submit}>
      <div className="form-header-row">
        <div>
          <p className="eyebrow">{id ? 'UPDATE EVENT' : 'HOST AN EVENT'}</p>
          <h2>{id ? 'Edit event' : 'Create new event'}</h2>
        </div>
        <Link to="/my-events" className="btn small secondary">
          Back to My Events
        </Link>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <label className="field-group">
        <span>Event title</span>
        <input
          name="title"
          placeholder="e.g., Annual Developer Summit"
          value={form.title}
          onChange={change}
          minLength={3}
          maxLength={140}
          required
        />
      </label>

      <label className="field-group">
        <span>Description</span>
        <textarea
          name="description"
          placeholder="Share agenda, speakers, and what attendees should expect..."
          rows="4"
          value={form.description}
          onChange={change}
          maxLength={3000}
        />
      </label>

      <div className="form-two-col">
        <label className="field-group">
          <span>Date &amp; time</span>
          <input name="date" type="datetime-local" value={form.date} onChange={change} required />
        </label>

        <label className="field-group">
          <span>Category</span>
          <select name="category" value={form.category} onChange={change} aria-label="Event category">
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="form-two-col">
        <label className="field-group">
          <span>Location / Venue</span>
          <input
            name="location"
            placeholder="Convention Center, Hall B or Online"
            value={form.location}
            onChange={change}
            maxLength={200}
            required
          />
        </label>

        <label className="field-group">
          <span>
            Capacity {registeredCount > 0 ? `(min ${registeredCount} registered)` : ''}
          </span>
          <input
            name="capacity"
            type="number"
            min={Math.max(1, registeredCount)}
            max={100000}
            placeholder="Capacity"
            value={form.capacity}
            onChange={change}
            required
          />
        </label>
      </div>

      <div className="actions">
        <button className="btn" disabled={saving}>
          {saving ? 'Saving…' : id ? 'Save changes' : 'Publish event'}
        </button>
        <Link to="/my-events" className="btn secondary">
          Cancel
        </Link>
      </div>
    </form>
  );
}
