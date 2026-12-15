import "server-only";
import type { PoolClient } from "pg";
import { SecurityError, type SecurityPrincipal } from "./database";
import { enforceRBACAndRecordScope } from "./authorization";
import { auditLogInterceptor } from "./audit";

export class SessionSecurityService {
  static async list(client: PoolClient, principal: SecurityPrincipal, userId = principal.userId) {
    await enforceRBACAndRecordScope(client, principal, "authentication_sessions", "read");
    const permitted = principal.roleKey === "tenant_admin" || userId === principal.userId;
    if (!permitted) throw new SecurityError("Sessions can only be viewed by their owner or a workspace administrator.", 403, "SESSION_SCOPE_DENIED");
    const result = await client.query(
      `SELECT session_id,user_id,device_label,user_agent_hash,ip_prefix,mfa_verified_at,last_seen_at,revoked_at,created_at
       FROM security_sessions WHERE tenant_id=$1 AND user_id=$2 ORDER BY last_seen_at DESC LIMIT 100`, [principal.tenantId, userId],
    );
    return result.rows.map(row => ({ ...row, ip_prefix: null }));
  }

  static async revoke(client: PoolClient, principal: SecurityPrincipal, requestId: string, targetSessionId: string) {
    await enforceRBACAndRecordScope(client, principal, "authentication_sessions", "revoke");
    const beforeResult = await client.query(
      `SELECT session_id,user_id,device_label,last_seen_at,revoked_at FROM security_sessions
       WHERE tenant_id=$1 AND session_id=$2 FOR UPDATE`, [principal.tenantId, targetSessionId],
    );
    const before = beforeResult.rows[0];
    if (!before) throw new SecurityError("Session not found.", 404, "SESSION_NOT_FOUND");
    if (before.user_id !== principal.userId && principal.roleKey !== "tenant_admin") throw new SecurityError("You can only revoke your own sessions.", 403, "SESSION_SCOPE_DENIED");
    if (before.revoked_at) return { sessionId: targetSessionId, revoked: true };
    await client.query("UPDATE security_sessions SET revoked_at=now(),revoked_by=$3 WHERE tenant_id=$1 AND session_id=$2", [principal.tenantId, targetSessionId, principal.userId]);
    await auditLogInterceptor(client, principal, requestId, { action: "session.revoke", resourceType: "security_session", resourceId: targetSessionId, before, after: { ...before, revoked: true, revokedBy: principal.userId } });
    return { sessionId: targetSessionId, revoked: true };
  }
}
