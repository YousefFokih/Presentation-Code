# Cloudflare Workers Free + D1 — 12-Month \$0 Architecture Evaluation

**Evaluation Date:** 2026-11-29  
**Mode:** Phase 1 — Investigation Only (zero source, schema, or account changes made)  
**Target:** Operate the entire `A3LMY100` presentation website (public presentation, API, database, admin authentication, draft/publish, revision rollback, backups) for **12 consecutive months at \$0 total cost**.

---

## 1. Current Architecture Audit (Supabase + GitHub Pages)

### A. Static Frontend Hosting
- **Host:** GitHub Pages via [.github/workflows/deploy.yml](file:///e:/Presentation/Presentation%20Code/.github/workflows/deploy.yml) under base path `/Presentation-Code/` ([vite.config.js](file:///e:/Presentation/Presentation%20Code/vite.config.js)).
- **Public App:** [src/App.jsx](file:///e:/Presentation/Presentation%20Code/src/App.jsx), [src/main.jsx](file:///e:/Presentation/Presentation%20Code/src/main.jsx), [public/sw.js](file:///e:/Presentation/Presentation%20Code/public/sw.js), [public/manifest.webmanifest](file:///e:/Presentation/Presentation%20Code/public/manifest.webmanifest). Uses `fetch()` in [src/services/publicRoster.js](file:///e:/Presentation/Presentation%20Code/src/services/publicRoster.js) (no `@supabase/supabase-js` in public bundle).
- **Admin App:** Separate Vite MPA entry [admin/index.html](file:///e:/Presentation/Presentation%20Code/admin/index.html) → [src/admin/main.jsx](file:///e:/Presentation/Presentation%20Code/src/admin/main.jsx) → [src/admin/AdminApp.jsx](file:///e:/Presentation/Presentation%20Code/src/admin/AdminApp.jsx).

### B. Complete Inventory of Existing Supabase Dependencies

| Category | Exact Current Implementation | Source Location |
| :--- | :--- | :--- |
| **NPM Package** | `@supabase/supabase-js` (`^2.119.2`) | [package.json](file:///e:/Presentation/Presentation%20Code/package.json#L12) |
| **Env Variables** | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | [.env.example](file:///e:/Presentation/Presentation%20Code/.env.example), [supabaseClient.js](file:///e:/Presentation/Presentation%20Code/src/services/supabaseClient.js#L3-L4), [publicRoster.js](file:///e:/Presentation/Presentation%20Code/src/services/publicRoster.js#L5-L6) |
| **Database Tables** | `public.admin_users`, `public.teams`, `public.draft_members`, `public.presentation_revisions` + partial unique index `one_current_revision_idx` | [supabase/schema.sql](file:///e:/Presentation/Presentation%20Code/supabase/schema.sql#L9-L72) |
| **PostgreSQL Functions / RPCs** | `is_admin()`, `build_draft_snapshot()`, `save_team_draft(text, text, text, jsonb)`, `publish_draft(text)`, `rollback_to_revision(uuid, text)` | [supabase/schema.sql](file:///e:/Presentation/Presentation%20Code/supabase/schema.sql#L16-L433) |
| **Seed Script** | `supabase/seed.sql` (5 teams, 20 `INITIAL_XIII_MEMBERS`, v1 revision) | [supabase/seed.sql](file:///e:/Presentation/Presentation%20Code/supabase/seed.sql) |
| **RLS Policies** | `admin_users_select_admin`, `teams_select_admin`, `teams_update_admin`, `draft_members_all_admin`, `revisions_select_public_current`, `revisions_select_authenticated` | [supabase/schema.sql](file:///e:/Presentation/Presentation%20Code/supabase/schema.sql#L84-L126) |
| **Public Read API Call** | `GET ${SUPABASE_URL}/rest/v1/presentation_revisions?is_current=eq.true&select=version_number,snapshot,created_at&limit=1` (`cache: "no-store"`, `apikey`, `Authorization: Bearer`) | [src/services/publicRoster.js](file:///e:/Presentation/Presentation%20Code/src/services/publicRoster.js#L189-L199) |
| **Draft Preview Auth & Query** | Dynamic `import("./supabaseClient")`, `supabase.auth.getSession()`, `supabase.rpc("is_admin")`, `from("teams").select("*")`, `from("draft_members").select("*")` | [src/services/publicRoster.js](file:///e:/Presentation/Presentation%20Code/src/services/publicRoster.js#L106-L128) |
| **Admin Auth Flow** | `supabase.auth.getSession()`, `onAuthStateChange`, `signInWithPassword({ email, password })`, `signOut()`, `rpc("is_admin")` | [src/admin/AdminApp.jsx](file:///e:/Presentation/Presentation%20Code/src/admin/AdminApp.jsx#L95-L195) |
| **Admin Data & Mutations** | `from("teams").select(...)`, `from("draft_members").select(...)`, `from("presentation_revisions").select(...)`, `rpc("save_team_draft", ...)`, `rpc("publish_draft", ...)`, `rpc("rollback_to_revision", ...)` | [src/admin/AdminApp.jsx](file:///e:/Presentation/Presentation%20Code/src/admin/AdminApp.jsx#L109-L375) |
| **Service Worker Bypass** | Bypasses `url.hostname.endsWith(".supabase.co")` | [public/sw.js](file:///e:/Presentation/Presentation%20Code/public/sw.js#L57) |

---

## 2. Proposed Architecture (GitHub Pages + Cloudflare Workers Free + D1)

### A. System Topology (100% Free)
- **Public Frontend & Admin Static Assets (Unchanged Host):** **GitHub Pages** (`https://<user>.github.io/Presentation-Code/` and `/Presentation-Code/admin/`).
- **Backend API & Auth Layer:** **Cloudflare Worker** deployed to the free `*.workers.dev` subdomain (`https://a3lmy100-api.<subdomain>.workers.dev`).
- **Database:** **Cloudflare D1** (serverless SQLite) bound directly to the Worker (`env.DB`).
- **PWA / Offline Cache:** Existing [public/sw.js](file:///e:/Presentation/Presentation%20Code/public/sw.js) updated to bypass `VITE_API_BASE_URL` (the `.workers.dev` origin) alongside `/Presentation-Code/admin/`, keeping `localStorage` fallback + stale indicator in `publicRoster.js`.

### B. Feature-by-Feature Mapping

| Current Supabase Feature | Cloudflare Workers Free + D1 Equivalent |
| :--- | :--- |
| `GET /rest/v1/presentation_revisions?is_current=eq.true` | `GET /api/published` on Worker → queries D1 `presentation_revisions WHERE is_current = 1 LIMIT 1` with `Cache-Control: no-store` |
| `supabase.auth.signInWithPassword` + `is_admin()` | `POST /api/admin/login` on Worker → verifies admin credentials against Worker secrets (`wrangler secret put`) or D1 `admin_users`, issues short-lived HMAC-SHA256 JWT (`Authorization: Bearer <token>`) |
| `onAuthStateChange` / session expiry | Client validates JWT expiry + Worker middleware verifies HMAC signature & `exp` on every `/api/admin/*` route; `401` returns admin UI to login |
| `GET teams` + `draft_members` + `?preview=draft` | `GET /api/admin/draft` (Bearer-protected) → returns `teams`, `draft_members`, and `revisions` |
| `save_team_draft` RPC (single or multi-team) | `PUT /api/admin/draft` (Bearer-protected) → atomic `env.DB.batch([...])` across all modified teams in one SQLite transaction |
| `publish_draft` RPC | `POST /api/admin/publish` (Bearer-protected) → atomic `env.DB.batch([...])` computing JSON snapshot in SQLite SQL + flipping `is_current` |
| `rollback_to_revision` RPC | `POST /api/admin/rollback` (Bearer-protected) → atomic `env.DB.batch([...])` restoring `teams`/`draft_members` and inserting new current revision |
| `@supabase/supabase-js` (~218 KB chunk) | **Removed completely** — both public & admin use native browser `fetch()`, shrinking admin bundle dramatically |
| `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` | Single public `VITE_API_BASE_URL` (e.g., `https://a3lmy100-api.<subdomain>.workers.dev`) |

---

## 3. Official Documentation & Verified Free Quotas

*All documentation checked on **2026-11-29**:*
- **Cloudflare Workers Pricing & Limits:** `https://developers.cloudflare.com/workers/platform/pricing/` & `https://developers.cloudflare.com/workers/platform/limits/`
- **Cloudflare Workers `workers.dev` Subdomain:** `https://developers.cloudflare.com/workers/configuration/routing/workers-dev/`
- **Cloudflare Workers Web Crypto API:** `https://developers.cloudflare.com/workers/runtime-apis/web-crypto/`
- **Cloudflare D1 Pricing, Limits, Batch, Time Travel & Export:** `https://developers.cloudflare.com/d1/platform/pricing/`, `https://developers.cloudflare.com/d1/platform/limits/`, `https://developers.cloudflare.com/d1/worker-api/d1-database/`, `https://developers.cloudflare.com/d1/reference/time-travel/`, `https://developers.cloudflare.com/d1/best-practices/import-export-data/`
- **Cloudflare Billing & Terms:** `https://developers.cloudflare.com/fundamentals/setup/account/billing/` & `https://www.cloudflare.com/terms/`
- **GitHub Pages Limits:** `https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages`

### Exact Free-Tier Quotas

| Service | Metric | Free Limit | Project Expected Usage |
| :--- | :--- | :--- | :--- |
| **Workers Free** | Requests | **100,000 requests/day** (resets 00:00 UTC) | ~10–1,000/day |
| **Workers Free** | CPU Time | **10 ms CPU time/invocation** | < 1–3 ms for JSON/SQL/HMAC |
| **Workers Free** | Memory / Subrequests | **128 MB** / **50 subrequests/req** / 100 Workers | 1 Worker |
| **Workers Free** | Domain | Free `*.workers.dev` subdomain | 1 Worker route |
| **Cloudflare D1 Free** | Storage | **5 GB total** (max **500 MB/DB**, up to 10 DBs) | < 1 MB |
| **Cloudflare D1 Free** | Rows Read | **5,000,000 rows/day** (rows scanned, resets 00:00 UTC) | ~50–5,000/day |
| **Cloudflare D1 Free** | Rows Written | **100,000 rows/day** (resets 00:00 UTC) | ~0–200/day |
| **Cloudflare D1 Free** | Time Travel | **7 days** point-in-time recovery | Active automatically |
| **GitHub Pages** | Site Size / Bandwidth | **1 GB** hard site limit / **100 GB/month** soft bandwidth | ~1.7 MB site size |

---

## 4. Payment, Billing, Inactivity & Suspension Risks

### A. Payment Card Requirement & Accidental Billing Prevention
- **No Card Required:** Cloudflare Workers Free, `*.workers.dev`, D1 Free, and GitHub Pages (public repo) **do not require a credit/debit card** to create or operate.
- **Avoid Card-Gated Add-ons:** Services like **Cloudflare R2**, **Workers Paid (\$5/mo)**, **Cloudflare Zero Trust / Access** (often prompts for a payment method even on Free seats), or paid domain registration **require a payment method on file**. None of these should be enabled.
- **Hard Cap When Quotas Are Exceeded:**
  - Exceeding 100,000 Workers requests/day or 5M D1 rows read/day or 100k D1 rows written/day **does not trigger automatic billing** when no card is attached and the account is on Workers Free. Requests fail/return errors (HTTP limit / D1 quota error) until **00:00 UTC**, without deleting stored D1 data.
- **How to Prevent Accidental Upgrades:**
  1. Never enter a credit card, debit card, or PayPal method in Cloudflare Billing.
  2. Never upgrade to Workers Paid or enable R2/Queues/Durable Objects (paid).
  3. Set up GitHub repository + Worker script with zero paid bindings in `wrangler.toml`.

### B. Inactivity & Suspension Risks (12-Month Continuity)
- **Cloudflare Workers & D1:** Unlike Supabase Free (which pauses inactive projects after **7 days** of zero API traffic), Cloudflare Workers Free and D1 **do not pause or sleep due to inactivity**. Free accounts do not expire from low traffic.
- **GitHub Pages & GitHub Actions:** Public GitHub Pages sites remain online indefinitely without charges. *(Note: GitHub Actions scheduled workflows disable after 60 days without repo commits, but `push`-triggered deployments and live static hosting stay active.)*
- **No Unconditional 12-Month Legal Guarantee:** Under Cloudflare's Terms / Self-Serve Subscription Agreement, Cloudflare reserves the right to modify, limit, or discontinue Free features or suspend accounts for Terms/Acceptable Use Policy violations. While 12 consecutive months at \$0 is **highly realistic in practice** under normal non-abusive usage, neither Cloudflare nor GitHub provides a contractual 12-month uptime/price guarantee for Free plans.

---

## 5. Security Design (Without Exposing Credentials in Frontend)

1. **No Secrets in Frontend:**
   - The frontend (`dist/` and `dist/admin/`) only receives the public Worker URL (`VITE_API_BASE_URL`).
   - All privileged secrets (`ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` / `ADMIN_TOKEN_SECRET`, `JWT_SIGNING_SECRET`) are stored exclusively inside Cloudflare Worker encrypted secrets (`npx wrangler secret put ...`), never in Git, `.env.local` `VITE_*`, or `wrangler.toml`.
2. **Critical Technical Constraint — Web Crypto PBKDF2 Cap (100,000) & 10ms CPU Limit:**
   - Official Cloudflare Workers runtime (`workerd`) enforces a **hard maximum of 100,000 PBKDF2 iterations** (throws `NotSupportedError` above 100,000) AND Workers Free has a **10ms CPU limit** per invocation (where 100k iterations can approach CPU exhaustion / Error 1102).
   - **Recommended Secure Design Within 10ms CPU:**
     - **Primary recommendation:** Require a high-entropy admin passphrase (≥ 20 characters / random manager-generated password) verified with `PBKDF2-SHA256` at **50,000–100,000 iterations** (benchmarked under `<5ms` CPU in production Worker) **OR** **WebAuthn Passkey / ECDSA P-256** verification (`<1ms` CPU) **plus** D1-backed failed-login throttling (lockout/exponential delay after 5 failed attempts in `auth_attempts` table) so brute-force against 100k iterations is infeasible!
     - On successful login, Worker signs a short-lived (e.g., 2-hour) **HMAC-SHA256 JWT** (`<0.2ms` CPU) containing `{ sub, role: "admin", iat, exp }`.
3. **Cross-Origin Auth (`github.io` → `workers.dev`) — Bearer Token vs. Cookies:**
   - Because GitHub Pages (`*.github.io`) and Workers (`*.workers.dev`) are different top-level sites, modern browsers (especially Safari ITP) block third-party `SameSite=None` cookies.
   - Therefore, `/admin/` must send `Authorization: Bearer <jwt>` (kept in `sessionStorage` or memory, cleared on logout/tab close/401) rather than cross-site cookies, paired with strict CORS (`Access-Control-Allow-Origin: https://<user>.github.io` + `Vary: Origin`, rejecting arbitrary origins on `/api/admin/*` and `/api/published` writes).
4. **`workers.dev` Browser Integrity Check (BIC) Note:**
   - Cloudflare enforces managed Browser Integrity Check on all `*.workers.dev` hostnames and it cannot be disabled on `workers.dev`. Normal browsers (`fetch` from Chrome/Safari/Edge/Firefox) pass BIC cleanly; automated CLI scripts must send standard `User-Agent` headers.
5. **SQL Injection Prevention:**
   - All D1 queries must use prepared statements (`env.DB.prepare("...").bind(...)`), never string interpolation.

---

## 6. Transactional Database Operations in D1

Cloudflare D1 **does not support interactive `BEGIN TRANSACTION` / `COMMIT` blocks** across separate queries; instead, **`env.DB.batch([...])` executes all statements sequentially inside an implicit SQLite transaction** (any failure rolls back the entire batch).

### Proposed SQLite Schema (`d1/schema.sql`)
- `teams (id TEXT PRIMARY KEY, slide_number INTEGER UNIQUE, team_name TEXT, mode TEXT, leader_primary TEXT, leader_secondary TEXT, placeholder_slots INTEGER, display_order INTEGER, updated_at TEXT)`
- `draft_members (id TEXT PRIMARY KEY, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, full_name TEXT CHECK(length(trim(full_name)) BETWEEN 1 AND 120), role_label TEXT CHECK(length(role_label) <= 80), display_order INTEGER, updated_at TEXT, updated_by TEXT)`
- `presentation_revisions (id TEXT PRIMARY KEY, version_number INTEGER UNIQUE, snapshot TEXT NOT NULL, notes TEXT, is_current INTEGER NOT NULL DEFAULT 0 CHECK(is_current IN (0,1)), created_at TEXT, created_by_email TEXT)`
- Partial unique index: `CREATE UNIQUE INDEX one_current_revision_idx ON presentation_revisions(is_current) WHERE is_current = 1;`
- `auth_attempts (key TEXT PRIMARY KEY, count INTEGER, locked_until INTEGER)` (for login rate limiting).

### Atomic Batch Designs
1. **Multi-Team Draft Save & Reassignment (`PUT /api/admin/draft`):**
   - Accepts all modified teams in one payload and executes ONE `env.DB.batch([...])`:
     - `UPDATE teams SET leader_primary = ?, leader_secondary = ?, updated_at = ? WHERE id = ?`
     - `DELETE FROM draft_members WHERE team_id = ?`
     - `INSERT INTO draft_members (...) VALUES (...)` for each member in order.
   - Solves multi-team reassignment atomicity (if Team B fails, Team A's delete also rolls back!).
2. **Atomic Publishing (`POST /api/admin/publish`):**
   - Cannot read in JS and write later safely if concurrent publishes occur; instead compute the JSON snapshot **inside SQLite SQL inside `env.DB.batch()`**:
     1. `UPDATE presentation_revisions SET is_current = 0 WHERE is_current = 1`
     2. `INSERT INTO presentation_revisions (id, version_number, snapshot, notes, is_current, created_at, created_by_email) SELECT ?, COALESCE(MAX(version_number), 0) + 1, json_object('teams', (SELECT COALESCE(json_group_array(json_object(...)), '[]') FROM ...)), ?, 1, ?, ? FROM presentation_revisions`
   - Runs as a single atomic SQLite transaction; `one_current_revision_idx` enforces at most one current version.
3. **Atomic Rollback (`POST /api/admin/rollback`):**
   - Worker reads the immutable historical `snapshot` JSON (historical revisions are never mutated, so reading `snapshot` by `id` is safe), validates structure, and executes ONE `env.DB.batch([...])` containing:
     1. `DELETE FROM draft_members`
     2. `UPDATE teams ...` + `INSERT INTO draft_members ...` from the snapshot
     3. `UPDATE presentation_revisions SET is_current = 0 WHERE is_current = 1`
     4. `INSERT INTO presentation_revisions (..., version_number = COALESCE(MAX(version_number),0)+1, snapshot = ?, is_current = 1, ...)`

---

## 7. Backup & Recovery Strategy (100% Free)

1. **D1 Time Travel (Built-in, Free):** Automatic **7-day** point-in-time recovery (`npx wrangler d1 time-travel info/restore <DB_NAME> --timestamp=...`).
2. **Full SQL Export (Free):** `npx wrangler d1 export <DB_NAME> --remote --output=backup.sql` downloads complete schema + data locally; restore into any new D1 database with `npx wrangler d1 execute <DB_NAME> --remote --file=backup.sql`.
3. **In-Database Immutable Revision History:** Every publish and rollback preserves previous snapshots in `presentation_revisions` for instant 1-click rollback in `/admin/`.
4. **Admin JSON Export / Import + GitHub/Local Backups:** Existing JSON export/import in `AdminApp.jsx` and local project backups in `E:\Presentation\Backups\` remain intact.

---

## 8. Migration Complexity & Trade-offs vs. Supabase Free

| Dimension | Supabase Free (Current) | Cloudflare Workers Free + D1 |
| :--- | :--- | :--- |
| **Inactivity Risk** | **High friction:** Pauses DB after **7 days** with 0 API calls (requires manual unpause) | **Low friction:** Does **not** pause on inactivity |
| **Auth Complexity** | Built-in (`@supabase/supabase-js` Auth + `admin_users` + RLS) | **Custom Worker Auth** required (JWT + PBKDF2/Passkey + rate limit) |
| **Client Bundle Size** | Admin loads `@supabase/supabase-js` (`217.8 kB`) | **Smaller:** Zero SDK needed (`fetch()` only) |
| **Transaction Model** | Interactive PL/pgSQL transactions | `db.batch()` only (JSON snapshot must be built in SQL or batch) |
| **Backups** | Manual SQL/JSON only (no free PITR) | **7-day Time Travel + `wrangler d1 export`** |
| **Migration Effort** | Already built (needs 5 targeted fixes from review) | **Medium (~1–2 days):** Build Worker API (`~250–350 LOC`), D1 SQL schema/seed, update `publicRoster.js`, `AdminApp.jsx`, `sw.js`, `deploy.yml` |

### Features Requiring Adaptation / Not Available on Free Plan
- **Interactive SQL `BEGIN/COMMIT`:** Unavailable in D1 (must use `db.batch()`).
- **>100,000 PBKDF2 iterations:** Blocked by `workerd` runtime (mitigate via strong ≥20-char passphrase/WebAuthn + D1 login rate limiting).
- **Zero Trust / Cloudflare Access & R2:** Avoided because onboarding often requires a payment card on file (and R2 is unnecessary since there are no file uploads).
- **Cross-site `HttpOnly` cookies (`github.io` ↔ `workers.dev`):** Blocked by Safari/third-party cookie rules (use short-lived Bearer JWT + CORS instead).
- **>7-day Time Travel:** Paid only (mitigated via free `wrangler d1 export` + Admin JSON export + immutable revisions).

---

## 9. Realistic 12-Month \$0 Assessment & Final Verdict

Is 12 consecutive months at **\$0 total cost** achievable with **GitHub Pages + Cloudflare Workers Free + Cloudflare D1**?
**Yes, realistically achievable** for this low-traffic team-name presentation—**and operationally stronger than Supabase Free** on the critical pain point of inactivity, because Cloudflare does not pause D1 after 7 days of zero traffic and requires no payment card for Workers Free + D1. However, **neither Cloudflare nor GitHub legally guarantees 12 months of unchanged free terms** (both reserve the right to modify free offerings under their Terms of Service), and safe operation requires adhering strictly to Workers Free auth/CPU/CORS constraints.

### Verdict

**B. Suitable only with specific limitations or precautions.**

Specifically, adopting Cloudflare Workers Free + D1 requires:
1. Keeping the account strictly card-free (no Workers Paid, no R2, no Zero Trust onboarding).
2. Implementing custom Worker authentication that respects the **100k PBKDF2 cap / 10ms CPU limit** (strong passphrase or WebAuthn + D1 brute-force rate limiting + short-lived HMAC-SHA256 Bearer JWTs with strict `github.io` CORS).
3. Using `env.DB.batch()` with SQLite `json_object`/`json_group_array` for atomic publish/multi-team draft/rollback operations.
4. Taking periodic `wrangler d1 export` or Admin JSON backups for retention beyond D1's 7-day Time Travel window.
