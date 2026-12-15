import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { ImportExportService } from "@/modules/security/server/import-export-service";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: RouteContext<"/api/security/imports/[jobId]/process">) {
  try {
    const { jobId } = await context.params;
    return await withSecurityTransaction(async (client, principal, requestId) => Response.json({ data: await ImportExportService.processImportChunk(client, principal, requestId, jobId), requestId }), request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Import processing failed." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
