import "server-only";
import { auth } from "@clerk/nextjs/server";

export async function getClerkWorkspaceContext() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) return null;
  const session = await auth();
  if (!session.userId) return null;
  if (!session.orgId) return { userId: session.userId, workspaceId: null, role: session.orgRole ?? null };
  return { userId: session.userId, workspaceId: session.orgId, role: session.orgRole ?? null };
}
