import { securityDataProvider } from "../config/provider";
import { createMockSecurityRepository } from "./mock/mock-security-repository";
import type { SecurityRepository } from "./security-repository";

export function createSecurityRepository(): SecurityRepository {
  if (securityDataProvider === "mock") return createMockSecurityRepository();
  throw new Error(`The ${securityDataProvider} security data adapter is not configured.`);
}
