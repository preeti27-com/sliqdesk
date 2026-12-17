import { Emitter } from '@socket.io/redis-emitter';
import type { Notification } from '@prisma/client';
import type { Redis } from 'ioredis';
import { createRedis } from '../lib/redis';
import { rooms, type ServerEvents } from './events';

/**
 * The API and the SLA worker publish through Redis rather than through a
 * Socket.IO server instance. The worker has no sockets of its own, and with
 * several API replicas the recipient may be connected to any of them.
 */
let connection: Redis | undefined;
let emitter: Emitter<ServerEvents> | undefined;

function getEmitter(): Emitter<ServerEvents> {
  if (!emitter) {
    connection = createRedis('realtime-publisher');
    emitter = new Emitter<ServerEvents>(connection);
  }
  return emitter;
}

export function closePublisher(): void {
  connection?.disconnect();
  connection = undefined;
  emitter = undefined;
}

/** Call only after the transaction has committed, so clients refetch what they were told about. */
export function emitToOrganization<E extends keyof ServerEvents>(
  organizationId: string,
  event: E,
  ...payload: Parameters<ServerEvents[E]>
): void {
  getEmitter()
    .to(rooms.organization(organizationId))
    .emit(event, ...payload);
}

export function emitNotifications(notifications: Notification[]): void {
  for (const { id, userId, type, title, body, ticketId } of notifications) {
    getEmitter()
      .to(rooms.user(userId))
      .emit('notification_created', { id, type, title, body, ticketId });
  }
}

export function disconnectUser(userId: string): void {
  getEmitter().in(rooms.user(userId)).disconnectSockets(true);
}

export function disconnectSession(sessionId: string): void {
  getEmitter().in(rooms.session(sessionId)).disconnectSockets(true);
}
