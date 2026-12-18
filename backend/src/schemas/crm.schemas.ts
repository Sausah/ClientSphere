import { z } from 'zod';
import { basePaginationQuerySchema } from '../utils/pagination';

export const uuidParamSchema = z.object({ id: z.string().uuid() });

// --- Companies ---
export const createCompanySchema = z.object({
  name: z.string().trim().min(1).max(200),
  domain: z.string().trim().max(255).optional().nullable(),
  industry: z.string().trim().max(120).optional().nullable(),
  employeeCount: z.coerce.number().int().min(1).optional().nullable(),
  annualRevenue: z.coerce.number().min(0).optional().nullable(),
  website: z.string().trim().max(255).optional().nullable(),
  phone: z.string().trim().max(64).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  ownerId: z.string().uuid().optional().nullable(),
});

export const updateCompanySchema = createCompanySchema.partial();

export const listCompaniesQuerySchema = basePaginationQuerySchema.extend({
  industry: z.string().trim().optional(),
});

// --- Contacts ---
export const contactStatusEnum = z.enum(['active', 'inactive', 'do_not_contact']);

export const createContactSchema = z.object({
  firstName: z.string().trim().min(1).max(120),
  lastName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255).optional().nullable(),
  phone: z.string().trim().max(64).optional().nullable(),
  jobTitle: z.string().trim().max(150).optional().nullable(),
  department: z.string().trim().max(120).optional().nullable(),
  status: contactStatusEnum.default('active'),
  ownerId: z.string().uuid().optional().nullable(),
});

export const updateContactSchema = createContactSchema.partial();

export const listContactsQuerySchema = basePaginationQuerySchema.extend({
  status: contactStatusEnum.optional(),
  companyId: z.string().uuid().optional(),
});

export const linkContactCompanySchema = z.object({
  companyId: z.string().uuid(),
  roleTitle: z.string().trim().min(1).max(120).default('Stakeholder'),
  isPrimary: z.boolean().default(false),
});

// --- Leads ---
export const leadSourceEnum = z.enum([
  'website',
  'referral',
  'outbound',
  'event',
  'partner',
  'csv_import',
  'other',
]);
export const leadStatusEnum = z.enum([
  'new',
  'contacted',
  'qualified',
  'unqualified',
  'converted',
]);

export const createLeadSchema = z.object({
  firstName: z.string().trim().min(1).max(120),
  lastName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255).optional().nullable(),
  phone: z.string().trim().max(64).optional().nullable(),
  companyName: z.string().trim().max(200).optional().nullable(),
  jobTitle: z.string().trim().max(150).optional().nullable(),
  source: leadSourceEnum.default('website'),
  status: leadStatusEnum.default('new'),
  score: z.coerce.number().int().min(0).max(100).optional(),
  estimatedValue: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(4000).optional().nullable(),
  ownerId: z.string().uuid().optional().nullable(),
});

export const updateLeadSchema = createLeadSchema.partial();

export const listLeadsQuerySchema = basePaginationQuerySchema.extend({
  status: leadStatusEnum.optional(),
  source: leadSourceEnum.optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
});

export const convertLeadSchema = z.object({
  createOpportunity: z.boolean().default(true),
  opportunityName: z.string().trim().min(1).max(220).optional(),
  opportunityAmount: z.coerce.number().min(0).optional(),
  expectedCloseDate: z.string().optional().nullable(),
  pipelineId: z.string().uuid().optional(),
});

// --- Pipelines ---
export const createPipelineSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).optional().nullable(),
  isDefault: z.boolean().default(false),
  stages: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        position: z.coerce.number().int().min(1),
        probability: z.coerce.number().int().min(0).max(100),
        isClosedWon: z.boolean().default(false),
        isClosedLost: z.boolean().default(false),
        color: z.string().trim().max(32).default('#4f46e5'),
      })
    )
    .min(2),
});

// --- Opportunities ---
export const opportunityStatusEnum = z.enum(['open', 'won', 'lost']);

export const createOpportunitySchema = z.object({
  name: z.string().trim().min(1).max(220),
  companyId: z.string().uuid().optional().nullable(),
  primaryContactId: z.string().uuid().optional().nullable(),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional().nullable(),
  amount: z.coerce.number().min(0).default(0),
  currency: z.string().trim().length(3).default('USD'),
  probability: z.coerce.number().int().min(0).max(100).optional(),
  expectedCloseDate: z.string().optional().nullable(),
  description: z.string().trim().max(4000).optional().nullable(),
});

export const updateOpportunitySchema = createOpportunitySchema.partial().extend({
  status: opportunityStatusEnum.optional(),
  lossReason: z.string().trim().max(500).optional().nullable(),
});

export const moveOpportunityStageSchema = z.object({
  stageId: z.string().uuid(),
  lossReason: z.string().trim().max(500).optional().nullable(),
});

export const listOpportunitiesQuerySchema = basePaginationQuerySchema.extend({
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  status: opportunityStatusEnum.optional(),
});

export const addOpportunityTeamSchema = z.object({
  userId: z.string().uuid(),
  teamRole: z
    .enum([
      'owner',
      'executive_sponsor',
      'solutions_engineer',
      'account_executive',
      'support_lead',
    ])
    .default('account_executive'),
  splitPercentage: z.coerce.number().int().min(0).max(100).default(0),
});
