import request from 'supertest';
import { prisma } from '../../src/lib/prisma';
import {
  PASSWORD,
  app,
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

const newMember = { name: 'Nia', email: 'nia@example.test', password: PASSWORD, role: 'AGENT' };

describe('member management', () => {
  it('is limited to admins', async () => {
    for (const actor of [org.agent, org.viewer]) {
      await actor.get('/members').expect(200);
      await actor.post('/members', newMember).expect(403);
      await actor.patch(`/members/${org.viewer.id}`, { role: 'ADMIN' }).expect(403);
      await actor.delete(`/members/${org.viewer.id}`).expect(403);
      await actor.patch('/organization', { name: 'Taken over' }).expect(403);
    }
  });

  it('adds a member who can log in to the same organization', async () => {
    const added = await org.admin.post('/members', newMember).expect(201);
    expect(added.body.data.passwordHash).toBeUndefined();
    await org.admin.post('/members', newMember).expect(409);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: newMember.email, password: PASSWORD })
      .expect(200);
    expect(login.body.data.user).toMatchObject({ role: 'AGENT', organization: { id: org.id } });
  });

  it('unassigns active tickets when an agent becomes a viewer', async () => {
    const { id } = await createTicket(org.admin, { assigneeId: org.agent.id });
    await org.admin.patch(`/members/${org.agent.id}`, { role: 'VIEWER' }).expect(200);
    const row = await prisma.ticket.findUniqueOrThrow({ where: { id } });
    expect(row.assigneeId).toBeNull();
  });

  it('removes access at once but keeps history', async () => {
    const { id } = await createTicket(org.agent);
    await org.agent.post(`/tickets/${id}/comments`, { body: 'My note' }).expect(201);
    const email = org.agent.user.email;

    await org.admin.delete(`/members/${org.agent.id}`).expect(200);
    await org.agent.get('/tickets').expect(401);
    await request(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(401);

    const members = await org.admin.get('/members').expect(200);
    expect(members.body.data).toHaveLength(2);
    const comments = await org.admin.get(`/tickets/${id}/comments`).expect(200);
    expect(comments.body.data[0].author.name).toBe('AGENT');
    // The address can be used again.
    await org.admin.post('/members', { ...newMember, email }).expect(201);
  });

  it('always leaves an organization with an admin', async () => {
    await org.admin.patch(`/members/${org.admin.id}`, { role: 'VIEWER' }).expect(409);
    await org.admin.delete(`/members/${org.admin.id}`).expect(409);

    // Two admins demote each other at the same moment.
    const second = await createActor(org.id, 'ADMIN', 'Second admin');
    const results = await Promise.all([
      org.admin.patch(`/members/${second.id}`, { role: 'VIEWER' }),
      second.patch(`/members/${org.admin.id}`, { role: 'VIEWER' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
    const admins = await prisma.user.count({ where: { organizationId: org.id, role: 'ADMIN' } });
    expect(admins).toBe(1);
  });
});
