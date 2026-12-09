#!/usr/bin/env node
/**
 * Repairs a database where migration 0007 was skipped (or cannot apply).
 *
 *   node scripts/repair-db.mjs
 *
 * Why: 0007's journal timestamp is older than 0006's, so Drizzle skips it on a
 * database that already has 0006. And when 0007 is pending on an existing
 * database, it fails because new enum values are used in the same transaction.
 *
 * Safe to run more than once. Back up the database first.
 * Reads DATABASE_URL from the shell, then .env.local, then .env.
 */
import { readFileSync } from "node:fs";

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // File missing: fine.
  }
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");

const target = new URL(url);
console.log(`Repairing database ${target.pathname.slice(1)} at ${target.hostname}:${target.port || 5432}`);

const sql = postgres(url, { max: 1, onnotice() {} });

try {
  const [{ ready }] = await sql`select to_regtype('public.complaint_status') is not null as ready`;
  if (!ready) throw new Error("This database has no Well Watch tables. Check DATABASE_URL.");

  // 1. Each of these commits on its own, so later steps may use the values.
  for (const value of ["accepted", "denied", "in_progress", "completed"]) {
    await sql.unsafe(`ALTER TYPE public.complaint_status ADD VALUE IF NOT EXISTS '${value}'`);
  }

  // 2. Apply any other migrations that are still pending.
  await migrate(drizzle(sql), { migrationsFolder: "db/migrations" });

  // 3. Add whatever 0007 would have added and is still missing.
  const statements = readFileSync("db/migrations/0007_complaint_workflow.sql", "utf8")
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("ALTER TYPE"));

  await sql.begin(async (tx) => {
    const [{ has }] = await tx`
      select exists(select 1 from pg_constraint where conname = 'complaints_assigned_partner_fk') as has`;
    for (const statement of statements) {
      if (has && statement.includes("complaints_assigned_partner_fk")) continue;
      await tx.unsafe(statement);
    }
  });

  console.log("Done. Reload the Complaints and Needs review pages.");
} finally {
  await sql.end();
}
