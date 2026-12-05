import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, connectDb } from './env.js';

/* Creates the expenses tables, helpers, policies and triggers on the Supabase project from .env (schema.sql).
   The platform schema (ciam.sql, shared.sql) must already be applied; the guard at the top of schema.sql says so if not. */
const db = await connectDb();
await db.query(readFileSync(join(ROOT, 'supabase', 'schema.sql'), 'utf8'));
const { rows } = await db.query("select count(*)::int as policies from pg_policies where (schemaname = 'expenses' and tablename in ('members','events','event_access','expenses','settlements')) or (schemaname = 'public' and tablename = 'profiles')");
console.log(`Schema ready (${rows[0].policies} policies)`);
await db.end();
