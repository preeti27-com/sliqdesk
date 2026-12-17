import { spawnSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { startServices } from './services';

/**
 * `npm test [-- jest args]`: runs Jest against real PostgreSQL and Redis.
 *
 * Uses TEST_DATABASE_URL and TEST_REDIS_URL when both are set (CI, Docker).
 * Otherwise it starts throwaway servers. The database is truncated, so never
 * point these at data you want to keep.
 */
function run(command: string, args: string[], env: NodeJS.ProcessEnv): number {
  const result = spawnSync(process.execPath, [require.resolve(command), ...args], {
    stdio: 'inherit',
    env,
  });
  return result.status ?? 1;
}

async function main(): Promise<number> {
  const dataDir = `.local/test-${process.pid}`;
  const { TEST_DATABASE_URL, TEST_REDIS_URL } = process.env;
  const external = TEST_DATABASE_URL && TEST_REDIS_URL;
  const services = external
    ? { databaseUrl: TEST_DATABASE_URL, redisUrl: TEST_REDIS_URL, stop: () => Promise.resolve() }
    : await startServices({
        dataDir,
        postgresPort: 55433,
        redisPort: 56380,
        persistent: false,
      });

  try {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: services.databaseUrl,
      REDIS_URL: services.redisUrl,
      JWT_SECRET: 'test-only-secret-that-is-long-enough-0123456789',
      BCRYPT_ROUNDS: '4',
      LOG_LEVEL: 'silent',
      AUTH_RATE_LIMIT: '10000',
      SLA_MINUTES: '5',
    };
    return (
      run('prisma/build/index.js', ['migrate', 'deploy'], env) ||
      run('jest/bin/jest', ['--runInBand', ...process.argv.slice(2)], env)
    );
  } finally {
    await services.stop();
    await rm(dataDir, { recursive: true, force: true });
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
