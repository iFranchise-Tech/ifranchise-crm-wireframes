import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { MergeService } from "@/modules/security/server/merge-service";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const body = await request.json() as { masterId?: unknown; duplicateId?: unknown; reason?: unknown; expectedMasterVersion?: unknown };
    if (typeof body.masterId !== "string" || typeof body.duplicateId !== "string" || typeof body.reason !== "string" || typeof body.expectedMasterVersion !== "number") throw new SecurityError("Merge request is invalid.", 400, "INVALID_MERGE");
    return await withSecurityTransaction(async (client, principal, requestId) => Response.json({ data: await MergeService.merge(client, principal, requestId, body as { masterId: string; duplicateId: string; reason: string; expectedMasterVersion: number }), requestId }), request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Merge failed." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
