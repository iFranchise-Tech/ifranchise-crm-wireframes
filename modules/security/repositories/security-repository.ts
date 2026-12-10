import type { AuditEntry, DataSection, SecurityDataset, SecurityPage, SecurityQuery, SecurityRecord } from "../types";

export type SecurityRepository = {
  load(): Promise<SecurityDataset>;
  query(request: SecurityQuery): Promise<SecurityPage<SecurityRecord>>;
  create(section: DataSection, record: SecurityRecord, audit: AuditEntry): Promise<SecurityRecord>;
  update(section: DataSection, id: string, changes: Partial<SecurityRecord>, audit: AuditEntry): Promise<SecurityRecord>;
  remove(section: DataSection, id: string, audit: AuditEntry): Promise<void>;
  appendAudit(entry: AuditEntry): Promise<void>;
  reset(): Promise<SecurityDataset>;
};

export type SecurityRepositoryFactory = () => SecurityRepository;
