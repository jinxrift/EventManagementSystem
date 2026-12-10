const { randomBytes, randomUUID } = require('crypto');
const QRCode = require('qrcode');
const Ticket = require('../models/Ticket');

async function ensureActiveTicket(eventId, attendeeId) {
  const current = await Ticket.findOne({ event: eventId, attendee: attendeeId, status: 'active' });
  if (current) return { ticket: current, created: false };

  try {
    const ticket = await Ticket.create({
      ticketId: `TKT-${randomUUID()}`,
      event: eventId,
      attendee: attendeeId,
      verificationToken: randomBytes(32).toString('hex'),
      status: 'active',
    });
    return { ticket, created: true };
  } catch (error) {
    // Concurrent duplicate requests can race past the initial lookup; the partial unique index
    // makes one insert win, and the other request reuses that ticket.
    if (error.code !== 11000) throw error;
    const ticket = await Ticket.findOne({ event: eventId, attendee: attendeeId, status: 'active' });
    if (ticket) return { ticket, created: false };
    throw error;
  }
}

function buildQrPayload(ticketId, verificationToken) {
  return JSON.stringify({ ticketId, token: verificationToken });
}

function parseVerificationInput({ qrData, token, ticketId }) {
  const raw = typeof qrData === 'string' ? qrData.trim() : '';
  if (raw) {
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        return {
          token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
          ticketId: typeof parsed.ticketId === 'string' ? parsed.ticketId.trim() : '',
        };
      } catch {
        // Fall through to treat raw string as token or ticketId
      }
    }
    if (raw.toUpperCase().startsWith('TKT-')) {
      return { token: '', ticketId: raw };
    }
    return { token: raw, ticketId: '' };
  }
  return {
    token: typeof token === 'string' ? token.trim() : '',
    ticketId: typeof ticketId === 'string' ? ticketId.trim() : '',
  };
}

async function serializeTicket(ticket) {
  const value = ticket.toObject ? ticket.toObject() : { ...ticket };
  const token = value.verificationToken;
  let qrCode = null;
  if (value.status === 'active' && token) {
    const payload = buildQrPayload(value.ticketId, token);
    qrCode = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 280,
      color: { dark: '#111827', light: '#FFFFFF' },
    });
  }
  delete value.verificationToken;
  return { ...value, qrCode };
}

module.exports = {
  ensureActiveTicket,
  buildQrPayload,
  parseVerificationInput,
  serializeTicket,
};
