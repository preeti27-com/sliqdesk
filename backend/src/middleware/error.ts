import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, conflict, notFound } from '../lib/errors';
import { logger } from '../lib/logger';

export function routeNotFound() {
  throw notFound('Endpoint');
}

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;

  if (error instanceof ZodError) {
    return new AppError(
      400,
      'VALIDATION_ERROR',
      'Some fields are invalid',
      error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return conflict('That record already exists');
    if (error.code === 'P2025') return notFound('Record');
  }

  // Errors raised by body-parser (malformed JSON, oversized payload).
  if (error instanceof Error && 'status' in error && 'type' in error) {
    const status = Number(error.status);
    if (status >= 400 && status < 500) {
      return new AppError(
        status,
        status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST',
        status === 413 ? 'Request body is too large' : 'Request body could not be read',
      );
    }
  }
  return null;
}

// Express identifies error handlers by their four parameters.
export function errorHandler(error: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(error);
    return;
  }
  const known = toAppError(error);
  if (!known) logger.error({ err: error, method: req.method, path: req.path }, 'Unhandled error');

  // Unexpected errors are logged in full but never described to the client.
  const { status, code, message, details } =
    known ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  res
    .status(status)
    .json({ success: false, error: { code, message, ...(details ? { details } : {}) } });
}
