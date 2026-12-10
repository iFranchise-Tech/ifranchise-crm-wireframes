import test from "node:test";
import assert from "node:assert/strict";
import { canAccessMockSection, evaluateMockPermission, exportCsv, mergeDuplicateRecords, parseCsv, prepareCsvImport, validateRecord } from "../modules/security/services/security-service.ts";
import { createMockSecurityRepository } from "../modules/security/repositories/mock/mock-security-repository.ts";

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

test("CSV parser handles quoted commas, quotes, and line breaks", () => {
  assert.deepEqual(parseCsv('Name,Notes\r\n"Rao, Ananya","called ""twice""\nthis week"'), [["Name", "Notes"], ["Rao, Ananya", 'called "twice"\nthis week']]);
  assert.throws(() => parseCsv('Name,Email\n"unfinished,a@example.com'), /unclosed/);
});

test("CSV import validates headers and rows and identifies normalized contact duplicates", () => {
  const preview = prepareCsvImport('Name,Email,Phone\nNew Contact,new@example.com,+91 99999 00000\nExisting,ANANYA.RAO@example.com,\n,broken,+91 12345 67890', [{ id: "CON-1", Name: "Ananya", Email: "ananya.rao@example.com", Phone: "+91 98765 10234" }]);
  assert.deepEqual(preview.validRowNumbers, [2, 3]);
  assert.deepEqual(preview.duplicateRows, [3]);
  assert.equal(preview.invalidRows[0].row, 4);
  assert.throws(() => prepareCsvImport('Email,Phone\na@example.com,123'), /Name/);
  assert.throws(() => prepareCsvImport('Name,Name\nA,B'), /unique/);
});

test("CSV export quotes cells and neutralizes formula-leading values", () => {
  const csv = exportCsv([{ id: "1", Name: "=SUM(A1:A2)", Note: "line, one" }], ["Name", "Note"]);
  assert.equal(csv, 'Name,Note\r\n\'=SUM(A1:A2),"line, one"');
});

test("mock permission previews match role grants and section visibility", () => {
  assert.equal(evaluateMockPermission("CEO / Super Admin", "delete"), true);
  assert.equal(evaluateMockPermission("MIS / Operations", "delete"), false);
  assert.equal(canAccessMockSection("MIS / Operations", "Data Synchronization"), true);
  assert.equal(canAccessMockSection("Brand Representative", "Security Incidents"), false);
});

test("directory and incident validation report required and malformed values", () => {
  assert.deepEqual(validateRecord("Data Directory", { id: "", Name: "", Email: "not-an-email" }), ["Name is required.", "Enter a valid email address."]);
  assert.deepEqual(validateRecord("Security Incidents", { id: "", Type: "", Description: "" }), ["Incident type is required.", "Incident description is required."]);
});

test("mock repository persists edits, writes audit rows, protects audit logs, and resets", async () => {
  globalThis.window = { localStorage: storage() };
  const first = createMockSecurityRepository();
  const records = await first.load();
  const row = await first.create("Data Directory", { id: "", Entity: "Contacts", Name: "Test User", Email: "test@example.com", Status: "Active" }, { id: "AUD-test", actor: "CEO / Super Admin", action: "Created", section: "Data Directory", recordId: "new", at: "2026-12-10T00:00:00.000Z", outcome: "Succeeded" });
  assert.match(row.id, /^CON-/);
  const persisted = globalThis.window.localStorage.getItem("ifranchise.security.mock.v1");
  assert.ok(persisted);
  assert.equal(persisted.includes("test@example.com"), false);
  assert.equal(persisted.includes("Test User"), false);
  const second = createMockSecurityRepository();
  assert.ok((await second.load())["Data Directory"].some(item => item.id === row.id));
  assert.ok((await second.load())["Audit Logs"].some(item => item.id === "AUD-test"));
  const page = await second.query({ section: "Data Directory", search: "Sample contact", page: 1, pageSize: 2, sort: { field: "id", direction: "asc" } });
  assert.equal(page.items.length, 2);
  assert.equal(page.total, records["Data Directory"].filter(item => item.Entity === "Contacts").length + 1);
  await assert.rejects(() => second.update("Audit Logs", records["Audit Logs"][0].id, { Action: "tamper" }, { id: "AUD-x", actor: "CEO / Super Admin", action: "tamper", section: "Audit Logs", recordId: "x", at: "2026-12-10T00:00:00.000Z", outcome: "Succeeded" }), /read-only/);
  const reset = await second.reset();
  assert.equal(reset["Data Directory"].length, records["Data Directory"].length);
  assert.equal(reset["Audit Logs"].length, records["Audit Logs"].length);
  delete globalThis.window;
});

test("duplicate merge retains both histories, marks the secondary, and records a merge", async () => {
  globalThis.window = { localStorage: storage() };
  const repository = createMockSecurityRepository();
  const records = await repository.load();
  const pair = records["Duplicate Management"][0];
  const result = await mergeDuplicateRecords(repository, "CEO / Super Admin", pair, "CON-18420");
  const after = await repository.load();
  assert.match(result.Relationships, /14 activities/);
  assert.match(result.Relationships, /6 activities/);
  assert.equal(after["Data Directory"].find(row => row.id === "CON-20183").Status, "Merged");
  assert.equal(after["Duplicate Management"].find(row => row.id === pair.id).Status, "Merged");
  assert.ok(after["Data Merge & Corrections"].some(row => row.Status === "Completed" && row.Primary === "CON-18420"));
  delete globalThis.window;
});
