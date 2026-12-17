import { Prisma, PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

export type Tx = Prisma.TransactionClient;

const MAX_ATTEMPTS = 3;

function isRetryable(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  // P2034: write conflict or deadlock. Raw queries surface it as P2010 + SQLSTATE.
  if (error.code === 'P2034') return true;
  return error.code === 'P2010' && ['40P01', '40001'].includes(String(error.meta?.code));
}

/**
 * Runs `work` in a transaction, retrying when PostgreSQL aborts it to break a
 * deadlock. `work` must not have side effects outside the database.
 */
export async function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work, { maxWait: 5_000, timeout: 10_000 });
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !isRetryable(error)) throw error;
    }
  }
}
