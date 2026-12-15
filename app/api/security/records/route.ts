import { randomUUID } from "node:crypto";
import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { applyFieldLevelSecurity, enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";

export const dynamic = "force-dynamic";
function failure(error: unknown) {
  const status = error instanceof SecurityError ? error.status : 500;
  return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof SecurityError ? error.message : "The record could not be saved." } }, { status });
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { entityType?: unknown; payload?: unknown; displayRef?: unknown; classification?: unknown };
    if (typeof body.entityType !== "string" || !/^[a-z][a-z0-9_-]{1,49}$/.test(body.entityType) || !body.payload || typeof body.payload !== "object" || Array.isArray(body.payload)) throw new SecurityError("Record details are invalid.", 400, "INVALID_RECORD");
    const entityType = body.entityType;
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "data_directory", "create");
      const payload = await applyFieldLevelSecurity(client, principal, entityType, body.payload as Record<string, unknown>, "write");
      const id = randomUUID();
      const displayRef = typeof body.displayRef === "string" && body.displayRef.length <= 120 ? body.displayRef : `${entityType.toUpperCase()}-${id.slice(0, 8)}`;
      const classification = ["public", "internal", "confidential", "restricted"].includes(String(body.classification)) ? String(body.classification) : "internal";
      const row = await client.query<any>(
        `INSERT INTO crm_records (tenant_id,id,entity_type,display_ref,payload,owner_id,classification)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) RETURNING id,display_ref,entity_type,payload,owner_id,brand_id,classification,version,created_at,updated_at`,
        [principal.tenantId, id, entityType, displayRef, JSON.stringify(payload), principal.userId, classification],
      );
      await auditLogInterceptor(client, principal, requestId, { action: "record.create", resourceType: entityType, resourceId: id, after: payload });
      return Response.json({ data: row.rows[0], requestId }, { status: 201 });
    }, request);
  } catch (error) { return failure(error); }
}
