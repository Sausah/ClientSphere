import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { duplicatesQuerySchema, mergeDuplicatesSchema } from '../schemas/phase3.schemas';
import { findDuplicates, mergeDuplicates } from '../services/duplicates.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ query: duplicatesQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof duplicatesQuerySchema>;
      const duplicates = await findDuplicates(req.user!.organizationId, q.entityType);
      res.json({ success: true, data: { duplicates } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/merge',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ body: mergeDuplicatesSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const result = await mergeDuplicates({
        organizationId: req.user!.organizationId,
        ...req.body,
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
