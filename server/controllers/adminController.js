const mongoose = require('mongoose');
const User = require('../models/User');
const Event = require('../models/Event');
const Ticket = require('../models/Ticket');
const Review = require('../models/Review');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification, notifyManyUsers } = require('../services/notificationService');

exports.getPlatformStats = asyncHandler(async (_req, res) => {
  const now = new Date();
  const [
    totalUsers,
    attendeeCount,
    organizerCount,
    adminCount,
    pendingOrganizers,
    totalEvents,
    upcomingEvents,
    cancelledEvents,
    reportedEvents,
    activeTickets,
    usedTickets,
    cancelledTickets,
    totalReviews,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: 'attendee' }),
    User.countDocuments({ role: 'organizer' }),
    User.countDocuments({ role: 'admin' }),
    User.countDocuments({ organizerStatus: 'pending' }),
    Event.countDocuments({ status: { $ne: 'removed' } }),
    Event.countDocuments({
      $or: [{ status: 'published' }, { status: { $exists: false } }],
      date: { $gte: now },
    }),
    Event.countDocuments({ status: 'cancelled' }),
    Event.countDocuments({ reportCount: { $gt: 0 }, status: { $ne: 'removed' } }),
    Ticket.countDocuments({ status: 'active' }),
    Ticket.countDocuments({ status: 'used' }),
    Ticket.countDocuments({ status: 'cancelled' }),
    Review.countDocuments(),
  ]);

  res.json({
    users: {
      total: totalUsers,
      attendees: attendeeCount,
      organizers: organizerCount,
      admins: adminCount,
      pendingOrganizers,
    },
    events: {
      total: totalEvents,
      upcoming: upcomingEvents,
      cancelled: cancelledEvents,
      reported: reportedEvents,
    },
    tickets: {
      active: activeTickets,
      used: usedTickets,
      cancelled: cancelledTickets,
      totalIssued: activeTickets + usedTickets + cancelledTickets,
    },
    reviews: { total: totalReviews },
  });
});

exports.listUsers = asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const role = typeof req.query.role === 'string' ? req.query.role : '';
  const filter = {};
  if (role && ['attendee', 'organizer', 'admin'].includes(role)) {
    filter.role = role;
  }
  if (q) {
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const users = await User.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  res.json({ users });
});

exports.updateUserStatus = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid user id');
  }
  if (String(req.params.id) === req.user.id) {
    throw new AppError(400, 'You cannot suspend your own administrator account');
  }
  const { isActive } = req.body;
  if (typeof isActive !== 'boolean') {
    throw new AppError(400, 'isActive boolean is required');
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive } },
    { new: true }
  );
  if (!user) throw new AppError(404, 'User not found');

  res.json({ message: `User ${isActive ? 'activated' : 'suspended'}`, user });
});

exports.listOrganizerApplications = asyncHandler(async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
  const filter =
    status === 'all'
      ? { organizerStatus: { $in: ['pending', 'approved', 'rejected'] } }
      : { organizerStatus: status };

  const applications = await User.find(filter)
    .sort({ 'organizerApplication.appliedAt': -1, createdAt: -1 })
    .lean();

  res.json({ applications });
});

exports.reviewOrganizerApplication = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid user id');
  }
  const { action, rejectionReason = '' } = req.body || {};
  if (!['approve', 'reject'].includes(action)) {
    throw new AppError(400, 'Action must be approve or reject');
  }

  const user = await User.findById(req.params.id);
  if (!user) throw new AppError(404, 'Applicant user not found');
  if (user.role === 'admin') {
    throw new AppError(400, 'Cannot modify administrator role via organizer application');
  }

  if (action === 'approve') {
    user.role = 'organizer';
    user.organizerStatus = 'approved';
    user.organizerApplication = {
      ...(user.organizerApplication?.toObject ? user.organizerApplication.toObject() : user.organizerApplication),
      reviewedAt: new Date(),
      reviewedBy: req.user._id,
      rejectionReason: '',
    };
  } else {
    if (user.role === 'organizer') {
      user.role = 'attendee';
    }
    user.organizerStatus = 'rejected';
    user.organizerApplication = {
      ...(user.organizerApplication?.toObject ? user.organizerApplication.toObject() : user.organizerApplication),
      reviewedAt: new Date(),
      reviewedBy: req.user._id,
      rejectionReason: String(rejectionReason).trim().slice(0, 300),
    };
  }

  await user.save();

  createNotification({
    userId: user._id,
    type: 'organizer_status',
    title: action === 'approve' ? 'Organizer application approved' : 'Organizer application update',
    message:
      action === 'approve'
        ? 'Your organizer application was approved! You can now create and manage events.'
        : `Your organizer application was declined.${rejectionReason ? ` Reason: ${rejectionReason}` : ''}`,
    link: action === 'approve' ? '/create' : '/my-events',
    emailTo: user.email,
  }).catch(() => {});

  res.json({
    message: `Organizer application ${action === 'approve' ? 'approved' : 'rejected'}`,
    user,
  });
});

exports.listAllEvents = asyncHandler(async (req, res) => {
  const filterType = typeof req.query.filter === 'string' ? req.query.filter : 'all';
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const filter = {};
  if (filterType === 'reported') {
    filter.reportCount = { $gt: 0 };
  } else if (filterType === 'cancelled') {
    filter.status = 'cancelled';
  } else if (filterType === 'removed') {
    filter.status = 'removed';
  }

  if (q) {
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: regex }, { location: regex }];
  }

  const events = await Event.find(filter)
    .populate('createdBy', 'name email')
    .populate('reports.reporter', 'name email')
    .sort({ reportCount: -1, createdAt: -1 })
    .limit(200)
    .lean();

  res.json({ events });
});

exports.moderateEvent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const { action, reason = '' } = req.body || {};
  if (!['dismiss_reports', 'cancel', 'remove', 'restore'].includes(action)) {
    throw new AppError(400, 'Invalid moderation action');
  }

  const event = await Event.findById(req.params.id);
  if (!event) throw new AppError(404, 'Event not found');

  if (action === 'dismiss_reports') {
    event.reports = (event.reports || []).map((r) => ({ ...r.toObject(), status: 'dismissed' }));
    event.reportCount = 0;
    await event.save();
    return res.json({ message: 'Open reports dismissed', event });
  }

  if (action === 'restore') {
    event.status = 'published';
    event.cancellationReason = '';
    await event.save();
    return res.json({ message: 'Event restored to published status', event });
  }

  // cancel or remove
  event.status = action === 'remove' ? 'removed' : 'cancelled';
  event.cancellationReason = String(reason).trim() || 'Moderated by platform administrator';
  event.reports = (event.reports || []).map((r) => ({ ...r.toObject(), status: 'resolved' }));
  event.reportCount = 0;
  await event.save();

  await Ticket.updateMany({ event: event._id, status: 'active' }, { $set: { status: 'cancelled' } });

  if (event.attendees.length > 0) {
    notifyManyUsers(event.attendees, {
      type: 'event_cancelled',
      title: `Event ${action === 'remove' ? 'removed' : 'cancelled'}: ${event.title}`,
      message: `${event.title} has been ${action === 'remove' ? 'removed' : 'cancelled'} by platform administration.`,
      link: '/my-tickets',
    }).catch(() => {});
  }

  createNotification({
    userId: event.createdBy,
    type: 'system',
    title: `Event moderated: ${event.title}`,
    message: `Your event "${event.title}" was ${action === 'remove' ? 'removed' : 'cancelled'} by an administrator.${reason ? ` Reason: ${reason}` : ''}`,
    link: '/my-events',
  }).catch(() => {});

  res.json({ message: `Event ${action === 'remove' ? 'removed' : 'cancelled'}`, event });
});
