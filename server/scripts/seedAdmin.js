const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { env } = require('../config/env');
const User = require('../models/User');

async function seedAdmin() {
  const name = (process.env.ADMIN_NAME || 'Platform Administrator').trim();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!env.mongoUri) {
    throw new Error('MONGO_URI is required');
  }
  if (!email || !password || password.length < 6) {
    throw new Error(
      'Set ADMIN_EMAIL and ADMIN_PASSWORD (min 6 chars) in environment variables before running seed:admin'
    );
  }

  await mongoose.connect(env.mongoUri);

  const existing = await User.findOne({ email });
  const hashedPassword = await bcrypt.hash(password, 10);

  if (existing) {
    existing.role = 'admin';
    existing.organizerStatus = 'approved';
    existing.isActive = true;
    existing.password = hashedPassword;
    existing.name = name;
    await existing.save();
    console.log(`Updated existing user ${email} to administrator.`);
  } else {
    await User.create({
      name,
      email,
      password: hashedPassword,
      role: 'admin',
      organizerStatus: 'approved',
      isActive: true,
    });
    console.log(`Created administrator account for ${email}.`);
  }

  await mongoose.connection.close();
}

seedAdmin().catch((err) => {
  console.error('Admin seed failed:', err.message);
  process.exit(1);
});
