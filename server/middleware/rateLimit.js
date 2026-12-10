const { rateLimit } = require('express-rate-limit');
const { env } = require('../config/env');

const skipInTest = () => env.nodeEnv === 'test';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { message: 'Too many authentication attempts. Please try again later.' },
});

const verifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { message: 'Too many verification requests. Please slow down.' },
});

module.exports = { authLimiter, verifyLimiter };
