"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSecurityWorkspace } from "../api/security-api";
import { securityGroups } from "../data";
import type { SecurityDataset, SecurityOverview, SecuritySection } from "../types";

const dataSections = securityGroups.flatMap(group => group.sections.filter((section): section is Exclude<SecuritySection, "Overview"> => section !== "Overview"));
const emptyDataset = Object.fromEntries(dataSections.map(section => [section, []])) as unknown as SecurityDataset;

export function useSecurityData() {
  const [records, setRecords] = useState<SecurityDataset>(emptyDataset);
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [allowedSections, setAllowedSections] = useState<SecuritySection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getSecurityWorkspace();
      setRecords(response.records);
      setOverview(response.overview);
      setAllowedSections(["Overview", ...response.allowedSections]);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load security data.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const visibleGroups = useMemo(() => {
    if (!overview && error) return securityGroups;
    return securityGroups.map(group => ({ ...group, sections: group.sections.filter(section => allowedSections.includes(section)) })).filter(group => group.sections.length > 0);
  }, [allowedSections, error, overview]);
  return { records, overview, allowedSections, visibleGroups, loading, error, refresh };
}
