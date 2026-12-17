# Interview preparation

Read this with the code open. Each section names the file to look at. Answers are written the way you might say them; put them in your own words.

**Start with these five files.** They hold most of the decisions worth discussing:

1. `backend/src/sla/processor.ts`: how a deadline is decided
2. `backend/src/lib/session.ts`: how a token becomes a trusted user
3. `backend/src/modules/tickets/ticket.service.ts`: transactions, locks, permissions
4. `backend/prisma/schema.prisma`: tenancy in the database
5. `backend/tests/integration/`: what is proven

**Be open about how it was built.** The README says the code was generated with Claude Code. If asked, say so, then show that you understand it. Before the interview, change something yourself (for example, add a `WAITING` status) and run the tests. Nothing prepares you better for follow-up questions.

---

## Part 1: The system explained

### Architecture

There are four moving parts: a React app served by nginx, an Express API, an SLA worker, and two data stores (PostgreSQL and Redis).

- **PostgreSQL** is the source of truth. If it is not there, it did not happen.
- **Redis** does three jobs: holds delayed SLA jobs, carries real-time events between processes, and remembers logged-out sessions. Losing it degrades the system but loses no business data.
- **The worker is a separate process**, so slow jobs cannot slow requests, and either side can be deployed alone.
- **nginx puts everything on one origin.** That is what allows a `SameSite=Strict` cookie.

Within the API, each request passes through `authenticate`, `authorize`, validation, then a service function. Services own the transactions. Events are published only after a commit, so a client never hears about something that was rolled back.

### Database relationships

`Organization` is the root. Users, tickets, comments, notifications, SLA alerts and activities all belong to one.

- A ticket has one creator (required) and one assignee (optional).
- A comment belongs to a ticket and an author.
- A notification belongs to one user, so each person has their own read state.
- An SLA alert belongs to a ticket and is unique per deadline.

Child tables use **composite foreign keys**: `(ticket_id, organization_id)` references `tickets (id, organization_id)`. A comment in organization A therefore cannot reference a ticket in B.

Members are soft deleted. Their tickets and comments need an author, so the row stays while the email is replaced and the password hash cleared.

### Why PostgreSQL

The data is relational, and correctness depends on features PostgreSQL has: transactions, row locks, composite foreign keys, unique and check constraints. The duplicate-alert guarantee is literally a unique constraint. A document database would move those rules into application code.

### Why Express

It is small, widely understood, and shows the structure rather than hiding it in framework conventions. Express 5 forwards errors from async handlers, which removes the usual wrapper code. For a larger team I would consider NestJS for its enforced structure, or Fastify for throughput.

### JWT authentication

1. Login checks the password with bcrypt and signs a token containing the user ID, a session ID (`jti`) and a token version.
2. The browser gets it as an `httpOnly` cookie.
3. On each request the server verifies the signature and expiry, loads the user, and checks three things: not removed, token version matches, session not revoked.
4. Logout writes the session ID to Redis until the token would have expired. A password change increments the version, which ends every session.

This gives up pure statelessness on purpose. In return, removing someone works immediately.

### Multi-tenancy

Shared database, shared tables, an `organization_id` on every row. Four layers protect it: the organization comes only from the session, every query filters by it, foreign IDs give 404, and the database refuses cross-tenant references.

### Roles

`lib/permissions.ts` is a table of permission to roles. `authorize('ticket:create')` checks it per route. The one rule that depends on the row, "Agents may update their own or unassigned tickets", is checked in the service **after locking the ticket**, so the assignee cannot change between the check and the update.

The frontend repeats these rules only to hide controls that would fail.

### Socket.IO

The handshake goes through the same `resolveSession` as HTTP. The server then joins the socket to `org:<id>`, `user:<id>` and `session:<id>`. There are no client events, so a client cannot request a room.

Publishing goes through Redis, even from the API. The worker has no sockets of its own, and with several API instances the recipient may be connected to any of them.

### Redis and BullMQ

BullMQ stores jobs in Redis. A delayed job sits in a sorted set scored by its due time; a worker takes it when due and holds a lock while working. If the worker dies, the lock expires and another takes over. That means **at-least-once** delivery, so processing must be safe to repeat.

### How SLA monitoring survives restarts

- **API restarts:** it holds nothing. The job is in Redis.
- **Worker restarts:** overdue jobs run as soon as it returns.
- **Redis restarts:** append-only persistence restores the jobs.
- **Redis loses everything:** `sla_due_at` is on the ticket. A sweep every minute finds missed deadlines in PostgreSQL.

This was tested by killing both processes with SIGKILL in the middle of a countdown. After restarting, the ticket was flagged 145 ms after its deadline, with one alert.

### Docker Compose

Start order comes from health checks, not sleeps:

1. `postgres` and `redis` become healthy.
2. `migrate` runs once: applies migrations, seeds if empty, exits.
3. `backend` and `worker` start only if it succeeded.
4. `frontend` starts once the API is healthy.

Named volumes keep the data. The database ports are not published, so nothing clashes with software on the host. If no `JWT_SECRET` is given, one is generated into a volume, so no secret is in the repository.

### Security

| Threat | Protection |
| --- | --- |
| Stolen database | bcrypt, cost 12 |
| Cross-site scripting | React escaping, `httpOnly` cookie, content security policy |
| Cross-site request forgery | `SameSite=Strict`, JSON bodies |
| SQL injection | Prisma; raw queries are parameterised templates |
| Guessing passwords | Rate limits on failed logins |
| Discovering accounts | Same login response and similar timing for every failure |
| Setting hidden fields | Zod drops unknown fields, such as `organizationId` |
| Leaking internals | Unexpected errors are logged and answered generically |

Known gaps: signup reveals whether an email is taken, there is no email verification or second factor, and HTTPS must be added in front.

### Scaling

See "Scalability" in the README. In short: the API and worker already scale out. Search, offset pagination and in-memory rate limits are the first things to change.

---

## Part 2: 25 questions and answers

### Tenancy and permissions

**1. How do you guarantee that one organization never sees another's data?**

The organization ID only ever comes from the authenticated session, and every query filters by it. Because people make mistakes, there is a second layer: composite foreign keys mean PostgreSQL rejects any row linking two organizations. Tests try every endpoint with a foreign ID, and I confirmed they work by removing the filter and watching them fail.

To be precise about the limit: foreign keys stop bad *writes*. A *read* that forgets the filter would not be caught by them. Row-level security would close that gap, and it is the next thing I would add.

**2. Why shared tables rather than a database per tenant?**

Cost and simplicity. One migration and one connection pool serve everyone. Separate databases make sense with strict regulatory isolation or a few very large customers, but mean running hundreds of migrations. Since every row has an `organization_id`, moving a large tenant out later is possible.

**3. Why 404 instead of 403 for another organization's ticket?**

A 403 says "this exists, but not for you", which leaks information. Within your own organization, 403 is right, because you can already see the ticket.

**4. Where are permissions enforced?**

On the server only. Role checks are in middleware. The ownership rule for Agents is in the service, after the ticket row is locked. The UI hides buttons so people do not run into errors, but deleting the UI checks would change nothing about security.

**5. Two Agents claim the same unassigned ticket at once. What happens?**

Both requests try to lock the row with `SELECT ... FOR UPDATE`. One gets it, sees no assignee, and takes the ticket. The other waits, then reads the new assignee and gets a 403. There is a test for it.

**6. How do you stop an organization losing its last Admin?**

Admins cannot change or remove themselves. That leaves one race: two Admins demoting each other at once. Member changes lock the organization row and check again that the person acting is still an Admin, so the second request gets a 403.

### Authentication

**7. If you query the database on every request, why use a JWT?**

Fair challenge, and an opaque session ID would work just as well here. The assignment asked for JWT, and it still gives signed expiry and lets forged tokens be rejected without a lookup. I chose the lookup deliberately, because otherwise a removed employee keeps access until their token expires.

**8. Why a cookie and not localStorage?**

Any script on the page can read localStorage, so one XSS bug would leak the token. An `httpOnly` cookie cannot be read by scripts. Cookies bring a CSRF risk instead, which `SameSite=Strict` handles because the app and API share an origin.

**9. What happens to a logged-out token?**

Its session ID is stored in Redis until the token would have expired, and that session's sockets are closed. If Redis is down, the check is skipped and logged. I chose availability there. Member removal and password changes are stored in PostgreSQL, so they always hold.

**10. Why does login run bcrypt when the account does not exist?**

Otherwise unknown emails would return much faster than wrong passwords, and timing alone would show which accounts exist. Comparing against a dummy hash evens that out.

### SLA and background jobs

**11. Walk me through an SLA breach.**

Creating a HIGH ticket stores `sla_due_at` and, after the commit, queues a job delayed until that time. The worker then runs one conditional `UPDATE`. If a row matched, the same transaction writes the alert, the timeline entry and the notifications. After the commit it publishes `sla_overdue` through Redis, the API pushes it to the organization's room, and browsers refetch.

**12. How do you prevent duplicate alerts?**

Three layers. The job ID is built from ticket and deadline, so BullMQ drops a second add. The `UPDATE` requires `is_overdue = false`, so only one run can match. And `(ticket_id, due_at)` is unique on alerts. A test runs eight checks at once and expects one alert.

**13. The ticket is saved but Redis is down. What happens to the SLA?**

This is the dual-write problem: two systems cannot commit together. I made PostgreSQL the authority. A failed enqueue is logged and the request still succeeds, because the sweep reads deadlines from PostgreSQL every minute. The alert is at most about a minute late instead of lost.

The sweep's own schedule also lives in Redis, so the worker restores it on every reconnect. Testing revealed that gap.

**14. Why not just `setTimeout`?**

It lives in one process's memory. A restart loses every timer, and with several instances you could not say which one owns a timer.

**15. Then why a queue at all, if the sweep would do?**

Precision. The queue fires within a fraction of a second of the deadline. The sweep alone would be up to a minute late, and running it every second would waste database work. The queue gives timing, and the sweep gives the guarantee.

**16. A comment arrives exactly at the deadline. Who wins?**

Both the comment and the worker need the same row lock, so one goes first. If the comment commits first, the worker compares its timestamp with the deadline. If the worker commits first, the ticket is overdue and the comment is recorded as late. The comment's timestamp is taken after acquiring the lock, so the order is consistent.

**17. Why not cancel the job when someone replies?**

Cancelling is another operation that can fail, so the worker would need its check anyway. Leaving the job is simpler: it runs, finds the ticket answered, and does nothing.

### Real-time

**18. Why do events contain only IDs?**

The API is then the only place that decides what a user may see. With full records I would need to repeat permission rules for events, and clients would have to merge updates in the right order. The cost is an extra request, which is small at this scale.

**19. What if a client is offline when an event is sent?**

It misses the event; there is no replay. On reconnect the client refetches everything, and notifications are stored in PostgreSQL, so nothing important is lost. The sidebar shows whether the connection is live.

**20. Does this work with several API instances?**

Yes for events, since they go through Redis to whichever instance holds the socket. Two things are needed: sticky sessions or WebSocket-only transport, because Socket.IO begins with several HTTP requests, and a shared `JWT_SECRET`. I have not load tested it with multiple instances.

### Database

**21. Which operations are transactions, and why?**

Any that write more than one row. Signup creates an organization and user. Creating a ticket also takes a number, and writes activity and notifications. Removing a member also unassigns their tickets. Events and jobs stay outside, after the commit, because they cannot be rolled back.

**22. How are ticket numbers generated?**

Each organization has a counter that is incremented in the transaction creating the ticket. The update locks the organization row, so concurrent creations queue briefly. The cost is that ticket creation is serialised per organization, which is fine for a support team. A global sequence would avoid that but reveal overall volume and leave gaps.

**23. Can your locks deadlock?**

Locks are taken in a consistent order: organization, then user, then ticket. Foreign key checks also take locks implicitly, so I do not rely on ordering alone. If PostgreSQL detects a deadlock it aborts one transaction, and `inTransaction` tries it up to three times in total. Nothing inside has outside effects, so retrying is safe.

### Testing and quality

**24. How did you test this?**

72 tests against real PostgreSQL and Redis, with nothing mocked, because the risky parts are locks, constraints and delivery, and mocks would hide those. I also broke safeguards on purpose to check that the tests notice.

What is missing: there are no committed frontend tests. The interface was checked with browser scripts running several users at once, and turning those into Playwright tests is on the list.

**25. What would you do differently for production?**

In order: HTTPS and managed databases with tested backups; metrics and an alert on failed SLA jobs; email invitations and password reset; rate limits in Redis; row-level security; and SLA targets per organization with business hours, since a five-minute target at 3 am is rarely what a customer wants.

---

## Likely follow-ups

| They ask | Point to |
| --- | --- |
| "Show me where you check the organization" | `lockTicket` and `buildWhere` in `ticket.service.ts` |
| "What stops a client joining another room?" | The `connection` handler in `realtime/socket.ts` |
| "Add a new status" | `schema.prisma` and a migration, `ticket.workflow.ts`, `docs/openapi.ts`, then `lib/types.ts` and `lib/domain.ts` in the frontend |
| "Add a new role" | The `Role` enum and the matrix in `permissions.ts` |
| "What are you least happy with?" | No committed frontend tests, and members get their first password from an Admin |
