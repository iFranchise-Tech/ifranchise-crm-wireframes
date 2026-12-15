import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { ImportExportService } from "@/modules/security/server/import-export-service";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const body = await request.json() as { entityType?: unknown; fields?: unknown; rowLimit?: unknown; idempotencyKey?: unknown };
    if (typeof body.entityType !== "string" || (body.fields !== undefined && (!Array.isArray(body.fields) || !body.fields.every(item => typeof item === "string"))) || typeof body.idempotencyKey !== "string") throw new SecurityError("Export request is invalid.", 400, "INVALID_EXPORT");
    return await withSecurityTransaction(async (client, principal, requestId) => {
      const result = await ImportExportService.exportCsv(client, principal, requestId, body as { entityType: string; fields?: string[]; rowLimit?: number; idempotencyKey: string });
      return new Response(result.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ifranchise-export-${result.jobId}.csv"`, "Cache-Control": "no-store", "X-Request-Id": requestId, "X-Export-Job-Id": result.jobId } });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Export failed." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
