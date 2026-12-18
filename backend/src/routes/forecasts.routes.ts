import { Request, Response, Router } from 'express';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { upsertForecastSchema } from '../schemas/phase3.schemas';
import { getForecastSummary, upsertForecastQuota } from '../services/forecasts.service';

const router = Router();
router.use(authenticate);

router.get('/', async (req: Request, res: Response, next) => {
  try {
    const period = typeof req.query.period === 'string' && req.query.period
      ? req.query.period
      : '2026-Q4';
    const forecast = await getForecastSummary(req.user!.organizationId, period);
    res.json({ success: true, data: forecast });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/quotas',
  requireRoles('admin', 'sales_manager'),
  validate({ body: upsertForecastSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const quota = await upsertForecastQuota(req.user!.organizationId, req.body);
      res.status(201).json({ success: true, data: { quota } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
