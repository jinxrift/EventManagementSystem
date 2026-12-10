const router = require('express').Router();
const ticketController = require('../controllers/ticketController');
const { protect, organizerOnly, requireRole } = require('../middleware/auth');
const { verifyLimiter } = require('../middleware/rateLimit');

router.use(protect);

router.post('/verify', verifyLimiter, organizerOnly, ticketController.verifyTicket);
router.get('/', requireRole('attendee'), ticketController.listMyTickets);
router.get('/:id', requireRole('attendee'), ticketController.getMyTicket);

module.exports = router;
