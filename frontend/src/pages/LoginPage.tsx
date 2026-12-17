import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { AuthShell } from '../components/AuthShell';
import { FormError } from '../components/feedback';
import { Button, Field, Input } from '../components/ui';
import { api, fieldErrors } from '../lib/api';
import { formValues } from '../lib/forms';
import { keys } from '../lib/queries';
import type { Profile } from '../lib/types';

export function LoginPage() {
  const queryClient = useQueryClient();
  const login = useMutation({
    mutationFn: (input: Record<'email' | 'password', string>) =>
      api.post<{ user: Profile }>('/auth/login', input),
    // GuestOnly sees the user and forwards to where they were going.
    onSuccess: ({ user }) => queryClient.setQueryData(keys.me, user),
  });
  const errors = fieldErrors(login.error);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    login.mutate(formValues(event.currentTarget, ['email', 'password']));
  };

  return (
    <AuthShell
      title="Log in"
      subtitle="Welcome back. Pick up where your team left off."
      footer={
        <>
          New to SliqDesk?{' '}
          <Link to="/signup" className="text-brand-600 font-medium hover:underline">
            Create an organization
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError error={login.error} />
        <Field label="Email" error={errors.email}>
          {(props) => <Input {...props} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(props) => (
            <Input
              {...props}
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          )}
        </Field>
        <Button type="submit" busy={login.isPending} className="w-full">
          Log in
        </Button>
      </form>
    </AuthShell>
  );
}
