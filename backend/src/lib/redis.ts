import { Redis } from 'ioredis';
import { env } from '../config/env';
import { logger } from './logger';

/**
 * `maxRetriesPerRequest: null` means commands wait for Redis to come back
 * instead of rejecting. BullMQ workers require it, and it keeps the fire-and-
 * forget publishes used for realtime events from becoming unhandled rejections.
 */
export function createRedis(name: string): Redis {
  const client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  client.on('error', (error: Error) => logger.error({ err: error, client: name }, 'Redis error'));
  return client;
}

let shared: Redis | undefined;

/** General-purpose connection (session revocation, health checks). */
export function redis(): Redis {
  shared ??= createRedis('shared');
  return shared;
}

export function closeRedis(): void {
  shared?.disconnect();
  shared = undefined;
}

/** Bounds an operation that would otherwise wait for Redis indefinitely. */
export async function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
