# Feature Roadmap & Architecture Extension Guide

This document tracks implemented capabilities, verification boundaries, and recommended future enhancements along with the exact modules to extend.

---

## 1. Completed Functionality

### Core Platform & Security
- JWT authentication, `bcryptjs` hashing, active account verification, and session refresh (`GET /api/auth/me`).
- Role-based access control (`attendee`, `organizer`, `admin`) with gated organizer registration (admin approval queue or `ORGANIZER_INVITE_CODE`) and CLI-seeded administrator accounts (`server/scripts/seedAdmin.js`).
- `helmet`, `express-rate-limit` on auth/verification endpoints, MongoDB operator sanitization (`server/middleware/sanitize.js`), strict CORS allowlist, and centralized error handling.

### Event Discovery, Registration & Digital Ticketing
- Public discovery with search, category, location, upcoming/past filter, sorting, pagination, and event detail pages.
- Atomic capacity-checked event registration (`$addToSet` + `$expr` capacity guard) preventing overselling under concurrency.
- Unique `TKT-...` digital tickets with 256-bit verification tokens, scannable QR code generation (`qrcode`), ticket cancellation, and printable/downloadable passes.

### Organizer & Attendee Workflows
- **QR Ticket Verification**: Webcam QR scanning (`jsqr`), QR image upload fallback, and manual Ticket ID lookup with atomic `active` → `used` check-in transitions.
- **Attendance Management**: Searchable attendee roster per event, status filtering, one-click check-in, summary metrics, and CSV export.
- **Reviews & Ratings**: Post-event 1–5 star ratings and written reviews restricted to attendees who registered, enforced at one review per attendee per event.
- **Notifications**: In-app notification bell and history feed (`server/models/Notification.js`, `server/services/notificationService.js`) plus optional SMTP email delivery (`server/services/emailService.js`).
- **Organizer Analytics**: Real database aggregations for registrations, check-ins, attendance rate, capacity utilization, category breakdown, and upcoming vs. historical performance.
- **Administrator Console**: Platform stats, organizer application approval/rejection, user suspension, and reported event moderation.

---

## 2. Remaining Verification (Environment-Dependent)

- **Live MongoDB / Atlas End-to-End Run**: `server/tests/api.test.js` covers the full HTTP + MongoDB lifecycle, but local execution requires either an active MongoDB URI (`TEST_MONGO_URI`) or an environment where Windows Application Control allows spawning `mongod.exe`.
- **Live Camera QR Scanning & SMTP Email**: Browser webcam permissions and live SMTP credentials require verification in target deployment environments.

---

## 3. Suggested Future Enhancements (Modular Extension Points)

### A. Paid Ticketing & Promo Codes
- **What to add**: `price`, `currency`, and `ticketTiers` on `Event`; `Order` model; payment webhook handler.
- **Modules to modify**:
  - `server/models/Event.js`, `server/models/Ticket.js`
  - New `server/services/paymentService.js` + `server/routes/payments.js`
  - `server/controllers/eventController.js` (`registerForEvent` hooks into payment confirmation)
  - `client/src/pages/EventForm.jsx` and `client/src/pages/EventDetail.jsx`

### B. Event Cover Images & Media Uploads
- **What to add**: Event banner image upload (S3 / Cloudinary / local static storage) with MIME & size validation.
- **Modules to modify**:
  - `server/models/Event.js` (add `bannerUrl`)
  - New `server/middleware/upload.js` + `server/services/storageService.js`
  - `client/src/pages/EventForm.jsx`, `client/src/pages/Events.jsx`, `client/src/pages/EventDetail.jsx`

### C. Waitlists for Sold-Out Events
- **What to add**: FIFO waitlist queue when `attendees.length === capacity`, auto-promoting or notifying the next user upon RSVP cancellation.
- **Modules to modify**:
  - `server/models/Event.js` (or dedicated `Waitlist` collection)
  - `server/controllers/eventController.js` (`registerForEvent`, `cancelRegistration`)
  - `server/services/notificationService.js`
  - `client/src/pages/EventDetail.jsx`

### D. Calendar Integration (`.ics` Export) & Automated Event Reminders
- **What to add**: Downloadable `.ics` calendar invites per ticket and scheduled 24-hour reminder jobs.
- **Modules to modify**:
  - `server/controllers/ticketController.js` (`.ics` generator endpoint)
  - New `server/jobs/reminderJob.js` calling `notificationService.notifyManyUsers`
  - `client/src/pages/MyTickets.jsx` and `client/src/pages/EventDetail.jsx`

### E. Multi-Session / Multi-Day Events & Co-Organizers
- **What to add**: `coOrganizers` array on `Event` and sub-sessions for conferences.
- **Modules to modify**:
  - `server/models/Event.js`
  - `server/services/ticketService.js` and `server/controllers/eventController.js` ownership checks
  - `client/src/pages/EventForm.jsx`
