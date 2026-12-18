import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createPipelineSchema } from '../schemas/crm.schemas';
import {
  createPipeline,
  getPipelineBoard,
  listPipelines,
} from '../services/pipelines.service';

const router = Router();
const boardQuerySchema = z.object({
  pipelineId: z.string().uuid().optional(),
});

router.use(authenticate);

router.get('/', async (req: Request, res: Response, next) => {
  try {
    const pipelines = await listPipelines(req.user!.organizationId);
    res.json({ success: true, data: { pipelines } });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/board',
  validate({ query: boardQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof boardQuerySchema>;
      const board = await getPipelineBoard(req.user!.organizationId, q.pipelineId);
      res.json({ success: true, data: board });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin', 'sales_manager'),
  validate({ body: createPipelineSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const pipeline = await createPipeline(req.user!.organizationId, req.body);
      res.status(201).json({ success: true, data: { pipeline } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
