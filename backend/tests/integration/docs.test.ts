import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { openApiDocument } from '../../src/docs/openapi';
import { app, closeConnections } from '../helpers/fixtures';

afterAll(closeConnections);

const mounts: Record<string, string> = {
  auth: '/api/auth',
  tickets: '/api/tickets',
  members: '/api/members',
  organization: '/api/organization',
  dashboard: '/api/dashboard',
  notifications: '/api/notifications',
};

describe('API documentation', () => {
  it('covers exactly the routes that exist', () => {
    const modules = join(__dirname, '../../src/modules');
    const implemented = Object.entries(mounts).flatMap(([folder, mount]) =>
      readdirSync(join(modules, folder))
        .filter((file) => file.endsWith('.routes.ts'))
        .flatMap((file) => [
          ...readFileSync(join(modules, folder, file), 'utf8').matchAll(
            /Routes\.(get|post|patch|delete)\(\s*'([^']+)'/g,
          ),
        ])
        .map(([, method, path]) => {
          const full = `${mount}${path === '/' ? '' : path}`.replace(/:(\w+)/g, '{$1}');
          return `${method} ${full}`;
        }),
    );
    const documented = Object.entries(openApiDocument.paths)
      .flatMap(([path, operations]) => Object.keys(operations).map((m) => `${m} ${path}`))
      .filter((route) => route !== 'get /api/health');
    expect(implemented.length).toBeGreaterThan(15);
    expect(documented.sort()).toEqual(implemented.sort());
  });

  it('is served without signing in', async () => {
    await request(app).get('/api/docs.json').expect(200);
    const page = await request(app).get('/api/docs/').expect(200);
    expect(page.text).toContain('swagger-ui');
  });
});
