import { readFile } from "node:fs/promises";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("Set DATABASE_URL before running the security platform migration.");
const sql = await readFile(new URL("../modules/security/migrations/001_security_platform.sql", import.meta.url), "utf8");
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
const client = await pool.connect();
try {
  await client.query("SELECT pg_advisory_lock(hashtext('ifranchise:security-platform:migration'))");
  await client.query("CREATE TABLE IF NOT EXISTS security_schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const name = "001_security_platform.sql";
  const applied = await client.query("SELECT 1 FROM security_schema_migrations WHERE name=$1", [name]);
  if (applied.rowCount) process.stdout.write(`Skipped ${name} (already applied).\n`);
  else {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("INSERT INTO security_schema_migrations (name) VALUES ($1)", [name]);
    await client.query("COMMIT");
    process.stdout.write(`Applied ${name}.\n`);
  }
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.query("SELECT pg_advisory_unlock(hashtext('ifranchise:security-platform:migration'))").catch(() => undefined);
  client.release();
  await pool.end();
}
