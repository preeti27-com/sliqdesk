import type { NotificationType } from '@prisma/client';

/** Every event the server can push. The frontend mirrors this in lib/types.ts. */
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
  /** Sent to one user, not the whole organization. */
  notification_created: (payload: {
    id: string;
    type: NotificationType;
    title: string;
    body: string;
    ticketId: string | null;
  }) => void;
}

export const rooms = {
  organization: (id: string) => `org:${id}`,
  user: (id: string) => `user:${id}`,
  session: (id: string) => `session:${id}`,
};
