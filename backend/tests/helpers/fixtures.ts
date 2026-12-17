import { randomUUID } from 'node:crypto';
import type { Role, User } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../../src/app';
import { hashPassword } from '../../src/lib/password';
import { prisma } from '../../src/lib/prisma';
import { closeRedis, redis } from '../../src/lib/redis';
import { issueToken } from '../../src/lib/session';
import { closePublisher } from '../../src/realtime/publisher';
import { closeSlaQueue } from '../../src/sla/queue';

export const app = createApp();
export const PASSWORD = 'Password123!';

export async function resetState(): Promise<void> {
  await prisma.$executeRaw`TRUNCATE organizations CASCADE`;
  await redis().flushdb();
}

export async function closeConnections(): Promise<void> {
  await closeSlaQueue();
  closePublisher();
  closeRedis();
  await prisma.$disconnect();
}

/** A user plus an HTTP client that sends their token. */
export class Actor {
  readonly token: string;
  constructor(readonly user: User) {
    this.token = issueToken(user);
  }
  get id() {
    return this.user.id;
  }
  get organizationId() {
    return this.user.organizationId;
  }
  private send(method: 'get' | 'post' | 'patch' | 'delete', path: string) {
    return request(app)[method](`/api${path}`).set('Authorization', `Bearer ${this.token}`);
  }
  get = (path: string) => this.send('get', path);
  post = (path: string, body: object = {}) => this.send('post', path).send(body);
  patch = (path: string, body: object = {}) => this.send('patch', path).send(body);
  delete = (path: string) => this.send('delete', path);
}

export async function createActor(organizationId: string, role: Role, name: string = role) {
  const user = await prisma.user.create({
    data: {
      organizationId,
      role,
      name,
      email: `${randomUUID()}@example.test`,
      passwordHash: await hashPassword(PASSWORD),
    },
  });
  return new Actor(user);
}

export async function createOrganization(name: string) {
  const { id } = await prisma.organization.create({ data: { name } });
  return {
    id,
    admin: await createActor(id, 'ADMIN'),
    agent: await createActor(id, 'AGENT'),
    viewer: await createActor(id, 'VIEWER'),
  };
}
export type TestOrganization = Awaited<ReturnType<typeof createOrganization>>;

export async function createTicket(actor: Actor, overrides: object = {}) {
  const res = await actor
    .post('/tickets', { title: 'Printer on fire', description: 'Please help', ...overrides })
    .expect(201);
  return res.body.data as { id: string; number: number; slaDueAt: string | null };
}

export async function waitFor(check: () => boolean | Promise<boolean>, ms = 8_000) {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Condition not met within ${ms}ms`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
