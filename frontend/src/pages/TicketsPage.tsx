import clsx from 'clsx';
import { ArrowDown, ArrowUp, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useUser } from '../app/session';
import { EmptyState, PageError, SkeletonRows } from '../components/feedback';
import { Pagination } from '../components/Pagination';
import { Assignee, OverdueBadge, PriorityTag, StatusBadge } from '../components/ticket';
import {
  Button,
  ButtonLink,
  Input,
  PageHeader,
  Panel,
  RelativeTime,
  Select,
} from '../components/ui';
import { PRIORITIES, STATUSES, canWrite, priorityLabel, statusLabel } from '../lib/domain';
import { usePageTitle } from '../lib/hooks';
import { useMembers, useTickets, type TicketFilters } from '../lib/queries';
import type { TicketSummary } from '../lib/types';

type FilterName = Exclude<keyof TicketFilters, 'page'>;
const FILTERS: FilterName[] = ['status', 'priority', 'assigneeId', 'overdue', 'search'];

/** Filters live in the URL, so a view can be bookmarked, shared and restored with Back. */
function useTicketFilters() {
  const [params, setParams] = useSearchParams();
  const get = (name: FilterName) => params.get(name) || undefined;
  const filters: TicketFilters = {
    status: get('status'),
    priority: get('priority'),
    assigneeId: get('assigneeId'),
    overdue: get('overdue'),
    search: get('search'),
    sortBy: get('sortBy') ?? 'createdAt',
    sortOrder: get('sortOrder') ?? 'desc',
    page: Math.max(1, Number(params.get('page')) || 1),
  };
  const update = (changes: Partial<Record<FilterName | 'page', string>>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (!('page' in changes)) next.delete('page');
        for (const [name, value] of Object.entries(changes)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true },
    );
  return { filters, update, isFiltered: FILTERS.some((name) => params.get(name)) };
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    // The URL changed from outside (Back, "Clear filters").
    setLastValue(value);
    if (value !== text.trim()) setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => onChange(text.trim()), 300);
    return () => clearTimeout(timer);
  });
  return (
    <div className="relative min-w-52 flex-1">
      <Search
        size={16}
        aria-hidden
        className="text-ink-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
      />
      <Input
        type="search"
        aria-label="Search tickets"
        placeholder="Search title, description or #number"
        className="pl-9"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </div>
  );
}

function SortHeader({
  column,
  label,
  filters,
  onSort,
  className,
}: {
  column: string;
  label: string;
  filters: TicketFilters;
  onSort: (sortBy: string, sortOrder: string) => void;
  className?: string;
}) {
  const active = filters.sortBy === column;
  const descending = filters.sortOrder === 'desc';
  const Arrow = descending ? ArrowDown : ArrowUp;
  return (
    <th
      scope="col"
      aria-sort={active ? (descending ? 'descending' : 'ascending') : 'none'}
      className={clsx('px-3 py-2.5 font-medium', className)}
    >
      <button
        type="button"
        onClick={() => onSort(column, active && descending ? 'asc' : 'desc')}
        className={clsx('hover:text-ink inline-flex items-center gap-1', active && 'text-ink')}
      >
        {label}
        {active && <Arrow size={13} aria-hidden />}
      </button>
    </th>
  );
}

const SORT_OPTIONS = [
  ['createdAt:desc', 'Newest first'],
  ['createdAt:asc', 'Oldest first'],
  ['updatedAt:desc', 'Recently updated'],
  ['priority:desc', 'Highest priority'],
  ['status:asc', 'Status'],
] as const;

function TicketTitle({ ticket }: { ticket: TicketSummary }) {
  return (
    <span className="flex items-center gap-2">
      <Link to={`/tickets/${ticket.id}`} className="min-w-0 truncate font-medium hover:underline">
        {ticket.title}
      </Link>
      {ticket.isOverdue && <OverdueBadge />}
    </span>
  );
}

function TicketTable({
  tickets,
  filters,
  onSort,
}: {
  tickets: TicketSummary[];
  filters: TicketFilters;
  onSort: (sortBy: string, sortOrder: string) => void;
}) {
  const sort = { filters, onSort };
  return (
    <div className="@container">
      <div className="border-line border-b px-4 py-2.5 @4xl:hidden">
        <Select
          aria-label="Sort by"
          className="w-44"
          value={`${filters.sortBy}:${filters.sortOrder}`}
          onChange={(event) => {
            const [sortBy = '', sortOrder = ''] = event.target.value.split(':');
            onSort(sortBy, sortOrder);
          }}
        >
          {SORT_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <table className="hidden w-full table-fixed text-left @4xl:table">
        <thead className="border-line text-ink-muted border-b text-[13px]">
          <tr>
            <SortHeader column="number" label="ID" className="w-20 pl-5" {...sort} />
            <th scope="col" className="px-3 py-2.5 font-medium">
              Title
            </th>
            <SortHeader column="status" label="Status" className="w-36" {...sort} />
            <SortHeader column="priority" label="Priority" className="w-28" {...sort} />
            <th scope="col" className="w-44 px-3 py-2.5 font-medium">
              Assignee
            </th>
            <SortHeader
              column="createdAt"
              label="Created"
              className="hidden w-28 @5xl:table-cell"
              {...sort}
            />
            <SortHeader column="updatedAt" label="Updated" className="w-28 pr-5" {...sort} />
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {tickets.map((ticket) => (
            <tr key={ticket.id} className="hover:bg-canvas transition-colors">
              <td className="text-ink-muted py-3 pr-3 pl-5 tabular-nums">#{ticket.number}</td>
              <td className="px-3">
                <TicketTitle ticket={ticket} />
              </td>
              <td className="px-3">
                <StatusBadge status={ticket.status} />
              </td>
              <td className="px-3">
                <PriorityTag priority={ticket.priority} />
              </td>
              <td className="px-3">
                <Assignee person={ticket.assignee} />
              </td>
              <td className="text-ink-muted hidden px-3 @5xl:table-cell">
                <RelativeTime iso={ticket.createdAt} />
              </td>
              <td className="text-ink-muted pr-5 pl-3">
                <RelativeTime iso={ticket.updatedAt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-line divide-y @4xl:hidden">
        {tickets.map((ticket) => (
          <li key={ticket.id} className="space-y-2 px-4 py-3.5">
            <TicketTitle ticket={ticket} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="text-ink-muted tabular-nums">#{ticket.number}</span>
              <StatusBadge status={ticket.status} />
              <PriorityTag priority={ticket.priority} />
              <Assignee person={ticket.assignee} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TicketsPage() {
  usePageTitle('Tickets');
  const user = useUser();
  const { filters, update, isFiltered } = useTicketFilters();
  const { data, error, refetch, isPlaceholderData } = useTickets(filters);
  const { data: members = [] } = useMembers();
  const clearFilters = () =>
    update({ status: '', priority: '', assigneeId: '', overdue: '', search: '' });

  return (
    <>
      <PageHeader
        title="Tickets"
        actions={
          canWrite(user) && (
            <ButtonLink to="/tickets/new" className="lg:hidden">
              <Plus size={16} aria-hidden /> New ticket
            </ButtonLink>
          )
        }
      />
      <Panel>
        <div className="border-line flex flex-wrap items-center gap-2 border-b p-3">
          <SearchBox value={filters.search ?? ''} onChange={(search) => update({ search })} />
          <Select
            aria-label="Status"
            className="w-36"
            value={filters.status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="">Any status</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel[status]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Priority"
            className="w-36"
            value={filters.priority ?? ''}
            onChange={(event) => update({ priority: event.target.value })}
          >
            <option value="">Any priority</option>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priorityLabel[priority]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Assignee"
            className="w-40"
            value={filters.assigneeId ?? ''}
            onChange={(event) => update({ assigneeId: event.target.value })}
          >
            <option value="">Any assignee</option>
            {canWrite(user) && <option value="me">Assigned to me</option>}
            <option value="unassigned">Unassigned</option>
            {members
              .filter((member) => member.role !== 'VIEWER' && member.id !== user.id)
              .map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
          </Select>
          <label className="flex min-h-9 items-center gap-2 px-1">
            <input
              type="checkbox"
              className="accent-brand-600 size-4"
              checked={filters.overdue === 'true'}
              onChange={(event) => update({ overdue: event.target.checked ? 'true' : '' })}
            />
            Overdue
          </label>
          {isFiltered && (
            <Button tone="ghost" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
        {error && !data ? (
          <PageError error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <SkeletonRows rows={8} />
        ) : (
          <div className={clsx('transition-opacity', isPlaceholderData && 'opacity-60')}>
            {data.data.length > 0 ? (
              <TicketTable
                tickets={data.data}
                filters={filters}
                onSort={(sortBy, sortOrder) => update({ sortBy, sortOrder })}
              />
            ) : isFiltered ? (
              <EmptyState
                title="No tickets match"
                action={
                  <Button tone="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              >
                Try a different search or remove a filter.
              </EmptyState>
            ) : (
              <EmptyState
                title="No tickets yet"
                action={
                  canWrite(user) && <ButtonLink to="/tickets/new">Create a ticket</ButtonLink>
                }
              >
                Tickets your team logs will be listed here.
              </EmptyState>
            )}
            <Pagination
              meta={data.meta}
              noun={data.meta.total === 1 ? 'ticket' : 'tickets'}
              onPage={(page) => update({ page: String(page) })}
            />
          </div>
        )}
      </Panel>
    </>
  );
}
