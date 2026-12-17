import clsx from 'clsx';
import {
  ChevronDown,
  ChevronsUp,
  ChevronUp,
  Circle,
  CircleCheck,
  CircleDot,
  CircleSlash,
  Equal,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { priorityLabel, roleLabel, statusLabel } from '../lib/domain';
import type { Activity, Person, TicketPriority, TicketStatus } from '../lib/types';
import { Avatar } from './ui';

// Each state has its own icon shape, so none relies on colour alone.
const statusStyle: Record<TicketStatus, { icon: LucideIcon; className: string }> = {
  OPEN: { icon: Circle, className: 'bg-brand-50 text-brand-700' },
  IN_PROGRESS: { icon: CircleDot, className: 'bg-warn-soft text-warn' },
  RESOLVED: { icon: CircleCheck, className: 'bg-ok-soft text-ok' },
  CLOSED: { icon: CircleSlash, className: 'bg-line/70 text-ink-soft' },
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  const { icon: Icon, className } = statusStyle[status];
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-[13px] font-medium whitespace-nowrap',
        className,
      )}
    >
      <Icon size={13} aria-hidden />
      {statusLabel[status]}
    </span>
  );
}

const priorityStyle: Record<TicketPriority, { icon: LucideIcon; className: string }> = {
  LOW: { icon: ChevronDown, className: 'text-ink-muted' },
  MEDIUM: { icon: Equal, className: 'text-brand-600' },
  HIGH: { icon: ChevronUp, className: 'text-[#b65a00]' },
  URGENT: { icon: ChevronsUp, className: 'text-danger' },
};

export function PriorityTag({ priority }: { priority: TicketPriority }) {
  const { icon: Icon, className } = priorityStyle[priority];
  return (
    <span className="text-ink-soft inline-flex items-center gap-1.5 align-middle whitespace-nowrap">
      <Icon size={16} strokeWidth={2.5} aria-hidden className={className} />
      {priorityLabel[priority]}
    </span>
  );
}

export function OverdueBadge() {
  return (
    <span className="bg-danger-soft text-danger inline-flex items-center gap-1 rounded-full py-0.5 pr-2 pl-1.5 text-xs font-medium whitespace-nowrap">
      <TriangleAlert size={12} aria-hidden /> Overdue
    </span>
  );
}

export const personName = (person: Person) =>
  person.removedAt ? `${person.name} (removed)` : person.name;

export function Assignee({ person }: { person: Person | null }) {
  if (!person) return <span className="text-ink-muted">Unassigned</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={person.name} size="sm" />
      <span className="truncate">{personName(person)}</span>
    </span>
  );
}

/** The part of a timeline sentence that follows the person's name. */
export function describeActivity(activity: Activity): string {
  switch (activity.type) {
    case 'TICKET_CREATED':
      return 'created the ticket';
    case 'COMMENT_ADDED':
      return 'commented';
    case 'SLA_BREACHED':
      return 'SLA deadline missed';
    case 'STATUS_CHANGED':
      return `moved it from ${statusLabel[activity.data.from]} to ${statusLabel[activity.data.to]}`;
    case 'PRIORITY_CHANGED':
      return `changed priority from ${priorityLabel[activity.data.from]} to ${priorityLabel[activity.data.to]}`;
    case 'ASSIGNEE_CHANGED':
      return activity.data.to ? `assigned it to ${activity.data.to}` : 'removed the assignee';
    case 'DETAILS_EDITED':
      return `edited the ${activity.data.fields.join(' and ')}`;
    case 'MEMBER_ADDED':
      return `added ${activity.data.member} as ${roleLabel[activity.data.role]}`;
    case 'MEMBER_ROLE_CHANGED':
      return `changed ${activity.data.member} from ${roleLabel[activity.data.from]} to ${roleLabel[activity.data.to]}`;
    case 'MEMBER_REMOVED':
      return `removed ${activity.data.member}`;
  }
}
