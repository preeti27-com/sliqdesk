import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import { parse as parseCookie } from 'cookie';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { createRedis } from '../lib/redis';
import { SESSION_COOKIE, resolveSession, type AuthContext } from '../lib/session';
import { rooms, type ServerEvents } from './events';

type NoEvents = Record<string, never>;

export function createSocketServer(httpServer: HttpServer) {
  const publisher = createRedis('socket-pub');
  const subscriber = createRedis('socket-sub');

  const io = new Server<NoEvents, ServerEvents, NoEvents, { auth: AuthContext }>(httpServer, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    adapter: createAdapter(publisher, subscriber),
  });

  io.use(async (socket, next) => {
    try {
      const { token } = socket.handshake.auth as { token?: unknown };
      const cookies = parseCookie(socket.handshake.headers.cookie ?? '');
      socket.data.auth = await resolveSession(
        typeof token === 'string' ? token : cookies[SESSION_COOKIE],
      );
      next();
    } catch {
      next(new Error('UNAUTHENTICATED'));
    }
  });

  io.on('connection', (socket) => {
    const { auth } = socket.data;
    // Rooms come only from the verified session. No client event can join a
    // room, so there is nothing to ask for another organization's events with.
    void socket.join([
      rooms.organization(auth.organizationId),
      rooms.user(auth.userId),
      rooms.session(auth.sessionId),
    ]);

    // A socket must not outlive the token that opened it.
    const msLeft = auth.expiresAt * 1000 - Date.now();
    const expiry = setTimeout(() => socket.disconnect(true), Math.min(msLeft, 2 ** 31 - 1));
    socket.on('disconnect', () => clearTimeout(expiry));
  });

  return {
    io,
    async close() {
      await io.close();
      publisher.disconnect();
      subscriber.disconnect();
      logger.debug('Socket server closed');
    },
  };
}
