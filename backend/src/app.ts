import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { pool } from './db/pool';
import { openApiSpec } from './docs/openapi';
import activitiesRoutes from './routes/activities.routes';
import analyticsRoutes from './routes/analytics.routes';
import auditRoutes from './routes/audit.routes';
import authRoutes from './routes/auth.routes';
import automationsRoutes from './routes/automations.routes';
import companiesRoutes from './routes/companies.routes';
import contactsRoutes from './routes/contacts.routes';
import duplicatesRoutes from './routes/duplicates.routes';
import forecastsRoutes from './routes/forecasts.routes';
import importsRoutes from './routes/imports.routes';
import integrationsRoutes from './routes/integrations.routes';
import leadsRoutes from './routes/leads.routes';
import opportunitiesRoutes from './routes/opportunities.routes';
import pipelinesRoutes from './routes/pipelines.routes';
import scoringRoutes from './routes/scoring.routes';
import tasksRoutes from './routes/tasks.routes';
import usersRoutes from './routes/users.routes';
import { errorHandler, notFoundHandler } from './utils/errors';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({
        success: true,
        service: 'clientsphere-backend',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({
        success: false,
        service: 'clientsphere-backend',
        database: 'disconnected',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  });

  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', usersRoutes);
  app.use('/api/v1/companies', companiesRoutes);
  app.use('/api/v1/contacts', contactsRoutes);
  app.use('/api/v1/leads', leadsRoutes);
  app.use('/api/v1/pipelines', pipelinesRoutes);
  app.use('/api/v1/opportunities', opportunitiesRoutes);
  app.use('/api/v1/activities', activitiesRoutes);
  app.use('/api/v1/tasks', tasksRoutes);
  app.use('/api/v1/imports', importsRoutes);
  app.use('/api/v1/duplicates', duplicatesRoutes);
  app.use('/api/v1/scoring-rules', scoringRoutes);
  app.use('/api/v1/forecasts', forecastsRoutes);
  app.use('/api/v1/automations', automationsRoutes);
  app.use('/api/v1/integrations', integrationsRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
