import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { loadSecurityDataset, loadSecurityOverview, moduleForSection, parseSecuritySection, securitySections, type SecurityDataSection } from "@/modules/security/server/read-model";

export const dynamic = "force-dynamic";

function failure(error: unknown) {
  const status = error instanceof SecurityError ? error.status : 500;
  const code = error instanceof SecurityError ? error.code : "INTERNAL_ERROR";
  const message = error instanceof SecurityError ? error.message : "The security request could not be completed.";
  return Response.json({ error: { code, message } }, { status });
}

export async function GET(request: Request) {
  try {
    const sectionParam = new URL(request.url).searchParams.get("section");
    return await withSecurityTransaction(async (client, principal, requestId) => {
      if (sectionParam === "Overview") {
        const allowed: SecurityDataSection[] = [];
        for (const section of securitySections) {
          try { await enforceRBACAndRecordScope(client, principal, moduleForSection[section], "read"); allowed.push(section); }
          catch (error) { if (!(error instanceof SecurityError) || error.status !== 403) throw error; }
        }
        const overview = await loadSecurityOverview(client, principal, allowed);
        return Response.json({ data: overview, requestId });
      }
      if (sectionParam) {
        const section = parseSecuritySection(sectionParam);
        if (!section) throw new SecurityError("Unknown security section.", 404, "SECTION_NOT_FOUND");
        const data = await loadSecurityDataset(client, principal, [section]);
        return Response.json({ data: { section, records: data[section] }, requestId });
      }
      const allowed: SecurityDataSection[] = [];
      for (const section of securitySections) {
        try { await enforceRBACAndRecordScope(client, principal, moduleForSection[section], "read"); allowed.push(section); }
        catch (error) { if (!(error instanceof SecurityError) || error.status !== 403) throw error; }
      }
      if (!allowed.length) throw new SecurityError("Your workspace role has no security module permissions.", 403, "PERMISSION_DENIED");
      const [records, overview] = await Promise.all([loadSecurityDataset(client, principal, allowed), loadSecurityOverview(client, principal, allowed)]);
      return Response.json({ data: { records, overview, allowedSections: allowed }, requestId });
    }, request);
  } catch (error) { return failure(error); }
}
