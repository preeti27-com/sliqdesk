# SliqDesk

**Smart customer support. Simplified.**

SliqDesk is a multi-tenant help desk. Each organization manages its own support tickets, assigns them to staff, discusses them in comments, and is alerted in real time when an important ticket goes unanswered.

![SliqDesk dashboard](frontend/public/product.png)

- [Quick start](#quick-start)
- [Seeded credentials](#seeded-credentials)
- [Implementation status](#implementation-status)
- [Architecture](#architecture)
- [Database design](#database-design)
- [Security model](#security-model)
- [Real-time updates](#real-time-updates)
- [SLA monitoring](#sla-monitoring)
- [API](#api)
- [Tests and linting](#tests-and-linting)
- [Assumptions](#assumptions) and [trade-offs](#trade-offs)
- [Scalability](#scalability) and [future improvements](#future-improvements)
- [AI tools used](#ai-tools-used)

Also see the [interview preparation guide](docs/INTERVIEW_PREP.md) and the [10-minute demo script](docs/DEMO_SCRIPT.md).

## Quick start

### With Docker

```bash
docker compose up --build
```

Open <http://localhost:8080>. Interactive API docs are at <http://localhost:8080/api/docs>.

No `.env` file is needed. Migrations run and demo data is loaded on first start, and a random JWT secret is generated into a Docker volume. To change the port, the SLA time or anything else, copy `.env.example` to `.env`.

| Command | Effect |
| --- | --- |
| `docker compose down` | Stop; data is kept |
| `docker compose down -v` | Stop and delete all data |
| `docker compose logs -f worker` | Watch SLA processing |
| `node scripts/smoke-test.mjs` | Check the running stack from outside (needs Node 20+) |

### Without Docker

Needs Node.js 20.19 or newer. Real PostgreSQL and Redis servers are started from npm packages, so nothing has to be installed on the system.

```bash
npm ci
npm run setup
```

Then, in one terminal, keep the databases running:

```bash
npm run services
```

And in another:

```bash
npm run db:setup
npm run dev
```

Open <http://localhost:5173>.

> On Windows the first `npm run services` downloads Memurai Developer, a Redis-compatible server, into `node_modules` (about 15 MB, under Memurai's developer licence). On macOS and Linux, Redis is compiled on first use and needs `make` and a C compiler. Windows also cannot start programs from paths longer than 260 characters, so keep the project in a short folder.

## Seeded credentials

Development only. Every password is `Password123!`.

| Organization | Admin | Agent | Viewer |
| --- | --- | --- | --- |
| Acme Logistics | `admin@acme.test` | `agent@acme.test` | `viewer@acme.test` |
| Northwind Health | `admin@northwind.test` | `agent@northwind.test` | `viewer@northwind.test` |

To be signed in as two people at once, use a second browser or a private window. Tabs in one browser share a session.

One seeded ticket in each organization is urgent and unanswered. The worker marks both overdue on its first sweep, so the overdue state you see is a real alert, not seeded data.

## Implementation status

| Requirement | Status | Notes |
| --- | --- | --- |
| Signup, login, logout, JWT, bcrypt, protected routes | **Done** | Signup creates the organization and its Admin in one transaction |
| Organization isolation | **Done** | In every query, and again in the database through composite foreign keys |
| Role-based access control | **Done** | Enforced by the API; the UI only mirrors it |
| Tickets: create, list, view, update, assign | **Done** | |
| Filtering, search, sorting, pagination | **Done** | |
| Status workflow, closed tickets immutable | **Done** | |
| Comments, real-time and chronological | **Done** | |
| Socket.IO, authenticated and scoped by organization | **Done** | |
| SLA monitoring with BullMQ and Redis | **Done** | Survives restarts; deduplicated; recovers from lost jobs |
| Notifications | **Done** | Per user, stored and pushed |
| Dashboard from live data | **Done** | |
| All 11 pages, responsive | **Done** | |
| Swagger / OpenAPI | **Done** | A test fails if a route is undocumented |
| Seed data for two organizations | **Done** | |
| Automated tests | **Done** | 72 backend unit and integration tests |
| Automated frontend tests | **Not Done** | Checked by hand and with browser scripts during development; none are committed |
| Docker Compose | **Partial** | Complete, but not yet run: the development machine had no Docker. See below |
| CI workflow | **Partial** | Written, not yet run. It builds and smoke-tests the Docker stack |

**About Docker.** What was checked without it: both lockfiles resolve for Linux, all four base images exist, and the backend image's steps (clean install, build, pruning, migration, seeding, secret generation, health check) were run by hand on a clean copy against an empty database. What was not: building the images, nginx, and container networking. Run `docker compose up --build` and `node scripts/smoke-test.mjs`, then update this table.

## Technology

| Area | Used |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, React Router, Axios, TanStack Query, Recharts, Lucide |
| Backend | Node.js, Express 5, TypeScript, Zod, Prisma |
| Data | PostgreSQL 17, Redis 7 |
| Real-time and jobs | Socket.IO, BullMQ |
| Quality | Jest, Supertest, ESLint, Prettier |
| Delivery | Docker, Docker Compose, nginx |

TanStack Query is an addition to the requested stack. It holds server data on the client, so a real-time event only has to mark the affected query as stale.

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|HTTP and WebSocket| N[nginx<br/>serves React, proxies API]
  N --> A[API<br/>Express + Socket.IO]
  A -->|reads, writes| P[(PostgreSQL)]
  A -->|schedules SLA jobs<br/>publishes events| R[(Redis)]
  R -->|delivers due jobs| W[SLA worker<br/>BullMQ]
  W -->|marks overdue| P
  W -->|publishes events| R
  R -->|events| A
```

The API and the worker run from the same image as separate processes. Either can crash or be redeployed without the other.

```
backend/
  prisma/            schema, migration, seed
  src/
    config/          validated environment variables
    lib/             sessions, permissions, transactions, notifications
    middleware/      authentication, authorization, errors, rate limits
    modules/         one folder per resource: routes, schemas, service
    realtime/        Socket.IO server (API) and event publisher (API and worker)
    sla/             policy, queue, deadline processing, worker
    server.ts        API entry point
    worker.ts        worker entry point
  tests/             unit and integration
frontend/src/
  app/               routing, session, real-time connection
  components/        design system and shared pieces
  lib/               API client, queries, types
  pages/
```

**How a request travels:** `authenticate` loads the user from the database → `authorize` checks the role → Zod validates the input → the service runs one transaction → after the commit, events are published.

## Database design

```mermaid
erDiagram
  Organization ||--o{ User : has
  Organization ||--o{ Ticket : owns
  User ||--o{ Ticket : creates
  User |o--o{ Ticket : "is assigned"
  Ticket ||--o{ Comment : has
  User ||--o{ Comment : writes
  User ||--o{ Notification : receives
  Ticket |o--o{ Notification : about
  Ticket ||--o{ SlaAlert : raises
  Organization ||--o{ Activity : logs
```

The six requested models plus `Activity`, an append-only log behind the ticket timeline and the dashboard's recent activity.

- **Composite foreign keys.** A comment references `(ticket_id, organization_id)`, not just `ticket_id`. PostgreSQL itself refuses a row in one organization that points into another.
- **Ticket numbers** (`#12`) count per organization. The counter is incremented in the same transaction that creates the ticket, so simultaneous requests cannot collide.
- **Unique `(ticket_id, due_at)` on SLA alerts** makes a duplicate alert impossible.
- **CHECK constraints** cover rules such as "an overdue ticket has a deadline".
- **Indexes** start with `organization_id`, matching how every list is queried.

Schema: [backend/prisma/schema.prisma](backend/prisma/schema.prisma)

## Security model

### Authentication

- Passwords are hashed with bcrypt (cost 12) and never selected for a response.
- The JWT holds only the user ID, a session ID and a token version. Role and organization are read from the database on every request, so a demotion or removal takes effect at once.
- Browsers keep the token in an `httpOnly`, `SameSite=Strict` cookie, out of reach of page scripts. API clients can send it as a Bearer token.
- Logout revokes that one session in Redis. Changing the password ends all other sessions.
- A wrong password and an unknown email give the same answer in about the same time. Failed logins are rate limited per IP.

### Tenant isolation

1. The organization comes only from the authenticated session. `organizationId` in a body or query is ignored.
2. Every tenant query filters by it.
3. Another organization's ID answers **404**, not 403, so it does not reveal that the record exists.
4. Composite foreign keys enforce the same rule in the database.
5. Sockets are put into their organization's room by the server. Clients cannot ask to join one.

To see it: sign in as `admin@acme.test`, copy a ticket's address, and open it as `admin@northwind.test`. The tests are in [tenancy.test.ts](backend/tests/integration/tenancy.test.ts).

### Roles

| | Admin | Agent | Viewer |
| --- | --- | --- | --- |
| View tickets, comments and members | Yes | Yes | Yes |
| Create tickets, add comments | Yes | Yes | No |
| Update tickets | Any | Own or unassigned | No |
| Add, remove and change members | Yes | No | No |
| Rename the organization | Yes | No | No |

Closed tickets cannot be changed by anyone. Admins cannot change their own membership, so an organization always keeps at least one.

### Ticket workflow

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Open
  Open --> InProgress
  InProgress --> Open
  InProgress --> Resolved
  Resolved --> InProgress
  Resolved --> Closed
  Open --> Closed
  Closed --> [*]
```

## Real-time updates

| Event | Sent to | When |
| --- | --- | --- |
| `ticket_created`, `ticket_updated` | Organization | After the change is committed |
| `comment_added` | Organization | After the comment is committed |
| `sla_overdue` | Organization | When a deadline is missed |
| `member_updated`, `organization_updated` | Organization | After the change is committed |
| `notification_created` | One user | Together with the stored notification |

Events carry IDs, not full records. The browser refetches through the API, so permission checks stay in one place. After a dropped connection it refetches everything, because events sent meanwhile are not replayed.

## SLA monitoring

A HIGH or URGENT ticket needs a comment from an Admin or Agent within `SLA_MINUTES` (default 5).

1. Creating the ticket stores `sla_due_at` on the row and queues a delayed BullMQ job.
2. When the job runs, the worker makes the decision from PostgreSQL in a single `UPDATE` that applies only if the ticket is still unanswered, not closed, and not already overdue.
3. In the same transaction it records the alert, the timeline entry and one notification per member. Then it publishes the event.

| If this happens | Then |
| --- | --- |
| API or worker restarts | Jobs are in Redis, which writes them to disk |
| The job runs twice | The second `UPDATE` matches nothing; the unique constraint backs that up |
| The job throws | Tried up to 5 times with increasing delays |
| Redis is down when a ticket is created | The ticket is still saved; a sweep of PostgreSQL every minute finds the deadline |
| Redis loses all its data | Same sweep; the worker restores its schedule when it reconnects |
| A comment arrives as the deadline passes | Row locks put the two in order; the comment's timestamp decides |
| A late comment lands before a delayed job runs | Still overdue, because the timestamps are compared |

### Demonstrating it

Start with a 30-second SLA:

```bash
SLA_MINUTES=0.5 docker compose up --build
```

In PowerShell:

```powershell
$env:SLA_MINUTES = "0.5"; docker compose up --build
```

Without Docker, set `SLA_MINUTES=0.5` in `backend/.env` and restart `npm run dev`.

1. Sign in as `admin@acme.test`, and as `viewer@acme.test` in a private window.
2. As the Admin, create an **Urgent** ticket. Both windows show the countdown.
3. Wait. Both turn to "SLA missed" without a refresh.
4. Create another and comment before the deadline. It shows "SLA met".
5. Create a third, then run `docker compose restart backend worker`. It is still flagged on time.

## API

Interactive reference: `/api/docs`. Machine-readable: `/api/docs.json`.

| Method and path | Access |
| --- | --- |
| `POST /api/auth/signup`, `POST /api/auth/login` | Public |
| `POST /api/auth/logout`, `GET /api/auth/me` | Signed in |
| `PATCH /api/auth/me`, `POST /api/auth/change-password` | Signed in |
| `GET /api/tickets`, `GET /api/tickets/:id` | Signed in |
| `POST /api/tickets`, `PATCH /api/tickets/:id` | Admin, Agent |
| `GET /api/tickets/:id/comments` | Signed in |
| `POST /api/tickets/:id/comments` | Admin, Agent |
| `GET /api/members` | Signed in |
| `POST /api/members`, `PATCH /api/members/:id`, `DELETE /api/members/:id` | Admin |
| `PATCH /api/organization` | Admin |
| `GET /api/dashboard/stats` | Signed in |
| `GET /api/notifications` | Signed in |
| `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all` | Signed in |
| `GET /api/health` | Public |

`GET /api/tickets` accepts `status`, `priority`, `assigneeId` (an ID, `me` or `unassigned`), `overdue`, `search`, `sortBy`, `sortOrder`, `page` and `limit`.

```json
{ "success": true, "data": [], "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 1 } }
```

```json
{ "success": false, "error": { "code": "TICKET_CLOSED", "message": "Closed tickets cannot be modified" } }
```

| Status | Meaning |
| --- | --- |
| 400 | Invalid input; `error.details` lists the fields |
| 401 | Not signed in |
| 403 | Not allowed for this role |
| 404 | Does not exist in your organization |
| 409 | Conflicts with current state: closed ticket, illegal status move, email in use |
| 429 | Too many attempts |

## Tests and linting

```bash
npm test                  # everything, against real PostgreSQL and Redis
npm test -- sla           # only files matching "sla"
npm run test:unit --prefix backend
npm run lint
npm run typecheck
npm run format:check
```

`npm test` starts throwaway databases, migrates them, runs the suite and removes them. To use existing servers, set `TEST_DATABASE_URL` and `TEST_REDIS_URL`. **That database is emptied**, so never point it at data you need.

Nothing is mocked: the SLA tests use a real BullMQ worker and the isolation tests use real WebSocket connections. To confirm the tests can fail, safeguards such as the tenant filter, the closed-ticket check and the duplicate-alert guard were each removed in turn, and the suite caught every one.

## Assumptions

- A user belongs to one organization, and an email address can be used once across SliqDesk.
- Closed is final, including for Admins and for comments.
- Only a comment satisfies the SLA. Assigning or resolving a ticket does not.
- The reply may come from whoever created the ticket, if they are an Admin or Agent.
- Overdue is permanent once set, as a record of what happened. A late reply is shown as late.
- Raising a ticket to HIGH or URGENT starts a window. Lowering it cancels a running window, but not a missed one.
- Agents may comment on any ticket, including ones they cannot update.
- Viewers can see the member list, because the assignee filter needs it.
- Admins set a new member's first password, as there is no email service.

## Trade-offs

| Choice | Cost | Why |
| --- | --- | --- |
| Shared tables with `organization_id` | One missed filter could leak data | Simple to run and migrate. Composite keys and tests guard against the mistake |
| Loading the user on every request | One indexed lookup | Role changes and removals apply immediately |
| If Redis is down, logout revocation is not checked | A logged-out token would work until Redis returns | The API stays available. Removal and password changes are in PostgreSQL and unaffected |
| Rate limits in memory | Each API instance counts separately | Enough for one instance |
| Search with `ILIKE` | Scans the organization's tickets | Fine for thousands of tickets |
| Events carry IDs only | One extra request per event | No second place where permissions must be right |

## Scalability

- **More API instances:** events already pass through Redis, so this works today with sticky sessions (or WebSocket-only transport) and a shared `JWT_SECRET`. Move rate limits to Redis first.
- **More workers:** start more. BullMQ hands each job to one, and processing is idempotent anyway.
- **More data:** trigram or full-text indexes for search, keyset instead of offset pagination, and monthly partitions for activity and notifications.
- **More reads:** a read replica and a short cache for dashboard counts.
- **More connections:** PgBouncer in front of PostgreSQL.

## Future improvements

- Email invitations, password reset and email verification
- SLA targets per organization and priority, with business hours
- Row-level security in PostgreSQL as a further isolation layer
- Attachments, internal notes and mentions
- Committed end-to-end tests with Playwright
- Metrics and tracing, with an alert on failed SLA jobs

## AI tools used

This project was built with **Claude Code** (Anthropic). It generated the application code, tests, Docker configuration and documentation from a written specification of the stack, features, roles and SLA behaviour. It also ran the test suite and the browser checks described above.
