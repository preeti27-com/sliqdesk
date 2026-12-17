import type { ActivityType, Prisma, Ticket } from '@prisma/client';
import { env } from '../../config/env';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { activeMemberIds, createNotifications } from '../../lib/notify';
import { pageMeta, toSkipTake } from '../../lib/pagination';
import { ASSIGNABLE_ROLES, canUpdateTicket } from '../../lib/permissions';
import { inTransaction, prisma, type Tx } from '../../lib/prisma';
import type { AuthContext } from '../../lib/session';
import { emitNotifications, emitToOrganization } from '../../realtime/publisher';
import { hasSla, slaChangeForPriority, slaDeadline } from '../../sla/policy';
import { scheduleSlaCheck } from '../../sla/queue';
import type { CreateTicketInput, ListTicketsInput, UpdateTicketInput } from './ticket.schemas';
import { TRANSITIONS, canTransition } from './ticket.workflow';

/** Public fields of a person mentioned on a ticket or comment. */
export const personSelect = {
  id: true,
  name: true,
  role: true,
  removedAt: true,
} satisfies Prisma.UserSelect;

const summarySelect = {
  id: true,
  number: true,
  title: true,
  status: true,
  priority: true,
  isOverdue: true,
  slaDueAt: true,
  slaRespondedAt: true,
  createdAt: true,
  updatedAt: true,
  creator: { select: personSelect },
  assignee: { select: personSelect },
} satisfies Prisma.TicketSelect;

const detailSelect = {
  ...summarySelect,
  description: true,
  organizationId: true,
  slaAlerts: {
    select: { id: true, dueAt: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
  activities: {
    select: {
      id: true,
      type: true,
      data: true,
      createdAt: true,
      actor: { select: personSelect },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  },
} satisfies Prisma.TicketSelect;

/** `%`, `_` and `\` are LIKE wildcards; escape them so searches are literal. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

function buildWhere(auth: AuthContext, query: ListTicketsInput): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {
    organizationId: auth.organizationId,
    status: query.status,
    priority: query.priority,
    isOverdue: query.overdue,
  };

  if (query.assigneeId === 'me') where.assigneeId = auth.userId;
  else if (query.assigneeId === 'unassigned') where.assigneeId = null;
  else if (query.assigneeId) where.assigneeId = query.assigneeId;

  if (query.search) {
    const contains = { contains: escapeLike(query.search), mode: 'insensitive' as const };
    where.OR = [{ title: contains }, { description: contains }];
    const number = /^#?(\d{1,9})$/.exec(query.search)?.[1];
    if (number) where.OR.push({ number: Number(number) });
  }
  return where;
}

export async function listTickets(auth: AuthContext, query: ListTicketsInput) {
  const where = buildWhere(auth, query);
  const [tickets, total] = await prisma.$transaction([
    prisma.ticket.findMany({
      where,
      select: summarySelect,
      // `number` is unique per organization, so pages never overlap on ties.
      orderBy: [{ [query.sortBy]: query.sortOrder }, { number: 'desc' }],
      ...toSkipTake(query),
    }),
    prisma.ticket.count({ where }),
  ]);
  return { tickets, meta: pageMeta(query, total) };
}

export async function getTicket(auth: AuthContext, id: string) {
  const ticket = await prisma.ticket.findFirst({
    where: { id, organizationId: auth.organizationId },
    select: detailSelect,
  });
  // 404 rather than 403: a 403 would confirm that another tenant's ID exists.
  if (!ticket) throw notFound('Ticket');
  return ticket;
}

/**
 * Loads a ticket and locks its row until the transaction ends, so the
 * permission and status checks that follow cannot be invalidated by a
 * concurrent request.
 */
export async function lockTicket(tx: Tx, auth: AuthContext, id: string): Promise<Ticket> {
  await tx.$queryRaw`
    SELECT id FROM tickets
     WHERE id = ${id}::uuid AND organization_id = ${auth.organizationId}::uuid
       FOR UPDATE`;
  const ticket = await tx.ticket.findFirst({ where: { id, organizationId: auth.organizationId } });
  if (!ticket) throw notFound('Ticket');
  return ticket;
}

/** Locks the assignee against a concurrent removal or demotion while checking them. */
async function requireAssignable(tx: Tx, organizationId: string, userId: string) {
  await tx.$queryRaw`
    SELECT id FROM users
     WHERE id = ${userId}::uuid AND organization_id = ${organizationId}::uuid
       FOR SHARE`;
  const user = await tx.user.findFirst({
    where: { id: userId, organizationId, removedAt: null, role: { in: ASSIGNABLE_ROLES } },
    select: { id: true, name: true },
  });
  if (!user) {
    throw badRequest('Assignee must be an Admin or Agent in your organization', 'INVALID_ASSIGNEE');
  }
  return user;
}

export async function createTicket(auth: AuthContext, input: CreateTicketInput) {
  const { organizationId, userId } = auth;

  const { ticket, notifications } = await inTransaction(async (tx) => {
    // The row lock taken here hands out gap-free numbers under concurrency.
    const { lastTicketNumber: number } = await tx.organization.update({
      where: { id: organizationId },
      data: { lastTicketNumber: { increment: 1 } },
      select: { lastTicketNumber: true },
    });
    if (input.assigneeId) await requireAssignable(tx, organizationId, input.assigneeId);

    const now = new Date();
    const ticket = await tx.ticket.create({
      data: {
        ...input,
        organizationId,
        number,
        creatorId: userId,
        createdAt: now,
        slaDueAt: hasSla(input.priority) ? slaDeadline(now, env.SLA_MINUTES) : null,
      },
    });
    await tx.activity.create({
      data: { organizationId, ticketId: ticket.id, actorId: userId, type: 'TICKET_CREATED' },
    });
    const notifications = await createNotifications(tx, {
      organizationId,
      userIds: await activeMemberIds(tx, organizationId),
      exceptUserId: userId,
      type: 'TICKET_CREATED',
      title: `${auth.name} created ticket #${number}`,
      body: ticket.title,
      ticketId: ticket.id,
    });
    return { ticket, notifications };
  });

  if (ticket.slaDueAt) await scheduleSlaCheck({ ...ticket, slaDueAt: ticket.slaDueAt });
  emitToOrganization(organizationId, 'ticket_created', {
    ticketId: ticket.id,
    number: ticket.number,
    actorId: userId,
  });
  emitNotifications(notifications);
  return getTicket(auth, ticket.id);
}

interface Change {
  type: ActivityType;
  data: Prisma.InputJsonObject;
  summary: string;
}

const label = (value: string) => value.toLowerCase().replace('_', ' ');

/** Works out what an update changes, rejecting illegal status moves. */
function planUpdate(ticket: Ticket, input: UpdateTicketInput, assigneeName: string | null) {
  const data: Prisma.TicketUncheckedUpdateInput = {};
  const changes: Change[] = [];

  if (input.status && input.status !== ticket.status) {
    if (!canTransition(ticket.status, input.status)) {
      const allowed = TRANSITIONS[ticket.status].map(label).join(' or ');
      throw conflict(
        `A ticket that is ${label(ticket.status)} can only move to ${allowed}`,
        'INVALID_STATUS_TRANSITION',
      );
    }
    data.status = input.status;
    changes.push({
      type: 'STATUS_CHANGED',
      data: { from: ticket.status, to: input.status },
      summary: `status is now ${label(input.status)}`,
    });
  }

  if (input.priority && input.priority !== ticket.priority) {
    data.priority = input.priority;
    Object.assign(data, slaChangeForPriority(ticket, input.priority, new Date(), env.SLA_MINUTES));
    changes.push({
      type: 'PRIORITY_CHANGED',
      data: { from: ticket.priority, to: input.priority },
      summary: `priority is now ${label(input.priority)}`,
    });
  }

  if (input.assigneeId !== undefined && input.assigneeId !== ticket.assigneeId) {
    data.assigneeId = input.assigneeId;
    changes.push({
      type: 'ASSIGNEE_CHANGED',
      data: { to: assigneeName },
      summary: assigneeName ? `assigned to ${assigneeName}` : 'unassigned',
    });
  }

  const edited: string[] = [];
  if (input.title !== undefined && input.title !== ticket.title) {
    data.title = input.title;
    edited.push('title');
  }
  if (input.description !== undefined && input.description !== ticket.description) {
    data.description = input.description;
    edited.push('description');
  }
  if (edited.length > 0) {
    changes.push({
      type: 'DETAILS_EDITED',
      data: { fields: edited },
      summary: `${edited.join(' and ')} edited`,
    });
  }
  return { data, changes };
}

export async function updateTicket(auth: AuthContext, id: string, input: UpdateTicketInput) {
  const { organizationId, userId } = auth;

  const result = await inTransaction(async (tx) => {
    // User before ticket, the same lock order member removal uses.
    const assignee = input.assigneeId
      ? await requireAssignable(tx, organizationId, input.assigneeId)
      : null;
    const ticket = await lockTicket(tx, auth, id);

    if (!canUpdateTicket(auth, ticket)) {
      throw forbidden('Agents can only update tickets that are unassigned or assigned to them');
    }
    if (ticket.status === 'CLOSED') {
      throw conflict('Closed tickets cannot be modified', 'TICKET_CLOSED');
    }

    const { data, changes } = planUpdate(ticket, input, assignee?.name ?? null);
    if (changes.length === 0) return null;

    const updated = await tx.ticket.update({ where: { id }, data });
    await tx.activity.createMany({
      data: changes.map((change) => ({
        organizationId,
        ticketId: id,
        actorId: userId,
        type: change.type,
        data: change.data,
      })),
    });
    const notifications = await createNotifications(tx, {
      organizationId,
      userIds: [ticket.creatorId, ticket.assigneeId, updated.assigneeId],
      exceptUserId: userId,
      type: 'TICKET_UPDATED',
      title: `${auth.name} updated ticket #${ticket.number}`,
      body: `${updated.title}: ${changes.map((change) => change.summary).join(', ')}`,
      ticketId: id,
    });
    return { updated, notifications, windowStarted: data.slaDueAt instanceof Date };
  });

  if (result) {
    const { updated, notifications, windowStarted } = result;
    if (windowStarted && updated.slaDueAt) {
      await scheduleSlaCheck({ ...updated, slaDueAt: updated.slaDueAt });
    }
    emitToOrganization(organizationId, 'ticket_updated', {
      ticketId: id,
      number: updated.number,
      actorId: userId,
    });
    emitNotifications(notifications);
  }
  return getTicket(auth, id);
}
