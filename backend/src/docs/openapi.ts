export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'ClientSphere CRM API',
    version: '1.0.0',
    description:
      'Enterprise Multi-Tenant CRM, Sales Pipeline, Workflow Automation & Agentic AI API',
  },
  servers: [
    {
      url: 'http://localhost:4000/api/v1',
      description: 'Local Development Server',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: { summary: 'Health check', tags: ['System'], security: [], responses: { '200': { description: 'OK' } } },
    },
    '/auth/register': {
      post: { summary: 'Register organization and admin user', tags: ['Authentication'], security: [], responses: { '201': { description: 'Created' } } },
    },
    '/auth/login': {
      post: { summary: 'Login and issue access + refresh tokens', tags: ['Authentication'], security: [], responses: { '200': { description: 'OK' } } },
    },
    '/auth/refresh': {
      post: { summary: 'Rotate refresh token with reuse detection', tags: ['Authentication'], security: [], responses: { '200': { description: 'OK' } } },
    },
    '/auth/logout': {
      post: { summary: 'Revoke refresh token', tags: ['Authentication'], security: [], responses: { '200': { description: 'OK' } } },
    },
    '/auth/me': {
      get: { summary: 'Get authenticated user and tenant context', tags: ['Authentication'], responses: { '200': { description: 'OK' } } },
    },
    '/users': {
      get: { summary: 'List tenant users', tags: ['Users'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create tenant user (Admin)', tags: ['Users'], responses: { '201': { description: 'Created' } } },
    },
    '/companies': {
      get: { summary: 'List companies with pagination & filtering', tags: ['Companies'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create company', tags: ['Companies'], responses: { '201': { description: 'Created' } } },
    },
    '/contacts': {
      get: { summary: 'List contacts with company affiliations', tags: ['Contacts'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create contact', tags: ['Contacts'], responses: { '201': { description: 'Created' } } },
    },
    '/contacts/{id}/companies': {
      post: { summary: 'Link contact to company (M:N)', tags: ['Contacts'], responses: { '201': { description: 'Linked' } } },
    },
    '/leads': {
      get: { summary: 'List leads with scoring & filters', tags: ['Leads'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create lead & auto-score', tags: ['Leads'], responses: { '201': { description: 'Created' } } },
    },
    '/leads/{id}/convert': {
      post: { summary: 'Atomically convert lead to company, contact, and opportunity', tags: ['Leads'], responses: { '200': { description: 'Converted' } } },
    },
    '/leads/{id}/recalculate-score': {
      post: { summary: 'Recalculate lead score using rules & activities', tags: ['Leads'], responses: { '200': { description: 'Recalculated' } } },
    },
    '/pipelines': {
      get: { summary: 'List sales pipelines and stages', tags: ['Pipelines'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create custom pipeline', tags: ['Pipelines'], responses: { '201': { description: 'Created' } } },
    },
    '/pipelines/board': {
      get: { summary: 'Get Kanban pipeline board', tags: ['Pipelines'], responses: { '200': { description: 'OK' } } },
    },
    '/opportunities': {
      get: { summary: 'List opportunities', tags: ['Opportunities'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create opportunity', tags: ['Opportunities'], responses: { '201': { description: 'Created' } } },
    },
    '/opportunities/{id}/stage': {
      patch: { summary: 'Move opportunity stage and recalculate probability/status', tags: ['Opportunities'], responses: { '200': { description: 'Moved' } } },
    },
    '/opportunities/{id}/team': {
      post: { summary: 'Assign user to opportunity team (M:N)', tags: ['Opportunities'], responses: { '201': { description: 'Assigned' } } },
    },
    '/activities': {
      get: { summary: 'List CRM activities', tags: ['Activities'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Log CRM activity', tags: ['Activities'], responses: { '201': { description: 'Created' } } },
    },
    '/tasks': {
      get: { summary: 'List tasks & follow-ups', tags: ['Tasks'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create task', tags: ['Tasks'], responses: { '201': { description: 'Created' } } },
    },
    '/tasks/{id}/complete': {
      post: { summary: 'Mark task completed and log activity', tags: ['Tasks'], responses: { '200': { description: 'Completed' } } },
    },
    '/imports/csv': {
      get: { summary: 'List CSV import history', tags: ['Imports'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Import Leads or Contacts from CSV', tags: ['Imports'], responses: { '201': { description: 'Imported' } } },
    },
    '/duplicates': {
      get: { summary: 'Detect duplicate leads, contacts, or companies', tags: ['Duplicates'], responses: { '200': { description: 'OK' } } },
    },
    '/duplicates/merge': {
      post: { summary: 'Transactionally merge duplicate records', tags: ['Duplicates'], responses: { '200': { description: 'Merged' } } },
    },
    '/scoring-rules': {
      get: { summary: 'List lead scoring rules', tags: ['Scoring'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create lead scoring rule', tags: ['Scoring'], responses: { '201': { description: 'Created' } } },
    },
    '/forecasts': {
      get: { summary: 'Get weighted sales forecast and quota attainment', tags: ['Forecasting'], responses: { '200': { description: 'OK' } } },
    },
    '/automations': {
      get: { summary: 'List workflow automation rules', tags: ['Automations'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create automation rule', tags: ['Automations'], responses: { '201': { description: 'Created' } } },
    },
    '/integrations': {
      get: { summary: 'List external integrations and sandbox connectors', tags: ['Integrations'], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create integration', tags: ['Integrations'], responses: { '201': { description: 'Created' } } },
    },
    '/audit-logs': {
      get: { summary: 'List immutable tenant audit logs', tags: ['Audit'], responses: { '200': { description: 'OK' } } },
    },
    '/analytics/overview': {
      get: { summary: 'Get CRM KPIs, conversion rate, and lead sources', tags: ['Analytics'], responses: { '200': { description: 'OK' } } },
    },
    '/analytics/funnel': {
      get: { summary: 'Get pipeline funnel analytics', tags: ['Analytics'], responses: { '200': { description: 'OK' } } },
    },
  },
};
