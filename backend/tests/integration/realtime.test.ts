import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { prisma } from '../../src/lib/prisma';
import { createSocketServer } from '../../src/realtime/socket';
import { processSlaCheck } from '../../src/sla/processor';
import {
  app,
  closeConnections,
  createOrganization,
  createTicket,
  resetState,
  waitFor,
  type Actor,
  type TestOrganization,
} from '../helpers/fixtures';

let server: Server;
let sockets: ReturnType<typeof createSocketServer>;
let url: string;
let a: TestOrganization;
let b: TestOrganization;
const clients: Socket[] = [];

beforeAll(async () => {
  server = createServer(app);
  sockets = createSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(async () => {
  await resetState();
  a = await createOrganization('Organization A');
  b = await createOrganization('Organization B');
});
afterEach(() => {
  clients.splice(0).forEach((client) => client.disconnect());
});
afterAll(async () => {
  await sockets.close();
  await closeConnections();
});

interface Client {
  socket: Socket;
  events: { name: string; payload: Record<string, unknown> }[];
  names: () => string[];
}

async function connect(actor: Actor): Promise<Client> {
  const socket = io(url, {
    auth: { token: actor.token },
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(socket);
  const events: Client['events'] = [];
  socket.onAny((name: string, payload: Record<string, unknown>) => events.push({ name, payload }));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return { socket, events, names: () => events.map((event) => event.name) };
}

describe('WebSocket authentication', () => {
  it.each([undefined, 'not-a-token'])('refuses token %s', async (token) => {
    const socket = io(url, { auth: { token }, transports: ['websocket'], forceNew: true });
    clients.push(socket);
    const error = await new Promise<Error>((resolve) => socket.once('connect_error', resolve));
    expect(error.message).toBe('UNAUTHENTICATED');
  });

  it('disconnects a member who is removed, and a session that logs out', async () => {
    const removed = await connect(a.agent);
    const loggedOut = await connect(a.viewer);
    await a.admin.delete(`/members/${a.agent.id}`).expect(200);
    await a.viewer.post('/auth/logout').expect(200);
    await waitFor(() => !removed.socket.connected && !loggedOut.socket.connected);
  });
});

describe('event delivery', () => {
  it('sends every event type to the organization and none to another', async () => {
    const [viewerA, adminB] = await Promise.all([connect(a.viewer), connect(b.admin)]);
    // A client asking to join a room must have no effect.
    adminB.socket.emit('join', `org:${a.id}`);

    const ticket = await createTicket(a.admin, { priority: 'HIGH' });
    await a.admin.patch(`/tickets/${ticket.id}`, { status: 'IN_PROGRESS' }).expect(200);

    const dueAt = new Date(Date.now() - 1_000);
    await prisma.ticket.update({ where: { id: ticket.id }, data: { slaDueAt: dueAt } });
    await processSlaCheck({
      ticketId: ticket.id,
      organizationId: a.id,
      dueAt: dueAt.toISOString(),
    });
    await a.agent.post(`/tickets/${ticket.id}/comments`, { body: 'Hello' }).expect(201);
    await a.admin.patch(`/members/${a.agent.id}`, { role: 'VIEWER' }).expect(200);

    const expected = [
      'ticket_created',
      'ticket_updated',
      'sla_overdue',
      'comment_added',
      'member_updated',
    ];
    await waitFor(() => expected.every((name) => viewerA.names().includes(name)));
    expect(viewerA.events.find((e) => e.name === 'ticket_created')?.payload).toMatchObject({
      ticketId: ticket.id,
      actorId: a.admin.id,
    });

    // B gets an event of its own last. Anything leaked from A would precede it.
    await createTicket(b.agent);
    await waitFor(() => adminB.names().includes('ticket_created'));
    expect(adminB.events.filter((e) => e.payload.ticketId === ticket.id)).toEqual([]);
    expect(adminB.names().filter((n) => n !== 'notification_created')).toEqual(['ticket_created']);
  });

  it('delivers notifications only to their recipient', async () => {
    const [agent, viewer] = await Promise.all([connect(a.agent), connect(a.viewer)]);
    const ticket = await createTicket(a.admin, { assigneeId: a.agent.id });
    await a.admin.post(`/tickets/${ticket.id}/comments`, { body: 'For the agent' }).expect(201);

    const bodies = (client: Client) =>
      client.events.filter((e) => e.name === 'notification_created').map((e) => e.payload.body);
    await waitFor(() => bodies(agent).includes('For the agent'));
    expect(bodies(viewer)).not.toContain('For the agent');
  });
});
