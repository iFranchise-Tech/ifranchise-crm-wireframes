"use client";

import dynamic from "next/dynamic";

function WorkspaceLoading() {
  return <div className="grid min-h-48 place-items-center text-body-regular text-text-secondary" role="status">Loading workspace…</div>;
}

const ProductivityWorkspace = dynamic(
  () => import("@/modules/productivity/components/productivity-workspace").then(module => module.ProductivityWorkspace),
  { loading: WorkspaceLoading },
);
const ReportsWorkspace = dynamic(
  () => import("@/modules/finance/components/reports-workspace").then(module => module.ReportsWorkspace),
  { loading: WorkspaceLoading },
);
const CallingWorkspace = dynamic(
  () => import("@/modules/calling/components/calling-workspace").then(module => module.CallingWorkspace),
  { loading: WorkspaceLoading },
);

export function ModuleWorkspaceRoute({ id, view }: { id: string; view: string }) {
  if (id === "productivity") return <ProductivityWorkspace view={view} />;
  if (id === "reports") return <ReportsWorkspace view={view} />;
  if (id === "calling") return <CallingWorkspace view={view} />;
  return null;
}
