const router = require('express').Router();
const eventController = require('../controllers/eventController');
const reviewController = require('../controllers/reviewController');
const { protect, optionalAuth, organizerOnly } = require('../middleware/auth');

router.get('/mine', protect, eventController.myEvents);
router.get('/', optionalAuth, eventController.listEvents);
router.get('/:id', optionalAuth, eventController.getEvent);

router.post('/', protect, organizerOnly, eventController.createEvent);
router.put('/:id', protect, organizerOnly, eventController.updateEvent);
router.post('/:id/cancel', protect, organizerOnly, eventController.cancelEvent);
router.delete('/:id', protect, organizerOnly, eventController.deleteEvent);

router.post('/:id/register', protect, eventController.registerForEvent);
router.delete('/:id/register', protect, eventController.cancelRegistration);

router.get('/:id/attendees', protect, organizerOnly, eventController.getEventAttendees);
router.post('/:id/report', protect, eventController.reportEvent);

router.get('/:id/reviews', reviewController.listEventReviews);
router.post('/:id/reviews', protect, reviewController.createEventReview);
router.delete('/:id/reviews/:reviewId', protect, reviewController.deleteEventReview);

module.exports = router;
