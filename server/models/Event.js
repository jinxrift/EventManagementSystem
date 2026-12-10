const mongoose = require('mongoose');

const EVENT_CATEGORIES = [
  'Technology',
  'Cultural',
  'Sports',
  'Business',
  'Education',
  'Entertainment',
  'Workshop',
  'Other',
];

const reportSchema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ['open', 'resolved', 'dismissed'], default: 'open' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 3000 },
    date: { type: Date, required: true },
    location: { type: String, required: true, trim: true, maxlength: 200 },
    category: { type: String, enum: EVENT_CATEGORIES, default: 'Other' },
    capacity: { type: Number, default: 100, min: 1, max: 100000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    attendees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    status: {
      type: String,
      enum: ['published', 'cancelled', 'removed'],
      default: 'published',
      index: true,
    },
    cancellationReason: { type: String, default: '', trim: true, maxlength: 500 },
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    reports: { type: [reportSchema], default: [] },
    reportCount: { type: Number, default: 0, min: 0, index: true },
  },
  { timestamps: true }
);

eventSchema.index({ date: 1, status: 1 });
eventSchema.index({ category: 1, date: 1 });
eventSchema.index({ createdBy: 1, date: 1 });

module.exports = mongoose.model('Event', eventSchema);
module.exports.EVENT_CATEGORIES = EVENT_CATEGORIES;
