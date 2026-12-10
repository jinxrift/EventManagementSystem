const nodemailer = require('nodemailer');
const { env } = require('../config/env');

let cachedTransporter = null;

function isEmailConfigured() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

function getTransporter() {
  if (!isEmailConfigured()) return null;
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return cachedTransporter;
}

async function sendEmail({ to, subject, text, html }) {
  const transporter = getTransporter();
  if (!transporter || !to) {
    return { sent: false, skipped: true };
  }
  try {
    await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject,
      text,
      html,
    });
    return { sent: true };
  } catch (error) {
    if (env.nodeEnv !== 'test') {
      console.warn('Optional email delivery failed:', error.message);
    }
    return { sent: false, error: error.message };
  }
}

module.exports = { isEmailConfigured, sendEmail };
