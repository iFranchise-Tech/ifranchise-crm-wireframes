import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { ComplianceService } from "@/modules/security/server/compliance-service";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const body = await request.json() as { recordId?: unknown; lawfulBasis?: unknown };
    if (typeof body.recordId !== "string" || typeof body.lawfulBasis !== "string") throw new SecurityError("Privacy request is invalid.", 400, "INVALID_PRIVACY_REQUEST");
    return await withSecurityTransaction(async (client, principal, requestId) => Response.json({ data: await ComplianceService.createErasureRequest(client, principal, requestId, body.recordId as string, body.lawfulBasis as string), requestId }, { status: 201 }), request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Privacy request failed." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
