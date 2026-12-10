"use client";

import dynamic from "next/dynamic";

const SecurityWorkspace = dynamic(
  () => import("@/modules/security/components/security-workspace").then(module => module.SecurityWorkspace),
  { loading: () => <div className="grid min-h-48 place-items-center text-body-regular text-text-secondary" role="status">Loading Data Management &amp; Security…</div> },
);

export function SecurityRoute({ view }: { view: string }) {
  return <SecurityWorkspace view={view} />;
}
