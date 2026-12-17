import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useToast } from '../components/toast';
import { keys } from '../lib/queries';
import type { Profile, ServerEvents } from '../lib/types';
import { useUser } from './session';

const ConnectionContext = createContext(false);
export const useIsLive = () => useContext(ConnectionContext);

/**
 * Keeps the query cache in step with the server. Events say what changed, not
 * what it changed to; the affected queries are refetched through the API,
 * which remains the only source of data and permission checks.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { id: userId } = useUser();
  const [live, setLive] = useState(false);

  useEffect(() => {
    const refresh = (...queryKeys: (readonly unknown[])[]) => {
      for (const queryKey of queryKeys) void queryClient.invalidateQueries({ queryKey });
    };
    const socket: Socket<ServerEvents> = io({ withCredentials: true });
    let retry: ReturnType<typeof setTimeout> | undefined;
    let connectedBefore = false;

    // socket.io reconnects by itself after network trouble, but not when the
    // server ended the connection (logout elsewhere, password change, removal).
    // Ask the API whether the session still holds, then connect again if so.
    const recheckSession = () => {
      clearTimeout(retry);
      retry = setTimeout(() => {
        void queryClient.refetchQueries({ queryKey: keys.me }).then(() => {
          if (queryClient.getQueryData<Profile | null>(keys.me)) socket.connect();
        });
      }, 1_000);
    };

    socket.on('connect', () => {
      setLive(true);
      // Events sent while offline are gone, so catch up on everything.
      if (connectedBefore) void queryClient.invalidateQueries();
      connectedBefore = true;
    });
    socket.on('disconnect', (reason) => {
      setLive(false);
      if (reason === 'io server disconnect') recheckSession();
    });
    socket.on('connect_error', () => {
      if (!socket.active) recheckSession();
    });

    socket.on('ticket_created', () => refresh(keys.tickets, keys.dashboard));
    socket.on('ticket_updated', ({ ticketId }) =>
      refresh(keys.ticket(ticketId), keys.tickets, keys.dashboard),
    );
    socket.on('comment_added', ({ ticketId }) =>
      refresh(keys.comments(ticketId), keys.ticket(ticketId), keys.tickets, keys.dashboard),
    );
    socket.on('sla_overdue', ({ ticketId }) =>
      refresh(keys.ticket(ticketId), keys.tickets, keys.dashboard),
    );
    socket.on('member_updated', (event) => {
      // Removing or demoting someone also unassigns their tickets.
      refresh(keys.members, keys.tickets, ['ticket'], keys.dashboard);
      if (event.userId === userId) refresh(keys.me);
    });
    socket.on('organization_updated', () => refresh(keys.me));
    socket.on('notification_created', (notification) => {
      refresh(keys.notifications);
      toast({
        tone: notification.type === 'SLA_OVERDUE' ? 'danger' : 'info',
        title: notification.title,
        body: notification.body,
        to: notification.ticketId ? `/tickets/${notification.ticketId}` : undefined,
      });
    });

    return () => {
      clearTimeout(retry);
      socket.disconnect();
    };
  }, [queryClient, toast, userId]);

  return <ConnectionContext value={live}>{children}</ConnectionContext>;
}
