const asyncHandler = require('../utils/asyncHandler');
const { getOrganizerAnalytics } = require('../services/analyticsService');

exports.organizerAnalytics = asyncHandler(async (req, res) => {
  const targetOrganizerId =
    req.user.role === 'admin' && req.query.organizerId ? req.query.organizerId : req.user.id;
  const analytics = await getOrganizerAnalytics(targetOrganizerId);
  res.json(analytics);
});
