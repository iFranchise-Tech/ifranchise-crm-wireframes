import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { SecurityError, type SecurityPrincipal } from "./database";
import { applyFieldLevelSecurity, enforceRBACAndRecordScope, recordScopePredicate } from "./authorization";
import { auditLogInterceptor } from "./audit";

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let field = ""; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' && quoted && text[i + 1] === '"') { field += '"'; i += 1; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { row.push(field); field = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) { if (ch === "\r" && text[i + 1] === "\n") i += 1; row.push(field); if (row.some(value => value.trim())) rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  if (quoted) throw new SecurityError("The CSV contains an unclosed quoted field.", 400, "INVALID_CSV");
  row.push(field); if (row.some(value => value.trim())) rows.push(row);
  return rows;
}
function csvCell(value: unknown) {
  const text = String(value ?? "");
  const safe = /^[\s\u0000-\u001f]*[=+@\-]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export class ImportExportService {
  static async importCsv(client: PoolClient, principal: SecurityPrincipal, requestId: string, input: { entityType: string; fileName: string; csv: string; idempotencyKey: string }) {
    await enforceRBACAndRecordScope(client, principal, "import_management", "create");
    if (!input.fileName.toLowerCase().endsWith(".csv") || input.csv.length > 5_000_000 || input.idempotencyKey.length > 160) throw new SecurityError("Choose a CSV file up to 5 MB with a valid idempotency key.", 400, "INVALID_IMPORT");
    const rows = parseCsv(input.csv);
    const headers = (rows[0] ?? []).map(value => value.trim());
    if (!headers.length || headers.some(value => !value) || new Set(headers.map(value => value.toLowerCase())).size !== headers.length) throw new SecurityError("The CSV must have unique, non-empty column headers.", 400, "INVALID_CSV_HEADERS");
    if (rows.length - 1 > 25_000) throw new SecurityError("Imports are limited to 25,000 rows per job.", 413, "IMPORT_TOO_LARGE");
    const job = await client.query<{ id: string; total_rows: number; accepted_rows: number; rejected_rows: number; state: string }>(
      `INSERT INTO security_import_jobs (tenant_id,actor_id,entity_type,object_key,mapping,state,source_csv,next_row,total_rows,idempotency_key)
       VALUES ($1,$2,$3,$4,$5::jsonb,'queued',$6,1,$7,$8)
       ON CONFLICT (tenant_id,idempotency_key) DO NOTHING RETURNING id,total_rows,accepted_rows,rejected_rows,state`,
      [principal.tenantId, principal.userId, input.entityType, `staged:${input.fileName.slice(0, 120)}`, JSON.stringify(headers), input.csv, rows.length - 1, input.idempotencyKey],
    );
    if (!job.rowCount) {
      const existing = await client.query<{ id: string; total_rows: number; accepted_rows: number; rejected_rows: number; state: string }>("SELECT id,total_rows,accepted_rows,rejected_rows,state FROM security_import_jobs WHERE tenant_id=$1 AND idempotency_key=$2", [principal.tenantId, input.idempotencyKey]);
      const prior = existing.rows[0];
      return { jobId: prior.id, total: prior.total_rows, accepted: prior.accepted_rows, rejected: prior.rejected_rows, status: prior.state };
    }
    await auditLogInterceptor(client, principal, requestId, { action: "import.queued", resourceType: input.entityType, resourceId: job.rows[0].id, after: { rows: rows.length - 1, fileName: input.fileName } });
    return { jobId: job.rows[0].id, total: job.rows[0].total_rows, accepted: 0, rejected: 0, status: "queued" };
  }

  static async processImportChunk(client: PoolClient, principal: SecurityPrincipal, requestId: string, jobId: string) {
    await enforceRBACAndRecordScope(client, principal, "import_management", "create");
    const found = await client.query<any>("SELECT * FROM security_import_jobs WHERE tenant_id=$1 AND id=$2 FOR UPDATE", [principal.tenantId, jobId]);
    const job = found.rows[0];
    if (!job || (job.actor_id !== principal.userId && principal.roleKey !== "tenant_admin")) throw new SecurityError("Import job not found in your authorized scope.", 404, "IMPORT_NOT_FOUND");
    if (job.state === "completed") return { jobId, total: job.total_rows, accepted: job.accepted_rows, rejected: job.rejected_rows, status: "completed" };
    const rows = parseCsv(String(job.source_csv ?? ""));
    const headers = (rows[0] ?? []).map(value => value.trim());
    const start = Math.max(1, Number(job.next_row));
    const end = Math.min(rows.length, start + 500);
    let accepted = 0; let rejected = 0;
    for (let index = start; index < end; index += 1) {
      const rowNumber = index + 1;
      const data = Object.fromEntries(headers.map((header, i) => [header, (rows[index][i] ?? "").trim()]));
      const errors: string[] = [];
      if (rows[index].length > headers.length) errors.push("The row has more values than the header.");
      if (/contact|lead|person/i.test(job.entity_type) && !String(data.Name ?? data["Full Name"] ?? "").trim()) errors.push("Name is required.");
      if (data.Email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.Email))) errors.push("Email format is invalid.");
      let recordId: string | null = null;
      if (!errors.length) {
        const payload = await applyFieldLevelSecurity(client, principal, job.entity_type, data, "write");
        const displayRef = `${job.entity_type.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 18)}-${randomUUID()}`;
        const inserted = await client.query<{ id: string }>("INSERT INTO crm_records (tenant_id,entity_type,display_ref,payload,owner_id) VALUES ($1,$2,$3,$4::jsonb,$5) RETURNING id", [principal.tenantId, job.entity_type, displayRef, JSON.stringify(payload), principal.userId]);
        recordId = inserted.rows[0].id; accepted += 1;
      } else rejected += 1;
      await client.query("INSERT INTO security_import_rows (tenant_id,job_id,row_number,row_data,errors,record_id,state) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7)", [principal.tenantId, jobId, rowNumber, JSON.stringify(data), JSON.stringify(errors), recordId, errors.length ? "invalid" : "imported"]);
    }
    const finished = end >= rows.length;
    await client.query(
      `UPDATE security_import_jobs SET accepted_rows=accepted_rows+$3,rejected_rows=rejected_rows+$4,next_row=$5,state=$6,
       source_csv=CASE WHEN $6='completed' THEN NULL ELSE source_csv END,updated_at=now() WHERE tenant_id=$1 AND id=$2`,
      [principal.tenantId, jobId, accepted, rejected, end, finished ? "completed" : "processing"],
    );
    await auditLogInterceptor(client, principal, requestId, { action: finished ? "import.completed" : "import.chunk_processed", resourceType: job.entity_type, resourceId: jobId, after: { fromRow: start + 1, toRow: end + 1, accepted, rejected, status: finished ? "completed" : "processing" } });
    return { jobId, total: job.total_rows, accepted: job.accepted_rows + accepted, rejected: job.rejected_rows + rejected, status: finished ? "completed" : "processing" };
  }

  static async exportCsv(client: PoolClient, principal: SecurityPrincipal, requestId: string, input: { entityType: string; fields?: string[]; rowLimit?: number; idempotencyKey: string }) {
    await enforceRBACAndRecordScope(client, principal, "export_management", "export");
    const rowLimit = Math.min(10_000, Math.max(1, Math.floor(input.rowLimit ?? 2_000)));
    const result = await client.query<{ id: string; display_ref: string; payload: Record<string, unknown>; owner_id: string; brand_id: string | null; classification: string; created_at: Date; updated_at: Date }>(
      `SELECT r.id,r.display_ref,r.payload,r.owner_id,r.brand_id,r.classification,r.created_at,r.updated_at
       FROM crm_records r WHERE r.tenant_id=$1 AND r.entity_type=$2 AND r.deleted_at IS NULL AND r.merged_into_id IS NULL AND ${recordScopePredicate("r")}
       ORDER BY r.created_at DESC LIMIT $3`, [principal.tenantId, input.entityType, rowLimit],
    );
    const sanitized: Record<string, unknown>[] = [];
    for (const row of result.rows) {
      const payload = await applyFieldLevelSecurity(client, principal, input.entityType, row.payload, "read");
      const complete: Record<string, unknown> = { id: row.id, reference: row.display_ref, ...payload, owner_id: row.owner_id, brand_id: row.brand_id, classification: row.classification, created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString() };
      sanitized.push(input.fields?.length ? Object.fromEntries(input.fields.filter(field => field in complete).map(field => [field, complete[field]])) : complete);
    }
    const fields = input.fields?.filter(field => sanitized.some(row => field in row)) ?? [...new Set(sanitized.flatMap(row => Object.keys(row)))];
    const csv = [fields.map(csvCell).join(","), ...sanitized.map(row => fields.map(field => csvCell(row[field])).join(","))].join("\r\n");
    const idempotencyKey = input.idempotencyKey.slice(0, 160) || randomUUID();
    const job = await client.query<{ id: string }>(
      `INSERT INTO security_export_jobs (tenant_id,actor_id,entity_type,query_filter,allowed_fields,format,row_limit,state,idempotency_key,expires_at)
       VALUES ($1,$2,$3,'{}'::jsonb,$4,'csv',$5,'completed',$6,now()+interval '5 minutes')
       ON CONFLICT (tenant_id,idempotency_key) DO UPDATE SET idempotency_key=EXCLUDED.idempotency_key RETURNING id`,
      [principal.tenantId, principal.userId, input.entityType, fields, rowLimit, idempotencyKey],
    );
    await auditLogInterceptor(client, principal, requestId, { action: "data.export", resourceType: input.entityType, resourceId: job.rows[0].id, after: { rowCount: sanitized.length, fields, rowLimit } });
    return { jobId: job.rows[0].id, csv, rowCount: sanitized.length, fields };
  }
}
