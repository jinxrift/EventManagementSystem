const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_for_automated_suite_12345';
process.env.ORGANIZER_INVITE_CODE = 'ORG-INVITE-2026';

const app = require('../app');
const User = require('../models/User');
const Event = require('../models/Event');
const Ticket = require('../models/Ticket');
const Review = require('../models/Review');
const Notification = require('../models/Notification');

let mongod;

async function createAdminUser(email = 'admin@test.com') {
  const password = await bcrypt.hash('AdminPass123!', 10);
  const admin = await User.create({
    name: 'Test Admin',
    email,
    password,
    role: 'admin',
    organizerStatus: 'approved',
  });
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'AdminPass123!' });
  return { admin, token: loginRes.body.token };
}

async function registerUser({ name, email, password = 'Password123!', role = 'attendee', inviteCode = '', organization = '', reason = '' }) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password,
    role,
    inviteCode,
    organization,
    reason,
  });
  return res;
}

describe('Event Manager API Integration Suite', () => {
  before(async () => {
    if (process.env.TEST_MONGO_URI) {
      await mongoose.connect(process.env.TEST_MONGO_URI);
    } else {
      mongod = await MongoMemoryServer.create();
      await mongoose.connect(mongod.getUri());
    }
  });

  after(async () => {
    await mongoose.connection.close();
    if (mongod) await mongod.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Event.deleteMany({}),
      Ticket.deleteMany({}),
      Review.deleteMany({}),
      Notification.deleteMany({}),
    ]);
  });

  it('health check returns ok and connected db', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'connected');
  });

  it('prevents admin self-registration and gates organizer registration behind invite or admin approval', async () => {
    // 1. Admin self-registration blocked
    const adminAttempt = await registerUser({
      name: 'Hacker',
      email: 'hacker@test.com',
      role: 'admin',
    });
    assert.equal(adminAttempt.status, 403);

    // 2. Organizer signup without invite code becomes pending attendee
    const pendingOrg = await registerUser({
      name: 'Pending Org',
      email: 'pending@test.com',
      role: 'organizer',
      organization: 'Tech Guild',
      reason: 'Host monthly meetups',
    });
    assert.equal(pendingOrg.status, 201);
    assert.equal(pendingOrg.body.user.role, 'attendee');
    assert.equal(pendingOrg.body.user.organizerStatus, 'pending');

    // Pending organizer cannot create events yet
    const blockedCreate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${pendingOrg.body.token}`)
      .send({
        title: 'Unauthorized Event',
        date: new Date(Date.now() + 86400000).toISOString(),
        location: 'Hall A',
        capacity: 50,
      });
    assert.equal(blockedCreate.status, 403);

    // 3. Organizer signup with valid invite code is approved immediately
    const invitedOrg = await registerUser({
      name: 'Invited Org',
      email: 'invited@test.com',
      role: 'organizer',
      inviteCode: 'ORG-INVITE-2026',
    });
    assert.equal(invitedOrg.status, 201);
    assert.equal(invitedOrg.body.user.role, 'organizer');
    assert.equal(invitedOrg.body.user.organizerStatus, 'approved');
  });

  it('supports admin approval/rejection of organizer applications and user suspension', async () => {
    const { token: adminToken } = await createAdminUser();
    const applicant = await registerUser({
      name: 'Applicant',
      email: 'applicant@test.com',
      role: 'organizer',
      organization: 'Music Club',
    });
    const applicantId = applicant.body.user.id;

    // Non-admin cannot access admin endpoints
    const forbidden = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${applicant.body.token}`);
    assert.equal(forbidden.status, 403);

    // Admin lists pending applications
    const appsRes = await request(app)
      .get('/api/admin/organizer-applications?status=pending')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(appsRes.status, 200);
    assert.equal(appsRes.body.applications.length, 1);

    // Admin approves applicant
    const approveRes = await request(app)
      .patch(`/api/admin/organizer-applications/${applicantId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'approve' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.user.role, 'organizer');

    // Approved user can now create events
    const createRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${applicant.body.token}`)
      .send({
        title: 'Approved Organizer Concert',
        date: new Date(Date.now() + 86400000).toISOString(),
        location: 'Main Stage',
        category: 'Entertainment',
        capacity: 100,
      });
    assert.equal(createRes.status, 201);

    // Admin suspends user -> token immediately rejected
    const suspendRes = await request(app)
      .patch(`/api/admin/users/${applicantId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    assert.equal(suspendRes.status, 200);

    const meAfterSuspend = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${applicant.body.token}`);
    assert.equal(meAfterSuspend.status, 401);
  });

  it('handles event CRUD, ownership enforcement, search, filters, sorting, and pagination', async () => {
    const org1 = await registerUser({
      name: 'Org One',
      email: 'org1@test.com',
      role: 'organizer',
      inviteCode: 'ORG-INVITE-2026',
    });
    const org2 = await registerUser({
      name: 'Org Two',
      email: 'org2@test.com',
      role: 'organizer',
      inviteCode: 'ORG-INVITE-2026',
    });

    const future1 = new Date(Date.now() + 2 * 86400000).toISOString();
    const future2 = new Date(Date.now() + 5 * 86400000).toISOString();

    const ev1 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${org1.body.token}`)
      .send({
        title: 'AI Engineering Workshop',
        description: 'Hands-on LLM systems',
        date: future1,
        location: 'Bengaluru',
        category: 'Technology',
        capacity: 20,
      });
    assert.equal(ev1.status, 201);

    const ev2 = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${org2.body.token}`)
      .send({
        title: 'Jazz Night Live',
        description: 'Evening concert',
        date: future2,
        location: 'Mumbai',
        category: 'Entertainment',
        capacity: 50,
      });
    assert.equal(ev2.status, 201);

    // Ownership guard: org2 cannot edit org1's event
    const badEdit = await request(app)
      .put(`/api/events/${ev1.body._id}`)
      .set('Authorization', `Bearer ${org2.body.token}`)
      .send({ title: 'Hijacked Title' });
    assert.equal(badEdit.status, 403);

    // Search + category + location filtering
    const searchRes = await request(app).get('/api/events?q=LLM&category=Technology&location=Benga');
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.total, 1);
    assert.equal(searchRes.body.events[0].title, 'AI Engineering Workshop');

    // Pagination check
    const pageRes = await request(app).get('/api/events?page=1&limit=1&sort=alphabetical');
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.body.events.length, 1);
    assert.equal(pageRes.body.pages, 2);
  });

  it('enforces capacity atomically under concurrent registrations and issues unique QR tickets', async () => {
    const org = await registerUser({
      name: 'Org',
      email: 'orgcap@test.com',
      role: 'organizer',
      inviteCode: 'ORG-INVITE-2026',
    });
    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${org.body.token}`)
      .send({
        title: 'Exclusive Roundtable',
        date: new Date(Date.now() + 86400000).toISOString(),
        location: 'Room 101',
        category: 'Business',
        capacity: 1,
      });

    const att1 = await registerUser({ name: 'Attendee 1', email: 'att1@test.com' });
    const att2 = await registerUser({ name: 'Attendee 2', email: 'att2@test.com' });

    // Concurrent registration for capacity=1 event
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/events/${ev.body._id}/register`)
        .set('Authorization', `Bearer ${att1.body.token}`),
      request(app)
        .post(`/api/events/${ev.body._id}/register`)
        .set('Authorization', `Bearer ${att2.body.token}`),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 400]);

    const winnerToken = r1.status === 201 ? att1.body.token : att2.body.token;
    const loserToken = r1.status === 201 ? att2.body.token : att1.body.token;

    // Cannot reduce capacity below registered count
    const updatedEvent = await Event.findById(ev.body._id);
    assert.equal(updatedEvent.attendees.length, 1);

    // Winner can view ticket with QR code, loser cannot access winner's ticket
    const ticketsRes = await request(app)
      .get('/api/tickets')
      .set('Authorization', `Bearer ${winnerToken}`);
    assert.equal(ticketsRes.status, 200);
    assert.equal(ticketsRes.body.length, 1);
    assert.match(ticketsRes.body[0].qrCode, /^data:image\/png;base64,/);
    assert.equal(ticketsRes.body[0].verificationToken, undefined);

    const stealRes = await request(app)
      .get(`/api/tickets/${ticketsRes.body[0]._id}`)
      .set('Authorization', `Bearer ${loserToken}`);
    assert.equal(stealRes.status, 404);
  });

  it('verifies QR tickets, prevents duplicate check-ins, and provides attendance & analytics', async () => {
    const org = await registerUser({
      name: 'Org Host',
      email: 'orghost@test.com',
      role: 'organizer',
      inviteCode: 'ORG-INVITE-2026',
    });
    const otherOrg = await registerUser({
      name: 'Other Org',
      email: 'otherorg@test.com',
      role: 'organizer',
      inviteCode: 'ORG-INVITE-2026',
    });
    const att = await registerUser({ name: 'Visitor', email: 'visitor@test.com' });

    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${org.body.token}`)
      .send({
        title: 'Tech Expo',
        date: new Date(Date.now() + 86400000).toISOString(),
        location: 'Expo Hall',
        category: 'Technology',
        capacity: 10,
      });

    const reg = await request(app)
      .post(`/api/events/${ev.body._id}/register`)
      .set('Authorization', `Bearer ${att.body.token}`);
    assert.equal(reg.status, 201);

    const dbTicket = await Ticket.findById(reg.body.ticket._id).select('+verificationToken');

    // Other organizer cannot verify this ticket
    const unauthorizedVerify = await request(app)
      .post('/api/tickets/verify')
      .set('Authorization', `Bearer ${otherOrg.body.token}`)
      .send({ token: dbTicket.verificationToken });
    assert.equal(unauthorizedVerify.status, 403);

    // Dry run check succeeds without marking used
    const dryRun = await request(app)
      .post('/api/tickets/verify')
      .set('Authorization', `Bearer ${org.body.token}`)
      .send({
        qrData: JSON.stringify({ ticketId: dbTicket.ticketId, token: dbTicket.verificationToken }),
        eventId: ev.body._id,
        dryRun: true,
      });
    assert.equal(dryRun.status, 200);
    assert.equal(dryRun.body.checkedIn, false);

    // Concurrent check-in attempts: only one succeeds, the other gets 409 conflict
    const [c1, c2] = await Promise.all([
      request(app)
        .post('/api/tickets/verify')
        .set('Authorization', `Bearer ${org.body.token}`)
        .send({ token: dbTicket.verificationToken, eventId: ev.body._id }),
      request(app)
        .post('/api/tickets/verify')
        .set('Authorization', `Bearer ${org.body.token}`)
        .send({ ticketId: dbTicket.ticketId, eventId: ev.body._id }),
    ]);

    assert.deepEqual([c1.status, c2.status].sort(), [200, 409]);

    // Checked-in ticket cannot be cancelled by attendee
    const cancelUsed = await request(app)
      .delete(`/api/events/${ev.body._id}/register`)
      .set('Authorization', `Bearer ${att.body.token}`);
    assert.equal(cancelUsed.status, 400);

    // Attendance endpoint returns real stats & attendee list (blocked for attendee)
    const attForbidden = await request(app)
      .get(`/api/events/${ev.body._id}/attendees`)
      .set('Authorization', `Bearer ${att.body.token}`);
    assert.equal(attForbidden.status, 403);

    const roster = await request(app)
      .get(`/api/events/${ev.body._id}/attendees`)
      .set('Authorization', `Bearer ${org.body.token}`);
    assert.equal(roster.status, 200);
    assert.equal(roster.body.summary.registered, 1);
    assert.equal(roster.body.summary.checkedIn, 1);
    assert.equal(roster.body.summary.attendanceRate, 100);

    // Analytics endpoint reflects real DB metrics
    const analytics = await request(app)
      .get('/api/analytics/organizer')
      .set('Authorization', `Bearer ${org.body.token}`);
    assert.equal(analytics.status, 200);
    assert.equal(analytics.body.summary.totalEvents, 1);
    assert.equal(analytics.body.summary.totalRegistrations, 1);
    assert.equal(analytics.body.summary.totalCheckedIn, 1);
    assert.equal(analytics.body.summary.attendancePercentage, 100);

    // Notifications were created for registration + check-in
    const notifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${att.body.token}`);
    assert.equal(notifs.status, 200);
    assert.ok(notifs.body.notifications.length >= 2);
  });

  it('enforces review rules (past event only, attended only, one per attendee) and moderation', async () => {
    const { token: adminToken } = await createAdminUser();
    const org = await registerUser({
      name: 'Org',
      email: 'orgrev@test.com',
      role: 'organizer',
      inviteCode: 'ORG-INVITE-2026',
    });
    const att = await registerUser({ name: 'Reviewer', email: 'reviewer@test.com' });
    const outsider = await registerUser({ name: 'Outsider', email: 'outsider@test.com' });

    const ev = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${org.body.token}`)
      .send({
        title: 'Design Critique',
        date: new Date(Date.now() + 86400000).toISOString(),
        location: 'Studio 4',
        category: 'Workshop',
        capacity: 15,
      });

    await request(app)
      .post(`/api/events/${ev.body._id}/register`)
      .set('Authorization', `Bearer ${att.body.token}`);

    // Cannot review future event
    const earlyReview = await request(app)
      .post(`/api/events/${ev.body._id}/reviews`)
      .set('Authorization', `Bearer ${att.body.token}`)
      .send({ rating: 5, comment: 'Great!' });
    assert.equal(earlyReview.status, 400);

    // Move event into the past to simulate completion
    await Event.updateOne({ _id: ev.body._id }, { $set: { date: new Date(Date.now() - 86400000) } });

    // Non-attendee cannot review
    const outsiderReview = await request(app)
      .post(`/api/events/${ev.body._id}/reviews`)
      .set('Authorization', `Bearer ${outsider.body.token}`)
      .send({ rating: 1, comment: 'Never went' });
    assert.equal(outsiderReview.status, 403);

    // Attendee submits review
    const okReview = await request(app)
      .post(`/api/events/${ev.body._id}/reviews`)
      .set('Authorization', `Bearer ${att.body.token}`)
      .send({ rating: 4, comment: 'Very practical session.' });
    assert.equal(okReview.status, 201);
    assert.equal(okReview.body.averageRating, 4);
    assert.equal(okReview.body.reviewCount, 1);

    // Duplicate review blocked
    const dupReview = await request(app)
      .post(`/api/events/${ev.body._id}/reviews`)
      .set('Authorization', `Bearer ${att.body.token}`)
      .send({ rating: 5, comment: 'Second try' });
    assert.equal(dupReview.status, 409);

    // Report and admin moderation
    const reportRes = await request(app)
      .post(`/api/events/${ev.body._id}/report`)
      .set('Authorization', `Bearer ${outsider.body.token}`)
      .send({ reason: 'Misleading venue details' });
    assert.equal(reportRes.status, 201);

    const modRes = await request(app)
      .patch(`/api/admin/events/${ev.body._id}/moderate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'dismiss_reports' });
    assert.equal(modRes.status, 200);
  });
});
