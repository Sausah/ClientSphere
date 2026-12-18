import crypto from 'crypto';
import { PoolClient } from 'pg';
import { pool, query } from '../db/pool';
import { NotFoundError } from '../utils/errors';

export async function listIntegrations(organizationId: string) {
  const res = await query(
    `SELECT id, organization_id, provider, name, endpoint_url,
            (signing_secret IS NOT NULL AND signing_secret <> '') AS has_secret,
            config, is_active, created_at, updated_at
     FROM integrations
     WHERE organization_id = $1
     ORDER BY created_at DESC`,
    [organizationId]
  );
  return res.rows;
}

export async function createIntegration(
  organizationId: string,
  actorId: string,
  data: {
    provider: string;
    name: string;
    endpointUrl?: string | null;
    signingSecret?: string | null;
    config: Record<string, unknown>;
    isActive: boolean;
  }
) {
  const res = await query(
    `INSERT INTO integrations (
       organization_id, provider, name, endpoint_url, signing_secret, config, is_active, created_by
     )
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
     RETURNING id, organization_id, provider, name, endpoint_url, config, is_active, created_at`,
    [
      organizationId,
      data.provider,
      data.name,
      data.endpointUrl ?? null,
      data.signingSecret ?? null,
      JSON.stringify(data.config || {}),
      data.isActive,
      actorId,
    ]
  );
  return res.rows[0];
}

export async function deliverIntegrationEvent(params: {
  organizationId: string;
  integrationId: string;
  eventType: string;
  payload: Record<string, unknown>;
  client?: PoolClient;
}) {
  const runner = params.client ?? pool;
  const intRes = await runner.query<{
    id: string;
    provider: string;
    name: string;
    endpoint_url: string | null;
    signing_secret: string | null;
    is_active: boolean;
  }>(
    'SELECT * FROM integrations WHERE id = $1 AND organization_id = $2',
    [params.integrationId, params.organizationId]
  );
  const integration = intRes.rows[0];
  if (!integration) throw new NotFoundError('Integration not found');

  const bodyStr = JSON.stringify({
    eventType: params.eventType,
    organizationId: params.organizationId,
    timestamp: new Date().toISOString(),
    data: params.payload,
  });

  const signature = integration.signing_secret
    ? crypto
        .createHmac('sha256', integration.signing_secret)
        .update(bodyStr)
        .digest('hex')
    : null;

  let responseStatus = 200;
  let responseBody = '';
  let status: 'delivered' | 'failed' = 'delivered';

  if (integration.provider === 'webhook' && integration.endpoint_url) {
    try {
      const resp = await fetch(integration.endpoint_url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(signature ? { 'X-ClientSphere-Signature': `sha256=${signature}` } : {}),
        },
        body: bodyStr,
        signal: AbortSignal.timeout(4000),
      });
      responseStatus = resp.status;
      responseBody = (await resp.text()).slice(0, 500);
      if (!resp.ok) status = 'failed';
    } catch (err) {
      responseStatus = 502;
      responseBody = err instanceof Error ? err.message : 'Outbound webhook failed';
      status = 'failed';
    }
  } else {
    // Deterministic sandbox delivery for Slack, Email, and Calendar connectors
    responseStatus = 202;
    responseBody = JSON.stringify({
      sandbox: true,
      provider: integration.provider,
      connector: integration.name,
      accepted: true,
      signatureAttached: Boolean(signature),
    });
  }

  const deliveryRes = await runner.query(
    `INSERT INTO webhook_deliveries (
       organization_id, integration_id, event_type, payload, response_status, response_body, status
     )
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
     RETURNING *`,
    [
      params.organizationId,
      integration.id,
      params.eventType,
      JSON.stringify(params.payload),
      responseStatus,
      responseBody,
      status,
    ]
  );

  return deliveryRes.rows[0];
}

export async function listIntegrationDeliveries(
  organizationId: string,
  integrationId: string
) {
  const res = await query(
    `SELECT * FROM webhook_deliveries
     WHERE organization_id = $1 AND integration_id = $2
     ORDER BY delivered_at DESC
     LIMIT 50`,
    [organizationId, integrationId]
  );
  return res.rows;
}
