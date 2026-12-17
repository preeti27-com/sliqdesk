import { prisma } from '../../src/lib/prisma';
import {
  closeConnections,
  createActor,
  createOrganization,
  createTicket,
  resetState,
  type TestOrganization,
} from '../helpers/fixtures';

let org: TestOrganization;

beforeEach(async () => {
  await resetState();
  org = await createOrganization('Acme');
});
afterAll(closeConnections);

const setStatus = (id: string, status: string) => org.admin.patch(`/tickets/${id}`, { status });

async function closedTicket() {
  const ticket = await createTicket(org.admin);
  await setStatus(ticket.id, 'CLOSED').expect(200);
  return ticket;
}

describe('role permissions', () => {
  it('admin can create, comment on and update any ticket', async () => {
    const ticket = await createTicket(org.agent, { assigneeId: org.agent.id });
    await org.admin.patch(`/tickets/${ticket.id}`, { priority: 'LOW' }).expect(200);
    await org.admin.post(`/tickets/${ticket.id}/comments`, { body: 'On it' }).expect(201);
  });

  it("agent can update assigned and unassigned tickets, but not a colleague's", async () => {
    const other = await createActor(org.id, 'AGENT', 'Other agent');
    const unassigned = await createTicket(org.admin);
    const own = await createTicket(org.admin, { assigneeId: org.agent.id });
    const theirs = await createTicket(org.admin, { assigneeId: other.id });

    await org.agent.patch(`/tickets/${unassigned.id}`, { assigneeId: org.agent.id }).expect(200);
    await org.agent.patch(`/tickets/${own.id}`, { status: 'IN_PROGRESS' }).expect(200);
    const denied = await org.agent.patch(`/tickets/${theirs.id}`, { title: 'Mine' }).expect(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');
    // Taking it over must not be a way around the rule.
    await org.agent.patch(`/tickets/${theirs.id}`, { assigneeId: org.agent.id }).expect(403);
    // Commenting is allowed on any ticket.
    await org.agent.post(`/tickets/${theirs.id}/comments`, { body: 'FYI' }).expect(201);
  });

  it('viewer can read but not create, update or comment', async () => {
    const ticket = await createTicket(org.admin);
    await org.viewer.get('/tickets').expect(200);
    await org.viewer.get(`/tickets/${ticket.id}`).expect(200);
    await org.viewer.get(`/tickets/${ticket.id}/comments`).expect(200);

    await org.viewer.post('/tickets', { title: 'Nope', description: 'x' }).expect(403);
    await org.viewer.patch(`/tickets/${ticket.id}`, { status: 'CLOSED' }).expect(403);
    await org.viewer.post(`/tickets/${ticket.id}/comments`, { body: 'x' }).expect(403);
  });

  it('applies a role change to tokens that were already issued', async () => {
    const ticket = await createTicket(org.admin);
    await org.admin.patch(`/members/${org.agent.id}`, { role: 'VIEWER' }).expect(200);
    await org.agent.post(`/tickets/${ticket.id}/comments`, { body: 'x' }).expect(403);
  });
});

describe('creating tickets', () => {
  it("stores the ticket, its timeline entry and everyone else's notification", async () => {
    const res = await org.agent
      .post('/tickets', { title: '  Login broken ', description: 'Since 9am', priority: 'HIGH' })
      .expect(201);
    expect(res.body.data).toMatchObject({
      number: 1,
      title: 'Login broken',
      status: 'OPEN',
      priority: 'HIGH',
      isOverdue: false,
      assignee: null,
      creator: { id: org.agent.id },
      organizationId: org.id,
      activities: [{ type: 'TICKET_CREATED' }],
    });
    const notified = await prisma.notification.findMany({ select: { userId: true } });
    expect(notified.map((n) => n.userId).sort()).toEqual([org.admin.id, org.viewer.id].sort());
  });

  it('gives concurrent tickets unique consecutive numbers', async () => {
    const tickets = await Promise.all(Array.from({ length: 10 }, () => createTicket(org.admin)));
    expect(tickets.map((t) => t.number).sort((x, y) => x - y)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it('validates input and will not assign a viewer', async () => {
    await org.admin.post('/tickets', { title: 'ab', description: '' }).expect(400);
    await org.admin
      .post('/tickets', { title: 'Valid', description: 'x', priority: 'SEVERE' })
      .expect(400);
    await org.admin
      .post('/tickets', { title: 'Valid', description: 'x', assigneeId: org.viewer.id })
      .expect(400);
    expect(await prisma.ticket.count()).toBe(0);
  });
});

describe('updating tickets', () => {
  it('follows the workflow and records the change', async () => {
    const { id } = await createTicket(org.admin);
    const skipped = await setStatus(id, 'RESOLVED').expect(409);
    expect(skipped.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    await setStatus(id, 'IN_PROGRESS').expect(200);
    await setStatus(id, 'RESOLVED').expect(200);
    await setStatus(id, 'IN_PROGRESS').expect(200);
    await setStatus(id, 'RESOLVED').expect(200);
    const res = await setStatus(id, 'CLOSED').expect(200);
    expect(res.body.data.activities[0]).toMatchObject({
      type: 'STATUS_CHANGED',
      data: { from: 'RESOLVED', to: 'CLOSED' },
    });
  });

  it('refuses every modification of a closed ticket', async () => {
    const { id } = await closedTicket();
    const before = await prisma.ticket.findUniqueOrThrow({ where: { id } });
    for (const body of [
      { status: 'OPEN' },
      { title: 'New title' },
      { priority: 'URGENT' },
      { assigneeId: org.agent.id },
    ]) {
      const res = await org.admin.patch(`/tickets/${id}`, body).expect(409);
      expect(res.body.error.code).toBe('TICKET_CLOSED');
    }
    await org.admin.post(`/tickets/${id}/comments`, { body: 'One more thing' }).expect(409);
    expect(await prisma.ticket.findUniqueOrThrow({ where: { id } })).toEqual(before);
  });

  it('rejects an empty update and does nothing for an unchanged one', async () => {
    const { id } = await createTicket(org.admin);
    await org.admin.patch(`/tickets/${id}`, {}).expect(400);
    await org.admin.patch(`/tickets/${id}`, { isOverdue: true }).expect(400);
    await org.admin.patch(`/tickets/${id}`, { status: 'OPEN' }).expect(200);
    expect(await prisma.activity.count({ where: { ticketId: id } })).toBe(1);
  });

  it('lets only one of two agents claim an unassigned ticket', async () => {
    const rival = await createActor(org.id, 'AGENT', 'Rival');
    const { id } = await createTicket(org.admin);
    const results = await Promise.all([
      org.agent.patch(`/tickets/${id}`, { assigneeId: org.agent.id }),
      rival.patch(`/tickets/${id}`, { assigneeId: rival.id }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
  });
});

describe('listing tickets', () => {
  const titles = (res: { body: { data: { title: string }[] } }) =>
    res.body.data.map((t) => t.title);

  beforeEach(async () => {
    await createTicket(org.admin, { title: 'Alpha 100% broken', priority: 'LOW' });
    await createTicket(org.admin, { title: 'Bravo', priority: 'URGENT', assigneeId: org.agent.id });
    const charlie = await createTicket(org.admin, { title: 'Charlie', priority: 'MEDIUM' });
    await setStatus(charlie.id, 'IN_PROGRESS').expect(200);
  });

  it('filters by status, priority and assignee', async () => {
    expect(titles(await org.viewer.get('/tickets?status=IN_PROGRESS'))).toEqual(['Charlie']);
    expect(titles(await org.viewer.get('/tickets?priority=LOW'))).toEqual(['Alpha 100% broken']);
    expect(titles(await org.viewer.get(`/tickets?assigneeId=${org.agent.id}`))).toEqual(['Bravo']);
    expect(titles(await org.agent.get('/tickets?assigneeId=me'))).toEqual(['Bravo']);
    expect(titles(await org.viewer.get('/tickets?assigneeId=unassigned'))).toHaveLength(2);
    await org.viewer.get('/tickets?status=NOPE').expect(400);
  });

  it('searches text literally and by number', async () => {
    expect(titles(await org.viewer.get('/tickets?search=bRaVo'))).toEqual(['Bravo']);
    expect(titles(await org.viewer.get('/tickets?search=%23' + '3'))).toEqual(['Charlie']);
    // "%" is data, not a wildcard.
    expect(titles(await org.viewer.get('/tickets?search=%25'))).toEqual(['Alpha 100% broken']);
  });

  it('sorts by priority severity and paginates', async () => {
    const first = await org.viewer.get('/tickets?sortBy=priority&sortOrder=desc&limit=2');
    expect(titles(first)).toEqual(['Bravo', 'Charlie']);
    expect(first.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    const second = await org.viewer.get('/tickets?sortBy=priority&sortOrder=desc&limit=2&page=2');
    expect(titles(second)).toEqual(['Alpha 100% broken']);
    await org.viewer.get('/tickets?limit=1000').expect(400);
  });

  it('feeds the dashboard from the same rows', async () => {
    const { data } = (await org.agent.get('/dashboard/stats').expect(200)).body;
    expect(data).toMatchObject({
      total: 3,
      overdue: 0,
      assignedToMe: 1,
      byStatus: { OPEN: 2, IN_PROGRESS: 1, RESOLVED: 0, CLOSED: 0 },
      byPriority: { LOW: 1, MEDIUM: 1, HIGH: 0, URGENT: 1 },
    });
    expect(data.recentTickets).toHaveLength(3);
    expect(data.recentActivity[0].type).toBe('STATUS_CHANGED');
  });
});

describe('comments', () => {
  it('returns author and time in chronological order', async () => {
    const { id } = await createTicket(org.admin);
    await org.admin.post(`/tickets/${id}/comments`, { body: 'First' }).expect(201);
    await org.agent.post(`/tickets/${id}/comments`, { body: 'Second' }).expect(201);
    await org.agent.post(`/tickets/${id}/comments`, { body: '   ' }).expect(400);

    const res = await org.viewer.get(`/tickets/${id}/comments`).expect(200);
    expect(res.body.data).toMatchObject([
      { body: 'First', author: { id: org.admin.id } },
      { body: 'Second', author: { id: org.agent.id } },
    ]);
    expect(Date.parse(res.body.data[0].createdAt)).not.toBeNaN();
  });
});
