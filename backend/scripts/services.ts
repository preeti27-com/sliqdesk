import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { RedisMemoryServer } from 'redis-memory-server';

/**
 * Starts real PostgreSQL and Redis-compatible servers from npm packages, for
 * development and tests on machines without Docker.
 */
export async function startServices(options: {
  dataDir: string;
  postgresPort: number;
  redisPort: number;
  /** Keep data between runs. */
  persistent: boolean;
}) {
  // ESM-only package, loaded dynamically because this project compiles to CommonJS.
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const databaseDir = resolve(options.dataDir, 'postgres');
  const isNew = !existsSync(resolve(databaseDir, 'PG_VERSION'));

  const postgres = new EmbeddedPostgres({
    databaseDir,
    user: 'sliqdesk',
    password: 'sliqdesk',
    port: options.postgresPort,
    persistent: options.persistent,
    initdbFlags: [
      '--encoding=UTF8',
      '--locale=C',
      '--locale-provider=builtin',
      '--builtin-locale=C.UTF-8',
    ],
    onLog: () => undefined,
    onError: (message) => {
      if (/FATAL|PANIC/.test(String(message))) console.error(String(message));
    },
  });
  if (isNew) await postgres.initialise();
  await postgres.start();
  if (isNew) await postgres.createDatabase('sliqdesk');

  // On Windows the first start downloads Memurai Developer (Redis-compatible,
  // about 15 MB) into node_modules/.cache.
  const redis = new RedisMemoryServer({
    instance: { port: options.redisPort, ip: '127.0.0.1' },
  });
  await redis.start();

  return {
    isNew,
    databaseUrl: `postgresql://sliqdesk:sliqdesk@127.0.0.1:${options.postgresPort}/sliqdesk`,
    redisUrl: `redis://127.0.0.1:${options.redisPort}`,
    async stop() {
      await redis.stop();
      await postgres.stop();
    },
  };
}
