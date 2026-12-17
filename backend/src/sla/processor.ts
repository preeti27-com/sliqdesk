import { activeMemberIds, createNotifications } from '../lib/notify';
import { inTransaction, prisma } from '../lib/prisma';
import { emitNotifications, emitToOrganization } from '../realtime/publisher';
import type { SlaCheck } from './queue';

/**
 * Decides whether an SLA window was missed and records it exactly once.
 *
 * The job only says "look at this ticket now"; the decision is made from the
 * row in PostgreSQL. All conditions sit in a single UPDATE, so it also takes
 * the row lock: a comment being saved at the same moment either commits first
 * (and is seen here) or waits until this transaction ends.
 *
 * Safe to run any number of times. Duplicates are stopped by is_overdue = false
 * here and, independently, by the unique (ticket_id, due_at) on sla_alerts.
 */
export async function processSlaCheck(check: SlaCheck): Promise<{ breached: boolean }> {
  const { ticketId, organizationId } = check;
  const dueAt = new Date(check.dueAt);

  const result = await inTransaction(async (tx) => {
    const now = new Date();
    const marked = await tx.$executeRaw`
      UPDATE tickets
         SET is_overdue = true, updated_at = ${now}
       WHERE id = ${ticketId}::uuid
         AND organization_id = ${organizationId}::uuid
         AND sla_due_at = ${dueAt}
         AND sla_due_at <= ${now}
         AND is_overdue = false
         AND status <> 'CLOSED'
         AND (sla_responded_at IS NULL OR sla_responded_at > sla_due_at)`;
    if (marked === 0) return null;

    await tx.slaAlert.create({ data: { ticketId, organizationId, dueAt } });
    await tx.activity.create({ data: { organizationId, ticketId, type: 'SLA_BREACHED' } });
    const ticket = await tx.ticket.findUniqueOrThrow({
      where: { id: ticketId },
      select: { number: true, title: true },
    });
    const notifications = await createNotifications(tx, {
      organizationId,
      userIds: await activeMemberIds(tx, organizationId),
      type: 'SLA_OVERDUE',
      title: `Ticket #${ticket.number} is overdue`,
      body: ticket.title,
      ticketId,
    });
    return { ticket, notifications };
  });

  if (!result) return { breached: false };
  emitToOrganization(organizationId, 'sla_overdue', { ticketId, ...result.ticket });
  emitNotifications(result.notifications);
  return { breached: true };
}

const SWEEP_BATCH = 200;

/**
 * Safety net: finds missed windows straight from PostgreSQL. Covers checks that
 * were never queued, ran out of retries, or were lost with Redis.
 */
export async function sweepOverdueTickets(): Promise<number> {
  const tickets = await prisma.ticket.findMany({
    where: {
      isOverdue: false,
      slaDueAt: { lte: new Date() },
      status: { not: 'CLOSED' },
      OR: [{ slaRespondedAt: null }, { slaRespondedAt: { gt: prisma.ticket.fields.slaDueAt } }],
    },
    select: { id: true, organizationId: true, slaDueAt: true },
    orderBy: { slaDueAt: 'asc' },
    take: SWEEP_BATCH,
  });

  let breached = 0;
  for (const ticket of tickets) {
    if (!ticket.slaDueAt) continue;
    const result = await processSlaCheck({
      ticketId: ticket.id,
      organizationId: ticket.organizationId,
      dueAt: ticket.slaDueAt.toISOString(),
    });
    if (result.breached) breached++;
  }
  return breached;
}
