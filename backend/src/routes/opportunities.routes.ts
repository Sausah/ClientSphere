import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  addOpportunityTeamSchema,
  createOpportunitySchema,
  listOpportunitiesQuerySchema,
  moveOpportunityStageSchema,
  updateOpportunitySchema,
  uuidParamSchema,
} from '../schemas/crm.schemas';
import { enqueueAutomationEvent } from '../queues/crm.queue';
import { recordAuditLog } from '../services/audit.service';
import {
  addOpportunityTeamMember,
  createOpportunity,
  deleteOpportunity,
  getOpportunityById,
  listOpportunities,
  moveOpportunityStage,
  removeOpportunityTeamMember,
  updateOpportunity,
} from '../services/opportunities.service';

const router = Router();
const teamMemberParamsSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
});

router.use(authenticate);

router.get(
  '/',
  validate({ query: listOpportunitiesQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listOpportunitiesQuerySchema>;
      const data = await listOpportunities({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        search: q.search,
        pipelineId: q.pipelineId,
        stageId: q.stageId,
        status: q.status,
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
      const opportunity = await getOpportunityById(
        req.user!.organizationId,
        String(req.params.id)
      );
      res.json({ success: true, data: { opportunity } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin', 'sales_manager', 'sales_rep'),
  validate({ body: createOpportunitySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const opportunity = await createOpportunity(
        req.user!.organizationId,
        req.user!.userId,
        req.body
      );
      res.status(201).json({ success: true, data: { opportunity } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRoles('admin', 'sales_manager', 'sales_rep'),
  validate({ params: uuidParamSchema, body: updateOpportunitySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const opportunity = await updateOpportunity(
        req.user!.organizationId,
        String(req.params.id),
        req.body
      );
      res.json({ success: true, data: { opportunity } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/stage',
  requireRoles('admin', 'sales_manager', 'sales_rep'),
  validate({ params: uuidParamSchema, body: moveOpportunityStageSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const result = await moveOpportunityStage({
        organizationId: req.user!.organizationId,
        opportunityId: String(req.params.id),
        stageId: req.body.stageId,
        lossReason: req.body.lossReason,
      });
      await recordAuditLog({
        organizationId: req.user!.organizationId,
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        action: 'opportunity.stage_changed',
        entityType: 'opportunity',
        entityId: String(req.params.id),
        beforeState: { stageId: result.previousStageId },
        afterState: { stageId: result.newStage.id, status: result.opportunity.status },
        ipAddress: req.ip,
      });
      await enqueueAutomationEvent({
        organizationId: req.user!.organizationId,
        triggerEvent:
          result.opportunity.status === 'won'
            ? 'opportunity.won'
            : 'opportunity.stage_changed',
        actorId: req.user!.userId,
        payload: {
          entityType: 'opportunity',
          entityId: result.opportunity.id,
          stageName: result.newStage.name,
        },
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/team',
  requireRoles('admin', 'sales_manager', 'sales_rep'),
  validate({ params: uuidParamSchema, body: addOpportunityTeamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const member = await addOpportunityTeamMember({
        organizationId: req.user!.organizationId,
        opportunityId: String(req.params.id),
        userId: req.body.userId,
        teamRole: req.body.teamRole,
        splitPercentage: req.body.splitPercentage,
      });
      res.status(201).json({ success: true, data: { member } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id/team/:userId',
  requireRoles('admin', 'sales_manager', 'sales_rep'),
  validate({ params: teamMemberParamsSchema }),
  async (req: Request, res: Response, next) => {
    try {
      await removeOpportunityTeamMember(
        req.user!.organizationId,
        String(req.params.id),
        String(req.params.userId)
      );
      res.json({ success: true, message: 'Team member removed' });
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
      await deleteOpportunity(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, message: 'Opportunity deleted' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
