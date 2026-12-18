import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createActivitySchema, listActivitiesQuerySchema } from '../schemas/phase3.schemas';
import { createActivity, listActivities } from '../services/activities.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  validate({ query: listActivitiesQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listActivitiesQuerySchema>;
      const data = await listActivities({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        entityType: q.entityType,
        entityId: q.entityId,
        activityType: q.activityType,
        search: q.search,
      });
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  validate({ body: createActivitySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const activity = await createActivity(
        req.user!.organizationId,
        req.user!.userId,
        req.body
      );
      res.status(201).json({ success: true, data: { activity } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
