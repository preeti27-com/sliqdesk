import { startServices } from './services';

/** `npm run services`: databases for local development. Data lives in .local/. */
async function main() {
  const services = await startServices({
    dataDir: '.local/dev',
    postgresPort: 55432,
    redisPort: 56379,
    persistent: true,
  });
  console.log(`PostgreSQL  ${services.databaseUrl}`);
  console.log(`Redis       ${services.redisUrl}`);
  console.log('Ready. Press Ctrl+C to stop.');

  // Referenced timer: keeps the process alive until a signal arrives.
  const keepAlive = setInterval(() => undefined, 60_000);
  const stop = () => {
    clearInterval(keepAlive);
    services.stop().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error: unknown) => {
  console.error('Could not start local services:', error);
  process.exit(1);
});
