import { Router } from 'express';
import { z } from 'zod';
import { organizationNameField } from '../../lib/fields';
import { prisma } from '../../lib/prisma';
import { ok } from '../../lib/respond';
import { authorize } from '../../middleware/authenticate';
import { emitToOrganization } from '../../realtime/publisher';

const updateBody = z.object({ name: organizationNameField });

export const organizationRoutes = Router();

organizationRoutes.patch('/', authorize('organization:update'), async (req, res) => {
  const organization = await prisma.organization.update({
    where: { id: req.auth.organizationId },
    data: updateBody.parse(req.body),
    select: { id: true, name: true, createdAt: true },
  });
  emitToOrganization(organization.id, 'organization_updated', { name: organization.name });
  ok(res, organization);
});
