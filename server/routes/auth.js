const router = require('express').Router();
const authController = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');

router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.get('/me', protect, authController.me);
router.post('/apply-organizer', protect, authController.applyOrganizer);
router.post('/logout', protect, authController.logout);

module.exports = router;
