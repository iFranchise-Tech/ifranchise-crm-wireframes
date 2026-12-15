import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getGoogleIntegrationConfig } from "@/config/integrations.google";
import { encryptGoogleToken } from "./token-crypto";
import { saveGoogleCalendarIntegration } from "./postgres";
import type { UserCalendarIntegration } from "./types";

type GoogleTokenResponse = { access_token: string; expires_in: number; refresh_token?: string; scope?: string; token_type: string };
type GoogleProfile = { email?: string; verified_email?: boolean };
type OAuthState = { userId: string; workspaceId: string; nonce: string; expiresAt: number };

function stateKey(): Buffer {
  const key = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!key || Buffer.from(key, "base64").length !== 32) throw new Error("Google integration encryption is not configured.");
  return createHmac("sha256", Buffer.from(key, "base64")).update("ifranchise-google-oauth-state-v1").digest();
}

export function createOAuthState(userId: string, workspaceId: string): string {
  const payload = Buffer.from(JSON.stringify({ userId, workspaceId, nonce: randomBytes(24).toString("base64url"), expiresAt: Date.now() + 10 * 60_000 } satisfies OAuthState)).toString("base64url");
  const signature = createHmac("sha256", stateKey()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyOAuthState(state: string, userId: string, workspaceId: string): boolean {
  const [payload, signature, ...extra] = state.split(".");
  if (!payload || !signature || extra.length) return false;
  const expected = createHmac("sha256", stateKey()).update(payload).digest();
  let actual: Buffer;
  try { actual = Buffer.from(signature, "base64url"); } catch { return false; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthState;
    return parsed.userId === userId && parsed.workspaceId === workspaceId && parsed.expiresAt > Date.now() && typeof parsed.nonce === "string";
  } catch { return false; }
}

export function buildGoogleAuthorizationUrl(state: string, requestedScopes?: readonly string[]): URL {
  const config = getGoogleIntegrationConfig();
  if (!config) throw new Error("Google OAuth credentials or redirect URI are not configured.");
  const scopes = requestedScopes ?? config.scopes;
  if (!scopes.length || scopes.some(scope => !config.scopes.includes(scope))) throw new Error("The requested Google scope is not configured for this application.");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code", scope: scopes.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state }).toString();
  return url;
}

async function postGoogleForm(url: string, values: Record<string, string>): Promise<Response> {
  return fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(values), cache: "no-store" });
}

export async function exchangeGoogleAuthorizationCode(input: { code: string; userId: string; workspaceId: string }): Promise<UserCalendarIntegration> {
  const config = getGoogleIntegrationConfig();
  if (!config) throw new Error("Google OAuth credentials or redirect URI are not configured.");
  const tokenResponse = await postGoogleForm("https://oauth2.googleapis.com/token", {
    code: input.code, client_id: config.clientId, client_secret: config.clientSecret,
    redirect_uri: config.redirectUri, grant_type: "authorization_code",
  });
  const tokenBody = await tokenResponse.json() as Partial<GoogleTokenResponse> & { error?: string };
  if (!tokenResponse.ok || !tokenBody.access_token || !tokenBody.expires_in) throw new Error("Google authorization code exchange failed.");
  const grantedScopes = new Set((tokenBody.scope ?? "").split(" "));
  if (!config.scopes.every(scope => grantedScopes.has(scope))) throw new Error("The Google account did not grant all required Calendar permissions.");
  const profileResponse = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { authorization: `Bearer ${tokenBody.access_token}` }, cache: "no-store" });
  if (!profileResponse.ok) throw new Error("Could not read the connected Google account email.");
  const profile = await profileResponse.json() as GoogleProfile;
  if (!profile.email || profile.verified_email === false) throw new Error("Google did not return a verified account email.");
  return saveGoogleCalendarIntegration({
    userId: input.userId, workspaceId: input.workspaceId, status: "connected",
    accountType: profile.email.toLowerCase().endsWith("@gmail.com") ? "personal_gmail" : "google_workspace",
    providerEmail: profile.email, accessTokenCiphertext: encryptGoogleToken(tokenBody.access_token),
    refreshTokenCiphertext: tokenBody.refresh_token ? encryptGoogleToken(tokenBody.refresh_token) : null,
    tokenExpiresAt: new Date(Date.now() + tokenBody.expires_in * 1000).toISOString(),
    grantedScopes: [...grantedScopes].filter(scope => config.scopes.includes(scope)),
  });
}

export async function revokeGoogleToken(token: string): Promise<void> {
  const response = await postGoogleForm("https://oauth2.googleapis.com/revoke", { token });
  if (!response.ok) throw new Error("Google token revocation failed.");
}
