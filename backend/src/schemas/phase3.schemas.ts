import { z } from 'zod';
import { basePaginationQuerySchema } from '../utils/pagination';

export const entityTypeEnum = z.enum(['lead', 'contact', 'company', 'opportunity']);
export const activityTypeEnum = z.enum([
  'call',
  'email',
  'meeting',
  'note',
  'status_change',
  'system',
]);

export const createActivitySchema = z.object({
  entityType: entityTypeEnum,
  entityId: z.string().uuid(),
  activityType: activityTypeEnum,
  subject: z.string().trim().min(1).max(255),
  body: z.string().trim().max(5000).optional().nullable(),
  outcome: z.string().trim().max(120).optional().nullable(),
  durationMinutes: z.coerce.number().int().min(0).max(1440).optional().nullable(),
  occurredAt: z.string().optional(),
});

export const listActivitiesQuerySchema = basePaginationQuerySchema.extend({
  entityType: entityTypeEnum.optional(),
  entityId: z.string().uuid().optional(),
  activityType: activityTypeEnum.optional(),
});

export const taskPriorityEnum = z.enum(['low', 'medium', 'high', 'urgent']);
export const taskStatusEnum = z.enum(['pending', 'in_progress', 'completed', 'cancelled']);

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(4000).optional().nullable(),
  entityType: entityTypeEnum.optional().nullable(),
  entityId: z.string().uuid().optional().nullable(),
  assignedTo: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  priority: taskPriorityEnum.default('medium'),
  status: taskStatusEnum.default('pending'),
});

export const updateTaskSchema = createTaskSchema.partial();

export const listTasksQuerySchema = basePaginationQuerySchema.extend({
  status: taskStatusEnum.optional(),
  priority: taskPriorityEnum.optional(),
  assignedTo: z.string().uuid().optional(),
});

export const csvImportSchema = z.object({
  entityType: z.enum(['leads', 'contacts']),
  filename: z.string().trim().min(1).max(255).default('import.csv'),
  csvContent: z.string().min(1),
  skipDuplicates: z.boolean().default(true),
});

export const duplicatesQuerySchema = z.object({
  entityType: z.enum(['leads', 'contacts', 'companies']).default('leads'),
});

export const mergeDuplicatesSchema = z.object({
  entityType: z.enum(['leads', 'contacts', 'companies']),
  primaryId: z.string().uuid(),
  duplicateIds: z.array(z.string().uuid()).min(1),
});

export const createScoringRuleSchema = z.object({
  name: z.string().trim().min(1).max(160),
  fieldName: z.enum(['email', 'phone', 'job_title', 'source', 'estimated_value', 'company_name']),
  operator: z.enum(['exists', 'contains', 'equals', 'gte']),
  matchValue: z.string().trim().max(200).optional().nullable(),
  points: z.coerce.number().int().min(-50).max(100),
  isActive: z.boolean().default(true),
});

export const upsertForecastSchema = z.object({
  periodLabel: z.string().trim().min(2).max(32),
  userId: z.string().uuid().optional().nullable(),
  quotaAmount: z.coerce.number().min(0),
  committedOverride: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});
