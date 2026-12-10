const router = require('express').Router();
const analyticsController = require('../controllers/analyticsController');
const { protect, organizerOnly } = require('../middleware/auth');

router.use(protect, organizerOnly);
router.get('/organizer', analyticsController.organizerAnalytics);

module.exports = router;
