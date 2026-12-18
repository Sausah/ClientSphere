import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { uuidParamSchema } from '../schemas/crm.schemas';
import {
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
} from '../schemas/phase3.schemas';
import {
  completeTask,
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} from '../services/tasks.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  validate({ query: listTasksQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listTasksQuerySchema>;
      const data = await listTasks({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        status: q.status,
        priority: q.priority,
        assignedTo: q.assignedTo,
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
  validate({ body: createTaskSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const task = await createTask(req.user!.organizationId, req.user!.userId, req.body);
      res.status(201).json({ success: true, data: { task } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  validate({ params: uuidParamSchema, body: updateTaskSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const task = await updateTask(
        req.user!.organizationId,
        String(req.params.id),
        req.body
      );
      res.json({ success: true, data: { task } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/complete',
  validate({ params: uuidParamSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const task = await completeTask(
        req.user!.organizationId,
        req.user!.userId,
        String(req.params.id)
      );
      res.json({ success: true, data: { task } });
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
      await deleteTask(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, message: 'Task deleted' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
