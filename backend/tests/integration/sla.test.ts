import { prisma } from '../../src/lib/prisma';
import { redis } from '../../src/lib/redis';
import { processSlaCheck, sweepOverdueTickets } from '../../src/sla/processor';
import { closeSlaQueue, scheduleSlaCheck, slaJobId, slaQueue } from '../../src/sla/queue';
import { startSlaWorker } from '../../src/sla/worker';
import {
  closeConnections,
  createOrganization,
  createTicket,
  resetState,
  waitFor,
  type TestOrganization,
} from '../helpers/fixtures';

let org: TestOrganization;

beforeEach(async () => {
  await resetState();
  org = await createOrganization('Acme');
});
afterAll(closeConnections);

const load = (id: string) =>
  prisma.ticket.findUniqueOrThrow({ where: { id }, include: { slaAlerts: true } });

/** Moves a ticket's window into the past instead of waiting for it. */
async function expireWindow(id: string, msAgo = 1_000) {
  const dueAt = new Date(Date.now() - msAgo);
  await prisma.ticket.update({ where: { id }, data: { slaDueAt: dueAt } });
  return { ticketId: id, organizationId: org.id, dueAt: dueAt.toISOString() };
}

describe('scheduling', () => {
  it('queues a delayed job for HIGH and URGENT tickets only', async () => {
    for (const priority of ['LOW', 'MEDIUM']) {
      expect((await createTicket(org.admin, { priority })).slaDueAt).toBeNull();
    }
    expect(await slaQueue().getDelayedCount()).toBe(0);

    for (const priority of ['HIGH', 'URGENT']) {
      const ticket = await createTicket(org.admin, { priority });
      const job = await slaQueue().getJob(slaJobId(ticket.id, new Date(ticket.slaDueAt!)));
      expect(job?.data).toMatchObject({ ticketId: ticket.id, organizationId: org.id });
      expect(job?.delay).toBeGreaterThan(4.9 * 60_000);
      expect(job?.delay).toBeLessThanOrEqual(5 * 60_000);
    }
  });

  it('starts a window when priority is raised and cancels it when lowered', async () => {
    const { id } = await createTicket(org.admin, { priority: 'LOW' });
    await org.admin.patch(`/tickets/${id}`, { priority: 'URGENT' }).expect(200);
    const { slaDueAt } = await load(id);
    expect(await slaQueue().getJob(slaJobId(id, slaDueAt!))).toBeDefined();

    await org.admin.patch(`/tickets/${id}`, { priority: 'LOW' }).expect(200);
    expect((await load(id)).slaDueAt).toBeNull();
    // The old job is still queued; it no longer matches the ticket.
    const check = { ticketId: id, organizationId: org.id, dueAt: slaDueAt!.toISOString() };
    expect(await processSlaCheck(check)).toEqual({ breached: false });
  });
});

describe('deadline check', () => {
  it('marks the ticket overdue, records an alert and notifies every member', async () => {
    const { id, number } = await createTicket(org.admin, { priority: 'HIGH' });
    const check = await expireWindow(id);
    expect(await processSlaCheck(check)).toEqual({ breached: true });

    const ticket = await load(id);
    expect(ticket.isOverdue).toBe(true);
    expect(ticket.slaAlerts).toHaveLength(1);
    const alerts = await prisma.notification.findMany({ where: { type: 'SLA_OVERDUE' } });
    expect(alerts.map((n) => n.userId).sort()).toEqual(
      [org.admin.id, org.agent.id, org.viewer.id].sort(),
    );
    expect(alerts[0]?.title).toBe(`Ticket #${number} is overdue`);
  });

  it('creates one alert however often and however concurrently it runs', async () => {
    const { id } = await createTicket(org.admin, { priority: 'URGENT' });
    const check = await expireWindow(id);
    const results = await Promise.all(Array.from({ length: 8 }, () => processSlaCheck(check)));
    await sweepOverdueTickets();

    expect(results.filter((r) => r.breached)).toHaveLength(1);
    expect((await load(id)).slaAlerts).toHaveLength(1);
    expect(await prisma.notification.count({ where: { type: 'SLA_OVERDUE' } })).toBe(3);
    // Last line of defence: the database refuses a second alert for the window.
    const dueAt = new Date(check.dueAt);
    await expect(
      prisma.slaAlert.create({ data: { ticketId: id, organizationId: org.id, dueAt } }),
    ).rejects.toThrow(/unique constraint/i);
  });

  it.each(['admin', 'agent'] as const)('is satisfied by a comment from an %s', async (who) => {
    const { id } = await createTicket(org.admin, { priority: 'HIGH' });
    await org[who].post(`/tickets/${id}/comments`, { body: 'Looking into it' }).expect(201);
    const { slaDueAt, slaRespondedAt } = await load(id);
    expect(slaRespondedAt! < slaDueAt!).toBe(true);

    // Move the whole window back so the deadline is past and the reply was in time.
    const dueAt = new Date(Date.now() - 1_000);
    await prisma.ticket.update({
      where: { id },
      data: { slaDueAt: dueAt, slaRespondedAt: new Date(dueAt.getTime() - 1_000) },
    });
    const check = { ticketId: id, organizationId: org.id, dueAt: dueAt.toISOString() };
    expect(await processSlaCheck(check)).toEqual({ breached: false });
    expect(await sweepOverdueTickets()).toBe(0);
    expect((await load(id)).isOverdue).toBe(false);
  });

  it('still counts as missed when the reply came late but before the worker ran', async () => {
    const { id } = await createTicket(org.admin, { priority: 'HIGH' });
    const check = await expireWindow(id);
    await org.agent.post(`/tickets/${id}/comments`, { body: 'Sorry, late' }).expect(201);
    expect(await processSlaCheck(check)).toEqual({ breached: true });
  });

  it('is not satisfied by other updates, and skips closed tickets', async () => {
    const worked = await createTicket(org.admin, { priority: 'HIGH' });
    await org.agent.patch(`/tickets/${worked.id}`, { status: 'IN_PROGRESS' }).expect(200);
    expect(await processSlaCheck(await expireWindow(worked.id))).toEqual({ breached: true });

    const closed = await createTicket(org.admin, { priority: 'HIGH' });
    await org.admin.patch(`/tickets/${closed.id}`, { status: 'CLOSED' }).expect(200);
    expect(await processSlaCheck(await expireWindow(closed.id))).toEqual({ breached: false });
  });

  it('does nothing before the deadline', async () => {
    const { id, slaDueAt } = await createTicket(org.admin, { priority: 'HIGH' });
    const check = { ticketId: id, organizationId: org.id, dueAt: slaDueAt! };
    expect(await processSlaCheck(check)).toEqual({ breached: false });
  });
});

describe('worker', () => {
  it('runs jobs that were queued before the API and worker restarted', async () => {
    const { id } = await createTicket(org.admin, { priority: 'URGENT' });
    const slaDueAt = new Date(Date.now() + 700);
    await prisma.ticket.update({ where: { id }, data: { slaDueAt } });
    await scheduleSlaCheck({ id, organizationId: org.id, slaDueAt });
    await scheduleSlaCheck({ id, organizationId: org.id, slaDueAt }); // Same ID: ignored.
    expect(await slaQueue().getDelayedCount()).toBe(2); // Original 5-minute job + this one.

    // Drop every in-memory trace of the producer, let the deadline pass with
    // nothing running, then start a worker that only has Redis to go on.
    await closeSlaQueue();
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect((await load(id)).isOverdue).toBe(false);

    const sla = await startSlaWorker();
    try {
      await waitFor(async () => (await load(id)).isOverdue);
      expect((await load(id)).slaAlerts).toHaveLength(1);
    } finally {
      await sla.close();
    }
  });

  it('restores its sweep when Redis restarts empty under a running worker', async () => {
    const sla = await startSlaWorker();
    try {
      // Let the first sweep finish, or it would reschedule itself after the flush.
      await waitFor(async () => {
        const { completed, active } = await slaQueue().getJobCounts('completed', 'active');
        return completed === 1 && active === 0;
      });
      await redis().flushdb();
      expect(await slaQueue().getJobSchedulersCount()).toBe(0);
      const { id } = await createTicket(org.admin, { priority: 'HIGH' });
      await expireWindow(id);
      // Drop every other connection, as a restart would.
      await redis().call('CLIENT', 'KILL', 'TYPE', 'normal', 'SKIPME', 'yes');
      await waitFor(async () => (await load(id)).isOverdue);
    } finally {
      await sla.close();
    }
  });

  it('recovers a deadline whose job was lost from Redis', async () => {
    const { id } = await createTicket(org.admin, { priority: 'HIGH' });
    await expireWindow(id);
    await slaQueue().obliterate({ force: true });

    const sla = await startSlaWorker(); // Its scheduled sweep reads PostgreSQL.
    try {
      await waitFor(async () => (await load(id)).isOverdue);
    } finally {
      await sla.close();
    }
  });
});
