import bcrypt from 'bcrypt';
import { z } from 'zod';
import { env } from '../config/env';

/** bcrypt silently ignores everything after 72 bytes, so longer input is rejected. */
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 bytes')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number');

export const hashPassword = (password: string) => bcrypt.hash(password, env.BCRYPT_ROUNDS);

const dummyHash = bcrypt.hash('no-such-user', env.BCRYPT_ROUNDS);

/**
 * Always runs one bcrypt comparison, even when the account does not exist, so
 * response time does not reveal which emails are registered.
 */
export async function verifyPassword(
  password: string,
  hash: string | null | undefined,
): Promise<boolean> {
  const matches = await bcrypt.compare(password, hash ?? (await dummyHash));
  return Boolean(hash) && matches;
}
