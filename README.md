# Event Manager (MERN)

Simple event management app: organizers create/edit/delete events, attendees register (RSVP) with capacity limits.

## Setup
Requires Node 18+ and MongoDB (local or Atlas).

### 1. Server
```bash
cd server
cp .env.example .env      # set MONGO_URI and JWT_SECRET
npm install
npm run dev               # http://localhost:5001
```

### 2. Client
```bash
cd client
npm install
npm run dev               # http://localhost:5173 (proxies /api to :5001)
```

## API
| Method | Route | Access |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | public |
| GET | /api/events, /api/events/:id | public |
| POST | /api/events | organizer |
| PUT/DELETE | /api/events/:id | owner organizer |
| POST/DELETE | /api/events/:id/register | logged in |

## Ideas to extend
Search/filter, event categories, image upload, email confirmations, admin role, pagination, "My events" page.
