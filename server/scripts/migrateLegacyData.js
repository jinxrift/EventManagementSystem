const mongoose = require('mongoose');
const { env } = require('../config/env');
const User = require('../models/User');
const Event = require('../models/Event');
const Review = require('../models/Review');

async function migrateLegacyData() {
  if (!env.mongoUri) {
    throw new Error('MONGO_URI is required');
  }
  await mongoose.connect(env.mongoUri);
  console.log('Connected to MongoDB for safe legacy data migration...');

  // 1. Ensure existing organizers have organizerStatus: 'approved'
  const orgResult = await User.updateMany(
    { role: 'organizer', $or: [{ organizerStatus: { $exists: false } }, { organizerStatus: 'none' }] },
    { $set: { organizerStatus: 'approved' } }
  );

  // 2. Ensure existing users have isActive: true
  const activeResult = await User.updateMany(
    { isActive: { $exists: false } },
    { $set: { isActive: true } }
  );

  // 3. Ensure existing events have status: 'published' and reportCount: 0
  const eventResult = await Event.updateMany(
    { status: { $exists: false } },
    { $set: { status: 'published', reportCount: 0 } }
  );

  // 4. Sync event rating fields from any existing reviews
  const reviewStats = await Review.aggregate([
    { $group: { _id: '$event', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  for (const stat of reviewStats) {
    await Event.updateOne(
      { _id: stat._id },
      { $set: { averageRating: Math.round(stat.avg * 10) / 10, reviewCount: stat.count } }
    );
  }

  console.log('Migration complete:', {
    organizersUpdated: orgResult.modifiedCount,
    usersActivated: activeResult.modifiedCount,
    eventsPublished: eventResult.modifiedCount,
    eventRatingsSynced: reviewStats.length,
  });

  await mongoose.connection.close();
}

migrateLegacyData().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
