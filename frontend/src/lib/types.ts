export type Role = 'ADMIN' | 'AGENT' | 'VIEWER';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface Person {
  id: string;
  name: string;
  role: Role;
  removedAt: string | null;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface Profile extends Member {
  organization: { id: string; name: string; createdAt: string };
}

export interface TicketSummary {
  id: string;
  number: number;
  title: string;
  status: TicketStatus;
  priority: TicketPriority;
  isOverdue: boolean;
  slaDueAt: string | null;
  slaRespondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  creator: Person;
  assignee: Person | null;
}

export type Activity = {
  id: string;
  createdAt: string;
  actor: Person | null;
  ticket?: { id: string; number: number; title: string } | null;
} & (
  | { type: 'TICKET_CREATED' | 'COMMENT_ADDED' | 'SLA_BREACHED'; data: object }
  | { type: 'STATUS_CHANGED'; data: { from: TicketStatus; to: TicketStatus } }
  | { type: 'PRIORITY_CHANGED'; data: { from: TicketPriority; to: TicketPriority } }
  | { type: 'ASSIGNEE_CHANGED'; data: { to: string | null } }
  | { type: 'DETAILS_EDITED'; data: { fields: string[] } }
  | { type: 'MEMBER_ADDED'; data: { member: string; role: Role } }
  | { type: 'MEMBER_ROLE_CHANGED'; data: { member: string; from: Role; to: Role } }
  | { type: 'MEMBER_REMOVED'; data: { member: string } }
);

export interface Ticket extends TicketSummary {
  description: string;
  organizationId: string;
  slaAlerts: { id: string; dueAt: string; createdAt: string }[];
  activities: Activity[];
}

export interface Comment {
  id: string;
  ticketId: string;
  body: string;
  createdAt: string;
  author: Person;
}

export type NotificationType =
  'TICKET_CREATED' | 'TICKET_UPDATED' | 'COMMENT_ADDED' | 'SLA_OVERDUE' | 'MEMBER_UPDATED';

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  ticketId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface DashboardStats {
  total: number;
  overdue: number;
  assignedToMe: number;
  byStatus: Record<TicketStatus, number>;
  byPriority: Record<TicketPriority, number>;
  recentTickets: Pick<
    TicketSummary,
    'id' | 'number' | 'title' | 'status' | 'priority' | 'isOverdue' | 'createdAt' | 'assignee'
  >[];
  recentActivity: Activity[];
}

/** Mirrors backend/src/realtime/events.ts. */
export interface ServerEvents {
  ticket_created: (payload: { ticketId: string; number: number; actorId: string }) => void;
  ticket_updated: (payload: { ticketId: string; number: number; actorId: string }) => void;
  comment_added: (payload: { ticketId: string; commentId: string; actorId: string }) => void;
  sla_overdue: (payload: { ticketId: string; number: number; title: string }) => void;
  member_updated: (payload: {
    userId: string;
    change: 'added' | 'role_changed' | 'removed';
  }) => void;
  organization_updated: (payload: { name: string }) => void;
  notification_created: (
    payload: Pick<Notification, 'id' | 'type' | 'title' | 'body' | 'ticketId'>,
  ) => void;
}
