const mongoose = require('mongoose');
const Ticket = require('../models/Ticket');
const AppError = require('../utils/AppError');
const { parseVerificationInput } = require('../utils/tickets');
const { createNotification } = require('./notificationService');

async function verifyAndCheckInTicket({
  qrData,
  token,
  ticketId,
  eventId,
  dryRun = false,
  verifierUser,
}) {
  const parsed = parseVerificationInput({ qrData, token, ticketId });

  if (!parsed.token && !parsed.ticketId) {
    throw new AppError(400, 'Provide a QR code payload, verification token, or ticket ID');
  }

  let query = null;
  if (parsed.token && parsed.ticketId) {
    query = { ticketId: parsed.ticketId, verificationToken: parsed.token };
  } else if (parsed.token) {
    query = { verificationToken: parsed.token };
  } else {
    query = { ticketId: parsed.ticketId };
  }

  const ticket = await Ticket.findOne(query)
    .populate('event', 'title date location category createdBy status')
    .populate('attendee', 'name email');

  if (!ticket) {
    throw new AppError(404, 'Ticket not found or verification token is invalid');
  }

  if (!ticket.event) {
    throw new AppError(404, 'Associated event no longer exists');
  }

  const isOwner = String(ticket.event.createdBy) === verifierUser.id;
  const isAdmin = verifierUser.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw new AppError(403, 'You are not authorized to verify tickets for this event');
  }

  if (eventId) {
    if (!mongoose.isValidObjectId(eventId)) {
      throw new AppError(400, 'Invalid event identifier');
    }
    if (String(ticket.event._id) !== String(eventId)) {
      throw new AppError(400, 'This ticket belongs to a different event');
    }
  }

  if (ticket.event.status === 'cancelled' || ticket.event.status === 'removed') {
    throw new AppError(400, 'Cannot check in: this event has been cancelled');
  }

  const sanitizedTicket = {
    _id: ticket._id,
    ticketId: ticket.ticketId,
    status: ticket.status,
    issuedAt: ticket.issuedAt,
    checkedInAt: ticket.checkedInAt,
    event: {
      _id: ticket.event._id,
      title: ticket.event.title,
      date: ticket.event.date,
      location: ticket.event.location,
      category: ticket.event.category,
    },
    attendee: ticket.attendee
      ? {
          _id: ticket.attendee._id,
          name: ticket.attendee.name,
          email: ticket.attendee.email,
        }
      : null,
  };

  if (ticket.status === 'cancelled') {
    throw new AppError(400, 'Ticket is cancelled and invalid for entry', { ticket: sanitizedTicket });
  }

  if (ticket.status === 'used') {
    throw new AppError(409, 'Ticket has already been checked in', { ticket: sanitizedTicket });
  }

  if (dryRun) {
    return {
      valid: true,
      checkedIn: false,
      message: 'Ticket is valid and ready for check-in',
      ticket: sanitizedTicket,
    };
  }

  // Atomic status transition prevents concurrent double check-ins.
  const updated = await Ticket.findOneAndUpdate(
    { _id: ticket._id, status: 'active' },
    { $set: { status: 'used', checkedInAt: new Date(), checkedInBy: verifierUser._id } },
    { new: true }
  );

  if (!updated) {
    const latest = await Ticket.findById(ticket._id).select('status checkedInAt');
    throw new AppError(409, 'Ticket has already been checked in', {
      ticket: { ...sanitizedTicket, status: latest?.status || 'used', checkedInAt: latest?.checkedInAt || null },
    });
  }

  sanitizedTicket.status = updated.status;
  sanitizedTicket.checkedInAt = updated.checkedInAt;

  if (ticket.attendee?._id) {
    createNotification({
      userId: ticket.attendee._id,
      type: 'checked_in',
      title: `Checked in: ${ticket.event.title}`,
      message: `Your ticket (${ticket.ticketId}) was checked in at ${new Date(updated.checkedInAt).toLocaleTimeString()}.`,
      link: `/my-tickets#ticket-${ticket._id}`,
      emailTo: ticket.attendee.email,
    }).catch(() => {});
  }

  return {
    valid: true,
    checkedIn: true,
    message: 'Check-in confirmed',
    ticket: sanitizedTicket,
  };
}

module.exports = { verifyAndCheckInTicket };
