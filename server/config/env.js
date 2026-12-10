const dotenv = require('dotenv');
dotenv.config();

function getCorsOrigins() {
  const raw = process.env.CORS_ORIGIN || '';
  if (!raw.trim()) {
    return ['http://localhost:5173', 'http://127.0.0.1:5173'];
  }
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5001,
  mongoUri: process.env.MONGO_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigins: getCorsOrigins(),
  organizerInviteCode: process.env.ORGANIZER_INVITE_CODE || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || 'Event Manager <noreply@example.com>',
  },
};

function validateEnv() {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET environment variable is required');
  }
  if (!env.mongoUri && env.nodeEnv !== 'test') {
    throw new Error('MONGO_URI environment variable is required');
  }
}

module.exports = { env, validateEnv };
