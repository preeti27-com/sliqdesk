import type { TicketStatus } from '@prisma/client';

/**
 * Open <-> In Progress -> Resolved -> Closed, plus:
 *   Resolved -> In Progress  the fix did not work
 *   Open -> Closed           duplicates and spam need no work
 * Closed is terminal.
 */
export const TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  OPEN: ['IN_PROGRESS', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'RESOLVED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};

export const canTransition = (from: TicketStatus, to: TicketStatus): boolean =>
  from === to || TRANSITIONS[from].includes(to);
