import { Request, Response, Router } from 'express';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { csvImportSchema } from '../schemas/phase3.schemas';
import { importCsvRecords, listCsvImports } from '../services/imports.service';

const router = Router();
router.use(authenticate);

router.get(
  '/csv',
  requireRoles('admin', 'sales_manager', 'marketing'),
  async (req: Request, res: Response, next) => {
    try {
      const imports = await listCsvImports(req.user!.organizationId);
      res.json({ success: true, data: { imports } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/csv',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ body: csvImportSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const report = await importCsvRecords({
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        ...req.body,
      });
      res.status(201).json({ success: true, data: { report } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
