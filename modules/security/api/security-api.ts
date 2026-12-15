import type { SecurityApiResponse, SecurityDataset, SecurityOverview, SecuritySection } from "../types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store", headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...(init?.headers ?? {}) } });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as SecurityApiResponse<unknown> | null;
    throw new Error(body?.error?.message ?? `Security service returned ${response.status}.`);
  }
  return await response.json() as T;
}

export async function getSecurityWorkspace() {
  const result = await request<SecurityApiResponse<{ records: SecurityDataset; overview: SecurityOverview; allowedSections: SecuritySection[] }>>("/api/security");
  if (!result.data) throw new Error("Security service returned an empty response.");
  return result.data;
}

export async function mergeSecurityRecords(input: { masterId: string; duplicateId: string; reason: string; expectedMasterVersion: number }) {
  return request<SecurityApiResponse<{ masterId: string; duplicateId: string; payload: Record<string, unknown>; version: number }>>("/api/security/merge", { method: "POST", body: JSON.stringify(input) });
}

export async function importSecurityCsv(input: { entityType: string; fileName: string; csv: string; idempotencyKey: string }) {
  return request<SecurityApiResponse<{ jobId: string; total: number; accepted: number; rejected: number; status: string }>>("/api/security/imports", { method: "POST", body: JSON.stringify(input) });
}

export async function processSecurityImport(jobId: string) {
  return request<SecurityApiResponse<{ jobId: string; total: number; accepted: number; rejected: number; status: string }>>(`/api/security/imports/${encodeURIComponent(jobId)}/process`, { method: "POST" });
}

export async function exportSecurityCsv(input: { entityType: string; fields?: string[]; rowLimit?: number; idempotencyKey: string }) {
  const response = await fetch("/api/security/exports", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as SecurityApiResponse<unknown> | null;
    throw new Error(body?.error?.message ?? `Security service returned ${response.status}.`);
  }
  return { blob: await response.blob(), jobId: response.headers.get("X-Export-Job-Id") };
}

export async function revokeSecuritySession(sessionId: string) {
  return request<SecurityApiResponse<{ sessionId: string; revoked: boolean }>>(`/api/security/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
}

export async function createErasureRequest(input: { recordId: string; lawfulBasis: string }) {
  return request<SecurityApiResponse<{ id: string; status: string }>>("/api/security/privacy", { method: "POST", body: JSON.stringify(input) });
}

export async function fulfillErasureRequest(id: string) {
  return request<SecurityApiResponse<{ requestId: string; recordId: string; anonymized: boolean }>>(`/api/security/privacy/${encodeURIComponent(id)}`, { method: "POST" });
}
