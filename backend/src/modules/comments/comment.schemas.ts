import { z } from 'zod';
import { paginationQuery } from '../../lib/pagination';

export const createCommentBody = z.object({
  body: z.string().trim().min(1, 'Write a comment first').max(5_000),
});

export const listCommentsQuery = paginationQuery.extend({
  limit: z.coerce.number().int().min(1).max(100).default(100),
});
