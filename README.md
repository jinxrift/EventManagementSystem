# Event Manager Platform (MERN)

A full-stack Event Management and Digital QR Ticketing Platform built with MongoDB, Express, React, and Node.js.

## Core Capabilities

- **Authentication & Role-Based Access**: JWT authentication with `attendee`, `organizer`, and `admin` roles. Organizer privileges require administrator approval or a configured invitation code (`ORGANIZER_INVITE_CODE`). Administrators are provisioned strictly via CLI (`npm run seed:admin`).
- **Event Discovery & Management**: Full-text/regex search, category/location/date filtering, sorting (`upcoming`, `latest`, `alphabetical`, `popular`, `rating`), pagination, capacity enforcement, event cancellation, and organizer ownership controls.
- **Digital QR Ticketing**: Atomic capacity-checked registrations automatically issue unique `TKT-...` tickets with cryptographically secure 256-bit verification tokens and scannable QR codes.
- **QR Ticket Verification & Attendance**: Organizer check-in station with live webcam QR scanning (`jsQR`), QR image upload, and manual Ticket ID lookup fallback. Atomic status transitions (`active` → `used`) prevent duplicate check-ins. Organizers can search attendees, check them in, and export CSV rosters.
- **Reviews & Ratings**: Attendees can rate (1–5 stars) and review completed events they registered for (one review per attendee per event), updating aggregate event ratings.
- **Notifications**: In-app notification bell and activity feed for registrations, ticket issuance, cancellations, event updates, check-ins, and organizer application reviews, plus optional SMTP email integration via `nodemailer`.
- **Organizer Analytics**: Real-time database aggregations for registrations, check-ins, attendance rate, capacity utilization, category breakdown, and upcoming vs. historical performance.
- **Administrator Console**: Platform statistics, organizer application review queue, user account activation/suspension, and event report moderation.

---

## Architecture Overview

```text
project/
├── client/                     # React + Vite SPA
│   ├── src/
│   │   ├── components/         # Reusable UI (ConfirmModal, NotificationBell, StarRating, AnalyticsCharts, ProtectedRoute)
│   │   ├── pages/              # Route views (Events, EventDetail, EventForm, Auth, MyEvents, MyTickets, OrganizerCheckIn, EventAttendees, OrganizerAnalytics, AdminDashboard, Notifications)
│   │   ├── api.js              # Centralized fetch client (supports VITE_API_URL)
│   │   ├── AuthContext.jsx     # Session persistence + /api/auth/me verification
│   │   └── styles.css          # Responsive design system + print styles
│   └── vite.config.js          # Dev proxy (/api -> http://localhost:5001)
└── server/                     # Express REST API + Mongoose ODM
    ├── config/env.js           # Environment parsing & startup validation
    ├── controllers/            # Request/response handlers per domain
    ├── middleware/             # auth.js, errorHandler.js, rateLimit.js, sanitize.js
    ├── models/                 # User, Event, Ticket, Review, Notification
    ├── routes/                 # auth, events, tickets, notifications, analytics, admin
    ├── services/               # emailService, notificationService, ticketService, analyticsService
    ├── scripts/                # seedAdmin.js, migrateLegacyData.js
    ├── tests/                  # unit.test.js & api.test.js
    ├── app.js                  # Express app configuration (exportable for tests)
    └── server.js               # DB connection & HTTP server entrypoint
```

---

## Local Setup

Requires **Node.js 18+** and **MongoDB** (local instance or MongoDB Atlas).

### 1. Backend (`server/`)

```bash
cd server
cp .env.example .env
# Edit .env and set MONGO_URI and a strong JWT_SECRET
npm install
npm run dev
```

The API runs on `http://localhost:5001` (health check: `GET /api/health`).

#### Seed an Administrator Account

```bash
cd server
# Set ADMIN_EMAIL and ADMIN_PASSWORD in server/.env, then run:
npm run seed:admin
```

#### Upgrade Existing / Legacy Data (Optional)

If upgrading from an earlier schema version without losing existing users, events, or tickets:

```bash
cd server
npm run migrate:legacy
```

### 2. Frontend (`client/`)

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

The Vite dev server runs on `http://localhost:5173` and proxies `/api` requests to `http://localhost:5001`.

---

## Testing

```bash
# Fast unit, security, and service verification tests (no DB daemon required)
cd server
npm test

# Full MongoDB integration suite (requires MongoDB or TEST_MONGO_URI)
cd server
npm run test:integration

# Frontend production build check
cd client
npm run build
```

---

## Production Deployment

### Option A: Split Deployment (Recommended)

1. **Database**: Create a free **MongoDB Atlas** cluster and copy the connection string into `MONGO_URI`.
2. **Backend (Render / Railway / Fly.io)**:
   - Root directory: `server`
   - Build command: `npm install`
   - Start command: `npm start`
   - Environment variables:
     - `NODE_ENV=production`
     - `PORT=5001` (or platform-assigned port)
     - `MONGO_URI=<your-atlas-uri>`
     - `JWT_SECRET=<long-random-secret>`
     - `CORS_ORIGIN=https://your-frontend-domain.vercel.app`
     - Optional: `ORGANIZER_INVITE_CODE`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`
3. **Frontend (Vercel / Netlify)**:
   - Root directory: `client`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variable: `VITE_API_URL=https://your-backend-domain.onrender.com`
   - `client/vercel.json` is included for SPA route rewrites.

### Option B: Single-Service Deployment

1. Build the frontend: `cd client && npm install && npm run build`
2. Set `SERVE_CLIENT=true` in `server/.env` (alongside `MONGO_URI`, `JWT_SECRET`, `NODE_ENV=production`).
3. Start the server: `cd server && npm install && npm start`. Express serves `client/dist` alongside `/api/*`.

---

## Key API Endpoints

| Domain | Endpoints | Access |
|---|---|---|
| Health | `GET /api/health` | Public |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/apply-organizer`, `POST /api/auth/logout` | Public / Authenticated |
| Events | `GET /api/events`, `GET /api/events/:id`, `GET /api/events/mine`, `POST /api/events`, `PUT /api/events/:id`, `POST /api/events/:id/cancel`, `DELETE /api/events/:id`, `POST/DELETE /api/events/:id/register`, `GET /api/events/:id/attendees`, `POST /api/events/:id/report` | Public / Role-protected |
| Tickets | `GET /api/tickets`, `GET /api/tickets/:id`, `POST /api/tickets/verify` | Attendee Owner / Event Organizer |
| Reviews | `GET /api/events/:id/reviews`, `POST /api/events/:id/reviews`, `DELETE /api/events/:id/reviews/:reviewId` | Public / Event Attendee |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all` | Authenticated |
| Analytics | `GET /api/analytics/organizer` | Organizer / Admin |
| Admin | `GET /api/admin/stats`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/status`, `GET /api/admin/organizer-applications`, `PATCH /api/admin/organizer-applications/:id`, `GET /api/admin/events`, `PATCH /api/admin/events/:id/moderate` | Admin only |
