import { Request, Response, Router } from 'express';
import { authenticate } from '../middleware/auth';
import { getAnalyticsFunnel, getAnalyticsOverview } from '../services/analytics.service';

const router = Router();
router.use(authenticate);

router.get('/overview', async (req: Request, res: Response, next) => {
  try {
    const data = await getAnalyticsOverview(req.user!.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/funnel', async (req: Request, res: Response, next) => {
  try {
    const data = await getAnalyticsFunnel(req.user!.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
