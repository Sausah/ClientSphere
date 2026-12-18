import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
} from '../schemas/auth.schemas';
import {
  createOrganizationUser,
  listOrganizationUsers,
  updateOrganizationUser,
} from '../services/auth.service';

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate);

router.get(
  '/',
  requireRoles('admin', 'sales_manager'),
  validate({ query: listUsersQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listUsersQuerySchema>;
      const result = await listOrganizationUsers({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        role: q.role,
        search: q.search,
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin'),
  validate({ body: createUserSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const user = await createOrganizationUser({
        organizationId: req.user!.organizationId,
        ...req.body,
      });
      res.status(201).json({ success: true, data: { user } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRoles('admin'),
  validate({ params: idParamSchema, body: updateUserSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const user = await updateOrganizationUser({
        organizationId: req.user!.organizationId,
        targetUserId: String(req.params.id),
        ...req.body,
      });
      res.json({ success: true, data: { user } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
