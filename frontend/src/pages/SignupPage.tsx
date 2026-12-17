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

const FIELDS = ['organizationName', 'name', 'email', 'password'] as const;

export function SignupPage() {
  const queryClient = useQueryClient();
  const signup = useMutation({
    mutationFn: (input: Record<(typeof FIELDS)[number], string>) =>
      api.post<{ user: Profile }>('/auth/signup', input),
    onSuccess: ({ user }) => queryClient.setQueryData(keys.me, user),
  });
  const errors = fieldErrors(signup.error);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    signup.mutate(formValues(event.currentTarget, FIELDS));
  };

  return (
    <AuthShell
      title="Create your organization"
      subtitle="You will be its first Admin. Add your team once you are in."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="text-brand-600 font-medium hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError error={signup.error} />
        <Field label="Organization name" error={errors.organizationName}>
          {(props) => (
            <Input {...props} name="organizationName" autoComplete="organization" required />
          )}
        </Field>
        <Field label="Your name" error={errors.name}>
          {(props) => <Input {...props} name="name" autoComplete="name" required />}
        </Field>
        <Field label="Work email" error={errors.email}>
          {(props) => <Input {...props} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field
          label="Password"
          hint="At least 8 characters, with a letter and a number"
          error={errors.password}
        >
          {(props) => (
            <Input
              {...props}
              name="password"
              type="password"
              autoComplete="new-password"
              required
            />
          )}
        </Field>
        <Button type="submit" busy={signup.isPending} className="w-full">
          Create organization
        </Button>
      </form>
    </AuthShell>
  );
}
