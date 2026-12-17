import type { Notification, NotificationType } from '@prisma/client';
import type { Tx } from './prisma';

/** Writes notifications inside the caller's transaction; emit them after it commits. */
export async function createNotifications(
  tx: Tx,
  input: {
    organizationId: string;
    userIds: Iterable<string | null>;
    /** The person who caused this; they are not notified of their own action. */
    exceptUserId?: string;
    type: NotificationType;
    title: string;
    body: string;
    ticketId?: string;
  },
): Promise<Notification[]> {
  const { organizationId, type, title, body, ticketId } = input;
  const candidates = [...new Set(input.userIds)].filter(
    (id): id is string => id !== null && id !== input.exceptUserId,
  );
  if (candidates.length === 0) return [];

  const recipients = await tx.user.findMany({
    where: { id: { in: candidates }, organizationId, removedAt: null },
    select: { id: true },
  });
  return tx.notification.createManyAndReturn({
    data: recipients.map(({ id }) => ({
      organizationId,
      userId: id,
      type,
      title,
      body: body.length > 300 ? `${body.slice(0, 297)}...` : body,
      ticketId,
    })),
  });
}

export async function activeMemberIds(tx: Tx, organizationId: string): Promise<string[]> {
  const members = await tx.user.findMany({
    where: { organizationId, removedAt: null },
    select: { id: true },
  });
  return members.map(({ id }) => id);
}
