# 10-minute demo script

## Before the call

1. Start fresh with a 45-second SLA. In PowerShell:

   ```powershell
   docker compose down -v
   $env:SLA_MINUTES = "0.75"; docker compose up --build
   ```

   `down -v` deletes the demo data, so the numbers match a clean seed.

2. Open three separate browser sessions (a normal window, a private window, and a second browser):

   | Window | Sign in as |
   | --- | --- |
   | A | `admin@acme.test` |
   | B | `viewer@acme.test` |
   | C | `admin@northwind.test` |

   Every password is `Password123!`.

3. Open `/api/docs` in a spare tab, and these files in your editor: `sla/processor.ts`, `lib/session.ts`, `schema.prisma`, `tenancy.test.ts`.
4. Have a terminal ready in the project folder.

## The demo

### 0:00 Introduction

> SliqDesk is a multi-tenant help desk. Organizations manage tickets, and the system raises an alarm when an important one goes unanswered. I'll show the product first, then the three parts I find most interesting: tenant isolation, live updates and the SLA worker.

Show the landing page, then the dashboard in window A.

> Every number here is a query against PostgreSQL. This overdue ticket was flagged by the background worker when the system started, because the seed contains an urgent ticket nobody answered.

### 1:00 Tickets

Window A: open **Tickets**. Filter by status, search for "invoice", sort by priority.

> Filters live in the URL, so a view can be shared or bookmarked. Filtering, sorting and paging all happen on the server.

### 2:00 Live updates and the SLA

Put A and B side by side, with B on the ticket list. In A, create an **Urgent** ticket called "Payments failing".

> The viewer sees it immediately, without a refresh. Because it is urgent, a countdown has started.

Open the ticket in both windows and leave the countdown running.

> While that runs, notice that the viewer has no comment box and no controls. Hiding them is only for convenience. The API enforces it.

### 3:30 The deadline passes

Both windows turn to "SLA missed".

> The worker is a separate process. It marked the ticket, stored an alert and a notification for each member in one transaction, then published the event through Redis to the API, which pushed it to both browsers.

Add a comment in A and watch it appear in B. The panel now says the reply was late.

### 4:30 Survive a restart

In A, create another **High** ticket. Immediately run:

```powershell
docker compose restart backend worker
```

> Both processes are gone. The job is in Redis, which writes to disk, and the deadline is also on the ticket row.

The sidebar shows "Reconnecting", then "Live updates on". The ticket turns overdue on time. While waiting, open `backend/src/sla/processor.ts`.

> The job only means "look at this ticket now". The decision is this one UPDATE. Run it ten times and nine match no rows. A unique constraint on the alert backs that up.

### 6:00 Tenant isolation

Copy the ticket's address from A and open it in window C.

> Northwind gets "not found", not "forbidden". A 403 would confirm that the ticket exists.

Show the composite foreign keys in `schema.prisma`.

> If I forgot a filter in some future query, the database would still refuse to link rows across organizations.

### 7:15 Roles

In A, open **Members** and change Priya Nair from Viewer to Agent. In B the controls appear straight away.

> The role is not in the token. It is read from the database on each request, so there is no stale permission to wait out.

### 8:15 Tests

```powershell
npm test
```

If the dependencies are not installed on this machine, show the CI run instead.

> These run against real PostgreSQL and Redis, with nothing mocked. They cover isolation over HTTP and WebSockets, eight simultaneous SLA checks producing one alert, and two admins demoting each other at the same moment.

### 9:15 Close

> With more time I would add email invitations, SLA targets per organization, and end-to-end tests. To scale it, API instances can already be added because events go through Redis. The first things to change would be moving rate limits to Redis and adding a search index.

## If something goes wrong

| Problem | Do this |
| --- | --- |
| Port 8080 is taken | Set `$env:WEB_PORT = "8090"` and start again |
| The SLA takes 5 minutes | `SLA_MINUTES` was not set in that terminal. Set it and run `docker compose up -d` |
| Two windows show the same user | They share cookies. Use a private window or another browser |
| A ticket is not flagged | `docker compose logs worker`. The sweep will catch it within a minute |
| Docker will not start | Use the steps under "Without Docker" in the README |
