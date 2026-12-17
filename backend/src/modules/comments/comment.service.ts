import type { Prisma } from '@prisma/client';
import { conflict, notFound } from '../../lib/errors';
import { createNotifications } from '../../lib/notify';
import { pageMeta, toSkipTake, type Pagination } from '../../lib/pagination';
import { inTransaction, prisma } from '../../lib/prisma';
import type { AuthContext } from '../../lib/session';
import { emitNotifications, emitToOrganization } from '../../realtime/publisher';
import { lockTicket, personSelect } from '../tickets/ticket.service';

const commentSelect = {
  id: true,
  ticketId: true,
  body: true,
  createdAt: true,
  author: { select: personSelect },
} satisfies Prisma.CommentSelect;

export async function listComments(auth: AuthContext, ticketId: string, query: Pagination) {
  const { organizationId } = auth;
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, organizationId },
    select: { id: true },
  });
  if (!ticket) throw notFound('Ticket');

  const where = { ticketId, organizationId };
  const [comments, total] = await prisma.$transaction([
    prisma.comment.findMany({
      where,
      select: commentSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      ...toSkipTake(query),
    }),
    prisma.comment.count({ where }),
  ]);
  return { comments, meta: pageMeta(query, total) };
}

export async function addComment(auth: AuthContext, ticketId: string, input: { body: string }) {
  const { organizationId, userId } = auth;

  const { comment, notifications } = await inTransaction(async (tx) => {
    const ticket = await lockTicket(tx, auth, ticketId);
    if (ticket.status === 'CLOSED') {
      throw conflict('Closed tickets cannot be modified', 'TICKET_CLOSED');
    }

    // Taken after the lock, so it is ordered correctly against the SLA worker.
    const now = new Date();
    const comment = await tx.comment.create({
      data: { organizationId, ticketId, authorId: userId, body: input.body, createdAt: now },
      select: commentSelect,
    });

    // Only Admins and Agents reach this point, so the first comment in a window
    // is the response the SLA asks for. A late one is recorded too; the worker
    // compares it with the deadline.
    const isFirstResponse = ticket.slaDueAt !== null && ticket.slaRespondedAt === null;
    await tx.ticket.update({
      where: { id: ticketId },
      data: { updatedAt: now, ...(isFirstResponse ? { slaRespondedAt: now } : {}) },
    });
    await tx.activity.create({
      data: { organizationId, ticketId, actorId: userId, type: 'COMMENT_ADDED' },
    });
    const notifications = await createNotifications(tx, {
      organizationId,
      userIds: [ticket.creatorId, ticket.assigneeId],
      exceptUserId: userId,
      type: 'COMMENT_ADDED',
      title: `${auth.name} commented on ticket #${ticket.number}`,
      body: input.body,
      ticketId,
    });
    return { comment, notifications };
  });

  emitToOrganization(organizationId, 'comment_added', {
    ticketId,
    commentId: comment.id,
    actorId: userId,
  });
  emitNotifications(notifications);
  return comment;
}
