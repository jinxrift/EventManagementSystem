const mongoose = require('mongoose');
const Event = require('../models/Event');
const { EVENT_CATEGORIES } = require('../models/Event');
const Ticket = require('../models/Ticket');
const Review = require('../models/Review');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ensureActiveTicket } = require('../utils/tickets');
const { createNotification, notifyManyUsers } = require('../services/notificationService');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function decoratePublicEvent(ev, currentUserId) {
  const attendees = Array.isArray(ev.attendees) ? ev.attendees : [];
  const attendeeCount = attendees.length;
  const isRegistered = currentUserId
    ? attendees.some((a) => String(a?._id || a) === String(currentUserId))
    : false;
  return {
    _id: ev._id,
    title: ev.title,
    description: ev.description,
    date: ev.date,
    location: ev.location,
    category: ev.category || 'Other',
    capacity: ev.capacity,
    status: ev.status || 'published',
    cancellationReason: ev.cancellationReason || '',
    createdBy: ev.createdBy,
    attendeeCount,
    spotsRemaining: Math.max(0, (ev.capacity || 0) - attendeeCount),
    isRegistered,
    averageRating: ev.averageRating || 0,
    reviewCount: ev.reviewCount || 0,
    createdAt: ev.createdAt,
    updatedAt: ev.updatedAt,
  };
}

exports.myEvents = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).select('role organizerStatus');
  if (!user) throw new AppError(401, 'User account not found');

  if (user.role === 'organizer' || user.role === 'admin') {
    const events = await Event.find({
      createdBy: user._id,
      status: { $ne: 'removed' },
    })
      .sort({ date: 1 })
      .populate('createdBy', 'name')
      .lean();

    const eventIds = events.map((e) => e._id);
    const ticketAgg = eventIds.length
      ? await Ticket.aggregate([
          { $match: { event: { $in: eventIds } } },
          { $group: { _id: { event: '$event', status: '$status' }, count: { $sum: 1 } } },
        ])
      : [];

    const statsByEvent = new Map();
    for (const row of ticketAgg) {
      const key = String(row._id.event);
      if (!statsByEvent.has(key)) statsByEvent.set(key, { active: 0, used: 0, cancelled: 0 });
      statsByEvent.get(key)[row._id.status] = row.count;
    }

    const enriched = events.map((ev) => {
      const counts = statsByEvent.get(String(ev._id)) || { active: 0, used: 0, cancelled: 0 };
      const attendeeCount = ev.attendees?.length || 0;
      return {
        ...decoratePublicEvent(ev, user._id),
        checkedInCount: counts.used,
        pendingCheckInCount: Math.max(0, attendeeCount - counts.used),
      };
    });

    return res.json({ role: user.role, events: enriched });
  }

  // Attendee view: include events the user is registered for or holds an active/used ticket for.
  const tickets = await Ticket.find({
    attendee: user._id,
    status: { $in: ['active', 'used'] },
  })
    .sort({ issuedAt: -1 })
    .lean();

  const ticketByEvent = new Map();
  for (const t of tickets) {
    const key = String(t.event);
    if (!ticketByEvent.has(key)) ticketByEvent.set(key, t);
  }

  const events = await Event.find({
    $or: [{ attendees: user._id }, { _id: { $in: tickets.map((t) => t.event) } }],
    status: { $ne: 'removed' },
  })
    .sort({ date: 1 })
    .populate('createdBy', 'name')
    .lean();

  const enriched = events.map((ev) => {
    const t = ticketByEvent.get(String(ev._id));
    return {
      ...decoratePublicEvent(ev, user._id),
      ticket: t
        ? {
            _id: t._id,
            ticketId: t.ticketId,
            status: t.status,
            checkedInAt: t.checkedInAt,
          }
        : null,
    };
  });

  res.json({ role: user.role, events: enriched });
});

exports.listEvents = asyncHandler(async (req, res) => {
  const {
    q = '',
    category = '',
    location = '',
    date = 'all',
    sort = 'upcoming',
    page = '1',
    limit = '9',
  } = req.query;

  if (typeof q !== 'string' || q.length > 120 || typeof location !== 'string' || location.length > 120) {
    throw new AppError(400, 'Search and location must be 120 characters or fewer');
  }
  if (typeof category !== 'string' || (category && !EVENT_CATEGORIES.includes(category))) {
    throw new AppError(400, 'Invalid category');
  }
  if (!['all', 'upcoming', 'past'].includes(date)) {
    throw new AppError(400, 'Invalid date filter');
  }
  if (!['upcoming', 'latest', 'alphabetical', 'popular', 'rating'].includes(sort)) {
    throw new AppError(400, 'Invalid sort option');
  }

  const pageNum = Number(page);
  const pageSize = Number(limit);
  if (!Number.isInteger(pageNum) || pageNum < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    throw new AppError(400, 'Page must be positive and limit must be between 1 and 50');
  }

  const now = new Date();
  const andConditions = [{ $or: [{ status: 'published' }, { status: { $exists: false } }] }];

  if (q.trim()) {
    const term = new RegExp(escapeRegex(q.trim()), 'i');
    andConditions.push({ $or: [{ title: term }, { description: term }, { location: term }] });
  }
  if (category === 'Other') {
    andConditions.push({
      $or: [{ category: 'Other' }, { category: { $exists: false } }, { category: null }],
    });
  } else if (category) {
    andConditions.push({ category });
  }
  if (location.trim()) {
    andConditions.push({ location: new RegExp(escapeRegex(location.trim()), 'i') });
  }
  if (date === 'upcoming') {
    andConditions.push({ date: { $gte: now } });
  } else if (date === 'past') {
    andConditions.push({ date: { $lt: now } });
  }

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const total = await Event.countDocuments(filter);
  const offset = (pageNum - 1) * pageSize;

  let events;
  if (sort === 'upcoming' || sort === 'popular') {
    const addField =
      sort === 'upcoming'
        ? { _sortRank: { $cond: [{ $gte: ['$date', now] }, 0, 1] } }
        : { _sortRank: { $size: { $ifNull: ['$attendees', []] } } };
    const order =
      sort === 'upcoming' ? { _sortRank: 1, date: 1, _id: 1 } : { _sortRank: -1, date: 1, _id: 1 };

    events = await Event.aggregate([
      { $match: filter },
      { $addFields: addField },
      { $sort: order },
      { $skip: offset },
      { $limit: pageSize },
      { $project: { _sortRank: 0 } },
    ]);
    events = await Event.populate(events, { path: 'createdBy', select: 'name' });
  } else {
    const order =
      sort === 'latest'
        ? { createdAt: -1, _id: -1 }
        : sort === 'rating'
        ? { averageRating: -1, reviewCount: -1, date: -1 }
        : { title: 1, _id: 1 };
    events = await Event.find(filter)
      .sort(order)
      .skip(offset)
      .limit(pageSize)
      .populate('createdBy', 'name')
      .lean();
  }

  const currentUserId = req.user?.id || null;
  res.json({
    events: events.map((ev) => decoratePublicEvent(ev, currentUserId)),
    total,
    page: pageNum,
    limit: pageSize,
    pages: Math.ceil(total / pageSize),
  });
});

exports.getEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const event = await Event.findById(req.params.id).populate('createdBy', 'name').lean();
  if (!event || (event.status === 'removed' && req.user?.role !== 'admin')) {
    throw new AppError(404, 'Event not found');
  }

  const base = decoratePublicEvent(event, req.user?.id || null);
  let userTicket = null;
  let hasReviewed = false;
  let canReview = false;

  if (req.user) {
    const ticket = await Ticket.findOne({
      event: event._id,
      attendee: req.user._id,
      status: { $in: ['active', 'used'] },
    })
      .select('_id ticketId status issuedAt checkedInAt')
      .lean();
    if (ticket) {
      userTicket = ticket;
    }

    const existingReview = await Review.exists({ event: event._id, attendee: req.user._id });
    hasReviewed = Boolean(existingReview);

    const isPast = new Date(event.date) < new Date();
    const isOwner = String(event.createdBy?._id || event.createdBy) === req.user.id;
    const attendedOrRegistered = base.isRegistered || Boolean(ticket);
    canReview =
      isPast &&
      (event.status || 'published') === 'published' &&
      !isOwner &&
      attendedOrRegistered &&
      !hasReviewed;
  }

  res.json({
    ...base,
    userTicket,
    hasReviewed,
    canReview,
  });
});

exports.createEvent = asyncHandler(async (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  const location = typeof req.body.location === 'string' ? req.body.location.trim() : '';
  const category = req.body.category || 'Other';
  const capacity = Number(req.body.capacity ?? 100);
  const parsedDate = new Date(req.body.date);

  if (!title || title.length < 3) throw new AppError(400, 'Event title must be at least 3 characters');
  if (!location) throw new AppError(400, 'Event location is required');
  if (Number.isNaN(parsedDate.getTime())) throw new AppError(400, 'Please provide a valid event date and time');
  if (parsedDate <= new Date()) throw new AppError(400, 'New events must be scheduled in the future');
  if (!EVENT_CATEGORIES.includes(category)) throw new AppError(400, 'Invalid category');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000) {
    throw new AppError(400, 'Capacity must be a whole number between 1 and 100,000');
  }

  const event = await Event.create({
    title,
    description,
    date: parsedDate,
    location,
    capacity,
    category,
    createdBy: req.user._id,
    status: 'published',
  });

  res.status(201).json(decoratePublicEvent(event.toObject(), req.user.id));
});

exports.updateEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const event = await Event.findById(req.params.id);
  if (!event || event.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }
  if (String(event.createdBy) !== req.user.id && req.user.role !== 'admin') {
    throw new AppError(403, 'Not your event');
  }
  if (event.status === 'cancelled') {
    throw new AppError(400, 'Cancelled events cannot be edited');
  }

  const title = req.body.title !== undefined ? String(req.body.title).trim() : event.title;
  const description =
    req.body.description !== undefined ? String(req.body.description).trim() : event.description;
  const location = req.body.location !== undefined ? String(req.body.location).trim() : event.location;
  const category = req.body.category !== undefined ? req.body.category : event.category || 'Other';
  const capacity = req.body.capacity !== undefined ? Number(req.body.capacity) : event.capacity;
  const parsedDate = req.body.date !== undefined ? new Date(req.body.date) : event.date;

  if (!title || title.length < 3) throw new AppError(400, 'Event title must be at least 3 characters');
  if (!location) throw new AppError(400, 'Event location is required');
  if (Number.isNaN(parsedDate.getTime())) throw new AppError(400, 'Invalid event date');
  if (!EVENT_CATEGORIES.includes(category)) throw new AppError(400, 'Invalid category');
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new AppError(400, 'Capacity must be a positive whole number');
  }

  const currentCount = event.attendees.length;
  if (capacity < currentCount) {
    throw new AppError(
      400,
      `Capacity cannot be less than current registered attendees (${currentCount})`
    );
  }

  const significantChange =
    title !== event.title ||
    location !== event.location ||
    parsedDate.getTime() !== new Date(event.date).getTime();

  event.title = title;
  event.description = description;
  event.location = location;
  event.category = category;
  event.capacity = capacity;
  event.date = parsedDate;
  await event.save();

  if (significantChange && event.attendees.length > 0) {
    notifyManyUsers(event.attendees, {
      type: 'event_updated',
      title: `Event updated: ${event.title}`,
      message: `${event.title} details were updated. Scheduled for ${new Date(event.date).toLocaleString()} at ${event.location}.`,
      link: `/events/${event._id}`,
      metadata: { eventId: String(event._id) },
    }).catch(() => {});
  }

  res.json(decoratePublicEvent(event.toObject(), req.user.id));
});

exports.cancelEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const event = await Event.findById(req.params.id);
  if (!event || event.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }
  if (String(event.createdBy) !== req.user.id && req.user.role !== 'admin') {
    throw new AppError(403, 'Not your event');
  }
  if (event.status === 'cancelled') {
    return res.json({ message: 'Event is already cancelled', event });
  }

  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  event.status = 'cancelled';
  event.cancellationReason = reason;
  await event.save();

  await Ticket.updateMany(
    { event: event._id, status: 'active' },
    { $set: { status: 'cancelled' } }
  );

  if (event.attendees.length > 0) {
    notifyManyUsers(event.attendees, {
      type: 'event_cancelled',
      title: `Event cancelled: ${event.title}`,
      message: reason
        ? `${event.title} has been cancelled (${reason}). Your ticket has been invalidated.`
        : `${event.title} has been cancelled by the organizer. Your ticket has been invalidated.`,
      link: `/my-tickets`,
      metadata: { eventId: String(event._id) },
    }).catch(() => {});
  }

  res.json({ message: 'Event cancelled and active tickets invalidated', event });
});

exports.deleteEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const event = await Event.findById(req.params.id);
  if (!event) throw new AppError(404, 'Event not found');
  if (String(event.createdBy) !== req.user.id && req.user.role !== 'admin') {
    throw new AppError(403, 'Not your event');
  }

  if (event.attendees.length > 0 && new Date(event.date) > new Date()) {
    notifyManyUsers(event.attendees, {
      type: 'event_cancelled',
      title: `Event removed: ${event.title}`,
      message: `${event.title} was deleted by the organizer and is no longer taking place.`,
      link: `/`,
    }).catch(() => {});
  }

  await Ticket.deleteMany({ event: event._id });
  await Review.deleteMany({ event: event._id });
  await event.deleteOne();
  res.json({ message: 'Event deleted' });
});

exports.registerForEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.user.id)) {
    throw new AppError(400, 'Invalid event or user id');
  }
  const attendee = await User.findById(req.user.id).select('role email name');
  if (!attendee || attendee.role !== 'attendee') {
    throw new AppError(403, 'Only attendees can register for events');
  }

  const targetEvent = await Event.findById(req.params.id).select('date status capacity attendees title');
  if (!targetEvent || targetEvent.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }
  if (targetEvent.status === 'cancelled') {
    throw new AppError(400, 'Cannot register for a cancelled event');
  }
  if (new Date(targetEvent.date) <= new Date()) {
    throw new AppError(400, 'Registration is closed because this event has already started or ended');
  }

  const event = await Event.findOneAndUpdate(
    {
      _id: req.params.id,
      status: { $nin: ['cancelled', 'removed'] },
      date: { $gt: new Date() },
      attendees: { $ne: attendee._id },
      $expr: { $lt: [{ $size: { $ifNull: ['$attendees', []] } }, '$capacity'] },
    },
    { $addToSet: { attendees: attendee._id } },
    { new: true }
  );

  if (!event) {
    const existing = await Event.findById(req.params.id);
    if (!existing || existing.status === 'removed') throw new AppError(404, 'Event not found');
    if (existing.status === 'cancelled') throw new AppError(400, 'Event has been cancelled');
    if (new Date(existing.date) <= new Date()) throw new AppError(400, 'Registration is closed for past events');
    if (!existing.attendees.some((id) => String(id) === String(attendee._id))) {
      if (existing.attendees.length >= existing.capacity) {
        throw new AppError(400, 'Event is full');
      }
      throw new AppError(409, 'Could not complete registration; please try again');
    }

    const { ticket } = await ensureActiveTicket(existing._id, attendee._id);
    return res.json({
      message: 'You are already registered. Your ticket is ready.',
      alreadyRegistered: true,
      ticket: { _id: ticket._id, ticketId: ticket.ticketId },
    });
  }

  let ticketResult;
  try {
    ticketResult = await ensureActiveTicket(event._id, attendee._id);
  } catch (ticketError) {
    await Event.updateOne({ _id: event._id, attendees: attendee._id }, { $pull: { attendees: attendee._id } });
    throw ticketError;
  }

  const { ticket } = ticketResult;
  const stillRegistered = await Event.exists({ _id: event._id, attendees: attendee._id });
  if (!stillRegistered) {
    await Ticket.updateOne({ _id: ticket._id, status: 'active' }, { $set: { status: 'cancelled' } });
    throw new AppError(409, 'Registration was cancelled before the ticket could be issued');
  }

  createNotification({
    userId: attendee._id,
    type: 'ticket_issued',
    title: `Registration confirmed: ${event.title}`,
    message: `Your digital ticket (${ticket.ticketId}) for ${event.title} is ready.`,
    link: `/my-tickets#ticket-${ticket._id}`,
    emailTo: attendee.email,
    metadata: { eventId: String(event._id), ticketId: ticket.ticketId },
  }).catch(() => {});

  res.status(201).json({
    message: 'Registration confirmed. Your digital ticket is ready.',
    ticket: { _id: ticket._id, ticketId: ticket.ticketId },
  });
});

exports.cancelRegistration = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const event = await Event.findById(req.params.id);
  if (!event || event.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }
  if (new Date(event.date) <= new Date()) {
    throw new AppError(400, 'Past events cannot be cancelled');
  }

  const usedTicket = await Ticket.exists({
    event: event._id,
    attendee: req.user._id,
    status: 'used',
  });
  if (usedTicket) {
    throw new AppError(400, 'Cannot cancel registration after your ticket has been checked in');
  }

  await Event.updateOne({ _id: event._id }, { $pull: { attendees: req.user._id } });
  const cancelRes = await Ticket.updateMany(
    { event: event._id, attendee: req.user._id, status: 'active' },
    { $set: { status: 'cancelled' } }
  );

  if (cancelRes.modifiedCount > 0) {
    createNotification({
      userId: req.user._id,
      type: 'cancellation',
      title: `Registration cancelled: ${event.title}`,
      message: `Your registration and digital ticket for ${event.title} have been cancelled.`,
      link: `/events/${event._id}`,
      emailTo: req.user.email,
    }).catch(() => {});
  }

  res.json({ message: 'Registration cancelled and ticket invalidated' });
});

exports.getEventAttendees = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const event = await Event.findById(req.params.id)
    .select('title date location capacity createdBy attendees status')
    .lean();
  if (!event || event.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }

  const isOwner = String(event.createdBy) === req.user.id;
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw new AppError(403, 'Not authorized to view attendees for this event');
  }

  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';

  const tickets = await Ticket.find({ event: event._id })
    .populate('attendee', 'name email')
    .sort({ issuedAt: -1 })
    .lean();

  let records = tickets.map((t) => ({
    _id: t._id,
    ticketId: t.ticketId,
    status: t.status,
    issuedAt: t.issuedAt,
    checkedInAt: t.checkedInAt,
    attendee: t.attendee
      ? { _id: t.attendee._id, name: t.attendee.name, email: t.attendee.email }
      : { name: 'Unknown User', email: '' },
  }));

  const summary = {
    capacity: event.capacity,
    registered: records.filter((r) => r.status === 'active' || r.status === 'used').length,
    checkedIn: records.filter((r) => r.status === 'used').length,
    pending: records.filter((r) => r.status === 'active').length,
    cancelled: records.filter((r) => r.status === 'cancelled').length,
  };
  summary.attendanceRate =
    summary.registered > 0 ? Math.round((summary.checkedIn / summary.registered) * 100) : 0;

  if (statusFilter && statusFilter !== 'all') {
    if (statusFilter === 'pending') {
      records = records.filter((r) => r.status === 'active');
    } else if (['active', 'used', 'cancelled'].includes(statusFilter)) {
      records = records.filter((r) => r.status === statusFilter);
    }
  }

  if (search) {
    records = records.filter(
      (r) =>
        r.attendee.name.toLowerCase().includes(search) ||
        r.attendee.email.toLowerCase().includes(search) ||
        r.ticketId.toLowerCase().includes(search)
    );
  }

  res.json({
    event: {
      _id: event._id,
      title: event.title,
      date: event.date,
      location: event.location,
      capacity: event.capacity,
      status: event.status || 'published',
    },
    summary,
    attendees: records,
  });
});

exports.reportEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 5 || reason.length > 500) {
    throw new AppError(400, 'Please provide a report reason between 5 and 500 characters');
  }

  const event = await Event.findById(req.params.id);
  if (!event || event.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }
  if (String(event.createdBy) === req.user.id) {
    throw new AppError(400, 'You cannot report your own event');
  }

  const alreadyReported = (event.reports || []).some(
    (r) => String(r.reporter) === req.user.id && r.status === 'open'
  );
  if (alreadyReported) {
    throw new AppError(409, 'You have already submitted an open report for this event');
  }

  event.reports.push({ reporter: req.user._id, reason, status: 'open' });
  event.reportCount = event.reports.filter((r) => r.status === 'open').length;
  await event.save();

  const admins = await User.find({ role: 'admin', isActive: { $ne: false } }).select('_id').lean();
  if (admins.length > 0) {
    notifyManyUsers(
      admins.map((a) => a._id),
      {
        type: 'system',
        title: `Event reported: ${event.title}`,
        message: `${req.user.name} reported "${event.title}": ${reason}`,
        link: '/admin',
      }
    ).catch(() => {});
  }

  res.status(201).json({ message: 'Report submitted for administrator review.' });
});
