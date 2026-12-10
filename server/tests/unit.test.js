const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'unit_test_jwt_secret_key_123456';
process.env.ORGANIZER_INVITE_CODE = 'UNIT-INVITE-99';

const app = require('../app');
const User = require('../models/User');
const Event = require('../models/Event');
const Ticket = require('../models/Ticket');
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const mongoSanitize = require('../middleware/sanitize');
const { protect, organizerOnly, adminOnly } = require('../middleware/auth');
const { buildQrPayload, parseVerificationInput, serializeTicket } = require('../utils/tickets');
const { verifyAndCheckInTicket } = require('../services/ticketService');
const { getOrganizerAnalytics } = require('../services/analyticsService');

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
}

describe('Security, Utilities & Service Unit Suite', () => {
  const originals = [];

  function stub(obj, method, fn) {
    originals.push([obj, method, obj[method]]);
    obj[method] = fn;
  }

  afterEach(() => {
    while (originals.length) {
      const [obj, method, orig] = originals.pop();
      obj[method] = orig;
    }
  });

  it('strips MongoDB operator keys ($) and dotted keys in mongoSanitize', () => {
    const req = {
      body: { email: { $ne: '' }, 'user.role': 'admin', name: 'Safe' },
      query: { $where: '1==1', q: 'tech' },
      params: { id: '123' },
    };
    let nextCalled = false;
    mongoSanitize(req, {}, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.deepEqual(req.body, { email: {}, name: 'Safe' });
    assert.deepEqual(req.query, { q: 'tech' });
  });

  it('builds and parses QR payloads, raw tokens, and manual ticket IDs', async () => {
    const payload = buildQrPayload('TKT-1234', 'abcdeadbeef');
    assert.deepEqual(parseVerificationInput({ qrData: payload }), {
      ticketId: 'TKT-1234',
      token: 'abcdeadbeef',
    });
    assert.deepEqual(parseVerificationInput({ qrData: 'TKT-9999' }), {
      ticketId: 'TKT-9999',
      token: '',
    });
    assert.deepEqual(parseVerificationInput({ qrData: 'rawhextoken64' }), {
      ticketId: '',
      token: 'rawhextoken64',
    });

    const serialized = await serializeTicket({
      _id: '507f1f77bcf86cd799439011',
      ticketId: 'TKT-1234',
      verificationToken: 'secret-token-value',
      status: 'active',
    });
    assert.equal(serialized.verificationToken, undefined);
    assert.match(serialized.qrCode, /^data:image\/png;base64,/);

    const cancelled = await serializeTicket({
      _id: '507f1f77bcf86cd799439012',
      ticketId: 'TKT-5678',
      verificationToken: 'secret-token-value',
      status: 'cancelled',
    });
    assert.equal(cancelled.qrCode, null);
    assert.equal(cancelled.verificationToken, undefined);
  });

  it('enforces protect, organizerOnly, and adminOnly middleware', async () => {
    const noAuthRes = mockRes();
    await protect({ headers: {} }, noAuthRes, () => {});
    assert.equal(noAuthRes.statusCode, 401);

    const userId = new mongoose.Types.ObjectId();
    const token = jwt.sign({ id: userId, role: 'attendee' }, process.env.JWT_SECRET);

    stub(User, 'findById', () => ({
      select: async () => ({
        _id: userId,
        name: 'Alice',
        email: 'alice@test.com',
        role: 'attendee',
        organizerStatus: 'none',
        isActive: true,
      }),
    }));

    const req = { headers: { authorization: `Bearer ${token}` } };
    const authRes = mockRes();
    let passed = false;
    await protect(req, authRes, () => {
      passed = true;
    });
    assert.equal(passed, true);
    assert.equal(req.user.role, 'attendee');

    const orgRes = mockRes();
    organizerOnly(req, orgRes, () => {});
    assert.equal(orgRes.statusCode, 403);

    const admRes = mockRes();
    adminOnly(req, admRes, () => {});
    assert.equal(admRes.statusCode, 403);
  });

  it('blocks admin self-registration and unauthenticated protected endpoints via HTTP', async () => {
    const health = await request(app).get('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');

    const adminAttempt = await request(app).post('/api/auth/register').send({
      name: 'Admin Wannabe',
      email: 'admin@test.com',
      password: 'Password123',
      role: 'admin',
    });
    assert.equal(adminAttempt.status, 403);

    const unauthMine = await request(app).get('/api/events/mine');
    assert.equal(unauthMine.status, 401);

    const unauthAdmin = await request(app).get('/api/admin/stats');
    assert.equal(unauthAdmin.status, 401);

    const unauthVerify = await request(app).post('/api/tickets/verify').send({ ticketId: 'TKT-1' });
    assert.equal(unauthVerify.status, 401);
  });

  it('enforces organizer ownership, atomic check-in, and duplicate prevention in ticketService', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const otherOrgId = new mongoose.Types.ObjectId();
    const eventId = new mongoose.Types.ObjectId();
    const ticketObjId = new mongoose.Types.ObjectId();

    const makeTicketDoc = (status = 'active') => ({
      _id: ticketObjId,
      ticketId: 'TKT-ABC-123',
      status,
      issuedAt: new Date(),
      checkedInAt: status === 'used' ? new Date() : null,
      event: {
        _id: eventId,
        title: 'Summit 2026',
        date: new Date(Date.now() + 86400000),
        location: 'Hall 1',
        category: 'Technology',
        createdBy: orgId,
        status: 'published',
      },
      attendee: {
        _id: new mongoose.Types.ObjectId(),
        name: 'Bob',
        email: 'bob@test.com',
      },
    });

    stub(Ticket, 'findOne', () => ({
      populate: () => ({
        populate: async () => makeTicketDoc('active'),
      }),
    }));

    // Wrong organizer rejected
    await assert.rejects(
      () =>
        verifyAndCheckInTicket({
          ticketId: 'TKT-ABC-123',
          verifierUser: { id: String(otherOrgId), _id: otherOrgId, role: 'organizer' },
        }),
      (err) => err.statusCode === 403
    );

    // Wrong event rejected
    const wrongEventId = new mongoose.Types.ObjectId();
    await assert.rejects(
      () =>
        verifyAndCheckInTicket({
          ticketId: 'TKT-ABC-123',
          eventId: String(wrongEventId),
          verifierUser: { id: String(orgId), _id: orgId, role: 'organizer' },
        }),
      (err) => err.statusCode === 400
    );

    // Valid atomic check-in succeeds
    const now = new Date();
    stub(Ticket, 'findOneAndUpdate', async () => ({
      _id: ticketObjId,
      status: 'used',
      checkedInAt: now,
    }));
    stub(Notification, 'create', async (doc) => doc);

    const ok = await verifyAndCheckInTicket({
      ticketId: 'TKT-ABC-123',
      eventId: String(eventId),
      verifierUser: { id: String(orgId), _id: orgId, role: 'organizer' },
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.checkedIn, true);
    assert.equal(ok.ticket.status, 'used');

    // Concurrent / duplicate check-in rejected with 409
    stub(Ticket, 'findOneAndUpdate', async () => null);
    stub(Ticket, 'findById', () => ({
      select: async () => ({ status: 'used', checkedInAt: now }),
    }));
    await assert.rejects(
      () =>
        verifyAndCheckInTicket({
          ticketId: 'TKT-ABC-123',
          verifierUser: { id: String(orgId), _id: orgId, role: 'organizer' },
        }),
      (err) => err.statusCode === 409
    );
  });

  it('computes accurate organizer analytics from event and ticket records', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const ev1Id = new mongoose.Types.ObjectId();
    const ev2Id = new mongoose.Types.ObjectId();

    stub(Event, 'find', () => ({
      sort: () => ({
        lean: async () => [
          {
            _id: ev1Id,
            title: 'Upcoming Conf',
            date: new Date(Date.now() + 86400000),
            location: 'NYC',
            category: 'Technology',
            status: 'published',
            capacity: 100,
            attendees: ['u1', 'u2', 'u3', 'u4'],
            averageRating: 0,
            reviewCount: 0,
          },
          {
            _id: ev2Id,
            title: 'Past Workshop',
            date: new Date(Date.now() - 86400000),
            location: 'NYC',
            category: 'Workshop',
            status: 'published',
            capacity: 50,
            attendees: ['u1', 'u2'],
            averageRating: 4.5,
            reviewCount: 2,
          },
        ],
      }),
    }));

    stub(Ticket, 'aggregate', async () => [
      { _id: { event: ev1Id, status: 'active' }, count: 3 },
      { _id: { event: ev1Id, status: 'used' }, count: 1 },
      { _id: { event: ev2Id, status: 'used' }, count: 2 },
    ]);

    const analytics = await getOrganizerAnalytics(String(orgId));
    assert.equal(analytics.summary.totalEvents, 2);
    assert.equal(analytics.summary.upcomingEvents, 1);
    assert.equal(analytics.summary.pastEvents, 1);
    assert.equal(analytics.summary.totalCapacity, 150);
    assert.equal(analytics.summary.totalRegistrations, 6);
    assert.equal(analytics.summary.totalCheckedIn, 3);
    assert.equal(analytics.summary.attendancePercentage, 50);
    assert.equal(analytics.summary.capacityUtilization, 4);
    assert.equal(analytics.pastSummary.attendancePercentage, 100);
  });

  it('enforces review validation rules (past event & rating bounds) via HTTP', async () => {
    const userId = new mongoose.Types.ObjectId();
    const eventId = new mongoose.Types.ObjectId();
    const token = jwt.sign({ id: userId, role: 'attendee' }, process.env.JWT_SECRET);

    stub(User, 'findById', () => ({
      select: async () => ({
        _id: userId,
        name: 'Alice',
        email: 'alice@test.com',
        role: 'attendee',
        organizerStatus: 'none',
        isActive: true,
      }),
    }));

    // Invalid rating
    const badRating = await request(app)
      .post(`/api/events/${eventId}/reviews`)
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 6, comment: 'Too high' });
    assert.equal(badRating.status, 400);

    // Future event cannot be reviewed
    stub(Event, 'findById', () => ({
      select: async () => ({
        _id: eventId,
        date: new Date(Date.now() + 86400000),
        status: 'published',
        createdBy: new mongoose.Types.ObjectId(),
        attendees: [userId],
      }),
    }));
    const futureRes = await request(app)
      .post(`/api/events/${eventId}/reviews`)
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, comment: 'Premature' });
    assert.equal(futureRes.status, 400);
  });
});
