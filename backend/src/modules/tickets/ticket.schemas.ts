import { TicketPriority, TicketStatus } from '@prisma/client';
import { z } from 'zod';
import { paginationQuery } from '../../lib/pagination';

const title = z.string().trim().min(3, 'Use at least 3 characters').max(200);
const description = z.string().trim().min(1, 'Description is required').max(10_000);
const status = z.enum(TicketStatus);
const priority = z.enum(TicketPriority);
const assigneeId = z.uuid('Invalid assignee').nullable();

// Unknown keys (organizationId, creatorId, isOverdue...) are stripped by zod
// and never reach the service.
export const createTicketBody = z.object({
  title,
  description,
  priority: priority.default('MEDIUM'),
  assigneeId: assigneeId.default(null),
});

export const updateTicketBody = z
  .object({ title, description, status, priority, assigneeId })
  .partial()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });

export const listTicketsQuery = paginationQuery.extend({
  status: status.optional(),
  priority: priority.optional(),
  assigneeId: z.union([z.uuid(), z.enum(['me', 'unassigned'])]).optional(),
  overdue: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  search: z.string().trim().max(200).optional(),
  sortBy: z.enum(['createdAt', 'updatedAt', 'priority', 'status', 'number']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateTicketInput = z.infer<typeof createTicketBody>;
export type UpdateTicketInput = z.infer<typeof updateTicketBody>;
export type ListTicketsInput = z.infer<typeof listTicketsQuery>;
