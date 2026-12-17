import { prisma } from '../../src/lib/prisma';
import {
  closeConnections,
  createOrganization,
  createTicket,
  resetState,
  type TestOrganization,
} from '../helpers/fixtures';

let a: TestOrganization;
let b: TestOrganization;

beforeEach(async () => {
  await resetState();
  a = await createOrganization('Organization A');
  b = await createOrganization('Organization B');
});
afterAll(closeConnections);

describe('tenant isolation', () => {
  it("hides another organization's ticket from every ticket endpoint", async () => {
    const ticket = await createTicket(b.admin);
    await a.admin.get(`/tickets/${ticket.id}`).expect(404);
    await a.admin.patch(`/tickets/${ticket.id}`, { title: 'Hijacked' }).expect(404);
    await a.admin.get(`/tickets/${ticket.id}/comments`).expect(404);
    await a.admin.post(`/tickets/${ticket.id}/comments`, { body: 'Hello' }).expect(404);

    const row = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(row.title).toBe('Printer on fire');
    expect(await prisma.comment.count()).toBe(0);
  });

  it('never mixes organizations in lists, search, filters or statistics', async () => {
    await createTicket(a.admin, { title: 'Shared keyword from A' });
    await createTicket(b.admin, { title: 'Shared keyword from B', priority: 'URGENT' });

    const list = await a.viewer.get('/tickets?search=shared+keyword').expect(200);
    expect(list.body.data.map((t: { title: string }) => t.title)).toEqual([
      'Shared keyword from A',
    ]);
    expect(list.body.meta.total).toBe(1);

    const byForeignAssignee = await a.admin.get(`/tickets?assigneeId=${b.agent.id}`).expect(200);
    expect(byForeignAssignee.body.data).toEqual([]);

    const stats = await a.admin.get('/dashboard/stats').expect(200);
    expect(stats.body.data.total).toBe(1);
    expect(stats.body.data.byPriority.URGENT).toBe(0);
    expect(JSON.stringify(stats.body)).not.toContain('from B');
  });

  it('ignores an organizationId sent by the client', async () => {
    const ticket = await createTicket(a.admin, { organizationId: b.id, creatorId: b.admin.id });
    const row = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(row.organizationId).toBe(a.id);
    expect(row.creatorId).toBe(a.admin.id);

    const list = await a.admin.get(`/tickets?organizationId=${b.id}`).expect(200);
    expect(list.body.meta.total).toBe(1);
  });

  it('refuses to assign a ticket to someone in another organization', async () => {
    const body = { title: 'Assign', description: 'x', assigneeId: b.agent.id };
    const created = await a.admin.post('/tickets', body).expect(400);
    expect(created.body.error.code).toBe('INVALID_ASSIGNEE');

    const ticket = await createTicket(a.admin);
    await a.admin.patch(`/tickets/${ticket.id}`, { assigneeId: b.agent.id }).expect(400);
  });

  it('isolates members', async () => {
    const members = await a.admin.get('/members').expect(200);
    expect(members.body.data).toHaveLength(3);
    await a.admin.patch(`/members/${b.agent.id}`, { role: 'VIEWER' }).expect(404);
    await a.admin.delete(`/members/${b.agent.id}`).expect(404);
    await b.agent.get('/auth/me').expect(200);
  });

  it('isolates notifications, including from colleagues', async () => {
    await createTicket(b.admin);
    expect((await a.agent.get('/notifications')).body.data).toEqual([]);

    const own = await b.agent.get('/notifications').expect(200);
    expect(own.body.meta.unreadCount).toBe(1);
    const id = own.body.data[0].id as string;
    await a.agent.patch(`/notifications/${id}/read`).expect(404);
    await b.viewer.patch(`/notifications/${id}/read`).expect(404);
    await b.agent.patch(`/notifications/${id}/read`).expect(200);
    expect((await b.agent.get('/notifications')).body.meta.unreadCount).toBe(0);
  });

  it('is also enforced by the database', async () => {
    const ticket = await createTicket(b.admin);
    // Application code bypassed on purpose: composite foreign keys must refuse.
    await expect(
      prisma.comment.create({
        data: { organizationId: a.id, ticketId: ticket.id, authorId: a.admin.id, body: 'x' },
      }),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      prisma.ticket.update({ where: { id: ticket.id }, data: { assigneeId: a.agent.id } }),
    ).rejects.toThrow(/foreign key/i);
  });
});
