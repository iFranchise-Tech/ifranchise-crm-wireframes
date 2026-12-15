import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { ImportExportService } from "@/modules/security/server/import-export-service";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    const body = await request.json() as { entityType?: unknown; fileName?: unknown; csv?: unknown; idempotencyKey?: unknown };
    if (typeof body.entityType !== "string" || typeof body.fileName !== "string" || typeof body.csv !== "string" || typeof body.idempotencyKey !== "string") throw new SecurityError("Import request is invalid.", 400, "INVALID_IMPORT");
    return await withSecurityTransaction(async (client, principal, requestId) => Response.json({ data: await ImportExportService.importCsv(client, principal, requestId, body as { entityType: string; fileName: string; csv: string; idempotencyKey: string }), requestId }, { status: 202 }), request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Import failed." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
