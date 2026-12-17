import { createServer } from 'node:http';
import { env } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { closeRedis } from './lib/redis';
import { onShutdown } from './lib/shutdown';
import { closePublisher } from './realtime/publisher';
import { closeSlaQueue } from './sla/queue';
import { startSlaWorker } from './sla/worker';

async function main() {
  const sla = await startSlaWorker();
  const health = createServer((_req, res) => {
    res.writeHead(sla.worker.isRunning() ? 200 : 503).end();
  }).listen(env.WORKER_HEALTH_PORT);
  logger.info({ slaMinutes: env.SLA_MINUTES }, 'SLA worker started');

  onShutdown(async () => {
    health.close();
    await sla.close();
    await closeSlaQueue();
    closePublisher();
    closeRedis();
    await prisma.$disconnect();
  });
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'SLA worker failed to start');
  process.exit(1);
});
