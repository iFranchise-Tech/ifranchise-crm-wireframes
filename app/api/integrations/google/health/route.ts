export const dynamic = "force-dynamic";
export async function GET() {
  let redirectValid = false;
  try {
    const value = process.env.GOOGLE_REDIRECT_URI;
    if (value) {
      const redirect = new URL(value);
      redirectValid = redirect.protocol === "https:" || redirect.hostname === "localhost";
    }
  } catch { /* report as unavailable */ }
  const required = ["CLERK_SECRET_KEY", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "DATABASE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "GOOGLE_TOKEN_ENCRYPTION_KEY"];
  const missing = required.filter(name => !process.env[name]);
  const key = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (key && Buffer.from(key, "base64").length !== 32 && !missing.includes("GOOGLE_TOKEN_ENCRYPTION_KEY")) missing.push("GOOGLE_TOKEN_ENCRYPTION_KEY (must be base64 for 32 bytes)");
  if (process.env.GOOGLE_REDIRECT_URI && !redirectValid) missing.push("GOOGLE_REDIRECT_URI (must be HTTPS outside localhost)");
  let webhookReady = false;
  try { webhookReady = Boolean(process.env.GOOGLE_WEBHOOK_URI && new URL(process.env.GOOGLE_WEBHOOK_URI).protocol === "https:" && process.env.CRON_SECRET); } catch { /* report not ready */ }
  return Response.json({ ready: missing.length === 0 && redirectValid, twoWayReady: webhookReady, missing, redirectUri: process.env.GOOGLE_REDIRECT_URI ?? null, redirectUriValid: redirectValid }, { headers: { "cache-control": "no-store" } });
}
