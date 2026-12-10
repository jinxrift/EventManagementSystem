const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
    attendee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { timestamps: true }
);

reviewSchema.index({ event: 1, attendee: 1 }, { unique: true, name: 'one_review_per_attendee_event' });
reviewSchema.index({ event: 1, createdAt: -1 });

module.exports = mongoose.model('Review', reviewSchema);
