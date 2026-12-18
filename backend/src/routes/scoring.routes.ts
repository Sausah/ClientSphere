import { Request, Response, Router } from 'express';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createScoringRuleSchema } from '../schemas/phase3.schemas';
import { createScoringRule, listScoringRules } from '../services/scoring.service';

const router = Router();
router.use(authenticate);

router.get('/', async (req: Request, res: Response, next) => {
  try {
    const rules = await listScoringRules(req.user!.organizationId);
    res.json({ success: true, data: { rules } });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ body: createScoringRuleSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const rule = await createScoringRule(req.user!.organizationId, req.body);
      res.status(201).json({ success: true, data: { rule } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
