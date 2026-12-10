const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendEmail } = require('./emailService');

async function createNotification({ userId, type, title, message, link = '', metadata = {}, emailTo = null }) {
  if (!userId) return null;
  const notification = await Notification.create({
    user: userId,
    type,
    title,
    message,
    link,
    metadata,
  });

  if (emailTo) {
    // Non-blocking modular email dispatch when SMTP is configured.
    sendEmail({
      to: emailTo,
      subject: title,
      text: `${message}${link ? `\n\nOpen in Event Manager: ${link}` : ''}`,
    }).catch(() => {});
  }

  return notification;
}

async function notifyManyUsers(userIds, { type, title, message, link = '', metadata = {} }) {
  if (!Array.isArray(userIds) || userIds.length === 0) return [];
  const uniqueIds = [...new Set(userIds.map((id) => String(id)))];
  const docs = uniqueIds.map((userId) => ({
    user: userId,
    type,
    title,
    message,
    link,
    metadata,
  }));
  const created = await Notification.insertMany(docs);

  // Best-effort email dispatch if SMTP is configured.
  User.find({ _id: { $in: uniqueIds }, isActive: { $ne: false } })
    .select('email')
    .lean()
    .then((users) => {
      users.forEach((user) => {
        if (user.email) {
          sendEmail({ to: user.email, subject: title, text: message }).catch(() => {});
        }
      });
    })
    .catch(() => {});

  return created;
}

module.exports = { createNotification, notifyManyUsers };
