import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { uuidParamSchema } from '../schemas/crm.schemas';
import { createAutomationSchema } from '../schemas/phase4.schemas';
import { recordAuditLog } from '../services/audit.service';
import {
  createAutomationRule,
  listAutomationRules,
  listAutomationRuns,
  toggleAutomationRule,
  triggerRuleById,
} from '../services/automations.service';

const router = Router();
const triggerBodySchema = z.object({
  payload: z.record(z.unknown()).default({}),
});

router.use(authenticate);

router.get(
  '/',
  requireRoles('admin', 'sales_manager', 'marketing'),
  async (req: Request, res: Response, next) => {
    try {
      const rules = await listAutomationRules(req.user!.organizationId);
      res.json({ success: true, data: { rules } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ body: createAutomationSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const rule = await createAutomationRule(
        req.user!.organizationId,
        req.user!.userId,
        req.body
      );
      await recordAuditLog({
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        action: 'automation.created',
        entityType: 'automation_rule',
        entityId: rule.id,
        afterState: rule,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, data: { rule } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/toggle',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ params: uuidParamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const rule = await toggleAutomationRule(
        req.user!.organizationId,
        String(req.params.id)
      );
      await recordAuditLog({
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        action: 'automation.toggled',
        entityType: 'automation_rule',
        entityId: rule.id,
        afterState: { is_active: rule.is_active },
        ipAddress: req.ip,
      });
      res.json({ success: true, data: { rule } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/trigger',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ params: uuidParamSchema, body: triggerBodySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const result = await triggerRuleById({
        organizationId: req.user!.organizationId,
        ruleId: String(req.params.id),
        actorId: req.user!.userId,
        payload: req.body.payload,
      });
      res.json({ success: true, data: { result } });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id/runs',
  requireRoles('admin', 'sales_manager', 'marketing'),
  validate({ params: uuidParamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const runs = await listAutomationRuns(
        req.user!.organizationId,
        String(req.params.id)
      );
      res.json({ success: true, data: { runs } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
