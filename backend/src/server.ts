import { createServer } from 'node:http';
import { createApp } from './app';
import { env, requireJwtSecret } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { closeRedis } from './lib/redis';
import { onShutdown } from './lib/shutdown';
import { closePublisher } from './realtime/publisher';
import { createSocketServer } from './realtime/socket';
import { closeSlaQueue } from './sla/queue';

requireJwtSecret(); // Fail at startup rather than on the first login.

const server = createServer(createApp());
const sockets = createSocketServer(server);

server.listen(env.PORT, () => logger.info(`API listening on http://localhost:${env.PORT}`));

onShutdown(async () => {
  await sockets.close(); // Also closes the HTTP server.
  await closeSlaQueue();
  closePublisher();
  closeRedis();
  await prisma.$disconnect();
});
