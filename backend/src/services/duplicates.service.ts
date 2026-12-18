import { query, withTransaction } from '../db/pool';
import { BadRequestError, NotFoundError } from '../utils/errors';

export async function findDuplicates(
  organizationId: string,
  entityType: 'leads' | 'contacts' | 'companies'
) {
  if (entityType === 'leads') {
    const res = await query(
      `SELECT a.id AS primary_id, b.id AS duplicate_id,
              a.first_name || ' ' || a.last_name AS primary_name, a.email AS primary_email,
              b.first_name || ' ' || b.last_name AS duplicate_name, b.email AS duplicate_email,
              CASE
                WHEN a.email IS NOT NULL AND LOWER(a.email) = LOWER(b.email) THEN 'exact_email'
                WHEN a.phone IS NOT NULL AND a.phone = b.phone THEN 'exact_phone'
                ELSE 'fuzzy_name'
              END AS match_reason,
              ROUND(similarity(a.first_name || ' ' || a.last_name, b.first_name || ' ' || b.last_name)::numeric, 2) AS name_similarity
       FROM leads a
       JOIN leads b ON a.organization_id = b.organization_id AND a.id < b.id
       WHERE a.organization_id = $1
         AND (
           (a.email IS NOT NULL AND LOWER(a.email) = LOWER(b.email))
           OR (a.phone IS NOT NULL AND a.phone = b.phone)
           OR similarity(a.first_name || ' ' || a.last_name, b.first_name || ' ' || b.last_name) >= 0.55
         )
       ORDER BY name_similarity DESC
       LIMIT 50`,
      [organizationId]
    );
    return res.rows;
  }

  if (entityType === 'contacts') {
    const res = await query(
      `SELECT a.id AS primary_id, b.id AS duplicate_id,
              a.first_name || ' ' || a.last_name AS primary_name, a.email AS primary_email,
              b.first_name || ' ' || b.last_name AS duplicate_name, b.email AS duplicate_email,
              CASE
                WHEN a.email IS NOT NULL AND LOWER(a.email) = LOWER(b.email) THEN 'exact_email'
                WHEN a.phone IS NOT NULL AND a.phone = b.phone THEN 'exact_phone'
                ELSE 'fuzzy_name'
              END AS match_reason,
              ROUND(similarity(a.first_name || ' ' || a.last_name, b.first_name || ' ' || b.last_name)::numeric, 2) AS name_similarity
       FROM contacts a
       JOIN contacts b ON a.organization_id = b.organization_id AND a.id < b.id
       WHERE a.organization_id = $1
         AND (
           (a.email IS NOT NULL AND LOWER(a.email) = LOWER(b.email))
           OR (a.phone IS NOT NULL AND a.phone = b.phone)
           OR similarity(a.first_name || ' ' || a.last_name, b.first_name || ' ' || b.last_name) >= 0.55
         )
       ORDER BY name_similarity DESC
       LIMIT 50`,
      [organizationId]
    );
    return res.rows;
  }

  const res = await query(
    `SELECT a.id AS primary_id, b.id AS duplicate_id,
            a.name AS primary_name, a.domain AS primary_email,
            b.name AS duplicate_name, b.domain AS duplicate_email,
            CASE
              WHEN a.domain IS NOT NULL AND LOWER(a.domain) = LOWER(b.domain) THEN 'exact_domain'
              ELSE 'fuzzy_name'
            END AS match_reason,
            ROUND(similarity(a.name, b.name)::numeric, 2) AS name_similarity
     FROM companies a
     JOIN companies b ON a.organization_id = b.organization_id AND a.id < b.id
     WHERE a.organization_id = $1
       AND (
         (a.domain IS NOT NULL AND LOWER(a.domain) = LOWER(b.domain))
         OR similarity(a.name, b.name) >= 0.55
       )
     ORDER BY name_similarity DESC
     LIMIT 50`,
    [organizationId]
  );
  return res.rows;
}

export async function mergeDuplicates(params: {
  organizationId: string;
  entityType: 'leads' | 'contacts' | 'companies';
  primaryId: string;
  duplicateIds: string[];
}) {
  const dupIds = params.duplicateIds.filter((id) => id !== params.primaryId);
  if (dupIds.length === 0) {
    throw new BadRequestError('At least one distinct duplicateId is required');
  }

  return withTransaction(async (client) => {
    const table = params.entityType;
    const primaryRes = await client.query(
      `SELECT * FROM ${table} WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
      [params.primaryId, params.organizationId]
    );
    if (!primaryRes.rows[0]) {
      throw new NotFoundError('Primary record not found');
    }

    const dupRes = await client.query(
      `SELECT * FROM ${table} WHERE id = ANY($1::uuid[]) AND organization_id = $2 FOR UPDATE`,
      [dupIds, params.organizationId]
    );
    if (dupRes.rows.length === 0) {
      throw new NotFoundError('No matching duplicate records found');
    }

    const singularEntity =
      table === 'leads' ? 'lead' : table === 'contacts' ? 'contact' : 'company';

    // Reassign activities and tasks to the surviving primary record
    await client.query(
      `UPDATE activities SET entity_id = $1
       WHERE organization_id = $2 AND entity_type = $3 AND entity_id = ANY($4::uuid[])`,
      [params.primaryId, params.organizationId, singularEntity, dupIds]
    );
    await client.query(
      `UPDATE tasks SET entity_id = $1
       WHERE organization_id = $2 AND entity_type = $3 AND entity_id = ANY($4::uuid[])`,
      [params.primaryId, params.organizationId, singularEntity, dupIds]
    );

    if (table === 'contacts') {
      await client.query(
        `INSERT INTO contact_company_roles (organization_id, contact_id, company_id, role_title, is_primary)
         SELECT organization_id, $1, company_id, role_title, FALSE
         FROM contact_company_roles
         WHERE organization_id = $2 AND contact_id = ANY($3::uuid[])
         ON CONFLICT (organization_id, contact_id, company_id) DO NOTHING`,
        [params.primaryId, params.organizationId, dupIds]
      );
      await client.query(
        `UPDATE opportunities SET primary_contact_id = $1
         WHERE organization_id = $2 AND primary_contact_id = ANY($3::uuid[])`,
        [params.primaryId, params.organizationId, dupIds]
      );
    }

    if (table === 'companies') {
      await client.query(
        `INSERT INTO contact_company_roles (organization_id, contact_id, company_id, role_title, is_primary)
         SELECT organization_id, contact_id, $1, role_title, FALSE
         FROM contact_company_roles
         WHERE organization_id = $2 AND company_id = ANY($3::uuid[])
         ON CONFLICT (organization_id, contact_id, company_id) DO NOTHING`,
        [params.primaryId, params.organizationId, dupIds]
      );
      await client.query(
        `UPDATE opportunities SET company_id = $1
         WHERE organization_id = $2 AND company_id = ANY($3::uuid[])`,
        [params.primaryId, params.organizationId, dupIds]
      );
    }

    await client.query(
      `DELETE FROM ${table} WHERE organization_id = $1 AND id = ANY($2::uuid[])`,
      [params.organizationId, dupIds]
    );

    return {
      mergedCount: dupRes.rows.length,
      primaryId: params.primaryId,
      removedIds: dupIds,
    };
  });
}
