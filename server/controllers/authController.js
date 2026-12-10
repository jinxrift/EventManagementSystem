const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { env } = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { notifyManyUsers } = require('../services/notificationService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

const formatUser = (user) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  organizerStatus: user.organizerStatus || (user.role === 'organizer' ? 'approved' : 'none'),
  organizerApplication: user.organizerApplication || {},
  isActive: user.isActive !== false,
});

const authPayload = (user, message) => ({
  token: signToken(user),
  user: formatUser(user),
  ...(message ? { message } : {}),
});

exports.register = asyncHandler(async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const requestedRole = req.body.role === 'organizer' ? 'organizer' : 'attendee';
  const organization = typeof req.body.organization === 'string' ? req.body.organization.trim() : '';
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  const inviteCode = typeof req.body.inviteCode === 'string' ? req.body.inviteCode.trim() : '';

  if (req.body.role === 'admin') {
    throw new AppError(403, 'Administrator accounts cannot be self-registered');
  }
  if (name.length < 2 || name.length > 80) {
    throw new AppError(400, 'Name must be between 2 and 80 characters');
  }
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, 'Please provide a valid email address');
  }
  if (password.length < 6) {
    throw new AppError(400, 'Password must be at least 6 characters long');
  }

  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(400, 'Email already registered');
  }

  let role = 'attendee';
  let organizerStatus = 'none';
  let organizerApplication = {};
  let message = 'Account created successfully.';

  if (requestedRole === 'organizer') {
    const validInvite =
      Boolean(env.organizerInviteCode) && inviteCode && inviteCode === env.organizerInviteCode;
    if (validInvite) {
      role = 'organizer';
      organizerStatus = 'approved';
      organizerApplication = {
        organization,
        reason,
        appliedAt: new Date(),
        reviewedAt: new Date(),
      };
      message = 'Organizer account verified via invitation code.';
    } else {
      role = 'attendee';
      organizerStatus = 'pending';
      organizerApplication = {
        organization,
        reason,
        appliedAt: new Date(),
      };
      message =
        'Account created as Attendee. Your organizer request is pending administrator approval.';
    }
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    email,
    password: hashedPassword,
    role,
    organizerStatus,
    organizerApplication,
  });

  if (organizerStatus === 'pending') {
    const admins = await User.find({ role: 'admin', isActive: { $ne: false } }).select('_id').lean();
    if (admins.length > 0) {
      notifyManyUsers(
        admins.map((a) => a._id),
        {
          type: 'organizer_status',
          title: 'New organizer application',
          message: `${user.name} (${user.email}) requested organizer access.`,
          link: '/admin',
          metadata: { applicantId: String(user._id) },
        }
      ).catch(() => {});
    }
  }

  res.status(201).json(authPayload(user, message));
});

exports.login = asyncHandler(async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    throw new AppError(400, 'Email and password are required');
  }

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new AppError(400, 'Invalid email or password');
  }

  if (user.isActive === false) {
    throw new AppError(403, 'This account has been suspended. Contact an administrator.');
  }

  res.json(authPayload(user));
});

exports.me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) {
    throw new AppError(404, 'User not found');
  }
  res.json({ user: formatUser(user) });
});

exports.applyOrganizer = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new AppError(404, 'User not found');
  if (user.role === 'organizer' || user.role === 'admin') {
    throw new AppError(400, 'Your account already has organizer privileges');
  }

  const organization = typeof req.body.organization === 'string' ? req.body.organization.trim() : '';
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  const inviteCode = typeof req.body.inviteCode === 'string' ? req.body.inviteCode.trim() : '';

  const validInvite =
    Boolean(env.organizerInviteCode) && inviteCode && inviteCode === env.organizerInviteCode;

  if (validInvite) {
    user.role = 'organizer';
    user.organizerStatus = 'approved';
    user.organizerApplication = {
      organization,
      reason,
      appliedAt: user.organizerApplication?.appliedAt || new Date(),
      reviewedAt: new Date(),
      rejectionReason: '',
    };
    await user.save();
    return res.json(authPayload(user, 'Organizer access granted via invitation code.'));
  }

  if (user.organizerStatus === 'pending') {
    throw new AppError(400, 'Your organizer application is already pending review');
  }

  if (!organization && !reason) {
    throw new AppError(400, 'Please provide your organization name or reason for applying');
  }

  user.organizerStatus = 'pending';
  user.organizerApplication = {
    organization,
    reason,
    appliedAt: new Date(),
    reviewedAt: null,
    reviewedBy: null,
    rejectionReason: '',
  };
  await user.save();

  const admins = await User.find({ role: 'admin', isActive: { $ne: false } }).select('_id').lean();
  if (admins.length > 0) {
    notifyManyUsers(
      admins.map((a) => a._id),
      {
        type: 'organizer_status',
        title: 'Organizer access request',
        message: `${user.name} (${user.email}) applied for organizer privileges.`,
        link: '/admin',
      }
    ).catch(() => {});
  }

  res.json({
    user: formatUser(user),
    message: 'Organizer application submitted for administrator review.',
  });
});

exports.logout = asyncHandler(async (_req, res) => {
  res.json({ message: 'Logged out successfully' });
});
