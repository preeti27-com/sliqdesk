import type { Profile, Role, TicketPriority, TicketStatus, TicketSummary } from './types';

/**
 * Labels, plus client copies of server rules. The copies only decide what to
 * show: the API enforces permissions and transitions itself.
 */
export const STATUSES: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
export const PRIORITIES: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const ROLES: Role[] = ['ADMIN', 'AGENT', 'VIEWER'];

export const statusLabel: Record<TicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};
export const priorityLabel: Record<TicketPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};
export const roleLabel: Record<Role, string> = { ADMIN: 'Admin', AGENT: 'Agent', VIEWER: 'Viewer' };
export const roleDescription: Record<Role, string> = {
  ADMIN: 'Full access, including members and settings',
  AGENT: 'Creates tickets, comments, and updates their own or unassigned tickets',
  VIEWER: 'Reads tickets and comments',
};

export const nextStatuses: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['IN_PROGRESS', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'RESOLVED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};

export const canWrite = (user: Profile) => user.role !== 'VIEWER';
export const isAdmin = (user: Profile) => user.role === 'ADMIN';
export const canUpdateTicket = (
  user: Profile,
  ticket: Pick<TicketSummary, 'status' | 'assignee'>,
) =>
  ticket.status !== 'CLOSED' &&
  (isAdmin(user) ||
    (user.role === 'AGENT' && (ticket.assignee === null || ticket.assignee.id === user.id)));
