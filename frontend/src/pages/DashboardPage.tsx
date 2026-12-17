import clsx from 'clsx';
import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { useUser } from '../app/session';
import { CountChart } from '../components/charts';
import { EmptyState, PageError, PageLoading } from '../components/feedback';
import { OverdueBadge, PriorityTag, StatusBadge, describeActivity } from '../components/ticket';
import { Avatar, ButtonLink, PageHeader, Panel, RelativeTime } from '../components/ui';
import { PRIORITIES, STATUSES, canWrite, priorityLabel, statusLabel } from '../lib/domain';
import { usePageTitle } from '../lib/hooks';
import { useDashboard } from '../lib/queries';
import type { Activity, DashboardStats } from '../lib/types';

// Priority is ordered, so it uses one hue from light to dark.
const priorityRamp = { LOW: '#84b9f3', MEDIUM: '#338ced', HIGH: '#1b64be', URGENT: '#0e3d7e' };
const statusColor = '#257de0';

function Stat({
  label,
  value,
  to,
  alert,
}: {
  label: string;
  value: number;
  to: string;
  alert?: boolean;
}) {
  return (
    <Link
      to={to}
      className="bg-surface hover:bg-brand-50 flex flex-col gap-1 px-5 py-4 transition-colors"
    >
      <span className="text-ink-muted text-[13px]">{label}</span>
      <span
        className={clsx(
          'flex items-center gap-2 text-2xl font-semibold tabular-nums',
          alert && 'text-danger',
        )}
      >
        {value}
        {alert && <TriangleAlert size={17} aria-hidden />}
      </span>
    </Link>
  );
}

function ActivityRow({ activity }: { activity: Activity }) {
  const { actor, ticket } = activity;
  return (
    <li className="flex gap-3 px-5 py-2.5">
      {actor ? (
        <Avatar name={actor.name} size="sm" />
      ) : (
        <span className="bg-danger-soft text-danger grid size-6 shrink-0 place-items-center rounded-full">
          <TriangleAlert size={13} aria-hidden />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p>
          {actor && <span className="font-medium">{actor.name} </span>}
          {describeActivity(activity)}
        </p>
        <p className="text-ink-muted flex gap-2 text-[13px]">
          {ticket && (
            <Link to={`/tickets/${ticket.id}`} className="hover:text-ink truncate hover:underline">
              #{ticket.number} {ticket.title}
            </Link>
          )}
          <RelativeTime iso={activity.createdAt} className="ml-auto shrink-0" />
        </p>
      </div>
    </li>
  );
}

function RecentTickets({ tickets }: { tickets: DashboardStats['recentTickets'] }) {
  return (
    <ul className="divide-line divide-y pt-2">
      {tickets.map((ticket) => (
        <li key={ticket.id}>
          <Link
            to={`/tickets/${ticket.id}`}
            className="hover:bg-canvas flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3 transition-colors"
          >
            <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
              <span className="flex items-center gap-2">
                <span className="truncate font-medium">{ticket.title}</span>
                {ticket.isOverdue && <OverdueBadge />}
              </span>
              <span className="text-ink-muted text-[13px]">
                #{ticket.number} · <RelativeTime iso={ticket.createdAt} />
              </span>
            </span>
            <span className="sm:w-24">
              <PriorityTag priority={ticket.priority} />
            </span>
            <span className="sm:w-28">
              <StatusBadge status={ticket.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function DashboardPage() {
  usePageTitle('Dashboard');
  const user = useUser();
  const { data: stats, error, refetch } = useDashboard();

  if (error && !stats) return <PageError error={error} onRetry={() => void refetch()} />;
  if (!stats) return <PageLoading />;

  if (stats.total === 0) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Panel>
          <EmptyState
            title="No tickets yet"
            action={canWrite(user) && <ButtonLink to="/tickets/new">Create a ticket</ButtonLink>}
          >
            Counts, charts and activity appear here once your team starts logging tickets.
          </EmptyState>
        </Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          canWrite(user) ? (
            <Link to="/tickets?assigneeId=me" className="hover:text-ink hover:underline">
              {stats.assignedToMe === 0
                ? 'Nothing active is assigned to you'
                : `${stats.assignedToMe} active ${stats.assignedToMe === 1 ? 'ticket is' : 'tickets are'} assigned to you`}
            </Link>
          ) : (
            'You have read-only access'
          )
        }
      />
      <div className="border-line bg-line rounded-panel shadow-panel mb-5 grid grid-cols-2 gap-px overflow-hidden border sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Total tickets" value={stats.total} to="/tickets" />
        {STATUSES.map((status) => (
          <Stat
            key={status}
            label={statusLabel[status]}
            value={stats.byStatus[status]}
            to={`/tickets?status=${status}`}
          />
        ))}
        <Stat
          label="Overdue"
          value={stats.overdue}
          to="/tickets?overdue=true"
          alert={stats.overdue > 0}
        />
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Tickets by status">
          <div className="p-5 pt-2">
            <CountChart
              caption="Tickets by status"
              direction="columns"
              data={STATUSES.map((status) => ({
                label: statusLabel[status],
                count: stats.byStatus[status],
                color: statusColor,
              }))}
            />
          </div>
        </Panel>
        <Panel title="Tickets by priority">
          <div className="p-5 pt-2">
            <CountChart
              caption="Tickets by priority"
              direction="bars"
              data={[...PRIORITIES].reverse().map((priority) => ({
                label: priorityLabel[priority],
                count: stats.byPriority[priority],
                color: priorityRamp[priority],
              }))}
            />
          </div>
        </Panel>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
        <Panel
          title="Recent tickets"
          action={
            <Link to="/tickets" className="text-brand-600 font-medium hover:underline">
              View all
            </Link>
          }
        >
          <RecentTickets tickets={stats.recentTickets} />
        </Panel>
        <Panel title="Recent activity">
          <ul className="py-2">
            {stats.recentActivity.map((activity) => (
              <ActivityRow key={activity.id} activity={activity} />
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
