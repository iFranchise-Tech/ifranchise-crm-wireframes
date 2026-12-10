export type SecurityDataProvider = "mock" | "supabase" | "api";

/** Only mock mode is currently shipped. External adapters must be registered before selecting them. */
export const securityDataProvider: SecurityDataProvider =
  process.env.NEXT_PUBLIC_SECURITY_DATA_PROVIDER === "supabase" || process.env.NEXT_PUBLIC_SECURITY_DATA_PROVIDER === "api"
    ? process.env.NEXT_PUBLIC_SECURITY_DATA_PROVIDER
    : "mock";

export const securityIntegrationReadiness = {
  mock: "Available · changes persist in this browser",
  supabase: "Adapter contract ready · connection not configured",
  api: "Adapter contract ready · connection not configured",
} as const;

export const mockStorageKey = "ifranchise.security.mock.v1";
