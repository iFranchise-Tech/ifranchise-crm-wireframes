import type { IconName } from "@/modules/auth/components/icon";

export const moduleCategories = ["All modules", "Sales & relationships", "Business operations", "Platform & governance"] as const;
export type ModuleCategory = typeof moduleCategories[number];

export type CrmModule = { id: string; name: string; icon: IconName; section: string; description: string; scope: string[]; category: "Sales & relationships" | "Business operations" | "Platform & governance" };

// Scope follows CRM PRODUCT.pdf sections 02–17. Implemented workspaces replace the scope summary at their module route.
export const crmModules: CrmModule[] = [
  { id: "roles", name: "User Roles & Permissions", icon: "users", section: "02", category: "Platform & governance", description: "The right access for every person, team and brand.", scope: ["Role, department and team access", "Record, field and action permissions", "Account lifecycle and access history"] },
  { id: "leads", name: "Lead Management", icon: "user", section: "03", category: "Sales & relationships", description: "A complete view of contacts, enquiries and opportunities.", scope: ["Franchise and brand expansion enquiries", "Duplicate review and source attribution", "Contact history and manual activity logging"] },
  { id: "assignment", name: "Lead Assignment & Distribution", icon: "route", section: "04", category: "Sales & relationships", description: "Clear ownership from the first enquiry to the next handoff.", scope: ["Coordinator and manager allocation", "Lead assignment and reassignment", "Ownership history and assignment reporting"] },
  { id: "pipeline", name: "Sales Pipeline Management", icon: "layers", section: "05", category: "Sales & relationships", description: "Every opportunity, with a defined path to closure.", scope: ["Defined stages and transition rules", "Meeting and payment prerequisites", "Stage history, lost reasons and authorized reopening"] },
  { id: "meetings", name: "Meetings & Follow-ups", icon: "calendar", section: "06", category: "Sales & relationships", description: "Keep conversations, commitments and next steps connected.", scope: ["Manager, brand and follow-up meetings", "Google Calendar and Google Meet integration", "Minutes of Meeting, reminders and activity follow-ups"] },
  { id: "marketing", name: "Marketing & Meta Integration", icon: "megaphone", section: "07", category: "Sales & relationships", description: "Connect campaign activity with real business outcomes.", scope: ["Meta Lead Ads and campaign attribution", "Conversions API event delivery and monitoring", "Marketing performance and source reporting"] },
  { id: "calling", name: "Calling Management", icon: "phone", section: "08", category: "Sales & relationships", description: "Calling activity with context, history and oversight.", scope: ["Incoming and outgoing call activity", "Recordings where technically and legally supported", "Authorized activity review and calling reports"] },
  { id: "brands", name: "Brand Portal", icon: "building", section: "11", category: "Sales & relationships", description: "A focused workspace for each franchise brand.", scope: ["Brand-specific opportunity visibility", "Brand meetings, feedback and approved documents", "Brand-level reports and strict data isolation"] },
  { id: "reports", name: "Reports & MIS", icon: "chart", section: "12", category: "Business operations", description: "Trusted reporting across teams, channels and performance.", scope: ["Sales, marketing, calling and finance reporting", "Employee and team performance", "Date filters, controlled exports and read-only MIS access"] },
  { id: "productivity", name: "Employee Productivity", icon: "clock", section: "13", category: "Business operations", description: "Understand availability, schedules and recorded activity.", scope: ["Employee availability and work schedules", "Breaks, lunch and meeting-aware adjustments", "Daily activity summaries and team reporting"] },
  { id: "administration", name: "IT & System Administration", icon: "settings", section: "15", category: "Platform & governance", description: "The controls that keep the organization running.", scope: ["Employee accounts, roles and brand configuration", "Integration, device and application monitoring", "Technical logs, backups and configuration audit history"] },
  { id: "notifications", name: "Notifications & Automation", icon: "bell", section: "16", category: "Platform & governance", description: "Timely updates, grounded in meaningful business events.", scope: ["In-app notifications and approved message templates", "Assignment, meeting, follow-up and financial alerts", "Automation rules, delivery history and controlled retries"] },
  { id: "security", name: "Data Management & Security", icon: "database", section: "17", category: "Platform & governance", description: "Protect business data throughout its lifecycle.", scope: ["Server-side authentication and access control", "Protected files, data integrity and audit trails", "Database security, backup and recovery"] },
];

type ModuleCard = Pick<CrmModule, "id" | "name" | "icon" | "section" | "category" | "description"> & { href: string; available: boolean };

export const moduleCards: ModuleCard[] = [
  { id: "authentication", name: "Authentication", icon: "lock", section: "01", category: "Platform & governance", description: "Sign-in, recovery and account access. Every screen, in one place.", href: "/library/authentication/sign-in", available: true },
  ...crmModules.map(module => ({ ...module, href: module.id === "pipeline" ? "/library/modules/pipeline" : `/library/modules/${module.id}`, available: ["meetings", "roles", "leads", "brands", "assignment", "pipeline", "marketing", "calling", "notifications", "administration", "security", "productivity", "reports"].includes(module.id) })),
];
