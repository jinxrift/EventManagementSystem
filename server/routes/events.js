const router = require('express').Router();
const Event = require('../models/Event');
const { protect, organizerOnly } = require('../middleware/auth');

// List all events (public)
router.get('/', async (req, res) => {
  const events = await Event.find().sort({ date: 1 }).populate('createdBy', 'name');
  res.json(events);
});

// Single event (public)
router.get('/:id', async (req, res) => {
  const event = await Event.findById(req.params.id).populate('createdBy', 'name');
  if (!event) return res.status(404).json({ message: 'Event not found' });
  res.json(event);
});

// Create (organizer)
router.post('/', protect, organizerOnly, async (req, res) => {
  try {
    const { title, description, date, location, capacity } = req.body;
    const event = await Event.create({
      title, description, date, location, capacity, createdBy: req.user.id,
    });
    res.status(201).json(event);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

// Update (owner only)
router.put('/:id', protect, organizerOnly, async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ message: 'Event not found' });
  if (String(event.createdBy) !== req.user.id)
    return res.status(403).json({ message: 'Not your event' });

  const { title, description, date, location, capacity } = req.body;
  Object.assign(event, { title, description, date, location, capacity });
  await event.save();
  res.json(event);
});

// Delete (owner only)
router.delete('/:id', protect, organizerOnly, async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ message: 'Event not found' });
  if (String(event.createdBy) !== req.user.id)
    return res.status(403).json({ message: 'Not your event' });
  await event.deleteOne();
  res.json({ message: 'Event deleted' });
});

// RSVP
router.post('/:id/register', protect, async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ message: 'Event not found' });
  if (event.attendees.some((a) => String(a) === req.user.id))
    return res.status(400).json({ message: 'Already registered' });
  if (event.attendees.length >= event.capacity)
    return res.status(400).json({ message: 'Event is full' });
  event.attendees.push(req.user.id);
  await event.save();
  res.json(event);
});

// Cancel RSVP
router.delete('/:id/register', protect, async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ message: 'Event not found' });
  event.attendees = event.attendees.filter((a) => String(a) !== req.user.id);
  await event.save();
  res.json(event);
});

module.exports = router;
