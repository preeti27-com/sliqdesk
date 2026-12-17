import { Router, type CookieOptions, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { emailField, nameField, organizationNameField } from '../../lib/fields';
import { logger } from '../../lib/logger';
import { passwordSchema } from '../../lib/password';
import { created, ok } from '../../lib/respond';
import { SESSION_COOKIE, revokeSession } from '../../lib/session';
import { authenticate } from '../../middleware/authenticate';
import { loginLimiter, signupLimiter } from '../../middleware/rateLimit';
import { disconnectSession } from '../../realtime/publisher';
import * as service from './auth.service';

const signupBody = z.object({
  name: nameField,
  email: emailField,
  password: passwordSchema,
  organizationName: organizationNameField,
});
const loginBody = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required').max(200),
});
const profileBody = z.object({ name: nameField });
const passwordBody = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(200),
  newPassword: passwordSchema,
});

// httpOnly keeps the token out of reach of page scripts (XSS); SameSite=Strict
// stops other sites from sending it (CSRF, cross-site WebSocket hijacking).
const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: env.COOKIE_SECURE,
  path: '/',
};
const setSession = (res: Response, token: string) =>
  res.cookie(SESSION_COOKIE, token, {
    ...cookieOptions,
    maxAge: env.JWT_EXPIRES_IN_SECONDS * 1000,
  });

export const authRoutes = Router();

authRoutes.post('/signup', signupLimiter, async (req, res) => {
  const session = await service.signup(signupBody.parse(req.body));
  setSession(res, session.token);
  created(res, session);
});

authRoutes.post('/login', loginLimiter, async (req, res) => {
  const session = await service.login(loginBody.parse(req.body));
  setSession(res, session.token);
  ok(res, session);
});

authRoutes.post('/logout', authenticate, async (req, res) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  try {
    await revokeSession(req.auth);
  } catch (error) {
    logger.error({ err: error }, 'Could not revoke session on logout');
  }
  disconnectSession(req.auth.sessionId);
  ok(res, { loggedOut: true });
});

authRoutes.get('/me', authenticate, async (req, res) => {
  ok(res, { user: await service.getProfile(req.auth.userId) });
});

authRoutes.patch('/me', authenticate, async (req, res) => {
  ok(res, { user: await service.updateProfile(req.auth, profileBody.parse(req.body)) });
});

authRoutes.post('/change-password', loginLimiter, authenticate, async (req, res) => {
  const token = await service.changePassword(req.auth, passwordBody.parse(req.body));
  setSession(res, token);
  ok(res, { token });
});
