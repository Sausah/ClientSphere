import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { listAuditLogsQuerySchema } from '../schemas/phase4.schemas';
import { listAuditLogs } from '../services/audit.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requireRoles('admin', 'sales_manager'),
  validate({ query: listAuditLogsQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listAuditLogsQuerySchema>;
      const data = await listAuditLogs({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        entityType: q.entityType,
        action: q.action,
        search: q.search,
      });
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
