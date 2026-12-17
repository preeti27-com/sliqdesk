import { Router } from 'express';
import { idParams } from '../../lib/fields';
import { created, ok } from '../../lib/respond';
import { authorize } from '../../middleware/authenticate';
import { createCommentBody, listCommentsQuery } from '../comments/comment.schemas';
import * as comments from '../comments/comment.service';
import { createTicketBody, listTicketsQuery, updateTicketBody } from './ticket.schemas';
import * as tickets from './ticket.service';

export const ticketRoutes = Router();

ticketRoutes.get('/', async (req, res) => {
  const result = await tickets.listTickets(req.auth, listTicketsQuery.parse(req.query));
  ok(res, result.tickets, result.meta);
});

ticketRoutes.post('/', authorize('ticket:create'), async (req, res) => {
  created(res, await tickets.createTicket(req.auth, createTicketBody.parse(req.body)));
});

ticketRoutes.get('/:id', async (req, res) => {
  ok(res, await tickets.getTicket(req.auth, idParams.parse(req.params).id));
});

ticketRoutes.patch('/:id', authorize('ticket:update'), async (req, res) => {
  const { id } = idParams.parse(req.params);
  ok(res, await tickets.updateTicket(req.auth, id, updateTicketBody.parse(req.body)));
});

ticketRoutes.get('/:id/comments', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const result = await comments.listComments(req.auth, id, listCommentsQuery.parse(req.query));
  ok(res, result.comments, result.meta);
});

ticketRoutes.post('/:id/comments', authorize('comment:create'), async (req, res) => {
  const { id } = idParams.parse(req.params);
  created(res, await comments.addComment(req.auth, id, createCommentBody.parse(req.body)));
});
