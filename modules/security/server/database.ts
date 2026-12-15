import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { Pool, type PoolClient } from "pg";

export type SecurityPrincipal = {
  tenantId: string;
  userId: string;
  sessionId: string;
  orgRole: string | null;
  roleId: string;
  roleKey: string;
};

export class SecurityError extends Error {
  constructor(message: string, readonly status = 403, readonly code = "FORBIDDEN") { super(message); }
}

const globalForSecurity = globalThis as typeof globalThis & { securityPgPool?: Pool };
function getPool() {
  if (!process.env.DATABASE_URL) throw new SecurityError("The security database is not configured.", 503, "DATABASE_UNAVAILABLE");
  globalForSecurity.securityPgPool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 });
  return globalForSecurity.securityPgPool;
}

export async function withSecurityTransaction<T>(operation: (client: PoolClient, principal: SecurityPrincipal, requestId: string) => Promise<T>, request?: Request): Promise<T> {
  if (!process.env.CLERK_SECRET_KEY || !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) throw new SecurityError("Authentication is not configured.", 503, "AUTH_UNAVAILABLE");
  const session = await auth();
  if (!session.userId || !session.orgId || !session.sessionId) throw new SecurityError("Sign in and select a workspace to continue.", 401, "UNAUTHENTICATED");

  const tenantId = session.orgId;
  const userId = session.userId;
  const sessionId = session.sessionId;
  const requestId = request?.headers.get("x-request-id")?.slice(0, 128) || randomUUID();
  const client = await getPool().connect();
  let authenticatedPrincipal: SecurityPrincipal | null = null;
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id',$1,true), set_config('app.user_id',$2,true), set_config('app.session_id',$3,true)", [tenantId, userId, sessionId]);
    const isTenantAdmin = session.orgRole === "org:admin" || session.orgRole === "org:owner";
    const adminRole = await client.query<{ id: string }>(
      "INSERT INTO security_roles (tenant_id,role_key,name) VALUES ($1,'tenant_admin','Workspace administrator') ON CONFLICT (tenant_id,role_key) DO UPDATE SET name=EXCLUDED.name RETURNING id",
      [tenantId],
    );
    const memberRole = await client.query<{ id: string }>(
      "INSERT INTO security_roles (tenant_id,role_key,name) VALUES ($1,'member','Workspace member') ON CONFLICT (tenant_id,role_key) DO UPDATE SET name=EXCLUDED.name RETURNING id",
      [tenantId],
    );
    await client.query("INSERT INTO security_role_permissions (tenant_id,role_id,module_key,action_key,allowed) VALUES ($1,$2,'*','*',true) ON CONFLICT DO NOTHING", [tenantId, adminRole.rows[0].id]);
    await client.query("INSERT INTO security_role_permissions (tenant_id,role_id,module_key,action_key,allowed) VALUES ($1,$2,'authentication_sessions','read',true),($1,$2,'authentication_sessions','revoke',true) ON CONFLICT DO NOTHING", [tenantId, memberRole.rows[0].id]);
    const selectedRoleId = isTenantAdmin ? adminRole.rows[0].id : memberRole.rows[0].id;
    await client.query(
      `INSERT INTO security_principals (tenant_id,user_id,role_id)
       VALUES ($1,$2,$3)
       ON CONFLICT (tenant_id,user_id) DO UPDATE SET role_id=CASE WHEN $4 THEN EXCLUDED.role_id ELSE security_principals.role_id END, updated_at=now()`,
      [tenantId, userId, selectedRoleId, isTenantAdmin],
    );
    const principalResult = await client.query<{ role_id: string; role_key: string; status: string }>(
      `SELECT p.role_id,r.role_key,p.status FROM security_principals p JOIN security_roles r ON r.tenant_id=p.tenant_id AND r.id=p.role_id WHERE p.tenant_id=$1 AND p.user_id=$2`,
      [tenantId, userId],
    );
    const principal = principalResult.rows[0];
    if (!principal || principal.status !== "active") throw new SecurityError("This account does not have active workspace access.", 403, "PRINCIPAL_DISABLED");

    const roleChain = await client.query<{ ids: string }>(
      `WITH RECURSIVE inherited_roles(id) AS (SELECT $2::uuid UNION SELECT r.parent_role_id FROM security_roles r JOIN inherited_roles i ON r.tenant_id=$1 AND r.id=i.id WHERE r.parent_role_id IS NOT NULL)
       SELECT string_agg(id::text,',') AS ids FROM inherited_roles`, [tenantId, principal.role_id]);
    await client.query("SELECT set_config('app.role_key',$1,true), set_config('app.role_ids',$2,true)", [principal.role_key, roleChain.rows[0]?.ids ?? principal.role_id]);
    authenticatedPrincipal = { tenantId, userId, sessionId, orgRole: session.orgRole ?? null, roleId: principal.role_id, roleKey: principal.role_key };
    const requestHeaders = request ? request.headers : await headers();
    const userAgent = requestHeaders.get("user-agent") ?? "Unknown device";
    const userAgentHash = createHash("sha256").update(userAgent).digest("hex");
    await client.query(
      `INSERT INTO security_sessions (tenant_id,session_id,user_id,device_label,user_agent_hash)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (tenant_id,session_id) DO UPDATE SET last_seen_at=now(),device_label=EXCLUDED.device_label,user_agent_hash=EXCLUDED.user_agent_hash`,
      [tenantId, sessionId, userId, userAgent.slice(0, 160), userAgentHash],
    );
    const sessionResult = await client.query("SELECT revoked_at FROM security_sessions WHERE tenant_id=$1 AND session_id=$2", [tenantId, sessionId]);
    if (sessionResult.rows[0]?.revoked_at) throw new SecurityError("This session has been revoked.", 401, "SESSION_REVOKED");

    const result = await operation(client, authenticatedPrincipal, requestId);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (authenticatedPrincipal && error instanceof SecurityError && error.status !== 401) {
      await client.query("BEGIN").then(async () => {
        await client.query("SELECT set_config('app.tenant_id',$1,true), set_config('app.user_id',$2,true), set_config('app.session_id',$3,true)", [authenticatedPrincipal!.tenantId, authenticatedPrincipal!.userId, authenticatedPrincipal!.sessionId]);
        await client.query(
          `INSERT INTO security_audit_logs (tenant_id,actor_id,session_id,action,resource_type,request_id,outcome,after_state)
           VALUES ($1,$2,$3,'authorization.rejected','security_request',$4,'rejected',jsonb_build_object('code',$5))`,
          [authenticatedPrincipal!.tenantId, authenticatedPrincipal!.userId, authenticatedPrincipal!.sessionId, requestId, error.code],
        );
        await client.query("COMMIT");
      }).catch(() => client.query("ROLLBACK").catch(() => undefined));
    }
    throw error;
  } finally {
    client.release();
  }
}
