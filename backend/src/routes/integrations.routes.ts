import { Request, Response, Router } from 'express';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { uuidParamSchema } from '../schemas/crm.schemas';
import { createIntegrationSchema, testIntegrationSchema } from '../schemas/phase4.schemas';
import { recordAuditLog } from '../services/audit.service';
import {
  createIntegration,
  deliverIntegrationEvent,
  listIntegrationDeliveries,
  listIntegrations,
} from '../services/integrations.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requireRoles('admin', 'sales_manager'),
  async (req: Request, res: Response, next) => {
    try {
      const integrations = await listIntegrations(req.user!.organizationId);
      res.json({ success: true, data: { integrations } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin', 'sales_manager'),
  validate({ body: createIntegrationSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const integration = await createIntegration(
        req.user!.organizationId,
        req.user!.userId,
        req.body
      );
      await recordAuditLog({
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        action: 'integration.created',
        entityType: 'integration',
        entityId: integration.id,
        afterState: { provider: integration.provider, name: integration.name },
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, data: { integration } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/test',
  requireRoles('admin', 'sales_manager'),
  validate({ params: uuidParamSchema, body: testIntegrationSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const delivery = await deliverIntegrationEvent({
        organizationId: req.user!.organizationId,
        integrationId: String(req.params.id),
        eventType: req.body.eventType,
        payload: req.body.payload,
      });
      res.json({ success: true, data: { delivery } });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id/deliveries',
  requireRoles('admin', 'sales_manager'),
  validate({ params: uuidParamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const deliveries = await listIntegrationDeliveries(
        req.user!.organizationId,
        String(req.params.id)
      );
      res.json({ success: true, data: { deliveries } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
