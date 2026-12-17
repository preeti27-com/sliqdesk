import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useUser } from '../app/session';
import { AssigneeSelect } from '../components/AssigneeSelect';
import { FormError } from '../components/feedback';
import { useToast } from '../components/toast';
import {
  Button,
  ButtonLink,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Textarea,
} from '../components/ui';
import { fieldErrors } from '../lib/api';
import { PRIORITIES, canWrite, priorityLabel } from '../lib/domain';
import { formValues } from '../lib/forms';
import { usePageTitle } from '../lib/hooks';
import { useCreateTicket } from '../lib/queries';
import type { TicketPriority } from '../lib/types';

export function NewTicketPage() {
  usePageTitle('New ticket');
  const user = useUser();
  const navigate = useNavigate();
  const toast = useToast();
  const create = useCreateTicket();
  const errors = fieldErrors(create.error);
  const [priority, setPriority] = useState<TicketPriority>('MEDIUM');

  if (!canWrite(user)) return <Navigate to="/tickets" replace />;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = formValues(event.currentTarget, ['title', 'description', 'assigneeId']);
    create.mutate(
      { ...values, priority, assigneeId: values.assigneeId || null },
      {
        onSuccess: (ticket) => {
          toast({ tone: 'success', title: `Ticket #${ticket.number} created` });
          void navigate(`/tickets/${ticket.id}`);
        },
      },
    );
  };

  return (
    <div className="max-w-2xl">
      <PageHeader title="New ticket" />
      <Panel>
        <form onSubmit={submit} className="space-y-5 p-5 sm:p-6" noValidate>
          <FormError error={create.error} />
          <Field label="Title" error={errors.title}>
            {(props) => (
              <Input {...props} name="title" maxLength={200} placeholder="What is going wrong?" />
            )}
          </Field>
          <Field label="Description" error={errors.description}>
            {(props) => (
              <Textarea
                {...props}
                name="description"
                rows={7}
                maxLength={10_000}
                placeholder="What happened, who is affected, and how to see it"
              />
            )}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Priority"
              error={errors.priority}
              hint={
                priority === 'HIGH' || priority === 'URGENT'
                  ? 'Starts an SLA countdown for the first reply'
                  : undefined
              }
            >
              {(props) => (
                <Select
                  {...props}
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as TicketPriority)}
                >
                  {PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {priorityLabel[value]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Assignee" error={errors.assigneeId}>
              {(props) => <AssigneeSelect {...props} name="assigneeId" />}
            </Field>
          </div>
          <div className="flex gap-2 pt-1">
            <Button type="submit" busy={create.isPending}>
              Create ticket
            </Button>
            <ButtonLink to="/tickets" tone="ghost">
              Cancel
            </ButtonLink>
          </div>
        </form>
      </Panel>
    </div>
  );
}
