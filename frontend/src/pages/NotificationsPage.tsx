import clsx from 'clsx';
import {
  CheckCheck,
  MessageSquare,
  RefreshCw,
  Ticket,
  TriangleAlert,
  UserCog,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { EmptyState, PageError, SkeletonRows } from '../components/feedback';
import { Pagination } from '../components/Pagination';
import { Button, PageHeader, Panel, RelativeTime } from '../components/ui';
import { usePageTitle } from '../lib/hooks';
import { useMarkAllRead, useMarkRead, useNotifications } from '../lib/queries';
import type { Notification, NotificationType } from '../lib/types';

const icons: Record<NotificationType, LucideIcon> = {
  TICKET_CREATED: Ticket,
  TICKET_UPDATED: RefreshCw,
  COMMENT_ADDED: MessageSquare,
  SLA_OVERDUE: TriangleAlert,
  MEMBER_UPDATED: UserCog,
};

function Row({ notification, onOpen }: { notification: Notification; onOpen: () => void }) {
  const Icon = icons[notification.type];
  const unread = notification.readAt === null;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={clsx(
          'flex w-full gap-3.5 px-5 py-3.5 text-left transition-colors',
          unread ? 'bg-brand-50 hover:bg-brand-100' : 'hover:bg-canvas',
        )}
      >
        <Icon
          size={17}
          aria-hidden
          className={clsx(
            'mt-0.5 shrink-0',
            notification.type === 'SLA_OVERDUE' ? 'text-danger' : 'text-ink-muted',
          )}
        />
        <span className="min-w-0 flex-1">
          <span className={clsx('block', unread && 'font-semibold')}>
            {unread && <span className="sr-only">Unread: </span>}
            {notification.title}
          </span>
          <span className="text-ink-muted mt-0.5 line-clamp-2 break-words">
            {notification.body}
          </span>
        </span>
        <RelativeTime
          iso={notification.createdAt}
          className="text-ink-muted shrink-0 text-[13px]"
        />
      </button>
    </li>
  );
}

export function NotificationsPage() {
  usePageTitle('Notifications');
  const navigate = useNavigate();
  const [unread, setUnread] = useState(false);
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useNotifications({ page, limit: 20, unread });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  const open = (notification: Notification) => {
    if (!notification.readAt) markRead.mutate(notification.id);
    if (notification.ticketId) void navigate(`/tickets/${notification.ticketId}`);
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <Button
            tone="secondary"
            busy={markAll.isPending}
            disabled={!data?.meta.unreadCount}
            onClick={() => markAll.mutate(undefined)}
          >
            <CheckCheck size={16} aria-hidden /> Mark all as read
          </Button>
        }
      />
      <Panel>
        <div className="border-line flex gap-1 border-b p-2">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={unread === value}
              onClick={() => {
                setUnread(value);
                setPage(1);
              }}
              className={clsx(
                'rounded-control min-h-8 px-3 font-medium',
                unread === value ? 'bg-canvas text-ink' : 'text-ink-muted hover:text-ink',
              )}
            >
              {value ? `Unread (${data?.meta.unreadCount ?? 0})` : 'All'}
            </button>
          ))}
        </div>
        {error && !data ? (
          <PageError error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <SkeletonRows />
        ) : data.data.length === 0 ? (
          <EmptyState title={unread ? 'You are all caught up' : 'No notifications yet'}>
            New tickets, replies and missed deadlines show up here as they happen.
          </EmptyState>
        ) : (
          <ul className="divide-line divide-y">
            {data.data.map((notification) => (
              <Row
                key={notification.id}
                notification={notification}
                onOpen={() => open(notification)}
              />
            ))}
          </ul>
        )}
        {data && <Pagination meta={data.meta} noun="notifications" onPage={setPage} />}
      </Panel>
    </>
  );
}
