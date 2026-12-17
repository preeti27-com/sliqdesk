import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { logger } from '../lib/logger';
import { createRedis, withTimeout } from '../lib/redis';

export const SLA_QUEUE = 'sla';
export const CHECK_JOB = 'check-deadline';
export const SWEEP_JOB = 'sweep';

export interface SlaCheck {
  ticketId: string;
  organizationId: string;
  /** ISO timestamp; identifies which SLA window this job belongs to. */
  dueAt: string;
}

let connection: Redis | undefined;
let queue: Queue | undefined;

export function slaQueue(): Queue {
  if (!queue) {
    connection = createRedis('sla-queue');
    queue = new Queue(SLA_QUEUE, {
      connection,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 1_000 },
        removeOnComplete: { age: 24 * 3600, count: 1_000 },
        removeOnFail: { age: 7 * 24 * 3600 },
      },
    });
    queue.on('error', (error) => logger.error({ err: error }, 'SLA queue error'));
  }
  return queue;
}

export async function closeSlaQueue(): Promise<void> {
  await queue?.close();
  connection?.disconnect();
  queue = undefined;
  connection = undefined;
}

/** One ID per ticket and window, so BullMQ drops a second add of the same check. */
export const slaJobId = (ticketId: string, dueAt: Date) => `sla-${ticketId}-${dueAt.getTime()}`;

/**
 * Schedules the deadline check. Failure is logged, not thrown: the ticket and
 * its sla_due_at are already committed, and the worker's sweep reads those, so
 * a Redis outage delays the alert instead of losing it or failing the request.
 */
export async function scheduleSlaCheck(ticket: {
  id: string;
  organizationId: string;
  slaDueAt: Date;
}): Promise<void> {
  const data: SlaCheck = {
    ticketId: ticket.id,
    organizationId: ticket.organizationId,
    dueAt: ticket.slaDueAt.toISOString(),
  };
  try {
    await withTimeout(
      slaQueue().add(CHECK_JOB, data, {
        jobId: slaJobId(ticket.id, ticket.slaDueAt),
        delay: Math.max(0, ticket.slaDueAt.getTime() - Date.now()),
      }),
      2_000,
      'Scheduling SLA check',
    );
  } catch (error) {
    logger.error({ err: error, ticketId: ticket.id }, 'SLA check not queued; sweep will cover it');
  }
}
