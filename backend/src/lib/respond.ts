import type { Response } from 'express';

/** Every success is { success: true, data, meta? }; errors are built in middleware/error.ts. */
export function ok(res: Response, data: unknown, meta?: unknown): void {
  res.json({ success: true, data, ...(meta === undefined ? {} : { meta }) });
}

export function created(res: Response, data: unknown): void {
  res.status(201).json({ success: true, data });
}
