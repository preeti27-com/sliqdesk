import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { PageError, PageLoading } from '../components/feedback';
import { setSessionEndedHandler } from '../lib/api';
import { keys, useMe } from '../lib/queries';
import type { Profile } from '../lib/types';

const UserContext = createContext<Profile | null>(null);

/** The signed-in user. Only usable below <RequireSession>. */
export function useUser(): Profile {
  const user = useContext(UserContext);
  if (!user) throw new Error('useUser must be used inside RequireSession');
  return user;
}

export function SessionWatcher({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  useEffect(() => {
    // RequireSession reacts to this and sends the user to the login page.
    setSessionEndedHandler(() => queryClient.setQueryData(keys.me, null));
  }, [queryClient]);
  return children;
}

export function RequireSession() {
  const { data: user, isPending, error, refetch } = useMe();
  const location = useLocation();

  if (isPending) return <PageLoading />;
  if (error) return <PageError error={error} onRetry={() => void refetch()} />;
  if (!user) {
    const from = location.pathname + location.search;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return (
    <UserContext value={user}>
      <Outlet />
    </UserContext>
  );
}

/** Keeps signed-in users out of the login and signup pages. */
export function GuestOnly() {
  const { data: user, isPending } = useMe();
  const { state } = useLocation() as { state: { from?: string } | null };
  if (isPending) return <PageLoading />;
  return user ? <Navigate to={state?.from ?? '/dashboard'} replace /> : <Outlet />;
}
