import { TicketPriority, TicketStatus } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { ok } from '../../lib/respond';
import type { AuthContext } from '../../lib/session';
import { personSelect } from '../tickets/ticket.service';

/** Groups with no rows are missing from GROUP BY; report them as 0. */
function countsByKey<K extends string>(
  keys: readonly K[],
  rows: { key: K; count: number }[],
): Record<K, number> {
  const counts = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const { key, count } of rows) counts[key] = count;
  return counts;
}

async function getStats({ organizationId, userId }: AuthContext) {
  const [statusRows, priorityRows, overdue, assignedToMe, recentTickets, recentActivity] =
    await Promise.all([
      prisma.ticket.groupBy({ by: ['status'], where: { organizationId }, _count: true }),
      prisma.ticket.groupBy({ by: ['priority'], where: { organizationId }, _count: true }),
      prisma.ticket.count({ where: { organizationId, isOverdue: true } }),
      prisma.ticket.count({
        where: { organizationId, assigneeId: userId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
      }),
      prisma.ticket.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: {
          id: true,
          number: true,
          title: true,
          status: true,
          priority: true,
          isOverdue: true,
          createdAt: true,
          assignee: { select: personSelect },
        },
      }),
      prisma.activity.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          type: true,
          data: true,
          createdAt: true,
          actor: { select: personSelect },
          ticket: { select: { id: true, number: true, title: true } },
        },
      }),
    ]);

  const byStatus = countsByKey(
    Object.values(TicketStatus),
    statusRows.map((row) => ({ key: row.status, count: row._count })),
  );
  return {
    total: Object.values(byStatus).reduce((sum, count) => sum + count, 0),
    overdue,
    assignedToMe,
    byStatus,
    byPriority: countsByKey(
      Object.values(TicketPriority),
      priorityRows.map((row) => ({ key: row.priority, count: row._count })),
    ),
    recentTickets,
    recentActivity,
  };
}

export const dashboardRoutes = Router();

dashboardRoutes.get('/stats', async (req, res) => {
  ok(res, await getStats(req.auth));
});
