const mongoose = require('mongoose');

const ticketSchema = new mongoose.Schema(
  {
    ticketId: { type: String, required: true, unique: true, immutable: true },
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
    attendee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    verificationToken: { type: String, required: true, unique: true, select: false, immutable: true },
    status: { type: String, enum: ['active', 'cancelled', 'used'], default: 'active', required: true },
    issuedAt: { type: Date, default: Date.now, immutable: true },
    checkedInAt: { type: Date, default: null },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

// Multiple historical cancelled tickets are allowed, but there can only be one active ticket per RSVP.
ticketSchema.index(
  { event: 1, attendee: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'active' },
    name: 'one_active_ticket_per_attendee_event',
  }
);
ticketSchema.index({ attendee: 1, issuedAt: -1 });
ticketSchema.index({ event: 1, status: 1 });

module.exports = mongoose.model('Ticket', ticketSchema);
