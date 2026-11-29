/**
 * Security & RLS verification script for Supabase Free deployment.
 * Usage:
 *   node scripts/verify-supabase-security.mjs
 * Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env.local or env vars.
 */
import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.resolve(".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const url = (process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || "";

if (!url || !anonKey || url.includes("YOUR_PROJECT_REF")) {
  console.error(
    "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment or .env.local."
  );
  process.exit(1);
}

const headers = {
  apikey: anonKey,
  Authorization: `Bearer ${anonKey}`,
  "Content-Type": "application/json",
};

const checks = [];

async function check(name, fn) {
  try {
    const result = await fn();
    checks.push({ name, passed: true, detail: result });
  } catch (err) {
    checks.push({ name, passed: false, detail: err.message });
  }
}

// 1. Anon CAN read current published revision
await check("Public anon can read current published revision", async () => {
  const res = await fetch(
    `${url}/rest/v1/presentation_revisions?select=version_number,is_current`,
    { headers }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
  if (!Array.isArray(data) || data.length > 1) {
    throw new Error(`Expected <= 1 current revision, got ${data.length}`);
  }
  if (data[0] && data[0].is_current !== true) {
    throw new Error("Non-current revision leaked to anon!");
  }
  return `rows=${data.length}`;
});

// 2. Anon CANNOT read draft_members
await check("Public anon blocked from reading draft_members", async () => {
  const res = await fetch(`${url}/rest/v1/draft_members?select=*`, { headers });
  const data = await res.json().catch(() => null);
  if (res.ok && Array.isArray(data) && data.length > 0) {
    throw new Error(`Leaked ${data.length} draft rows to anon!`);
  }
  return `HTTP ${res.status} (rows=${Array.isArray(data) ? data.length : 0})`;
});

// 3. Anon CANNOT read admin_users
await check("Public anon blocked from reading admin_users", async () => {
  const res = await fetch(`${url}/rest/v1/admin_users?select=*`, { headers });
  const data = await res.json().catch(() => null);
  if (res.ok && Array.isArray(data) && data.length > 0) {
    throw new Error(`Leaked ${data.length} admin rows to anon!`);
  }
  return `HTTP ${res.status}`;
});

// 4. Anon CANNOT insert into draft_members
await check("Public anon blocked from inserting into draft_members", async () => {
  const res = await fetch(`${url}/rest/v1/draft_members`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      team_id: "xiii",
      full_name: "Unauthorized Test",
      display_order: 999,
    }),
  });
  if (res.ok) throw new Error("Anon insert unexpectedly succeeded!");
  return `Blocked HTTP ${res.status}`;
});

// 5. Anon CANNOT update teams
await check("Public anon blocked from updating teams", async () => {
  const res = await fetch(`${url}/rest/v1/teams?id=eq.xiii`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ leader_primary: "Hacked" }),
  });
  if (res.status >= 200 && res.status < 300) {
    // PostgREST returns 204/200 with 0 affected rows under RLS; check via Prefer: return=representation
    const resRep = await fetch(`${url}/rest/v1/teams?id=eq.xiii`, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({ leader_primary: "Hacked" }),
    });
    const rows = await resRep.json().catch(() => []);
    if (Array.isArray(rows) && rows.length > 0) {
      throw new Error("Anon update modified team row!");
    }
  }
  return `Blocked HTTP ${res.status}`;
});

// 6. Anon CANNOT invoke publish_draft or rollback_to_revision RPCs
await check("Public anon blocked from publish_draft RPC", async () => {
  const res = await fetch(`${url}/rest/v1/rpc/publish_draft`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_notes: "unauthorized" }),
  });
  if (res.ok) throw new Error("Anon publish_draft RPC succeeded!");
  return `Blocked HTTP ${res.status}`;
});

console.table(checks);
const failed = checks.filter((c) => !c.passed);
if (failed.length > 0) process.exit(1);
