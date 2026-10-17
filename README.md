# Shuddle Arena

Shuddle Arena is a badminton court booking and tournament management platform. It provides role-based dashboards for platform administrators, court owners, arena staff, tournament organizers, and players.

The project contains a React frontend and an Express/MongoDB backend. Authentication,
organizer requests, and court booking flows call the API; other dashboard views
still contain demo data. See [API documentation](api.md) for setup, endpoints,
examples, and implementation boundaries, and [backend structure](server/README.md)
for the code organization.

## System Features

### Shared User Features

- Account registration and sign in
- Password recovery foundation
- Role-specific dashboards
- Notifications for bookings, matches, payments, and schedule changes
- Shared profile management

### Superadmin

- Platform dashboard
- User management
- Court and facility management
- Tournament management
- Reports and platform settings
- Access to platform-wide activity and analytics

### Court Owner

- Facility dashboard
- Court listing and status management
- Booking and schedule management
- Revenue and utilization summaries
- Staff account management foundation

### Staff

- Daily operations dashboard
- Booking check-in and check-out workflows
- Court availability and status updates
- Member and schedule views
- Issue reporting and operational reports foundation

### Tournament Organizer and Player

The database model already supports tournament organizers and players through tournament registration, matches, rankings, payments, reviews, and booking collections. Their dedicated dashboard screens will be added as the frontend continues to expand.

## Technology Stack

### Frontend

- React 19 and React Router 7
- Vite 8 with the React Compiler
- Tailwind CSS v4
- Base UI and shadcn/ui components
- TanStack Table, dnd-kit, and Recharts
- Lucide React icons, Geist, next-themes, and Sonner

### Backend and data

- Node.js 22.13+ and Express 5
- MongoDB with Mongoose 8; transactions require a replica set
- Express sessions stored in MongoDB with connect-mongo
- Zod validation, bcrypt password hashing, Helmet, CORS, and express-rate-limit

### Development and testing

- npm, with separate packages in `app/` and `server/`
- ESLint
- Vitest and Testing Library for frontend tests
- Node.js test runner, Supertest, and mongodb-memory-server for API tests

## Project Structure

```text
shuddle-arena/
├── context/                 # System requirements and design references
├── db/
│   └── schema.js            # MongoDB collections, validators, and indexes
├── app/
│   ├── public/
│   ├── src/
│   │   ├── app/             # Role configuration and application metadata
│   │   ├── components/      # Shared UI and dashboard components
│   │   ├── layouts/         # Landing and dashboard layouts
│   │   ├── pages/
│   │   │   ├── auth/
│   │   │   ├── landing/
│   │   │   ├── superadmin/
│   │   │   ├── court-owner/
│   │   │   ├── staff/
│   │   │   └── views/       # Shared views such as Profile
│   │   ├── App.jsx          # Application routes
│   │   ├── App.css
│   │   └── index.css
│   └── package.json
└── README.md
```

## Frontend Setup

Requirements:

- Node.js 22.13+ or Node.js 24+
- npm

Install dependencies and start the development server:

```bash
cd app
npm install
npm run dev
```

The Vite development server will print the local URL in the terminal.

For complete backend, MongoDB replica-set, seed-account, Compass, and
collaborator instructions, see [context/LOCAL_SETUP.md](context/LOCAL_SETUP.md).

## Available Scripts

Run these commands from the `app` directory:

```bash
npm run dev       # Start the Vite development server
npm run build     # Create a production build
npm run lint      # Run ESLint
npm run preview   # Preview the production build
```

## Dashboard Routes

The current frontend routes include:

| Role | Route | Purpose |
|---|---|---|
| Public | `/` | Landing page |
| Auth | `/auth/login` | Sign in |
| Auth | `/auth/signup` | Account registration |
| Superadmin | `/superadmin/dashboard` | Platform overview |
| Superadmin | `/superadmin/users` | User management |
| Superadmin | `/superadmin/courts` | Facility management |
| Superadmin | `/superadmin/tournaments` | Tournament management |
| Superadmin | `/superadmin/reports` | Platform reports |
| Superadmin | `/superadmin/settings` | Platform settings |
| Court Owner | `/court-owner/dashboard` | Facility overview |
| Staff | `/staff/dashboard` | Arena operations |

All current roles also have a shared profile route under their role prefix, for example `/superadmin/profile`, `/court-owner/profile`, and `/staff/profile`.

## Database Schema

The MongoDB schema is defined in [db/schema.js](db/schema.js). It creates or updates collections for:

- Users, password resets, and notifications
- Facilities, courts, and facility staff
- Bookings, payments, and refund requests
- Tournaments, registrations, and matches
- Court reviews and player rankings
- Issue reports and generated reports

Run the schema with `mongosh`:

```bash
mongosh "mongodb://localhost:27017" db/schema.js
```

The script uses the `shuddle_arena` database, applies MongoDB document validators, and creates indexes for authentication, ownership, scheduling, reporting, and tournament lookups.

## Current Development Status

- Role-based dashboard layouts are implemented.
- Superadmin, Court Owner, and Staff dashboard screens are implemented.
- Shared responsive sidebar, profile, navigation groups, and dashboard components are implemented.
- MongoDB collection definitions and indexes are implemented.
- Cookie authentication, scoped authorization, and persistent booking flows are connected. See `api.md` for the implemented routes and remaining workflows.

## Design References

Product requirements and design conventions are maintained in:

- [context/USERS.md](context/USERS.md)
- [context/DESIGN.md](context/DESIGN.md)
- [context/implementation_plan.md](context/implementation_plan.md)
