import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("Set DATABASE_URL before running the Google Calendar migration.");
const migrationsPath = new URL("../modules/meetings/integrations/migrations/", import.meta.url);
const migrationFiles = (await readdir(fileURLToPath(migrationsPath))).filter(name => /^\d+.*\.sql$/.test(name)).sort();
if (!migrationFiles.length) throw new Error("No Google Calendar migrations were found.");
const migrations = await Promise.all(migrationFiles.map(async name => ({ name, sql: await readFile(new URL(name, migrationsPath), "utf8") })));
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
const client = await pool.connect();
try {
  await client.query("CREATE TABLE IF NOT EXISTS google_calendar_schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  for (const migration of migrations) {
    await client.query("BEGIN");
    const applied = await client.query("SELECT 1 FROM google_calendar_schema_migrations WHERE name=$1", [migration.name]);
    if (applied.rowCount) {
      await client.query("COMMIT");
      process.stdout.write(`Skipped ${migration.name} (already applied).\n`);
      continue;
    }
    await client.query(migration.sql);
    await client.query("INSERT INTO google_calendar_schema_migrations (name) VALUES ($1)", [migration.name]);
    await client.query("COMMIT");
    process.stdout.write(`Applied ${migration.name}.\n`);
  }
  process.stdout.write("Google Calendar integration schema is current.\n");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  client.release();
  await pool.end();
}
