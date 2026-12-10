const mongoose = require('mongoose');
const Event = require('../models/Event');
const Review = require('../models/Review');
const Ticket = require('../models/Ticket');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

async function recalculateEventRating(eventId) {
  const stats = await Review.aggregate([
    { $match: { event: new mongoose.Types.ObjectId(eventId) } },
    {
      $group: {
        _id: '$event',
        averageRating: { $avg: '$rating' },
        reviewCount: { $sum: 1 },
      },
    },
  ]);

  const averageRating = stats[0] ? Math.round(stats[0].averageRating * 10) / 10 : 0;
  const reviewCount = stats[0] ? stats[0].reviewCount : 0;
  await Event.updateOne({ _id: eventId }, { $set: { averageRating, reviewCount } });
  return { averageRating, reviewCount };
}

exports.listEventReviews = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const event = await Event.findById(req.params.id).select('averageRating reviewCount status');
  if (!event || event.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }

  const reviews = await Review.find({ event: event._id })
    .populate('attendee', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of reviews) {
    if (distribution[r.rating] !== undefined) {
      distribution[r.rating] += 1;
    }
  }

  res.json({
    averageRating: event.averageRating || 0,
    reviewCount: event.reviewCount || reviews.length,
    distribution,
    reviews,
  });
});

exports.createEventReview = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid event id');
  }
  const rating = Number(req.body.rating);
  const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new AppError(400, 'Rating must be an integer between 1 and 5');
  }
  if (comment.length > 1000) {
    throw new AppError(400, 'Review comment must be 1000 characters or fewer');
  }

  const event = await Event.findById(req.params.id).select('date status createdBy attendees');
  if (!event || event.status === 'removed') {
    throw new AppError(404, 'Event not found');
  }
  if (event.status === 'cancelled') {
    throw new AppError(400, 'Cannot review a cancelled event');
  }
  if (new Date(event.date) >= new Date()) {
    throw new AppError(400, 'Reviews can only be submitted after the event has occurred');
  }
  if (String(event.createdBy) === req.user.id) {
    throw new AppError(403, 'Organizers cannot review their own events');
  }

  const isRegistered = (event.attendees || []).some((id) => String(id) === req.user.id);
  const hasTicket = await Ticket.exists({
    event: event._id,
    attendee: req.user._id,
    status: { $in: ['active', 'used'] },
  });

  if (!isRegistered && !hasTicket) {
    throw new AppError(403, 'Only attendees who registered for this event can leave a review');
  }

  const existing = await Review.findOne({ event: event._id, attendee: req.user._id });
  if (existing) {
    throw new AppError(409, 'You have already reviewed this event');
  }

  const review = await Review.create({
    event: event._id,
    attendee: req.user._id,
    rating,
    comment,
  });
  await review.populate('attendee', 'name');
  const summary = await recalculateEventRating(event._id);

  res.status(201).json({
    review,
    ...summary,
  });
});

exports.deleteEventReview = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.reviewId)) {
    throw new AppError(400, 'Invalid identifier');
  }
  const review = await Review.findOne({ _id: req.params.reviewId, event: req.params.id });
  if (!review) {
    throw new AppError(404, 'Review not found');
  }
  if (String(review.attendee) !== req.user.id && req.user.role !== 'admin') {
    throw new AppError(403, 'Not authorized to delete this review');
  }

  await review.deleteOne();
  const summary = await recalculateEventRating(req.params.id);
  res.json({ message: 'Review deleted', ...summary });
});
