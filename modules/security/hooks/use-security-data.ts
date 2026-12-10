"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { securityDataProvider } from "../config/provider";
import { createSecurityRepository } from "../repositories/factory";
import { makeAuditEntry, validateRecord } from "../services/security-service";
import type { DataSection, SecurityDataset, SecurityProfile, SecurityRecord } from "../types";

const emptyDataset = {} as SecurityDataset;

export function useSecurityData(actor: SecurityProfile) {
  const repository = useMemo(() => createSecurityRepository(), []);
  const [records, setRecords] = useState<SecurityDataset>(emptyDataset);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setRecords(await repository.load()); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load security records."); }
    finally { setLoading(false); }
  }, [repository]);

  useEffect(() => { void refresh(); }, [refresh]);

  const create = useCallback(async (section: DataSection, record: SecurityRecord, action = "Created") => {
    const errors = validateRecord(section, record);
    if (errors.length) throw new Error(errors.join(" "));
    const saved = await repository.create(section, record, makeAuditEntry(actor, section, record.id || section, action, undefined, record));
    setRecords(await repository.load());
    return saved;
  }, [actor, repository]);

  const update = useCallback(async (section: DataSection, id: string, changes: Partial<SecurityRecord>, action = "Updated") => {
    const before = records[section]?.find(row => row.id === id);
    const after = before ? { ...before, ...changes, id } as SecurityRecord : undefined;
    const errors = validateRecord(section, after ?? changes);
    if (errors.length) throw new Error(errors.join(" "));
    const updated = await repository.update(section, id, changes, makeAuditEntry(actor, section, id, action, before, after));
    setRecords(await repository.load());
    return updated;
  }, [actor, records, repository]);

  const remove = useCallback(async (section: DataSection, id: string) => {
    const before = records[section]?.find(row => row.id === id);
    await repository.remove(section, id, makeAuditEntry(actor, section, id, "Deleted", before));
    setRecords(await repository.load());
  }, [actor, records, repository]);

  const log = useCallback(async (section: DataSection, id: string, action: string, outcome: "Succeeded" | "Rejected" = "Succeeded") => {
    await repository.appendAudit({ ...makeAuditEntry(actor, section, id, action), outcome });
    setRecords(await repository.load());
  }, [actor, repository]);

  const reset = useCallback(async () => { setRecords(await repository.reset()); setError(""); }, [repository]);

  return { records, loading, error, refresh, create, update, remove, log, reset, provider: securityDataProvider };
}
