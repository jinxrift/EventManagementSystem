const router = require('express').Router();
const adminController = require('../controllers/adminController');
const { protect, adminOnly } = require('../middleware/auth');

router.use(protect, adminOnly);

router.get('/stats', adminController.getPlatformStats);
router.get('/users', adminController.listUsers);
router.patch('/users/:id/status', adminController.updateUserStatus);
router.get('/organizer-applications', adminController.listOrganizerApplications);
router.patch('/organizer-applications/:id', adminController.reviewOrganizerApplication);
router.get('/events', adminController.listAllEvents);
router.patch('/events/:id/moderate', adminController.moderateEvent);

module.exports = router;
