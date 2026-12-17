import jwt from 'jsonwebtoken';
import request from 'supertest';
import { prisma } from '../../src/lib/prisma';
import {
  Actor,
  PASSWORD,
  app,
  closeConnections,
  createOrganization,
  resetState,
} from '../helpers/fixtures';

const signupBody = {
  name: 'Ada Lovelace',
  email: 'Ada@Example.test',
  password: PASSWORD,
  organizationName: 'Analytical Engines',
};

beforeEach(resetState);
afterAll(closeConnections);

describe('signup', () => {
  it('creates an organization and makes the user its admin', async () => {
    const res = await request(app).post('/api/auth/signup').send(signupBody).expect(201);
    expect(res.body.data.user).toMatchObject({
      email: 'ada@example.test',
      role: 'ADMIN',
      organization: { name: 'Analytical Engines' },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password|\$2[aby]\$/i);
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly.*SameSite=Strict/);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'ada@example.test' } });
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('ignores a role or organization supplied by the client', async () => {
    const existing = await createOrganization('Existing');
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...signupBody, role: 'VIEWER', organizationId: existing.id })
      .expect(201);
    expect(res.body.data.user.role).toBe('ADMIN');
    expect(res.body.data.user.organization.id).not.toBe(existing.id);
  });

  it('rejects a duplicate email and leaves no orphan organization', async () => {
    await request(app).post('/api/auth/signup').send(signupBody).expect(201);
    const res = await request(app).post('/api/auth/signup').send(signupBody).expect(409);
    expect(res.body.error.code).toBe('EMAIL_IN_USE');
    expect(await prisma.organization.count()).toBe(1);
  });

  it('reports each invalid field', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ name: '', email: 'nope', password: 'x', organizationName: 'A' })
      .expect(400);
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(
      expect.arrayContaining(['name', 'email', 'password', 'organizationName']),
    );
  });
});

describe('login and sessions', () => {
  const login = (email: string, password: string) =>
    request(app).post('/api/auth/login').send({ email, password });

  it('logs in and authenticates by cookie', async () => {
    const { agent } = await createOrganization('Acme');
    const browser = request.agent(app);
    await browser
      .post('/api/auth/login')
      .send({ email: agent.user.email, password: PASSWORD })
      .expect(200);
    const me = await browser.get('/api/auth/me').expect(200);
    expect(me.body.data.user).toMatchObject({ id: agent.id, role: 'AGENT' });
    expect(me.body.data.user.passwordHash).toBeUndefined();
  });

  it('answers a wrong password and an unknown email identically', async () => {
    const { agent } = await createOrganization('Acme');
    const wrong = await login(agent.user.email, 'WrongPassword1').expect(401);
    const unknown = await login('nobody@example.test', PASSWORD).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects missing, forged, unsigned and expired tokens', async () => {
    const { admin } = await createOrganization('Acme');
    await request(app).get('/api/tickets').expect(401);

    const claims = { ver: 0, jti: 'x', sub: admin.id };
    const secret = process.env.JWT_SECRET!;
    const tokens = [
      'garbage',
      jwt.sign(claims, 'another-secret', { expiresIn: 60 }),
      jwt.sign(claims, '', { algorithm: 'none', expiresIn: 60 }),
      jwt.sign(claims, secret, { expiresIn: -1 }),
    ];
    for (const token of tokens) {
      await request(app).get('/api/tickets').set('Authorization', `Bearer ${token}`).expect(401);
    }
  });

  it('revokes only the session that logged out', async () => {
    const { admin } = await createOrganization('Acme');
    const otherDevice = new Actor(admin.user);
    await admin.post('/auth/logout').expect(200);
    await admin.get('/auth/me').expect(401);
    await otherDevice.get('/auth/me').expect(200);
  });

  it('ends every session when the password changes', async () => {
    const { admin } = await createOrganization('Acme');
    const body = { currentPassword: 'WrongPassword1', newPassword: 'NewPassword9' };
    await admin.post('/auth/change-password', body).expect(400);
    await admin.post('/auth/change-password', { ...body, currentPassword: PASSWORD }).expect(200);
    await admin.get('/auth/me').expect(401);
    await login(admin.user.email, PASSWORD).expect(401);
    await login(admin.user.email, 'NewPassword9').expect(200);
  });
});

describe('API basics', () => {
  it('returns JSON errors for unknown routes and malformed bodies', async () => {
    const { admin } = await createOrganization('Acme');
    const missing = await admin.get('/nope').expect(404);
    expect(missing.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
    });
    const bad = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(bad.body.error.code).toBe('BAD_REQUEST');
  });

  it('reports dependency health', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.data).toEqual({ database: 'up', redis: 'up' });
  });
});
