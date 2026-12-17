import type { TicketStatus } from '@prisma/client';
import { passwordSchema } from '../../src/lib/password';
import { can, canUpdateTicket } from '../../src/lib/permissions';
import { canTransition } from '../../src/modules/tickets/ticket.workflow';
import { hasSla, slaChangeForPriority, slaDeadline } from '../../src/sla/policy';

describe('status workflow', () => {
  const allowed: [TicketStatus, TicketStatus][] = [
    ['OPEN', 'IN_PROGRESS'],
    ['OPEN', 'CLOSED'],
    ['IN_PROGRESS', 'OPEN'],
    ['IN_PROGRESS', 'RESOLVED'],
    ['RESOLVED', 'IN_PROGRESS'],
    ['RESOLVED', 'CLOSED'],
  ];
  const statuses: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

  it('allows exactly the documented transitions', () => {
    const actual = statuses.flatMap((from) =>
      statuses.filter((to) => from !== to && canTransition(from, to)).map((to) => [from, to]),
    );
    expect(actual).toEqual(expect.arrayContaining(allowed));
    expect(actual).toHaveLength(allowed.length);
  });
});

describe('permissions', () => {
  it('lets viewers do nothing but read', () => {
    expect(can('VIEWER', 'ticket:create')).toBe(false);
    expect(can('VIEWER', 'ticket:update')).toBe(false);
    expect(can('VIEWER', 'comment:create')).toBe(false);
    expect(can('VIEWER', 'member:manage')).toBe(false);
  });

  it('limits member management to admins', () => {
    expect(can('ADMIN', 'member:manage')).toBe(true);
    expect(can('AGENT', 'member:manage')).toBe(false);
  });

  it('limits agents to their own and unassigned tickets', () => {
    const agent = { userId: 'me', role: 'AGENT' as const };
    expect(canUpdateTicket(agent, { assigneeId: 'me' })).toBe(true);
    expect(canUpdateTicket(agent, { assigneeId: null })).toBe(true);
    expect(canUpdateTicket(agent, { assigneeId: 'other' })).toBe(false);
    expect(canUpdateTicket({ userId: 'x', role: 'ADMIN' }, { assigneeId: 'other' })).toBe(true);
  });
});

describe('SLA policy', () => {
  const now = new Date('2026-01-01T12:00:00Z');
  const running = {
    slaDueAt: slaDeadline(now, 2),
    slaRespondedAt: null,
    isOverdue: false,
  };
  const none = { slaDueAt: null, slaRespondedAt: null, isOverdue: false };

  it('applies to HIGH and URGENT only', () => {
    expect((['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map(hasSla)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('starts a window when priority is raised', () => {
    expect(slaChangeForPriority({ ...none, priority: 'LOW' }, 'HIGH', now, 5)).toEqual({
      slaDueAt: new Date('2026-01-01T12:05:00Z'),
      slaRespondedAt: null,
    });
  });

  it('keeps the window between HIGH and URGENT', () => {
    expect(slaChangeForPriority({ ...running, priority: 'HIGH' }, 'URGENT', now, 5)).toEqual({});
  });

  it('cancels a running window when priority is lowered', () => {
    expect(slaChangeForPriority({ ...running, priority: 'HIGH' }, 'LOW', now, 5)).toEqual({
      slaDueAt: null,
      slaRespondedAt: null,
    });
  });

  it('does not let lowering the priority hide a missed deadline', () => {
    const late = new Date(now.getTime() + 10 * 60_000);
    expect(slaChangeForPriority({ ...running, priority: 'HIGH' }, 'LOW', late, 5)).toEqual({});
    expect(
      slaChangeForPriority({ ...running, isOverdue: true, priority: 'HIGH' }, 'LOW', now, 5),
    ).toEqual({});
  });
});

describe('password rules', () => {
  it.each(['short1', 'allletters', '1234567890', `a1${'x'.repeat(71)}`])('rejects %s', (value) => {
    expect(passwordSchema.safeParse(value).success).toBe(false);
  });
  it('accepts a reasonable password', () => {
    expect(passwordSchema.safeParse('correct horse 7').success).toBe(true);
  });
});
