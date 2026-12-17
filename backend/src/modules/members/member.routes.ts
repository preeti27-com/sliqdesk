import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { emailField, idParams, nameField } from '../../lib/fields';
import { passwordSchema } from '../../lib/password';
import { created, ok } from '../../lib/respond';
import { authorize } from '../../middleware/authenticate';
import * as service from './member.service';

const addMemberBody = z.object({
  name: nameField,
  email: emailField,
  password: passwordSchema,
  role: z.enum(Role),
});
const changeRoleBody = z.object({ role: z.enum(Role) });

export const memberRoutes = Router();

// Readable by every role: the assignee filter and picker need it.
memberRoutes.get('/', async (req, res) => {
  ok(res, await service.listMembers(req.auth));
});

memberRoutes.post('/', authorize('member:manage'), async (req, res) => {
  created(res, await service.addMember(req.auth, addMemberBody.parse(req.body)));
});

memberRoutes.patch('/:id', authorize('member:manage'), async (req, res) => {
  const { id } = idParams.parse(req.params);
  ok(res, await service.changeRole(req.auth, id, changeRoleBody.parse(req.body).role));
});

memberRoutes.delete('/:id', authorize('member:manage'), async (req, res) => {
  const { id } = idParams.parse(req.params);
  await service.removeMember(req.auth, id);
  ok(res, { id });
});
