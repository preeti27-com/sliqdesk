import { randomUUID } from 'node:crypto';
import type { Role } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env, requireJwtSecret } from '../config/env';
import { unauthorized } from './errors';
import { logger } from './logger';
import { prisma } from './prisma';
import { redis, withTimeout } from './redis';

export const SESSION_COOKIE = 'sliqdesk_session';

export interface AuthContext {
  userId: string;
  organizationId: string;
  role: Role;
  name: string;
  /** Unique ID of this token, used to revoke it on logout. */
  sessionId: string;
  /** Unix seconds. */
  expiresAt: number;
}

const claimsSchema = z.object({
  sub: z.uuid(),
  jti: z.string(),
  ver: z.number().int(),
  exp: z.number().int(),
});

/**
 * The token only says who the user is. Role and organization are deliberately
 * left out: they are read from the database on every request, so a role change
 * or removal applies immediately rather than when the token expires.
 */
export function issueToken(user: { id: string; tokenVersion: number }): string {
  return jwt.sign({ ver: user.tokenVersion }, requireJwtSecret(), {
    algorithm: 'HS256',
    subject: user.id,
    jwtid: randomUUID(),
    expiresIn: env.JWT_EXPIRES_IN_SECONDS,
  });
}

const revokedKey = (sessionId: string) => `session:revoked:${sessionId}`;

export async function revokeSession(auth: AuthContext): Promise<void> {
  const ttl = auth.expiresAt - Math.floor(Date.now() / 1000);
  if (ttl <= 0) return;
  await withTimeout(redis().set(revokedKey(auth.sessionId), '1', 'EX', ttl), 2_000, 'Logout');
}

async function isRevoked(sessionId: string): Promise<boolean> {
  try {
    const found = await withTimeout(redis().exists(revokedKey(sessionId)), 1_000, 'Session check');
    return found === 1;
  } catch (error) {
    // Availability over strictness: with Redis down the API keeps working, and
    // a logged-out token stays usable until Redis returns or it expires.
    logger.warn({ err: error }, 'Could not check session revocation');
    return false;
  }
}

/** Turns a token into a trusted identity. Used by both HTTP and Socket.IO. */
export async function resolveSession(token: string | undefined): Promise<AuthContext> {
  if (!token) throw unauthorized();

  let claims: z.infer<typeof claimsSchema>;
  try {
    claims = claimsSchema.parse(jwt.verify(token, requireJwtSecret(), { algorithms: ['HS256'] }));
  } catch {
    throw unauthorized('Your session is invalid or has expired', 'INVALID_SESSION');
  }

  const [user, revoked] = await Promise.all([
    prisma.user.findUnique({
      where: { id: claims.sub },
      select: {
        id: true,
        organizationId: true,
        role: true,
        name: true,
        tokenVersion: true,
        removedAt: true,
      },
    }),
    isRevoked(claims.jti),
  ]);

  if (!user || user.removedAt || user.tokenVersion !== claims.ver || revoked) {
    throw unauthorized('Your session is invalid or has expired', 'INVALID_SESSION');
  }

  return {
    userId: user.id,
    organizationId: user.organizationId,
    role: user.role,
    name: user.name,
    sessionId: claims.jti,
    expiresAt: claims.exp,
  };
}
