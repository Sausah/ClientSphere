import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  createContactSchema,
  linkContactCompanySchema,
  listContactsQuerySchema,
  updateContactSchema,
  uuidParamSchema,
} from '../schemas/crm.schemas';
import {
  createContact,
  deleteContact,
  getContactById,
  linkContactToCompany,
  listContacts,
  unlinkContactFromCompany,
  updateContact,
} from '../services/contacts.service';

const router = Router();
const unlinkParamsSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
});

router.use(authenticate);

router.get(
  '/',
  validate({ query: listContactsQuerySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof listContactsQuerySchema>;
      const data = await listContacts({
        organizationId: req.user!.organizationId,
        page: q.page,
        limit: q.limit,
        search: q.search,
        status: q.status,
        companyId: q.companyId,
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
      const contact = await getContactById(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, data: { contact } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ body: createContactSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const contact = await createContact(
        req.user!.organizationId,
        req.user!.userId,
        req.body
      );
      res.status(201).json({ success: true, data: { contact } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ params: uuidParamSchema, body: updateContactSchema }),
  async (req: Request, res: Response, next) => {
    try {
      const contact = await updateContact(
        req.user!.organizationId,
        String(req.params.id),
        req.body
      );
      res.json({ success: true, data: { contact } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/companies',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ params: uuidParamSchema, body: linkContactCompanySchema }),
  async (req: Request, res: Response, next) => {
    try {
      const link = await linkContactToCompany({
        organizationId: req.user!.organizationId,
        contactId: String(req.params.id),
        companyId: req.body.companyId,
        roleTitle: req.body.roleTitle,
        isPrimary: req.body.isPrimary,
      });
      res.status(201).json({ success: true, data: { link } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id/companies/:companyId',
  requireRoles('admin', 'sales_manager', 'sales_rep', 'marketing'),
  validate({ params: unlinkParamsSchema }),
  async (req: Request, res: Response, next) => {
    try {
      await unlinkContactFromCompany(
        req.user!.organizationId,
        String(req.params.id),
        String(req.params.companyId)
      );
      res.json({ success: true, message: 'Company affiliation removed' });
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
      await deleteContact(req.user!.organizationId, String(req.params.id));
      res.json({ success: true, message: 'Contact deleted' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
