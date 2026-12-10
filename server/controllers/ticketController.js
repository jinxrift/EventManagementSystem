const mongoose = require('mongoose');
const Ticket = require('../models/Ticket');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { serializeTicket } = require('../utils/tickets');
const { verifyAndCheckInTicket } = require('../services/ticketService');

exports.listMyTickets = asyncHandler(async (req, res) => {
  const tickets = await Ticket.find({ attendee: req.user._id })
    .select('+verificationToken')
    .sort({ issuedAt: -1 })
    .populate('event', 'title date location category status')
    .populate('attendee', 'name email');

  const serialized = await Promise.all(tickets.map(serializeTicket));
  res.json(serialized);
});

exports.getMyTicket = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(400, 'Invalid ticket id');
  }
  const ticket = await Ticket.findOne({ _id: req.params.id, attendee: req.user._id })
    .select('+verificationToken')
    .populate('event', 'title date location category status')
    .populate('attendee', 'name email');

  if (!ticket) {
    throw new AppError(404, 'Ticket not found');
  }
  res.json(await serializeTicket(ticket));
});

exports.verifyTicket = asyncHandler(async (req, res) => {
  const { qrData, token, ticketId, eventId, dryRun } = req.body || {};
  const result = await verifyAndCheckInTicket({
    qrData,
    token,
    ticketId,
    eventId,
    dryRun: Boolean(dryRun),
    verifierUser: req.user,
  });
  res.json(result);
});
