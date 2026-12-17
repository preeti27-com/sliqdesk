import { Prisma, type Role } from '@prisma/client';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { createNotifications } from '../../lib/notify';
import { hashPassword } from '../../lib/password';
import { ASSIGNABLE_ROLES } from '../../lib/permissions';
import { inTransaction, prisma, type Tx } from '../../lib/prisma';
import type { AuthContext } from '../../lib/session';
import { disconnectUser, emitNotifications, emitToOrganization } from '../../realtime/publisher';

const memberSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export const listMembers = (auth: AuthContext) =>
  prisma.user.findMany({
    where: { organizationId: auth.organizationId, removedAt: null },
    select: memberSelect,
    orderBy: [{ role: 'asc' }, { name: 'asc' }],
  });

export async function addMember(
  auth: AuthContext,
  input: { name: string; email: string; password: string; role: Role },
) {
  const { organizationId, userId } = auth;
  const { name, email, role } = input;
  const passwordHash = await hashPassword(input.password);
  try {
    const member = await inTransaction(async (tx) => {
      const member = await tx.user.create({
        data: { organizationId, name, email, role, passwordHash },
        select: memberSelect,
      });
      await tx.activity.create({
        data: {
          organizationId,
          actorId: userId,
          type: 'MEMBER_ADDED',
          data: { member: name, role },
        },
      });
      return member;
    });
    emitToOrganization(organizationId, 'member_updated', { userId: member.id, change: 'added' });
    return member;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('An account with this email already exists', 'EMAIL_IN_USE');
    }
    throw error;
  }
}

/**
 * Serialises role changes and removals within an organization and re-checks the
 * actor under that lock. Because admins also cannot change themselves, two
 * admins demoting each other at the same moment still leaves one admin.
 */
async function lockForMemberChange(tx: Tx, auth: AuthContext, memberId: string) {
  await tx.$queryRaw`
    SELECT id FROM organizations WHERE id = ${auth.organizationId}::uuid FOR UPDATE`;
  const actor = await tx.user.findUnique({ where: { id: auth.userId } });
  if (!actor || actor.removedAt || actor.role !== 'ADMIN') throw forbidden();

  if (memberId === auth.userId) {
    throw conflict('Ask another Admin to change your own membership', 'CANNOT_MODIFY_SELF');
  }
  const member = await tx.user.findFirst({
    where: { id: memberId, organizationId: auth.organizationId, removedAt: null },
    select: memberSelect,
  });
  if (!member) throw notFound('Member');
  return member;
}

/** Closed tickets are immutable and keep their historical assignee. */
const unassignActiveTickets = (tx: Tx, organizationId: string, assigneeId: string) =>
  tx.ticket.updateMany({
    where: { organizationId, assigneeId, status: { not: 'CLOSED' } },
    data: { assigneeId: null },
  });

export async function changeRole(auth: AuthContext, memberId: string, role: Role) {
  const { organizationId, userId } = auth;

  const { member, notifications } = await inTransaction(async (tx) => {
    const current = await lockForMemberChange(tx, auth, memberId);
    if (current.role === role) return { member: current, notifications: null };

    const member = await tx.user.update({
      where: { id: memberId },
      data: { role },
      select: memberSelect,
    });
    if (!ASSIGNABLE_ROLES.includes(role)) await unassignActiveTickets(tx, organizationId, memberId);

    await tx.activity.create({
      data: {
        organizationId,
        actorId: userId,
        type: 'MEMBER_ROLE_CHANGED',
        data: { member: member.name, from: current.role, to: role },
      },
    });
    const notifications = await createNotifications(tx, {
      organizationId,
      userIds: [memberId],
      type: 'MEMBER_UPDATED',
      title: 'Your role changed',
      body: `${auth.name} changed your role to ${role.toLowerCase()}`,
    });
    return { member, notifications };
  });

  if (notifications) {
    emitToOrganization(organizationId, 'member_updated', {
      userId: memberId,
      change: 'role_changed',
    });
    emitNotifications(notifications);
  }
  return member;
}

/**
 * Soft delete: tickets and comments must keep their author. The email is
 * replaced so the address is freed for reuse and not retained; bumping
 * tokenVersion and clearing the hash end all access.
 */
export async function removeMember(auth: AuthContext, memberId: string): Promise<void> {
  const { organizationId, userId } = auth;

  await inTransaction(async (tx) => {
    const member = await lockForMemberChange(tx, auth, memberId);
    await tx.user.update({
      where: { id: memberId },
      data: {
        removedAt: new Date(),
        email: `removed+${memberId}@invalid`,
        passwordHash: '',
        tokenVersion: { increment: 1 },
      },
    });
    await unassignActiveTickets(tx, organizationId, memberId);
    await tx.activity.create({
      data: {
        organizationId,
        actorId: userId,
        type: 'MEMBER_REMOVED',
        data: { member: member.name },
      },
    });
  });

  // Close the removed user's sockets before telling everyone else.
  disconnectUser(memberId);
  emitToOrganization(organizationId, 'member_updated', { userId: memberId, change: 'removed' });
}
