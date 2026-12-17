import { Trash2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useUser } from '../app/session';
import { FormError, PageError, SkeletonRows } from '../components/feedback';
import { useToast } from '../components/toast';
import { Avatar, Button, Dialog, Field, Input, PageHeader, Panel, Select } from '../components/ui';
import { errorMessage, fieldErrors } from '../lib/api';
import { ROLES, isAdmin, roleDescription, roleLabel } from '../lib/domain';
import { formatDate } from '../lib/format';
import { formValues } from '../lib/forms';
import { usePageTitle } from '../lib/hooks';
import { useAddMember, useChangeRole, useMembers, useRemoveMember } from '../lib/queries';
import type { Member, Role } from '../lib/types';

const roleOptions = ROLES.map((role) => (
  <option key={role} value={role}>
    {roleLabel[role]}
  </option>
));

function AddMemberDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const add = useAddMember();
  const errors = fieldErrors(add.error);
  const [role, setRole] = useState<Role>('AGENT');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    add.mutate(
      { ...formValues(event.currentTarget, ['name', 'email', 'password']), role },
      {
        onSuccess: (member) => {
          toast({ tone: 'success', title: `${member.name} added` });
          onClose();
        },
      },
    );
  };
  return (
    <Dialog title="Add a member" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError error={add.error} />
        <Field label="Name" error={errors.name}>
          {(props) => <Input {...props} name="name" autoComplete="off" />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(props) => <Input {...props} name="email" type="email" autoComplete="off" />}
        </Field>
        <Field
          label="Initial password"
          hint="Share it with them privately. They can change it in Settings."
          error={errors.password}
        >
          {(props) => (
            <Input {...props} name="password" type="password" autoComplete="new-password" />
          )}
        </Field>
        <Field label="Role" hint={roleDescription[role]} error={errors.role}>
          {(props) => (
            <Select
              {...props}
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
            >
              {roleOptions}
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button tone="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={add.isPending}>
            Add member
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RemoveMemberDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const toast = useToast();
  const remove = useRemoveMember();
  const confirm = () =>
    remove.mutate(member.id, {
      onSuccess: () => {
        toast({ tone: 'success', title: `${member.name} removed` });
        onClose();
      },
    });
  return (
    <Dialog title={`Remove ${member.name}?`} onClose={onClose}>
      <p className="text-ink-soft mb-4">
        They lose access immediately and their active tickets become unassigned. Their past tickets
        and comments stay.
      </p>
      <FormError error={remove.error} />
      <div className="mt-5 flex justify-end gap-2">
        <Button tone="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button tone="danger" busy={remove.isPending} onClick={confirm}>
          Remove member
        </Button>
      </div>
    </Dialog>
  );
}

function RoleSelect({ member }: { member: Member }) {
  const toast = useToast();
  const changeRole = useChangeRole();
  const change = (role: Role) =>
    changeRole.mutate(
      { id: member.id, role },
      {
        onSuccess: (updated) =>
          toast({ tone: 'success', title: `${updated.name} is now ${roleLabel[updated.role]}` }),
        onError: (error) =>
          toast({ tone: 'danger', title: 'Role not changed', body: errorMessage(error) }),
      },
    );
  return (
    <Select
      aria-label={`Role of ${member.name}`}
      className="w-28"
      value={member.role}
      disabled={changeRole.isPending}
      onChange={(event) => change(event.target.value as Role)}
    >
      {roleOptions}
    </Select>
  );
}

export function MembersPage() {
  usePageTitle('Members');
  const user = useUser();
  const { data: members, error, refetch } = useMembers();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);

  return (
    <>
      <PageHeader
        title="Members"
        description={`Everyone with access to ${user.organization.name}`}
        actions={
          isAdmin(user) && (
            <Button onClick={() => setAdding(true)}>
              <UserPlus size={16} aria-hidden /> Add member
            </Button>
          )
        }
      />
      <Panel>
        {error && !members ? (
          <PageError error={error} onRetry={() => void refetch()} />
        ) : !members ? (
          <SkeletonRows rows={3} />
        ) : (
          <ul className="divide-line divide-y">
            {members.map((member) => (
              <li
                key={member.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5"
              >
                <Avatar name={member.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {member.name}
                    {member.id === user.id && <span className="text-ink-muted"> (you)</span>}
                  </p>
                  <p className="text-ink-muted truncate">{member.email}</p>
                </div>
                <p className="text-ink-muted hidden w-40 text-[13px] lg:block">
                  Joined {formatDate(member.createdAt)}
                </p>
                {isAdmin(user) && member.id !== user.id ? (
                  <div className="flex w-40 items-center justify-end gap-2">
                    <RoleSelect member={member} />
                    <button
                      type="button"
                      aria-label={`Remove ${member.name}`}
                      title="Remove"
                      onClick={() => setRemoving(member)}
                      className="text-ink-muted rounded-control hover:bg-danger-soft hover:text-danger p-2"
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </div>
                ) : (
                  <span className="text-ink-soft w-40 text-right">{roleLabel[member.role]}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {adding && <AddMemberDialog onClose={() => setAdding(false)} />}
      {removing && <RemoveMemberDialog member={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}
