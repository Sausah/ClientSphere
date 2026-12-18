import { parse } from 'csv-parse/sync';
import { query, withTransaction } from '../db/pool';
import { BadRequestError } from '../utils/errors';
import { computeBaseLeadScore } from './leads.service';

interface CsvRowError {
  row: number;
  message: string;
}

export async function listCsvImports(organizationId: string) {
  const res = await query(
    `SELECT ci.*, u.full_name AS uploaded_by_name
     FROM csv_imports ci
     LEFT JOIN users u ON u.id = ci.uploaded_by
     WHERE ci.organization_id = $1
     ORDER BY ci.created_at DESC
     LIMIT 50`,
    [organizationId]
  );
  return res.rows;
}

export async function importCsvRecords(params: {
  organizationId: string;
  actorId: string;
  entityType: 'leads' | 'contacts';
  filename: string;
  csvContent: string;
  skipDuplicates: boolean;
}) {
  let rows: Record<string, string>[];
  try {
    rows = parse(params.csvContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as Record<string, string>[];
  } catch (err) {
    throw new BadRequestError(
      `Invalid CSV format: ${err instanceof Error ? err.message : 'parse error'}`
    );
  }

  if (rows.length === 0) {
    throw new BadRequestError('CSV file contains no data rows');
  }

  let importedCount = 0;
  let duplicateCount = 0;
  const errors: CsvRowError[] = [];

  await withTransaction(async (client) => {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const firstName = (r.first_name || r.firstName || '').trim();
      const lastName = (r.last_name || r.lastName || '').trim();
      const email = (r.email || '').trim().toLowerCase() || null;
      const phone = (r.phone || '').trim() || null;
      const jobTitle = (r.job_title || r.jobTitle || '').trim() || null;
      const companyName = (r.company_name || r.companyName || '').trim() || null;

      if (!firstName || !lastName) {
        errors.push({ row: i + 2, message: 'Missing required first_name or last_name' });
        continue;
      }

      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push({ row: i + 2, message: `Invalid email address: ${email}` });
        continue;
      }

      const table = params.entityType === 'leads' ? 'leads' : 'contacts';
      if (params.skipDuplicates && email) {
        const dup = await client.query(
          `SELECT id FROM ${table} WHERE organization_id = $1 AND LOWER(email) = LOWER($2) LIMIT 1`,
          [params.organizationId, email]
        );
        if (dup.rows.length > 0) {
          duplicateCount++;
          continue;
        }
      }

      if (params.entityType === 'leads') {
        const estimatedValue = Number(r.estimated_value || r.estimatedValue || 0) || 0;
        const score = computeBaseLeadScore({
          email,
          phone,
          companyName,
          jobTitle,
          source: 'csv_import',
          estimatedValue,
        });

        await client.query(
          `INSERT INTO leads (
             organization_id, first_name, last_name, email, phone, company_name, job_title,
             source, status, score, estimated_value, owner_id, created_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'csv_import', 'new', $8, $9, $10, $11)`,
          [
            params.organizationId,
            firstName,
            lastName,
            email,
            phone,
            companyName,
            jobTitle,
            score,
            estimatedValue,
            params.actorId,
            params.actorId,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO contacts (
             organization_id, first_name, last_name, email, phone, job_title, owner_id, created_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            params.organizationId,
            firstName,
            lastName,
            email,
            phone,
            jobTitle,
            params.actorId,
            params.actorId,
          ]
        );
      }

      importedCount++;
    }

    await client.query(
      `INSERT INTO csv_imports (
         organization_id, entity_type, filename, total_rows, imported_count, duplicate_count,
         error_count, errors, status, uploaded_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'completed', $9)`,
      [
        params.organizationId,
        params.entityType,
        params.filename,
        rows.length,
        importedCount,
        duplicateCount,
        errors.length,
        JSON.stringify(errors),
        params.actorId,
      ]
    );
  });

  return {
    filename: params.filename,
    entityType: params.entityType,
    totalRows: rows.length,
    importedCount,
    duplicateCount,
    errorCount: errors.length,
    errors,
  };
}
