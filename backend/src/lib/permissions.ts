import type { Role } from '@prisma/client';

const matrix = {
  'ticket:create': ['ADMIN', 'AGENT'],
  // Agents are further limited to their own or unassigned tickets, which
  // depends on the row and is checked in canUpdateTicket.
  'ticket:update': ['ADMIN', 'AGENT'],
  'comment:create': ['ADMIN', 'AGENT'],
  'member:manage': ['ADMIN'],
  'organization:update': ['ADMIN'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof matrix;

export const can = (role: Role, permission: Permission): boolean =>
  (matrix[permission] as readonly Role[]).includes(role);

export function canUpdateTicket(
  user: { userId: string; role: Role },
  ticket: { assigneeId: string | null },
): boolean {
  if (!can(user.role, 'ticket:update')) return false;
  return user.role === 'ADMIN' || ticket.assigneeId === null || ticket.assigneeId === user.userId;
}

/** Only people who can work a ticket may be assigned to one. */
export const ASSIGNABLE_ROLES: Role[] = ['ADMIN', 'AGENT'];
