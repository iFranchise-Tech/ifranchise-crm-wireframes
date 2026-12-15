import "server-only";
import { auth } from "@clerk/nextjs/server";
import { withSecurityTransaction } from "@/modules/security/server/database";

export async function getClerkWorkspaceContext() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) return null;
  const session = await auth();
  if (!session.userId) return null;
  if (!session.orgId) return { userId: session.userId, workspaceId: null, role: session.orgRole ?? null };
  try {
    return await withSecurityTransaction(async (_client, principal) => ({ userId: principal.userId, workspaceId: principal.tenantId, role: principal.orgRole }), undefined);
  } catch {
    // Fail closed. Database-backed revocation state gates existing API routes too.
    return null;
  }
}
