# ANSYNC — Multi-Tenant Booking Platform

> **Final Week 6 setup:** see [Migrations, Docker & Polish](#week-6--migrations-docker--polish) for the complete containerized stack, online migration, health endpoints and final tests.

ANSYNC is a booking platform I'm building as part of my **6-week Full-Stack Developer Internship at Parallax Labs (Cohort 4)**.

The idea behind ANSYNC is to create one application that different businesses can use to manage their bookings, while keeping each business's data separate.

For example, a photography studio and a beauty salon could both use ANSYNC, but each business would have its own workspace, services, and bookings.

I'm developing the project step by step, starting with the database structure, authentication, and organization setup.

## Tech Stack

These are the main technologies I'm using:

| Technology | Why I'm using it |
|---|---|
| Next.js 16 | To build the frontend and backend in the same project |
| React | To create reusable UI components |
| TypeScript | To make the code easier to maintain and catch type errors |
| Tailwind CSS | To build responsive interfaces |
| PostgreSQL 16 | To store users, organizations, services, and bookings |
| Prisma ORM 8 (release candidate) | To define the database models and work with PostgreSQL |
| Docker Compose | To run the full stack locally |
| Zod | To validate incoming data |
| bcryptjs | To hash user passwords before saving them |
| JOSE | To create and verify signed session tokens |
| FullCalendar | Interactive calendar views |
| Sonner | Toast notifications |
| node-postgres (pg) | Tenant-scoped SQL transactions and password recovery |
| Nodemailer | SMTP password recovery emails |
| Postman | API testing and documentation |
| Git & GitHub | To track changes and submit my work |

## What I'm Building

The platform is designed around these features:

- **User accounts:** Users can register and access an account sign-in interface.
- **Organization workspaces:** A user can create a workspace for their business.
- **Multi-tenant structure:** Different organizations use the same application but should only access their own data.
- **Team roles:** Users can belong to organizations with different roles.
- **Services:** Each organization can manage its own services.
- **Bookings:** Organizations will be able to manage bookings connected to their services.

The internship project is organized into weekly milestones, beginning with architecture and tenant-aware data modeling.

## Week 1 — Project Architecture & Multi-Tenant Schema

For the first week, I focused on building the foundation of the application.

### What I've Implemented

- Created the Next.js project using TypeScript and Tailwind CSS.
- Set up PostgreSQL using Docker Compose.
- Designed five database models and their relationships.
- Added the database schema and migration-related files.
- Built responsive registration, login UI, and organization onboarding pages.
- Created a registration API that hashes passwords before storing them.
- Added signed session tokens stored in HTTP-only cookies.
- Connected workspace creation to the database.
- Added an OWNER membership when a user creates a workspace.
- Created an API to retrieve workspaces belonging to the authenticated user.
- Initialized the Git repository and uploaded the project to GitHub.

## Project Structure

This is the current structure of the main project files:

```text
ANSYNC-booking-platform/
├── database/
│   ├── rls.sql
│   ├── seed.sql
│   ├── week2-idempotency.sql
│   └── password-reset.sql
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/login/route.ts
│   │   │   ├── auth/logout/route.ts
│   │   │   ├── auth/forgot-password/route.ts
│   │   │   ├── auth/reset-password/route.ts
│   │   │   ├── bookings/route.ts
│   │   │   ├── bookings/[bookingId]/route.ts
│   │   │   ├── services/route.ts
│   │   │   ├── auth/register/route.ts
│   │   │   ├── my-workspaces/route.ts
│   │   │   └── tenants/route.ts
│   │   ├── dashboard/layout.tsx
│   │   ├── dashboard/page.tsx
│   │   ├── dashboard/bookings/page.tsx
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   ├── onboarding/layout.tsx
│   │   ├── onboarding/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   ├── reset-password/page.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── lib/
│   │   ├── auth.ts
│   │   ├── tenant-db.ts
│   │   ├── mail.ts
│   │   ├── password-reset-db.ts
│   │   └── env.ts
│   └── prisma/
│       ├── contract.prisma
│       ├── contract.json
│       ├── contract.d.ts
│       └── db.ts
├── postman/
│   └── ANSYNC.postman_collection.json
├── migrations/
├── public/
├── docker-compose.yml
├── prisma.config.ts
├── postcss.config.mjs
├── next.config.ts
├── package.json
├── .env.example
└── README.md
```

I separated the project into a few main parts:

- `src/app` contains the pages and API routes.
- `src/lib` contains shared logic, such as authentication helpers.
- `src/prisma` contains the database contract and connection setup.
- `migrations` contains database schema history files.
- `docker-compose.yml` defines the local PostgreSQL service.
- `database/rls.sql` contains the PostgreSQL Row-Level Security policies.
- `database/seed.sql` contains sample data used for testing.
- `src/lib/env.ts` validates the required environment variables using Zod.

This structure makes it easier for me to find files and keep the frontend, backend, and database code organized.

## Database Design

I chose PostgreSQL because the platform has several related types of data.

The database currently contains five main models.

### 1. Tenant

A tenant represents an organization or business using ANSYNC.

Each tenant has a unique `slug`, which can be used as part of its workspace address.

### 2. User

The User model stores account information, including the user's name, email, and hashed password.

### 3. Membership

Membership connects users to organizations.

I decided to keep Membership separate from User because one user might belong to more than one organization.

For example, someone could be an OWNER in one workspace and a MEMBER in another.

Each membership has a role and connects one user to one tenant.

### 4. Service

Each service belongs to a specific tenant.

Services contain information such as their name, duration, description, and optional price.

### 5. Booking

A booking connects a user to a service and a tenant.

It includes a start time, end time, and booking status.

I also used a composite relationship between `serviceId` and `tenantId` to help prevent bookings from referencing services belonging to another tenant.

## Entity Relationship Diagram (ERD)

This diagram shows how the five models are connected.

```mermaid
erDiagram
    TENANT ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : belongs_to
    TENANT ||--o{ SERVICE : owns
    TENANT ||--o{ BOOKING : contains
    USER ||--o{ BOOKING : makes
    SERVICE ||--o{ BOOKING : has

    TENANT {
        int id PK
        string name
        string slug UK
        datetime createdAt
    }

    USER {
        int id PK
        string name
        string email UK
        string passwordHash
        datetime createdAt
    }

    MEMBERSHIP {
        int id PK
        int tenantId FK
        int userId FK
        string role
    }

    SERVICE {
        int id PK
        int tenantId FK
        string name
        string description
        int duration
        float price
    }

    BOOKING {
        int id PK
        int tenantId FK
        int userId FK
        int serviceId FK
        datetime startTime
        datetime endTime
        string status
        datetime createdAt
    }
```

## How Multi-Tenancy Works

The main idea is that different businesses share the same application, but their data should stay separated.

For this, I added `tenantId` to the Service and Booking models.

The Membership model connects users to the workspaces they belong to.

When a user creates a workspace, the backend creates a Tenant and a Membership with the OWNER role.

I added PostgreSQL Row-Level Security (RLS) policies for the Membership, Service, and Booking tables.

For queries executed as the `ansync_app` role with the active tenant context set, these policies restrict access to tenant-owned records.

I tested the policies using different tenant IDs and confirmed that records from another tenant were not returned.

The SQL policies are scoped to the `ansync_app` database role and use the `app.current_tenant_id` setting. The workspace API independently filters memberships by the authenticated user ID.

## Authentication

For registration, the backend validates the submitted data and checks whether the email is already registered.

Passwords are hashed using bcryptjs before being stored in PostgreSQL.

After registration, the application creates a signed session token using JOSE and stores it in an HTTP-only cookie.

The session token allows the backend to identify the authenticated user.

The login API verifies credentials using bcryptjs. Logout clears the session cookie. Dashboard and onboarding layouts check authentication.

Password recovery sends a real email through SMTP. The server generates a random token, stores only its SHA-256 hash, and expires it after 15 minutes. A successful reset consumes the token, invalidates other unused reset tokens, hashes the new password and increments the user’s `sessionVersion` in one transaction. Session verification checks this version against the database, rejecting older sessions. Recovery requests return a generic response and are throttled per account.

## API Routes

These are the API endpoints implemented so far:

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Creates a new user account |
| POST | `/api/tenants` | Creates a new workspace and its OWNER membership |
| GET | `/api/my-workspaces` | Returns workspaces associated with the authenticated user |

The API routes use server-side validation and database queries.

See the Week 2 API reference below for additional endpoints.

## How to Run the Project Locally

### Requirements

Before starting, make sure you have:

- Node.js and npm
- Docker Desktop
- Git

### Step 1 — Clone the Repository

```bash
git clone https://github.com/Ansam-web/ANSYNC-booking-platform.git
cd ANSYNC-booking-platform
```

### Step 2 — Install Dependencies

```bash
npm ci
```

### Step 3 — Set Up Environment Variables

Create a `.env` file based on `.env.example`.

The project requires:

```env
DATABASE_URL="postgresql://ansync:ansync_dev_password@localhost:5432/ansync_db"
TENANT_DATABASE_URL="postgresql://ansync_app:YOUR_APP_ROLE_PASSWORD@localhost:5432/ansync_db"
SESSION_SECRET="REPLACE_WITH_A_RANDOM_SECRET_AT_LEAST_32_CHARACTERS_LONG"
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-project-email@gmail.com
SMTP_PASS=your-app-password
SMTP_FROM="ANSYNC <your-project-email@gmail.com>"
APP_URL=http://localhost:3000
```

The PostgreSQL username, password, and database name must match the values configured in `docker-compose.yml`.

The session secret should be a randomly generated value, not the example shown above.

The real `.env` file is ignored by Git because it contains sensitive information. The Docker Compose password shown above is for local development only. Generate a unique session secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

For Gmail SMTP, enable two-step verification and create an App Password if your account supports it. Use that password in `SMTP_PASS`, not your normal Gmail password. The sender account and the registered recipient account are separate concepts. Never commit real SMTP credentials. For deployment, set `APP_URL` to the public HTTPS origin; localhost reset links only work on the machine running the app.

### Step 4 — Start PostgreSQL

```bash
docker compose up -d postgres redis
```

### Step 5 — Set Up the Database

This project uses the Prisma ORM 8 contract-based workflow.

Generate the database contract:

```bash
npm run contract:emit
```

Initialize the database schema:

```bash
npx prisma db init
```


### Step 6 — Configure Tenant Isolation and Seed Data

Create a restricted PostgreSQL login role for tenant-scoped queries.

Open the PostgreSQL terminal:

```powershell
docker exec -it ansync-postgres psql -U ansync -d ansync_db
```

Run the following SQL commands on a fresh database:

```sql
CREATE ROLE ansync_app
WITH LOGIN PASSWORD 'YOUR_APP_ROLE_PASSWORD'
NOSUPERUSER NOBYPASSRLS;

GRANT CONNECT ON DATABASE ansync_db TO ansync_app;
GRANT USAGE ON SCHEMA public TO ansync_app;

GRANT SELECT ON "Service", "Membership" TO ansync_app;

GRANT SELECT, INSERT, UPDATE, DELETE
ON "Booking" TO ansync_app;

GRANT USAGE, SELECT
ON ALL SEQUENCES IN SCHEMA public TO ansync_app;
```

Replace the example password with a secure password matching
the TENANT_DATABASE_URL variable in your .env file.

Exit PostgreSQL:

```sql
\q
```

Apply the Row-Level Security policies:

```powershell
Get-Content database/rls.sql | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

Insert the sample data:

```powershell
Get-Content database/seed.sql | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

### Step 7 — Week 2 Database Setup

Apply the booking idempotency schema and its RLS policy:

```powershell
Get-Content database/week2-idempotency.sql | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

This creates the BookingIdempotency table, configures tenant
isolation, and grants the required permissions to ansync_app.

The application uses tenant-scoped transactions and idempotency
keys to prevent duplicate bookings and isolate tenant data.

Apply the password recovery schema **before starting the application** (after creating the restricted role):

```powershell
Get-Content database/password-reset.sql | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

This creates `PasswordResetToken` and adds `User.sessionVersion`, which is required for session verification.

### Step 8 — Start the Application

```bash
npm run dev
```

Then open:

http://localhost:3000

### Available Pages

| Page | URL |
|---|---|
| Home | `/` |
| Register | `/register` |
| Login | `/login` |
| Forgot Password | `/forgot-password` |
| Reset Password | `/reset-password` |
| Organization Setup | `/onboarding` |
| Dashboard | `/dashboard` |
| Bookings | `/dashboard/bookings` |

## Challenges I Faced

During the first week, I ran into a few problems while setting up the project.

**1. Next.js development server**

At one point, I had multiple development servers running, which caused port conflicts and made debugging confusing.

I learned how to identify the running server and manage the terminals more carefully.

**2. Tailwind CSS**

The application pages were loading without their expected styling.

I checked the Tailwind and PostCSS setup and fixed the configuration so the styles were applied correctly.

**3. Prisma ORM 8**

The Prisma version I installed uses a different workflow from many older tutorials.

I had to understand the contract-based setup, generate the contract files, and work with the available database API.

**4. Connecting the frontend to the backend**

I started with the registration and onboarding interfaces, then connected them to API routes and PostgreSQL.

Testing the workspace creation helped me understand how the form, API, database, and authentication session work together.

## Week 1 Progress

During Week 1, I focused on setting up the main structure of ANSYNC.

I created the Next.js project, connected PostgreSQL through Docker, and designed five database models: Tenant, User, Membership, Service, and Booking.

I built the registration, login UI, and onboarding interfaces. I also connected registration and workspace creation to backend API routes.

For security, I added password hashing, signed session tokens, environment variable validation, and PostgreSQL RLS policies.

I tested the PostgreSQL RLS policies with different tenant IDs and added sample data for database testing.

This week helped me understand how the frontend, backend, authentication, and database work together.

## Week 2 — Booking APIs & Calendar UI

During Week 2, I extended the application foundation into a working booking management dashboard.

### Implemented Features

- Login with bcrypt credential verification and HTTP-only session cookies.
- Booking creation, listing, details, rescheduling and deletion.
- Workspace selection and service retrieval.
- FullCalendar month, week and day views, plus a booking list.
- Booking forms with client-side and server-side validation.
- Responsive dashboard with booking totals and status summaries.
- Toast notifications, manual retry and session-expiry handling.

### API Reference

Protected routes use the session cookie obtained through login. Booking endpoints return errors in the format `{ "error": { "code": "...", "message": "..." } }`. Authentication and workspace endpoints may instead return a top-level `message`.

| Method | Endpoint | Purpose | Success |
|---|---|---|---|
| POST | `/api/auth/login` | Authenticate and set session cookie | 200 |
| POST | `/api/auth/logout` | Clear session cookie | 200 |
| POST | `/api/auth/forgot-password` | Request a recovery email | 200 |
| POST | `/api/auth/reset-password` | Reset password with a valid token | 200 |
| GET | `/api/my-workspaces` | Retrieve accessible workspaces | 200 |
| GET | `/api/services?tenantId=3` | Retrieve workspace services | 200 |
| GET | `/api/bookings?tenantId=3` | List bookings | 200 |
| POST | `/api/bookings` | Create an idempotent booking | 201 |
| GET | `/api/bookings/{bookingId}?tenantId=3` | Booking details | 200 |
| PATCH | `/api/bookings/{bookingId}?tenantId=3` | Reschedule booking | 200 |
| DELETE | `/api/bookings/{bookingId}?tenantId=3` | Delete booking | 200 |

Example creation request (replace IDs and choose an available future time):

```http
POST /api/bookings
Content-Type: application/json
Idempotency-Key: example-unique-key
```

```json
{"tenantId":3,"serviceId":2,"startTime":"2027-12-01T10:00:00.000Z"}
```

PATCH accepts a JSON body containing `startTime` in ISO 8601 format and preserves the existing booking duration.

### Idempotency and Conflict Prevention

POST requires an `Idempotency-Key` of at most 128 characters. The server normalizes the start time and hashes the request using SHA-256. Successful responses are stored in `BookingIdempotency`, keyed by tenant, user and request key. Repeating the same request returns the original response without creating a duplicate; reusing the key with different data returns 409.

Creation and mutations acquire the same tenant-scoped PostgreSQL advisory transaction lock. The backend checks for overlapping non-cancelled bookings before inserting or rescheduling. Adjacent bookings are allowed. Booking creation and its saved idempotency response are committed together.

### Tenant Isolation and Authorization

The API verifies the session and workspace membership. The `withTenant` helper uses a restricted database connection, sets `app.current_tenant_id` within a transaction, and commits or rolls back before releasing the connection. RLS provides an additional tenant boundary. Only workspace owners or the user who owns a booking can reschedule or delete it, subject to membership checks. Cancelled bookings cannot be rescheduled.

Week 2 adds the supporting `BookingIdempotency` table with composite primary key (`tenantId`, `userId`, `key`), request hash, saved response body/status and creation timestamp. The Week 1 ERD above describes the five core models.

### Error Handling

| Status | Meaning |
|---|---|
| 400 | Invalid input or missing idempotency key |
| 401 | Missing or invalid session |
| 403 | Unauthorized workspace or booking operation |
| 404 | Booking or service not found |
| 409 | Booking or idempotency conflict |
| 500 | Unexpected server error |

The dashboard displays toast notifications and a manual retry action. Missing or expired sessions trigger a redirect to login.

### Postman Testing

Import `postman/ANSYNC.postman_collection.json` into Postman. Start the local database and application, set `baseUrl` to `http://localhost:3000`, enter test credentials locally, and configure `forbiddenTenantId` to an existing workspace the test user cannot access. Use a workspace with at least one service. Run the collection in order with one iteration. Login uses the Postman cookie jar; the unauthorized test must run without the session cookie. Never commit real credentials or session cookies.

| Test | Expected status |
|---|---|
| Login | 200 |
| My workspaces | 200 |
| Services | 200 |
| List bookings | 200 |
| Create booking | 201 |
| Replay same key | 201 |
| Key conflict | 409 |
| Overlap conflict | 409 |
| Booking details | 200 |
| Update booking | 200 |
| Invalid input | 400 |
| Cross-tenant access | 403 |
| Delete test booking | 200 |
| Verify deletion | 404 |
| Unauthorized access | 401 |

All 15 requests passed in an earlier reported local test run. Re-run the collection after authentication changes. The collection creates and deletes a test booking; its idempotency record remains.

### Challenges and Lessons

I worked through calendar styling and dependency compatibility, mobile layout adjustments, database availability and session handling. Testing the API separately helped distinguish authentication and database errors from frontend rendering issues.

### Final Verification

```bash
npx tsc --noEmit
npm run lint
npm run build
```

Run all three checks before submitting changes. All three passed in the latest reported local build.

### Password Recovery Testing

Use a registered test account with an accessible email inbox. Request a reset link, open it on the development machine, choose a new password and sign in. Email delivery and sign-in with the new password were verified locally. Also verify rejection of the old password, reused or expired tokens, and older sessions in a second browser. These recovery checks are separate from the booking Postman collection.

### Current Limitations

The application is configured for local development. Production deployment requires HTTPS, secure credentials, a public application URL and additional abuse protection for recovery requests (including IP-based rate limiting). A clean database setup should be verified separately before deployment.

## Next Steps

In the coming weeks, I plan to extend the platform according to the remaining internship milestones.

## Author

**Ansam**

Full-Stack Developer Intern — Parallax Labs, Cohort 4

GitHub: https://github.com/Ansam-web

## Week 3 — Payments, Webhooks & Pricing UI

During Week 3, I integrated Stripe Billing into ANSYNC to
support workspace-level subscription management.

### Implemented Features

- Stripe Checkout for recurring monthly subscriptions.
- Free, Pro and Business pricing plans.
- Responsive side-by-side pricing cards.
- Stripe Customer Portal integration.
- Subscription upgrades and downgrades.
- Prorated subscription payments.
- Scheduled subscription cancellation.
- Billing history and invoice PDF downloads.
- Secure webhook signature verification.
- Duplicate webhook protection.
- Automatic frontend subscription synchronization.
- Owner-only billing management and tenant isolation.

### Subscription Plans

| Plan | Monthly Price |
|---|---:|
| Free | $0 |
| Pro | $19 |
| Business | $49 |

All prices are in USD. Subscriptions belong to workspaces.
Plan-specific feature entitlement enforcement is outside
the scope of this milestone.

### Technologies Added

- Stripe SDK
- Stripe Checkout
- Stripe Billing
- Stripe Customer Portal
- Stripe CLI
- PostgreSQL billing tables and RLS policies

### Database Setup

After completing the previous database setup steps,
apply the Week 3 billing schema before starting the application:

    Get-Content database/week3-billing.sql | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db

### Billing Database Design

| Table | Purpose |
|---|---|
| Subscription | Workspace plan, subscription status and Stripe references |
| Invoice | Billing history, payment amounts and invoice links |
| StripeWebhookEvent | Processed Stripe events for duplicate protection |

### Stripe Configuration

Create two recurring monthly products in Stripe Sandbox:

- ANSYNC Pro: $19/month.
- ANSYNC Business: $49/month.

Add the following variables to the local .env file:

    STRIPE_SECRET_KEY=sk_test_REPLACE_ME
    STRIPE_PRO_PRICE_ID=price_REPLACE_ME
    STRIPE_BUSINESS_PRICE_ID=price_REPLACE_ME
    STRIPE_WEBHOOK_SECRET=whsec_REPLACE_ME
    APP_URL=http://localhost:3000

Use recurring Price IDs rather than Product IDs.
Never commit real Stripe credentials or webhook secrets.

### Customer Portal Configuration

Enable the following features in Stripe Sandbox:

- Payment method updates.
- Invoice history and downloads.
- Subscription cancellation.
- Subscription plan switching.

Add both paid ANSYNC products.

Configure cancellation at the end of the billing period.
Configure paid plan changes to apply immediately with
prorated charges and credits and immediate invoicing.

### Running Stripe Locally

Install and authenticate Stripe CLI:

    stripe login

Start the webhook listener:

    stripe listen --all-snapshot --forward-to localhost:3000/api/billing/webhook

If Stripe CLI is not available on PATH, use the full path
to stripe.exe.

Copy the signing secret into STRIPE_WEBHOOK_SECRET
in the local .env file.

Keep the Stripe listener running in a separate terminal.

Start the application:

    npm run dev

Windows PowerShell users can use:

    npm.cmd run dev

### Billing API Reference

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/billing/subscription | Retrieve subscription state |
| POST | /api/billing/checkout | Create or reuse Checkout session |
| GET | /api/billing/invoices | Retrieve billing history |
| POST | /api/billing/portal | Manage subscriptions |
| POST | /api/billing/webhook | Receive signed Stripe events |

Protected billing routes require an authenticated workspace OWNER.

GET requests accept a tenantId query parameter.
Checkout accepts tenantId and plan (PRO or BUSINESS).
The portal accepts tenantId and action
(MANAGE, PRO, BUSINESS or FREE).

### Webhook Architecture

Stripe is the source of truth for paid subscriptions.

The webhook endpoint verifies incoming event signatures
using the raw request body.

Processed event IDs are stored in PostgreSQL within a
transaction to prevent duplicate processing.

Subscription information is synchronized with Stripe,
and invoice records are inserted or updated using their
unique Stripe identifiers.

The frontend periodically retrieves updated subscription
and invoice information from the backend.

A successful Checkout redirect alone does not activate
a paid subscription.

### Billing Pages

| Page | URL |
|---|---|
| Plans and Pricing | /dashboard/pricing |
| Billing and Subscription | /dashboard/billing |

The pricing page displays three responsive subscription
cards with current plan indicators and management actions.

The billing page displays subscription status, billing
period, past invoices and invoice download links.

### Security

- Server-side OWNER membership verification.
- Tenant-scoped database reads using PostgreSQL RLS.
- Stripe webhook signature verification.
- Transactional duplicate event protection.
- Unique Stripe identifiers.
- Server-side request validation.
- Server-only Stripe credentials.
- Stripe-hosted payment forms.

### Testing Instructions

1. Sign in as a workspace owner.
2. Open the pricing page.
3. Select Pro and complete Stripe Sandbox Checkout.
4. Use test card 4242 4242 4242 4242 with a future expiry
   date and test CVC.
5. Verify the current subscription and billing history.
6. Upgrade from Pro to Business.
7. Verify the prorated payment and updated subscription.
8. Downgrade from Business to Pro.
9. Verify the synchronized subscription state.
10. Test scheduled cancellation through Customer Portal.

### Verification Results

| Test | Result |
|---|---|
| Stripe Checkout | Passed |
| Free to Pro activation | Passed |
| Pro to Business upgrade | Passed |
| Business to Pro downgrade | Passed |
| Prorated payment | Passed |
| Billing history | Passed |
| Missing webhook signature | HTTP 400 |
| Duplicate webhook replay | Passed |
| Unauthenticated billing access | HTTP 401 |
| ESLint | Passed |
| TypeScript compilation | Passed |
| Production build | Passed |

Duplicate webhook testing returned HTTP 200 with
duplicate: true for both replayed requests.
The invoice count remained unchanged at three records.

### Final Build Checks

    npm run lint
    npx tsc --noEmit
    npm run build
    git diff --check

### Challenges and Lessons

During Week 3, I worked through Stripe CLI configuration,
secure webhook processing, subscription synchronization,
duplicate event handling and Customer Portal integration.

I also improved the pricing interface to make all three
subscription plans easier to compare.

This milestone helped me understand asynchronous payment
events, subscription lifecycle management, payment security
and frontend synchronization.

### Current Limitations

The current implementation uses Stripe Sandbox.
No real payments are processed.

Production deployment requires a separately reviewed
live-mode configuration, HTTPS, secure credentials,
registered webhook endpoints and monitoring.

## Week 4 — Real-Time Collaboration & Presence

Booking details now include a shared notes editor. Workspace members can see
who is viewing a booking, whether another member is typing, and the current
save status without refreshing the page.

### Architecture

- Next.js continues to serve the existing dashboard and APIs on port 3000.
- A separate Socket.IO process listens on port 3001 for local development.
- The realtime server verifies the existing signed session cookie and checks
  workspace membership before allowing access to a booking room.
- Each room is identified by a tenant ID and booking ID. Presence, typing and
  note updates are only broadcast within that room.
- PostgreSQL stores note content and an integer version in `BookingNote`.
  The composite foreign key and RLS policy preserve tenant isolation.
- A save supplies the last version read by the editor; the database only
  accepts the update if that version still matches. A stale save returns
  the latest note and the UI lets the user review it without losing their draft.
- Notes are saved after a short pause in typing. On network interruption,
  the open editor retains its draft and Socket.IO reconnects. Rejoining loads
  the latest stored version before the editor resumes saving.

### Setup and running locally

Keep the Week 1–3 environment variables and database setup. Install the
updated dependencies:

```powershell
npm.cmd ci
```

Apply the Week 4 migration after the earlier database scripts:

```powershell
Get-Content database/week4-collaboration.sql | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

Add these local settings to your existing `.env` (do not replace existing
secrets). The application and realtime server must use the same hostname.

```env
REALTIME_PORT=3001
NEXT_PUBLIC_REALTIME_URL=http://localhost:3001
```

Run each command in its own terminal:

```powershell
npm.cmd run dev
```

```powershell
npm.cmd run realtime
```

The existing Stripe listener can still run separately for Week 3 billing.
Open the application at `http://localhost:3000`, sign in, select a booking,
and open its details.

### Testing collaboration

Use two browser profiles signed in as different members of the same workspace.
If a second account does not belong to the workspace yet, a development database
administrator can create the membership using the existing `Membership` table.
Do not give access to unrelated accounts or workspaces.

1. Open the same booking in both sessions and confirm that both initials appear.
2. Type in one session and observe the typing indicator in the other.
3. Pause typing and check that the other session receives the saved notes.
4. Edit both drafts against the same version and verify that a stale draft
   produces a conflict instead of replacing the saved text.
5. Disconnect one session from the network, edit its draft, and reconnect.
   If nobody changed the note, saving can continue; otherwise review the conflict.
6. Open a different booking or workspace and verify that events are isolated.
7. Restart the realtime server and confirm that saved notes are still present.

### Automated checks

```powershell
npm.cmd run test:realtime
npm.cmd run lint
npx.cmd next typegen
npx.cmd tsc --noEmit
npm.cmd run build
```

The realtime test suite uses actual Socket.IO clients and an in-memory test
store. It checks multi-user presence, typing, room-scoped broadcasting, stale
and concurrent saves, reconnection snapshots, and rejection of unauthorized
connections. The in-memory store does not replace testing the SQL migration,
RLS policies or real browser sessions against PostgreSQL.

### Current limitations

The development realtime server runs as one process on the local machine;
multi-instance production deployment would require a shared Socket.IO adapter,
TLS and a same-site proxy configuration. Active connections recheck access
periodically and before each save. Drafts remain in the open editor during a
temporary outage; they are not persisted locally if the user closes the page.
Whole-note optimistic concurrency is used rather than character-level merging.

### Service management

Workspace owners can create, edit and delete services through the Services
page. Members can view the service catalogue. Services referenced by bookings
cannot be deleted. The service API validates inputs and uses tenant-scoped
queries. Before creating the first booking, add a service with a name and
duration; description and price are optional.

Apply the additional service migration:

```powershell
Get-Content database/services-management.sql -Raw | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

### Week 3 feedback follow-up

Checkout and webhook synchronization use a short-lived per-workspace
database lease to serialize operations. Stripe requests run outside SQL
transactions, and final writes verify the lease token. Webhook event claims
and associated database writes remain atomic. A busy webhook returns an error
for Stripe to retry; abandoned leases expire after 15 minutes.

Apply this migration after the earlier billing migration:

```powershell
Get-Content database/billing-operation-lease.sql -Raw | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

With PostgreSQL and the local Next.js development server running:

```powershell
node --test tests/billing-webhook.test.mjs
```

The integration test sends synthetic sandbox events to the local HTTP endpoint.
It checks missing and invalid signatures, payload tampering, concurrent duplicate
deliveries and replay using the real PostgreSQL event table. It does not create
a Stripe customer, invoice or subscription or test a live payment.

### Dependency Security Status

The previously reported high-severity vulnerability in the transitive `tar` dependency was resolved in Week 5 using a targeted npm override to version 8.1.7, while preserving the existing Prisma version. Full and production dependency audits reported zero known vulnerabilities after the update. Compatibility was verified through automated tests and a successful production build. Node.js 22 or later is required for this override.

## Week 5 — Advanced caching (Redis) & workspace settings

Week 5 builds on v0.4.0 without replacing booking, billing or realtime collaboration.
Workspace owners can configure the default calendar view (month/week/day), the
first day of the week (Sunday/Monday/Saturday), and whether weekends are visible.
Members may read settings but cannot change them. Settings are shared by a
workspace and applied to the booking calendar.

### Local setup (PowerShell)

From the repository root, with the existing Week 1–4 database intact:

```powershell
npm ci
docker compose up -d postgres redis
docker compose ps
docker exec ansync-redis redis-cli ping
Get-Content database/week5-settings.sql -Raw | docker exec -i ansync-postgres psql -X -v ON_ERROR_STOP=1 -U ansync -d ansync_db
```

Expect `PONG` from Redis and `COMMIT` from SQL. Add these lines to your **existing**
private `.env` (do not replace it or commit credentials):

```dotenv
REDIS_URL=redis://127.0.0.1:6379
REDIS_SETTINGS_NAMESPACE=ansync:local
```

Restart `npm run dev` after changing environment variables. Run
`npm run realtime` in a second terminal to keep Week 4 collaboration available.
Open the bookings dashboard, select a workspace, then choose **Settings**.
Default preferences work even for tenants created before this migration.

### Architecture and cache coherence

- `TenantSettings` is an RLS-protected PostgreSQL table with a primary key on
  tenantId, validated settings, a database-generated UUID revision and update
  timestamp. The restricted ansync_app role can only select/insert/update its
  current tenant. The existing authenticated membership check precedes cache
  access; owner-only PATCH is enforced at the API, not merely in the UI.
- Cache-aside reads first fetch the current revision using an indexed DB lookup.
  Redis stores the corresponding settings snapshot under
  `<namespace>:settings:v1:<tenantId>:<revision>` for 300 seconds. Hits avoid loading
  the full settings row; misses read PostgreSQL and populate Redis. Tenants
  without a settings row use an immutable default snapshot.
- Writes use an optimistic revision comparison (409 if another editor won),
  commit to PostgreSQL, then delete the old cache key and prime the new key.
  The database trigger rotates the revision even for direct SQL updates. If
  invalidation fails, delayed requests refill an older key, or Redis recovers
  after an outage, subsequent reads still select only the latest DB revision.
  Old keys expire after five minutes. Redis is not a source of truth.
- Redis has 250 ms connect/command deadlines, no offline command queue, and a
  two-second retry cooldown after connection/command failures. Redis outages
  degrade to PostgreSQL on both reads and writes; DB errors are reported rather
  than masked by stale cache. Invalid cache payloads are discarded and repaired.
- Settings responses use private/no-store HTTP caching. Browser state displays
  the outcome of the last successful operation, not a live health probe.
  The settings UI shows loading, dirty, saving, saved, errors, conflicts, and
  cache hit/miss/refreshed/fallback; the booking calendar uses real stored
  preferences during Redis outages, and safe defaults if its settings request
  fails for another reason.

### API

| Method | Route | Access |
| --- | --- | --- |
| GET | /api/settings?tenantId=ID | Authenticated workspace member |
| PATCH | /api/settings?tenantId=ID | Workspace owner |

GET returns `settings`, `revision`, `updatedAt`, and `cacheStatus`.
PATCH accepts the full settings object and the revision the user edited:

```json
{
  "settings": {
    "calendarView": "timeGridWeek",
    "firstDay": 1,
    "showWeekends": false
  },
  "expectedRevision": "default"
}
```

Use the actual revision returned by GET; "default" is only for a workspace
without a persisted row. Valid status values are HIT, MISS, REFRESHED and
BYPASS. A BYPASS status is a successful database operation, not a save failure.
Unauthenticated requests return 401, nonmembers/unauthorized writers 403,
invalid input 400 and concurrent stale edits 409.

### Verification

```powershell
npm run test:settings
npm run test:settings:integration
npm run test:settings:api
npm run test:realtime
node --test tests/billing-webhook.test.mjs
npm run lint
npx next typegen
npx tsc --noEmit
npm run build
```

The unit tests exercise cache hits/misses, TTL, invalidation, isolation,
concurrent writes, delayed fills, malformed cached data, outage/recovery,
validation, DB errors and a silent TCP server timeout. The integration test
requires the local dev database with the Week 5 SQL applied, Redis, and the
three connection URLs in .env. It creates and removes two uniquely named
temporary workspaces and their test cache namespace. Never run against
production. The HTTP acceptance test needs the local app running and checks
401/403/400/409 responses, owner/member permissions, no-store headers and the
settings page. It uses unique temporary test records; cache keys expire via TTL.
The integration test simulates Redis unavailability while old keys
remain in the real Redis instance; the following manual steps also test an
actual server shutdown.

Manual UI acceptance checklist:

1. Open Settings in a workspace; refresh and observe Cache hit.
2. Change default calendar view to Week, first day to Monday and hide weekends.
   Save, observe Cache refreshed and saved status, and return to Bookings.
   The calendar applies the saved preferences.
3. Switch workspaces; verify settings remain tenant-specific. Sign in as a
   member: controls are read-only. Try unauthorized tenant access or PATCH;
   verify 403 (unauthenticated requests must return 401).
4. Open two tabs at the same revision. Save in the first, then edit/save in
   the second. The second shows a conflict; refresh before editing again.
5. Stop Redis: `docker compose stop redis`. Refresh Settings, change a value,
   save, and reopen Bookings. Expect Database fallback and the latest saved
   settings, with no Redis dependency blocking the UI.
6. Restart Redis: `docker compose start redis`. Wait at least two seconds,
   refresh Settings twice, and verify the new revision is served; the next
   successful refresh is a Cache hit.
7. Repeat booking CRUD, services management, realtime notes and billing
   sandbox checks from the prior milestones.

Development Redis is bound to loopback only and is disposable. Production
requires a private/authenticated Redis connection (TLS where appropriate),
a unique environment namespace, protected secrets, health monitoring and the
existing production security review. The per-read indexed PostgreSQL revision
lookup is intentional: correctness takes priority over fully eliminating DB
access. Apply the checked-in SQL migration explicitly; the generated Prisma
contract for earlier milestones is unchanged.

## Week 6 — Migrations, Docker & Polish

**Goal:** finish a reproducible production-build deployment while retaining the
multi-tenant booking, authentication, Stripe sandbox, collaboration and settings
features developed in Weeks 1–5.

### Architecture

```mermaid
flowchart LR
  B[Browser] -->|"HTTP :3000"| A["Next.js (standalone)<br/>Frontend + REST API"]
  B <-->|"Socket.IO :3001"| S["Realtime collaboration"]
  A -->|"Admin queries + restricted tenant role / RLS"| P[("PostgreSQL 16")]
  S -->|"Authorize and save versioned notes"| P
  A -->|"Versioned settings cache (optional)"| R[("Redis 7")]
  A -->|"Sandbox billing and email"| E[Stripe / SMTP]
  M["One-shot database migration"] --> P
```

The frontend and backend API share a production Next.js process. Socket.IO runs
separately. PostgreSQL is authoritative; Redis accelerates settings reads without
becoming a source of truth. The migration service must finish successfully before
the web and collaboration containers start.

### Full stack with Docker Compose (Windows / PowerShell)

1. Install Docker Desktop and start its Linux engine. Use Node.js 24 for local
   verification (the container also uses Node.js 24).
2. From the repository root, keep your existing `.env` from Week 5; for a new
   installation only, run `Copy-Item .env.example .env`. Set a random session
   secret (at least 32 characters), a real restricted-role password (URL-encode
   special characters in connection URLs), and the applicable sandbox Stripe and
   SMTP settings. Use `APP_URL=http://localhost:3000` and
   `NEXT_PUBLIC_REALTIME_URL=http://localhost:3001` for this local demo.
   Existing PostgreSQL credentials must match the Compose service. Do not commit
   the real environment file.
3. Stop any host-run Next.js and realtime processes on ports 3000 and 3001. Then:

```powershell
docker compose config --quiet
docker compose up -d --build
docker compose ps -a
docker compose logs migrate
```

The migration container exits with code 0 on success; this is expected. The
web, realtime, database and cache services stay running. Open
[http://localhost:3000](http://localhost:3000). If a service fails, examine
`docker compose logs app realtime migrate`. The existing named PostgreSQL volume
is preserved. **Do not run `docker compose down -v`** unless you deliberately
intend to permanently delete the local database.

The startup wrapper translates loopback database/Redis URLs into Compose
service names inside containers. Browser-facing URLs remain localhost.
The Dockerfile uses separate build and runtime stages, installs locked
dependencies, runs the optimized standalone Next.js build and uses non-root
application/worker containers. It excludes real environment files from the
build context. The existing local-development PostgreSQL password and
loopback-published ports are retained for compatibility. Public hosting would
require TLS, secret management, non-public database/cache ports and the
realtime scaling work described earlier. This is a locally containerized
production build, not a public deployment.

For host-side development, run only the infrastructure:

```powershell
docker compose stop app realtime
docker compose up -d postgres redis
npm ci
npm run db:migrate
npm run realtime
# In a second terminal:
npm run dev
```

### Online migration

The existing overlap queries for booking creation and updates filter by workspace,
service, time range and non-cancelled status. Week 6 adds a partial B-tree index:

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS booking_active_overlap_v6_idx
ON public."Booking" ("tenantId", "serviceId", "startTime", "endTime")
WHERE status <> 'CANCELLED';
```

No columns or rows are removed or rewritten, and the existing API/contract
works both before and after the index. PostgreSQL concurrent index creation
allows ordinary reads and writes while building the index. Run it outside an
explicit transaction. The runner serializes competing migration runners with a
separate session advisory lock, bounds lock/statement waits, detects a conflicting
index definition, and repairs an invalid index left by an interrupted build on
retry. It verifies validity and readiness before reporting success. If a build
fails due to contention, investigate the lock holder and rerun; do not kill
application transactions or remove existing data automatically.

`npm run db:migrate` initializes a **completely empty** database atomically with
the Week 1 contract-shaped schema, existing Week 1–5 migrations and restricted
tenant role. On an already initialized Week 5 database, it skips legacy DDL
and applies only the online index. Partially initialized databases are rejected
rather than guessing which migrations may be safely applied.

Run the repeatable 100k-row acceptance test with local PostgreSQL and configured
`.env` (the admin role needs CREATE DATABASE privileges):

```powershell
npm ci
npm run db:migrate
npm run test:migration
```

The test creates a uniquely named disposable database in the local cluster,
uses two tenants, seeds exactly 100,000 bookings, holds a normal writer transaction
open to observe CREATE INDEX CONCURRENTLY, and confirms successful tenant reads
and committed writes **while the build is in progress**. It checks RLS isolation,
unchanged row count and fingerprint, valid index and rerun behavior, then drops
only that test database. Seeded rows are never inserted into the actual ANSYNC
database. Migration timing is environment-specific; this test does not establish
a production uptime SLA.

### Health endpoints

| Endpoint | Behaviour |
| --- | --- |
| `GET /api/health/live` | HTTP 200 when the web process responds. |
| `GET /api/health/ready` | HTTP 200 when both DB connections and required schema/RLS are usable; HTTP 503 otherwise. |
| `GET /api/health` | Same dependency report as readiness. |
| `GET http://localhost:3001/health` | Realtime HTTP liveness. |

The JSON readiness response distinguishes healthy, degraded and unavailable.
Redis and realtime outages are reported as degraded while core PostgreSQL-backed
features remain available. Checks are bounded, uncached and do not reveal
connection strings, credentials, SQL errors or stack traces. Docker healthchecks
probe the web readiness and realtime liveness endpoints.

```powershell
Invoke-RestMethod http://localhost:3000/api/health
Invoke-RestMethod http://localhost:3000/api/health/live
Invoke-RestMethod http://localhost:3000/api/health/ready
Invoke-WebRequest http://localhost:3001/health
```

### UI and production build

- Custom Next.js 404, route-error and root-error screens use the ANSYNC visual
  style, with a return link and retry action for failures. Error boundaries do not
  show raw server details; a streamed error boundary may not change the HTTP
  status after a response has started.
- Empty calendar/list states now guide users to create a booking or add a service.
  The existing service and invoice empty states are retained.
- Calendar toolbar, dashboard navigation, cards, service editor and pricing layout
  accommodate narrow viewports. Wide booking/invoice tables scroll within their
  containers rather than expanding the page.
- Next.js standalone output, multi-stage Docker build, static asset copying,
  removal of external build-time font downloads and ANSYNC metadata are included.
  FullCalendar, Socket.IO and Prisma integration are preserved.

For a host-side production build, stop the Compose app first:

```powershell
npm run build
npm run start
```

The start command serves standalone output plus the static and public assets.
It requires the same runtime `.env` as development.

### Final verification checklist

```powershell
npm run lint
npm run test:unit
npm run test:migration
# With all Compose services healthy:
npm run test:health:integration
npm run test:settings:integration
npm run test:settings:api
node --test tests/billing-webhook.test.mjs
```

Manual browser checks: visit login, registration and password recovery; create and
sign into a workspace; verify the bookings calendar/list, service management,
settings, billing and pricing at 320 px, 375 px, 768 px and 1440 px. Try an unknown
route and the empty states. Check keyboard access and note collaboration from two
signed-in windows. Stripe integration tests send synthetic signed events; complete
a real sandbox Checkout session separately if verifying payment flow.

For the final internship handoff, record Compose service health, the migration
test output and responsive screenshots, then create the final GitHub release.
Complete the mandatory Parallax Labs exit survey to unlock final submission.

### Verification record — December 25, 2026

The Week 6 patch was verified using Node.js 24, PostgreSQL 16.16, Redis 6.2.14
and a locally served production standalone build. The Compose configuration
targets PostgreSQL 16 and Redis 7.

| Verification | Result |
| --- | --- |
| Production build, TypeScript and lint | Passed |
| Realtime, settings cache and health unit tests | 18 passed |
| Online migration — PostgreSQL | 100,000 rows before and after; 6 successful read/write transactions during the final measured build; valid index; tenant isolation and repeat run passed |
| Example migration timing | 293 ms for the measured online index build, excluding data seeding; peak concurrent probe 52 ms on that run |
| Settings real PostgreSQL/Redis integration and HTTP authorization | Passed |
| Stripe synthetic signed webhook regression | 4 tests passed |
| Standalone HTTP health, custom 404 and induced server error boundary | Passed |
| Actual dependency outages | Redis stopped: readiness 200 (degraded); PostgreSQL stopped: readiness 503 (unavailable), liveness still 200 |
| Responsive browser audit | 10 routes × 4 widths (320, 375, 768, 1440 px); no document-level horizontal overflow or uncaught client exceptions in the audit |
| Registration, login, workspace, service and booking idempotency smoke | Passed |

Docker Compose service definitions were checked as YAML; the actual Docker engine
was unavailable in the verification environment. Run the Compose build and
health checks on Docker Desktop before submitting the final deliverable. The
database/Redis/Node verification above used local processes, not Docker
containers. No live Stripe payments or SMTP deliveries were attempted.

### Final Docker Desktop Verification

- All four runtime containers are healthy.
- Migration container completed with exit code 0.
- Migration test: 100,000/100,000 bookings preserved.
- Online migration duration: 355 ms.
- Successful concurrent read/write transactions: 4.
- Maximum probe duration: 80 ms.
- Index validity and tenant isolation: verified.
- Migration rerun: already applied.
- Automated tests: 26 passed, 0 failed.
- Production build: successful.
- ESLint: passed.

