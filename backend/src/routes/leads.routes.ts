import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  convertLeadSchema,
  createLeadSchema,
  listLeadsQuerySchema,
  updateLeadSchema,
  uuidParamSchema,
} from '../schemas/crm.schemas';
import { enqueueAutomationEvent } from '../queues/crm.queue';
import { recordAuditLog } from '../services/audit.service';
import {
  convertLead,
  createLead,
  deleteLead,
  getLeadById,
  listLeads,
  updateLead,
} from '../services/leads.service';
import { recalculateLeadScore } from '../services/scoring.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  validate({ query: listLeadsQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listLeadsQuerySchema>;
      const data = await listLeads({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        search: q.search,
        status: q.status,
        source: q.source,
        minScore: q.minScore,
      });
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  validate({ params: uuidParamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const lead = await getLeadById(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, data: { lead } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ body: createLeadSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const lead = await createLead(
        req.user!.organizationId,
        req.user!.userId,
        req.body
      );
      await recordAuditLog({
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        action: 'lead.created',
        entityType: 'lead',
        entityId: lead.id,
        afterState: { email: lead.email, score: lead.score, status: lead.status },
        ipAddress: req.ip,
      });
      await enqueueAutomationEvent({
        organizationId: req.user!.organizationId,
        triggerEvent: 'lead.created',
        actorId: req.user!.userId,
        payload: { entityType: 'lead', entityId: lead.id, leadId: lead.id, score: lead.score },
      });
      if (lead.score >= 80) {
        await enqueueAutomationEvent({
          organizationId: req.user!.organizationId,
          triggerEvent: 'lead.high_score',
          actorId: req.user!.userId,
          payload: { entityType: 'lead', entityId: lead.id, leadId: lead.id, score: lead.score },
        });
      }
      res.status(201).json({ success: true, data: { lead } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ params: uuidParamSchema, body: updateLeadSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const lead = await updateLead(
        req.user!.organizationId,
        String(req.params.id),
        req.body
      );
      res.json({ success: true, data: { lead } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/convert',
  requireRoles('admin', 'sales_manager', 'sales_rep'),
  validate({ params: uuidParamSchema, body: convertLeadSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const result = await convertLead({
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        leadId: String(req.params.id),
        ...req.body,
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/recalculate-score',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ params: uuidParamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const lead = await recalculateLeadScore(
        req.user!.organizationId,
        String(req.params.id)
      );
      res.json({ success: true, data: { lead } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requireRoles('admin', 'sales_manager'),
  validate({ params: uuidParamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      await deleteLead(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, message: 'Lead deleted' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
