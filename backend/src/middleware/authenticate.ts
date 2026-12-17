import type { NextFunction, Request, Response } from 'express';
import { forbidden } from '../lib/errors';
import { can, type Permission } from '../lib/permissions';
import { SESSION_COOKIE, resolveSession, type AuthContext } from '../lib/session';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by `authenticate`; present on every route mounted behind it. */
    auth: AuthContext;
  }
}

function readToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length);
  const cookies = req.cookies as Record<string, string | undefined>;
  return cookies[SESSION_COOKIE];
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  req.auth = await resolveSession(readToken(req));
  next();
}

export function authorize(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!can(req.auth.role, permission)) throw forbidden();
    next();
  };
}
