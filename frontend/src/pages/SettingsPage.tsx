import type { FormEvent } from 'react';
import { useUser } from '../app/session';
import { FormError } from '../components/feedback';
import { useToast } from '../components/toast';
import { Button, Field, Input, PageHeader, Panel } from '../components/ui';
import { fieldErrors } from '../lib/api';
import { isAdmin, roleDescription, roleLabel } from '../lib/domain';
import { formValues } from '../lib/forms';
import { usePageTitle } from '../lib/hooks';
import { useChangePassword, useRenameOrganization, useUpdateProfile } from '../lib/queries';

function ProfileForm() {
  const user = useUser();
  const toast = useToast();
  const update = useUpdateProfile();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update.mutate(formValues(event.currentTarget, ['name']).name, {
      onSuccess: () => toast({ tone: 'success', title: 'Profile saved' }),
    });
  };
  return (
    <Panel title="Profile">
      <form onSubmit={submit} className="space-y-4 p-5 pt-3" noValidate>
        <FormError error={update.error} />
        <Field label="Name" error={fieldErrors(update.error).name}>
          {(props) => <Input {...props} name="name" autoComplete="name" defaultValue={user.name} />}
        </Field>
        <Field label="Email">
          {(props) => <Input {...props} value={user.email} disabled readOnly />}
        </Field>
        <p className="text-ink-muted">
          <span className="text-ink font-medium">{roleLabel[user.role]}.</span>{' '}
          {roleDescription[user.role]}.
        </p>
        <Button type="submit" busy={update.isPending}>
          Save profile
        </Button>
      </form>
    </Panel>
  );
}

function PasswordForm() {
  const toast = useToast();
  const change = useChangePassword();
  const errors = fieldErrors(change.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    change.mutate(formValues(form, ['currentPassword', 'newPassword']), {
      onSuccess: () => {
        form.reset();
        toast({
          tone: 'success',
          title: 'Password changed',
          body: 'Other devices were signed out.',
        });
      },
    });
  };
  return (
    <Panel title="Password">
      <form onSubmit={submit} className="space-y-4 p-5 pt-3" noValidate>
        <FormError error={change.error} />
        <Field label="Current password" error={errors.currentPassword}>
          {(props) => (
            <Input
              {...props}
              name="currentPassword"
              type="password"
              autoComplete="current-password"
            />
          )}
        </Field>
        <Field
          label="New password"
          hint="At least 8 characters, with a letter and a number"
          error={errors.newPassword}
        >
          {(props) => (
            <Input {...props} name="newPassword" type="password" autoComplete="new-password" />
          )}
        </Field>
        <Button type="submit" busy={change.isPending}>
          Change password
        </Button>
      </form>
    </Panel>
  );
}

function OrganizationForm() {
  const user = useUser();
  const toast = useToast();
  const rename = useRenameOrganization();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    rename.mutate(formValues(event.currentTarget, ['name']).name, {
      onSuccess: () => toast({ tone: 'success', title: 'Organization renamed' }),
    });
  };
  return (
    <Panel title="Organization">
      <form onSubmit={submit} className="space-y-4 p-5 pt-3" noValidate>
        <FormError error={rename.error} />
        <Field label="Name" error={fieldErrors(rename.error).name}>
          {(props) => <Input {...props} name="name" defaultValue={user.organization.name} />}
        </Field>
        <Button type="submit" busy={rename.isPending}>
          Rename organization
        </Button>
      </form>
    </Panel>
  );
}

export function SettingsPage() {
  usePageTitle('Settings');
  const user = useUser();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />
      <div className="space-y-5">
        <ProfileForm />
        <PasswordForm />
        {isAdmin(user) && <OrganizationForm />}
      </div>
    </div>
  );
}
