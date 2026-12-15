import { RiShieldKeyholeLine } from "@remixicon/react";

export function LeadAccessDenied() {
  return <main className="ld-access-denied" role="alert">
    <div className="ld-access-denied-content">
      <div className="ld-access-denied-art" aria-hidden="true"><span /><RiShieldKeyholeLine /></div>
      <h1 className="text-title-2-medium text-text-primary">This Lead Isn&apos;t Assigned to You</h1>
      <p className="text-body-regular text-text-secondary">You don&apos;t have permission to access this lead. Please contact your administrator or the lead owner if you believe this is a mistake.</p>
      <small className="text-caption-1-medium text-text-tertiary">Secure CRM Access</small>
    </div>
  </main>;
}
