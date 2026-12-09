import { initialUsers } from "./data";
import { initialRoles } from "./data";
import type { User } from "./types";
import type { Action } from "./types";

export const reportAccessStorageKey = "ifranchise:report-access:v1";
export type ReportAccessRule = { id: string; targetType: "Designation" | "Person"; targetId: string; modules: string[]; reports: string[]; exportReports: string[] };
export type AccessProfile = { id: string; name: string; title: string };

export function readReportAccessRules(): ReportAccessRule[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(reportAccessStorageKey) || "[]");
    return Array.isArray(stored) ? stored.filter((rule): rule is ReportAccessRule => !!rule && typeof rule.id === "string" && (rule.targetType === "Person" || rule.targetType === "Designation") && typeof rule.targetId === "string" && Array.isArray(rule.modules) && Array.isArray(rule.reports) && Array.isArray(rule.exportReports)) : [];
  } catch {
    return [];
  }
}

export function writeReportAccessRules(rules: ReportAccessRule[]) {
  window.localStorage.setItem(reportAccessStorageKey, JSON.stringify(rules));
  window.dispatchEvent(new Event("crm-access-change"));
}

export function findReportAccessRule(rules: ReportAccessRule[], profile: AccessProfile, users: User[] = initialUsers) {
  const linkedUser = users.find(user => user.id === profile.id || user.name === profile.name);
  return rules.find(rule => rule.targetType === "Person" && (rule.targetId === profile.id || rule.targetId === linkedUser?.id))
    ?? rules.find(rule => rule.targetType === "Designation" && (rule.targetId === profile.title || rule.targetId === linkedUser?.designation));
}

const modulePermissions: Record<string, string> = {
  "Authentication": "System Administration", "Users & Roles": "System Administration", "User Roles & Permissions": "System Administration", "Access management": "System Administration",
  "Lead Management": "Lead Management", "Brand Portal": "Lead Management", "Lead Assignment": "Lead Assignment", "Lead Assignment & Distribution": "Lead Assignment",
  "Sales Pipeline": "Sales Pipeline", "Sales Pipeline Management": "Sales Pipeline", "Meetings & Follow-ups": "Meetings & Follow-ups",
  "Marketing & Meta Integration": "Marketing & Meta", "Marketing & campaigns": "Marketing & Meta", "Calling Management": "Calling Records",
  "Reports & MIS": "MIS Reports", "Employee Productivity": "MIS Reports", "Data Management & Security": "System Administration", "IT & System Administration": "System Administration",
  "Payments & Finance": "Payment Verification", "Payment Verification": "Payment Verification", "Invoices": "Invoice Management", "Invoice Management": "Invoice Management", "Finance": "Invoice Management",
  "Notifications & Automation": "MIS Reports",
};

function roleIdForProfile(profile: AccessProfile) {
  const label = "label" in profile ? String(profile.label ?? "") : "";
  if (profile.id === "ceo" || profile.id === "sumanth" || /ceo|super.?admin/i.test(`${profile.name} ${profile.title} ${label}`)) return "ceo";
  const roleLabel = `${profile.title} ${label}`.toLowerCase();
  if (/\bmis\b|operations/.test(roleLabel)) return "mis";
  if (/reporting manager|\bmanager\b/.test(roleLabel)) return "manager";
  if (/bda|sales employee|sales executive|business development/.test(roleLabel)) return "bda";
  if (/finance/.test(roleLabel)) return "finance";
  if (/marketing/.test(roleLabel)) return "marketing";
  if (/brand user|brand/.test(roleLabel)) return "brand";
  if (/human resources|\bhr\b/.test(roleLabel)) return "hr";
  if (/it administrator|\bit\b/.test(roleLabel)) return "it";
  const linkedUser = initialUsers.find(user => user.id === profile.id || user.name === profile.name);
  if (linkedUser) return linkedUser.roleId;
  if (profile.id === "assignment-coordinator" || /manager|coordinator/i.test(profile.title)) return "manager";
  if (profile.id === "sales" || /sales|business development/i.test(profile.title)) return "bda";
  if (profile.id === "hr" || /human resources|\bhr\b/i.test(profile.title)) return "hr";
  if (/finance/i.test(profile.title)) return "finance";
  if (/marketing/i.test(profile.title)) return "marketing";
  if (/mis|operation/i.test(profile.title)) return "mis";
  if (/brand/i.test(profile.title)) return "brand";
  return "it";
}

export function canProfileAccessModule(profile: AccessProfile, moduleName: string, rules: ReportAccessRule[] = readReportAccessRules()) {
  const permission = modulePermissions[moduleName];
  if (!permission) return true;
  const relatedPermissions = moduleName === "Payments & Finance"
    ? ["Payments & Finance", "Payment Verification", "Invoice Management"]
    : [permission];
  const roleId = roleIdForProfile(profile);
  if (roleId === "ceo") return true;
  const explicitRule = findReportAccessRule(rules, profile);
  const role = initialRoles.find(item => item.id === roleId);
  const simulatedDesignationRule = initialUsers
    .filter(user => user.roleId === roleId)
    .map(user => rules.find(rule => rule.targetType === "Designation" && rule.targetId === user.designation))
    .find((rule): rule is ReportAccessRule => !!rule);
  // Reporting Managers have read-only MIS access as part of their built-in role.
  // A designation-level module selection should not accidentally remove that baseline.
  if (role?.id === "manager" && permission === "MIS Reports") return true;
  const accessRule = explicitRule ?? simulatedDesignationRule;
  if (accessRule) {
    const configuredPermissions = moduleName === "Payments & Finance" || permission === "Payment Verification" || permission === "Invoice Management"
      ? [...relatedPermissions, "Payments & Finance"]
      : relatedPermissions;
    return accessRule.modules.some(module => configuredPermissions.includes(module));
  }
  return !!role?.grants.some(grant => relatedPermissions.includes(grant.module) && grant.actions.includes("View"));
}

export function canProfilePerformModuleAction(profile: AccessProfile, moduleName: string, action: Action) {
  const permission = modulePermissions[moduleName];
  if (!permission) return false;
  const roleId = roleIdForProfile(profile);
  if (roleId === "ceo") return true;
  if (!canProfileAccessModule(profile, moduleName)) return false;
  const role = initialRoles.find(item => item.id === roleId);
  const actionPermissions = moduleName === "Payments & Finance" ? ["Payments & Finance", "Payment Verification"] : [permission];
  return !!role?.grants.some(grant => actionPermissions.includes(grant.module) && grant.actions.includes(action));
}
