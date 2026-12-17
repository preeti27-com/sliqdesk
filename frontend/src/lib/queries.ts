import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ApiError, api } from './api';
import type {
  Comment,
  DashboardStats,
  Member,
  Notification,
  PageMeta,
  Profile,
  Role,
  Ticket,
  TicketPriority,
  TicketStatus,
  TicketSummary,
} from './types';

/** Cache keys. Realtime events invalidate by these prefixes. */
export const keys = {
  me: ['me'] as const,
  dashboard: ['dashboard'] as const,
  tickets: ['tickets'] as const,
  ticket: (id: string) => ['ticket', id] as const,
  comments: (id: string) => ['comments', id] as const,
  members: ['members'] as const,
  notifications: ['notifications'] as const,
};

export const useMe = () =>
  useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return (await api.get<{ user: Profile }>('/auth/me')).user;
      } catch (error) {
        // Not being signed in is a normal answer here, not a failure.
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });

export const useDashboard = () =>
  useQuery({
    queryKey: keys.dashboard,
    queryFn: () => api.get<DashboardStats>('/dashboard/stats'),
  });

export type TicketFilters = Partial<
  Record<
    'status' | 'priority' | 'assigneeId' | 'overdue' | 'search' | 'sortBy' | 'sortOrder',
    string
  >
> & { page: number };

export const useTickets = (filters: TicketFilters) =>
  useQuery({
    queryKey: [...keys.tickets, filters],
    queryFn: () => api.list<TicketSummary, PageMeta>('/tickets', { ...filters, limit: 15 }),
    placeholderData: keepPreviousData,
  });

export const useTicket = (id: string) =>
  useQuery({ queryKey: keys.ticket(id), queryFn: () => api.get<Ticket>(`/tickets/${id}`) });

export const useComments = (ticketId: string) =>
  useInfiniteQuery({
    queryKey: keys.comments(ticketId),
    queryFn: ({ pageParam }) =>
      api.list<Comment, PageMeta>(`/tickets/${ticketId}/comments`, { page: pageParam, limit: 50 }),
    initialPageParam: 1,
    getNextPageParam: ({ meta }) => (meta.page < meta.totalPages ? meta.page + 1 : undefined),
  });

export const useMembers = () =>
  useQuery({ queryKey: keys.members, queryFn: () => api.get<Member[]>('/members') });

export const useNotifications = (params: { page: number; limit: number; unread: boolean }) =>
  useQuery({
    queryKey: [...keys.notifications, params],
    queryFn: () =>
      api.list<Notification, PageMeta & { unreadCount: number }>('/notifications', params),
    placeholderData: keepPreviousData,
  });

/** A mutation that refreshes the given cache entries once it succeeds. */
function useRefreshingMutation<Input, Output>(
  mutationFn: (input: Input) => Promise<Output>,
  refresh: readonly (readonly unknown[])[],
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      for (const queryKey of refresh) void queryClient.invalidateQueries({ queryKey });
    },
  });
}

export interface TicketInput {
  title: string;
  description: string;
  priority: TicketPriority;
  assigneeId: string | null;
}

export const useCreateTicket = () =>
  useRefreshingMutation(
    (input: TicketInput) => api.post<Ticket>('/tickets', input),
    [keys.tickets, keys.dashboard],
  );

export const useUpdateTicket = (id: string) =>
  useRefreshingMutation(
    (input: Partial<TicketInput & { status: TicketStatus }>) =>
      api.patch<Ticket>(`/tickets/${id}`, input),
    [keys.ticket(id), keys.tickets, keys.dashboard],
  );

export const useAddComment = (ticketId: string) =>
  useRefreshingMutation(
    (body: string) => api.post<Comment>(`/tickets/${ticketId}/comments`, { body }),
    [keys.comments(ticketId), keys.ticket(ticketId), keys.tickets, keys.dashboard],
  );

export const useAddMember = () =>
  useRefreshingMutation(
    (input: { name: string; email: string; password: string; role: Role }) =>
      api.post<Member>('/members', input),
    [keys.members, keys.dashboard],
  );

export const useChangeRole = () =>
  useRefreshingMutation(
    ({ id, role }: { id: string; role: Role }) => api.patch<Member>(`/members/${id}`, { role }),
    [keys.members, keys.tickets, keys.dashboard],
  );

export const useRemoveMember = () =>
  useRefreshingMutation(
    (id: string) => api.delete<{ id: string }>(`/members/${id}`),
    [keys.members, keys.tickets, keys.dashboard],
  );

export const useMarkRead = () =>
  useRefreshingMutation(
    (id: string) => api.patch<Notification>(`/notifications/${id}/read`),
    [keys.notifications],
  );

export const useMarkAllRead = () =>
  useRefreshingMutation(() => api.patch('/notifications/read-all'), [keys.notifications]);

export const useUpdateProfile = () =>
  useRefreshingMutation(
    (name: string) => api.patch<{ user: Profile }>('/auth/me', { name }),
    [keys.me, keys.members],
  );

export const useChangePassword = () =>
  useRefreshingMutation(
    (input: { currentPassword: string; newPassword: string }) =>
      api.post('/auth/change-password', input),
    [],
  );

export const useRenameOrganization = () =>
  useRefreshingMutation((name: string) => api.patch('/organization', { name }), [keys.me]);
