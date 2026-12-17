import { Worker } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { createRedis } from '../lib/redis';
import { processSlaCheck, sweepOverdueTickets } from './processor';
import { CHECK_JOB, SLA_QUEUE, SWEEP_JOB, slaQueue, type SlaCheck } from './queue';

export async function startSlaWorker() {
  const connection = createRedis('sla-worker');
  const worker = new Worker(
    SLA_QUEUE,
    async (job) => {
      switch (job.name) {
        case CHECK_JOB:
          return processSlaCheck(job.data as SlaCheck);
        case SWEEP_JOB:
          return { breached: await sweepOverdueTickets() };
        default:
          throw new Error(`Unknown SLA job: ${job.name}`);
      }
    },
    { connection, concurrency: 10 },
  );

  worker.on('completed', (job, result: unknown) => {
    // The sweep runs every minute; only report it when it found something.
    const level = job.name === SWEEP_JOB ? 'debug' : 'info';
    logger[level](
      { job: job.name, jobId: job.id, data: job.data as unknown, result },
      'SLA job done',
    );
  });
  worker.on('failed', (job, error) =>
    logger.error(
      { err: error, job: job?.name, jobId: job?.id, attempt: job?.attemptsMade },
      'SLA job failed',
    ),
  );
  worker.on('error', (error) => logger.error({ err: error }, 'SLA worker error'));

  // Upsert, so restarts and extra worker replicas still share one schedule.
  const ensureSweep = () =>
    slaQueue().upsertJobScheduler(
      'sla-sweep',
      { every: env.SLA_SWEEP_SECONDS * 1000 },
      { name: SWEEP_JOB, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 50 } },
    );
  await ensureSweep();
  // The schedule lives in Redis too. If Redis comes back empty, put it back, or
  // the safety net would be gone exactly when it is needed.
  connection.on('ready', () => {
    ensureSweep().catch((error: unknown) =>
      logger.error({ err: error }, 'Could not restore the SLA sweep schedule'),
    );
  });

  return {
    worker,
    async close() {
      // Waits for jobs in progress. Delayed jobs stay in Redis.
      await worker.close();
      connection.disconnect();
    },
  };
}
