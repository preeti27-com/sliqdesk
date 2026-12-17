import type { TicketPriority } from '@prisma/client';

export const hasSla = (priority: TicketPriority): boolean =>
  priority === 'HIGH' || priority === 'URGENT';

export const slaDeadline = (from: Date, minutes: number): Date =>
  new Date(from.getTime() + minutes * 60_000);

interface SlaState {
  slaDueAt: Date | null;
  slaRespondedAt: Date | null;
  isOverdue: boolean;
}

/**
 * What a priority change does to the SLA window. Returns only changed fields.
 * - Raised into HIGH/URGENT: a new window starts now.
 * - Lowered out of it: a window that is still running is cancelled.
 * - HIGH <-> URGENT: the running window is untouched.
 * A missed deadline is permanent, so neither direction can clear it.
 */
export function slaChangeForPriority(
  current: SlaState & { priority: TicketPriority },
  next: TicketPriority,
  now: Date,
  minutes: number,
): Partial<Pick<SlaState, 'slaDueAt' | 'slaRespondedAt'>> {
  if (hasSla(current.priority) === hasSla(next) || current.isOverdue) return {};

  if (hasSla(next)) return { slaDueAt: slaDeadline(now, minutes), slaRespondedAt: null };

  // Deadline passed but the worker has not processed it yet: leave it to be recorded.
  const { slaDueAt, slaRespondedAt } = current;
  const missed =
    slaDueAt !== null && slaDueAt <= now && (slaRespondedAt === null || slaRespondedAt > slaDueAt);
  return missed ? {} : { slaDueAt: null, slaRespondedAt: null };
}
