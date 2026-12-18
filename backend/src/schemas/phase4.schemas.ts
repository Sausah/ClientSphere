import { z } from 'zod';
import { basePaginationQuerySchema } from '../utils/pagination';

export const triggerEventEnum = z.enum([
  'lead.created',
  'lead.high_score',
  'opportunity.stage_changed',
  'opportunity.won',
  'task.created',
]);

export const actionTypeEnum = z.enum([
  'create_task',
  'log_activity',
  'adjust_score',
  'dispatch_webhook',
]);

export const createAutomationSchema = z.object({
  name: z.string().trim().min(1).max(180),
  description: z.string().trim().max(1000).optional().nullable(),
  triggerEvent: triggerEventEnum,
  conditionJson: z.record(z.unknown()).default({}),
  actionType: actionTypeEnum,
  actionConfig: z.record(z.unknown()).default({}),
  isActive: z.boolean().default(true),
});

export const integrationProviderEnum = z.enum([
  'webhook',
  'slack_sandbox',
  'email_sandbox',
  'calendar_sandbox',
]);

export const createIntegrationSchema = z.object({
  provider: integrationProviderEnum,
  name: z.string().trim().min(1).max(160),
  endpointUrl: z.string().trim().max(1000).optional().nullable(),
  signingSecret: z.string().trim().max(255).optional().nullable(),
  config: z.record(z.unknown()).default({}),
  isActive: z.boolean().default(true),
});

export const testIntegrationSchema = z.object({
  eventType: z.string().trim().min(1).max(64).default('crm.sandbox_test'),
  payload: z.record(z.unknown()).default({ message: 'ClientSphere sandbox verification event' }),
});

export const listAuditLogsQuerySchema = basePaginationQuerySchema.extend({
  entityType: z.string().trim().optional(),
  action: z.string().trim().optional(),
});
