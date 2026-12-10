const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { env } = require('../config/env');

async function resolveUserFromToken(token) {
  const decoded = jwt.verify(token, env.jwtSecret);
  if (!decoded?.id || !mongoose.isValidObjectId(decoded.id)) {
    return null;
  }
  const user = await User.findById(decoded.id).select('name email role organizerStatus isActive');
  if (!user || user.isActive === false) {
    return null;
  }
  return {
    id: String(user._id),
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    organizerStatus: user.organizerStatus || (user.role === 'organizer' ? 'approved' : 'none'),
  };
}

exports.protect = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ message: 'Not authenticated' });
  }
  try {
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ message: 'Account unavailable or deactivated' });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

exports.optionalAuth = async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    req.user = await resolveUserFromToken(token);
  } catch {
    req.user = null;
  }
  return next();
};

exports.requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ message: 'Insufficient permissions for this action' });
  }
  return next();
};

exports.organizerOnly = (req, res, next) => {
  if (!req.user || !['organizer', 'admin'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Organizers only' });
  }
  return next();
};

exports.adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Administrators only' });
  }
  return next();
};
