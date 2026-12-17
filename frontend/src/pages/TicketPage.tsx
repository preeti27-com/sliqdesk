import { ArrowLeft, CircleCheck, Clock, Lock, Pencil, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useUser } from '../app/session';
import { AssigneeSelect } from '../components/AssigneeSelect';
import {
  EmptyState,
  FormError,
  PageError,
  PageLoading,
  SkeletonRows,
} from '../components/feedback';
import {
  Assignee,
  OverdueBadge,
  PriorityTag,
  StatusBadge,
  describeActivity,
  personName,
} from '../components/ticket';
import { useToast } from '../components/toast';
import {
  Avatar,
  Button,
  ButtonLink,
  Field,
  Input,
  Panel,
  RelativeTime,
  Select,
  Textarea,
} from '../components/ui';
import { ApiError, errorMessage, fieldErrors } from '../lib/api';
import {
  PRIORITIES,
  canUpdateTicket,
  canWrite,
  nextStatuses,
  priorityLabel,
  statusLabel,
} from '../lib/domain';
import { formatCountdown, formatDateTime, formatDuration } from '../lib/format';
import { formValues } from '../lib/forms';
import { useNow, usePageTitle } from '../lib/hooks';
import { useAddComment, useComments, useTicket, useUpdateTicket } from '../lib/queries';
import type { Ticket, TicketPriority, TicketStatus } from '../lib/types';

function SlaPanel({ ticket }: { ticket: Ticket }) {
  const { slaDueAt, slaRespondedAt, isOverdue, status } = ticket;
  const waiting = slaDueAt !== null && !slaRespondedAt && !isOverdue && status !== 'CLOSED';
  const now = useNow(waiting);
  if (!slaDueAt) return null;

  const due = new Date(slaDueAt).getTime();
  const replied = slaRespondedAt ? new Date(slaRespondedAt).getTime() : null;

  if (isOverdue) {
    return (
      <div className="bg-danger-soft text-danger rounded-panel p-4">
        <p className="flex items-center gap-2 font-semibold">
          <TriangleAlert size={16} aria-hidden /> SLA missed
        </p>
        <p className="mt-1">
          {replied
            ? `First reply came ${formatDuration(replied - due)} after the deadline.`
            : `No reply by ${formatDateTime(slaDueAt)}.`}
        </p>
      </div>
    );
  }
  if (replied) {
    return (
      <div className="bg-ok-soft text-ok rounded-panel p-4">
        <p className="flex items-center gap-2 font-semibold">
          <CircleCheck size={16} aria-hidden /> SLA met
        </p>
        <p className="mt-1">
          First reply came {formatDuration(due - replied)} before the deadline.
        </p>
      </div>
    );
  }
  if (!waiting) return null;
  return (
    <div className="bg-warn-soft text-warn rounded-panel p-4">
      <p className="flex items-center gap-2 font-semibold">
        <Clock size={16} aria-hidden /> First reply due
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{formatCountdown(due - now)}</p>
      <p className="mt-1">A comment from an Admin or Agent stops the clock.</p>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-ink-muted mb-1 text-[13px]">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DetailsPanel({ ticket, editable }: { ticket: Ticket; editable: boolean }) {
  const toast = useToast();
  const update = useUpdateTicket(ticket.id);
  const save = (changes: Parameters<typeof update.mutate>[0]) =>
    update.mutate(changes, {
      onError: (error) =>
        toast({ tone: 'danger', title: 'Ticket not updated', body: errorMessage(error) }),
    });

  return (
    <Panel>
      <dl className="space-y-4 p-5">
        <Detail label="Status">
          {editable ? (
            <Select
              aria-label="Status"
              value={ticket.status}
              disabled={update.isPending}
              onChange={(event) => save({ status: event.target.value as TicketStatus })}
            >
              {[ticket.status, ...nextStatuses[ticket.status]].map((status) => (
                <option key={status} value={status}>
                  {statusLabel[status]}
                </option>
              ))}
            </Select>
          ) : (
            <StatusBadge status={ticket.status} />
          )}
        </Detail>
        <Detail label="Priority">
          {editable ? (
            <Select
              aria-label="Priority"
              value={ticket.priority}
              disabled={update.isPending}
              onChange={(event) => save({ priority: event.target.value as TicketPriority })}
            >
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priorityLabel[priority]}
                </option>
              ))}
            </Select>
          ) : (
            <PriorityTag priority={ticket.priority} />
          )}
        </Detail>
        <Detail label="Assignee">
          {editable ? (
            <AssigneeSelect
              aria-label="Assignee"
              value={ticket.assignee?.id ?? ''}
              disabled={update.isPending}
              onChange={(event) => save({ assigneeId: event.target.value || null })}
            />
          ) : (
            <Assignee person={ticket.assignee} />
          )}
        </Detail>
        <Detail label="Created by">
          <Assignee person={ticket.creator} />
        </Detail>
        <Detail label="Created">{formatDateTime(ticket.createdAt)}</Detail>
        <Detail label="Updated">{formatDateTime(ticket.updatedAt)}</Detail>
      </dl>
    </Panel>
  );
}

function EditForm({ ticket, onDone }: { ticket: Ticket; onDone: () => void }) {
  const update = useUpdateTicket(ticket.id);
  const errors = fieldErrors(update.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update.mutate(formValues(event.currentTarget, ['title', 'description']), { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="space-y-4 p-5" noValidate>
      <FormError error={update.error} />
      <Field label="Title" error={errors.title}>
        {(props) => <Input {...props} name="title" maxLength={200} defaultValue={ticket.title} />}
      </Field>
      <Field label="Description" error={errors.description}>
        {(props) => (
          <Textarea
            {...props}
            name="description"
            rows={7}
            maxLength={10_000}
            defaultValue={ticket.description}
          />
        )}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" busy={update.isPending}>
          Save changes
        </Button>
        <Button tone="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function CommentForm({ ticketId }: { ticketId: string }) {
  const [body, setBody] = useState('');
  const add = useAddComment(ticketId);
  const submit = () => {
    if (body.trim() && !add.isPending) add.mutate(body, { onSuccess: () => setBody('') });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit();
  };
  return (
    <form
      className="border-line space-y-3 border-t p-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <FormError error={add.error} />
      <Textarea
        aria-label="Comment"
        rows={3}
        maxLength={5_000}
        placeholder="Write a comment"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-ink-muted text-[13px]">Ctrl + Enter to send</span>
        <Button type="submit" busy={add.isPending} disabled={!body.trim()}>
          Add comment
        </Button>
      </div>
    </form>
  );
}

function Comments({ ticket }: { ticket: Ticket }) {
  const user = useUser();
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useComments(
    ticket.id,
  );
  const comments = data?.pages.flatMap((page) => page.data) ?? [];
  const total = data?.pages.at(-1)?.meta.total ?? 0;

  return (
    <Panel title={total > 0 ? `Comments (${total})` : 'Comments'}>
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <SkeletonRows rows={2} />
      ) : comments.length === 0 ? (
        <EmptyState title="No comments yet" />
      ) : (
        <ol className="space-y-5 p-5">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3">
              <Avatar name={comment.author.name} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{personName(comment.author)}</span>
                  <RelativeTime iso={comment.createdAt} className="text-ink-muted text-[13px]" />
                </p>
                <p className="text-ink-soft mt-1 leading-relaxed break-words whitespace-pre-wrap">
                  {comment.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {hasNextPage && (
        <div className="px-5 pb-5">
          <Button tone="secondary" busy={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            Show {total - comments.length} newer
          </Button>
        </div>
      )}
      {ticket.status === 'CLOSED' ? (
        <p className="border-line text-ink-muted flex items-center gap-2 border-t p-5">
          <Lock size={15} aria-hidden /> This ticket is closed and can no longer be changed.
        </p>
      ) : (
        canWrite(user) && <CommentForm ticketId={ticket.id} />
      )}
    </Panel>
  );
}

function Timeline({ ticket }: { ticket: Ticket }) {
  return (
    <Panel title="Timeline">
      <ol className="space-y-3 p-5 pt-2">
        {ticket.activities.map((activity) => (
          <li key={activity.id}>
            <p>
              {activity.actor && <span className="font-medium">{personName(activity.actor)} </span>}
              {describeActivity(activity)}
            </p>
            <RelativeTime iso={activity.createdAt} className="text-ink-muted text-[13px]" />
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function TicketPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const { data: ticket, error, refetch } = useTicket(id);
  const [editing, setEditing] = useState(false);
  usePageTitle(ticket ? `#${ticket.number} ${ticket.title}` : 'Ticket');

  if (!ticket) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return (
        <EmptyState
          title="Ticket not found"
          action={
            <ButtonLink to="/tickets" tone="secondary">
              Back to tickets
            </ButtonLink>
          }
        >
          It does not exist in {user.organization.name}.
        </EmptyState>
      );
    }
    return error ? <PageError error={error} onRetry={() => void refetch()} /> : <PageLoading />;
  }

  const editable = canUpdateTicket(user, ticket);
  return (
    <>
      <Link
        to="/tickets"
        className="text-ink-muted hover:text-ink mb-3 inline-flex items-center gap-1.5 font-medium"
      >
        <ArrowLeft size={15} aria-hidden /> Tickets
      </Link>
      <header className="mb-5">
        <p className="text-ink-muted flex items-center gap-2 tabular-nums">
          #{ticket.number} {ticket.isOverdue && <OverdueBadge />}
        </p>
        <h1 className="mt-1 text-[22px] leading-tight font-semibold tracking-tight break-words">
          {ticket.title}
        </h1>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-5">
          {editing && editable ? (
            <Panel>
              <EditForm ticket={ticket} onDone={() => setEditing(false)} />
            </Panel>
          ) : (
            <Panel
              title="Description"
              action={
                editable && (
                  <Button tone="ghost" className="-mr-2" onClick={() => setEditing(true)}>
                    <Pencil size={14} aria-hidden /> Edit
                  </Button>
                )
              }
            >
              <p className="text-ink-soft p-5 pt-2 leading-relaxed break-words whitespace-pre-wrap">
                {ticket.description}
              </p>
            </Panel>
          )}
          <Comments ticket={ticket} />
        </div>
        <aside className="space-y-5">
          <SlaPanel ticket={ticket} />
          <DetailsPanel ticket={ticket} editable={editable} />
          {user.role === 'AGENT' && !editable && ticket.status !== 'CLOSED' && (
            <p className="text-ink-muted px-1">
              Only {ticket.assignee?.name} or an Admin can update this ticket. You can still
              comment.
            </p>
          )}
          <Timeline ticket={ticket} />
        </aside>
      </div>
    </>
  );
}
