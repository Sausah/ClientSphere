import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  createCompanySchema,
  listCompaniesQuerySchema,
  updateCompanySchema,
  uuidParamSchema,
} from '../schemas/crm.schemas';
import {
  createCompany,
  deleteCompany,
  getCompanyById,
  listCompanies,
  updateCompany,
} from '../services/companies.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  validate({ query: listCompaniesQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listCompaniesQuerySchema>;
      const data = await listCompanies({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        search: q.search,
        industry: q.industry,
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
      const company = await getCompanyById(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, data: { company } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ body: createCompanySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const company = await createCompany(
        req.user!.organizationId,
        req.user!.userId,
        req.body
      );
      res.status(201).json({ success: true, data: { company } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ params: uuidParamSchema, body: updateCompanySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const company = await updateCompany(
        req.user!.organizationId,
        String(req.params.id),
        req.body
      );
      res.json({ success: true, data: { company } });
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
      await deleteCompany(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, message: 'Company deleted' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
