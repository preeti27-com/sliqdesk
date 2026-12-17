import type { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../../lib/errors';
import { idParams } from '../../lib/fields';
import { pageMeta, paginationQuery, toSkipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { ok } from '../../lib/respond';

const listQuery = paginationQuery.extend({
  unread: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

const notificationSelect = {
  id: true,
  type: true,
  title: true,
  body: true,
  ticketId: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

export const notificationRoutes = Router();

notificationRoutes.get('/', async (req, res) => {
  const query = listQuery.parse(req.query);
  const { userId, organizationId } = req.auth;
  const unread = { userId, organizationId, readAt: null };
  const where = query.unread ? unread : { userId, organizationId };
  const [rows, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      select: notificationSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(query),
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: unread }),
  ]);
  ok(res, rows, { ...pageMeta(query, total), unreadCount });
});

notificationRoutes.patch('/read-all', async (req, res) => {
  const { userId, organizationId } = req.auth;
  const { count } = await prisma.notification.updateMany({
    where: { userId, organizationId, readAt: null },
    data: { readAt: new Date() },
  });
  ok(res, { updated: count });
});

notificationRoutes.patch('/:id/read', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const where = { id, userId: req.auth.userId, organizationId: req.auth.organizationId };
  // Idempotent: the original read time is kept.
  await prisma.notification.updateMany({
    where: { ...where, readAt: null },
    data: { readAt: new Date() },
  });
  const notification = await prisma.notification.findFirst({ where, select: notificationSelect });
  if (!notification) throw notFound('Notification');
  ok(res, notification);
});
