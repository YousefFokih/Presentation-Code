# Final Security and Release Review (`FINAL_SECURITY_AND_RELEASE_REVIEW.md`)

**Review Date:** 2026-11-29  
**Scope:** Independent source, security, reliability, PWA caching, build, and 100% free-tier release audit of `A3LMY100`.  
**Files Directly Inspected:**
- `supabase/schema.sql`
- `supabase/seed.sql`
- `src/services/supabaseClient.js`
- `src/services/publicRoster.js`
- `src/admin/AdminApp.jsx`
- `src/admin/main.jsx`
- `src/App.jsx`
- `public/sw.js`
- `.github/workflows/deploy.yml`
- `.env.example`
- `package.json`

---

## 1. Evidence & Verification Scope

### Verified with Actual Execution Evidence (This Review)
- **`npm run build` (`vite build` v8.4.0):** Succeeded cleanly in `7.58s`, producing separate entry bundles for public (`dist/index.html`, `main-D4CfY-C7.js` `15.67 kB`, `publicRoster-BkNmBq5h.js` `150.14 kB`) and admin (`dist/admin/index.html`, `admin-Bhzhthqm.js` `19.03 kB`, `supabaseClient-8aXRcKzx.js` `217.79 kB`).
- **Automated Headless Chrome CDP Test Suite (`test-suite.mjs` against `http://127.0.0.1:4173/Presentation-Code/`):** Passed (`ALL_TESTS_PASSED`, `0` console errors, `0` page errors):
  - Public bundle contains no `service_role`, `signInWithPassword`, or `publish_draft`.
  - All 14 slides render in order with read-only public rosters (no add/edit/delete/reset controls on Team XIII).
  - PWA `manifest.webmanifest` and Service Worker (`public/sw.js`) registered and `activated`.
  - Offline reload under CDP network emulation loaded from SW cache and displayed `"وضع عدم الاتصال — قد تكون الأسماء غير محدثة"`.
  - `/Presentation-Code/admin/` loaded cleanly (`"A3LMY100 — لوحة إدارة الأسماء"`).

### Inspected by Code Review Only (Not Yet Runtime-Verified)
Because no live Supabase project or GitHub Pages deployment with credentials exists in this workspace yet, the following remain **unverified at runtime** until setup and deployment:
- Live PostgreSQL execution of `supabase/schema.sql` and `supabase/seed.sql`.
- Live Supabase Auth login, JWT expiry, non-admin rejection, and live `scripts/verify-supabase-security.mjs` RLS checks.
- Live `save_team_draft`, `publish_draft`, `rollback_to_revision`, and online manual reload refresh against Supabase.
- Real physical devices (iOS Safari, Android Chrome, macOS, tablets) and live GitHub Pages URL.

---

## 2. Detailed Findings (12-Point Audit)

### Finding 1 — Missing Supabase Environment Variables in GitHub Pages Build Workflow
- **Severity:** **High**
- **Location:** `.github/workflows/deploy.yml` (`jobs.build.steps`, lines 28–31)
- **Actual Issue:** `npm run build` runs without passing `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` in `env:`.
- **How It Fails:** `.env.local` is excluded by `.gitignore`. When GitHub Actions executes `npm run build` on `ubuntu-latest`, `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY` compile as `undefined`. Consequently, `hasPublicSupabaseConfig()` in `src/services/publicRoster.js` (lines 8–15) and `isSupabaseConfigured()` in `src/services/supabaseClient.js` (lines 8–15) both return `false` in production: public visitors only see static bundled fallback names, and `/Presentation-Code/admin/` shows the setup notice instead of the login form.
- **Recommended Correction:** With approval, add `env:` (`VITE_SUPABASE_URL: ${{ vars.VITE_SUPABASE_URL }}` and `VITE_SUPABASE_ANON_KEY: ${{ vars.VITE_SUPABASE_ANON_KEY }}`) to the `npm run build` step in `.github/workflows/deploy.yml` and store those two public values in GitHub Repository Variables.

### Finding 2 — Multi-Team Draft Save Is Not Atomic Across Teams
- **Severity:** **Medium**
- **Location:** `src/admin/AdminApp.jsx` (`persistDirtyDrafts` lines 302–329; `handleReassignTeam` lines 275–300; `handlePublish` lines 340–362)
- **Actual Issue:** `persistDirtyDrafts()` loops over `dirtyTeams` and calls `supabase.rpc("save_team_draft", ...)` once per team in separate HTTP requests/transactions.
- **How It Fails:** If an administrator reassigns a member from Team A to Team B (marking both teams dirty) and clicks Save Draft or Publish, and the first RPC succeeds while the second fails (e.g., network interruption, expired JWT, or `CHECK` constraint error), the working draft in `draft_members` is left half-updated (member removed from Team A draft without being added to Team B draft). Public visitors remain unaffected because `handlePublish()` aborts before calling `publish_draft()`, but the admin draft state becomes inconsistent.
- **Recommended Correction:** Add a single transactional `save_all_drafts(p_teams jsonb)` RPC in `supabase/schema.sql` (checking `public.is_admin()`) so saving multiple modified teams commits or rolls back together.

### Finding 3 — Default `PUBLIC` `EXECUTE` Grant Not Revoked on Privileged RPC Functions
- **Severity:** **Medium**
- **Location:** `supabase/schema.sql` (`is_admin` lines 16–28, `save_team_draft` lines 184–247, `publish_draft` lines 253–308, `rollback_to_revision` lines 314–433, and Grants lines 453–457)
- **Actual Issue:** Line 453 explicitly runs `REVOKE ALL ON FUNCTION public.build_draft_snapshot() FROM PUBLIC, anon, authenticated;`, but lines 454–457 do **not** revoke default `PUBLIC` `EXECUTE` privileges from `is_admin()`, `save_team_draft()`, `publish_draft()`, or `rollback_to_revision()`. In PostgreSQL, new functions grant `EXECUTE` to `PUBLIC` (including `anon`) by default.
- **How It Could Be Abused / Exploit Analysis:** Runtime `IF NOT public.is_admin() THEN RAISE EXCEPTION ...` guards inside each RPC still prevent `anon` and non-admin `authenticated` users from mutating data. However, leaving `EXECUTE` granted to `PUBLIC` exposes admin RPC endpoints in PostgREST's public OpenAPI schema and relies solely on PL/pgSQL body checks instead of PostgreSQL privilege rejection.
- **Recommended Correction:** Add `REVOKE ALL ON FUNCTION public.is_admin(), public.save_team_draft(text, text, text, jsonb), public.publish_draft(text), public.rollback_to_revision(uuid, text) FROM PUBLIC, anon;` before `GRANT EXECUTE ... TO authenticated;`.

### Finding 4 — `seed.sql` Can Re-Insert Initial Members if Drafts Were Intentionally Emptied
- **Severity:** **Medium**
- **Location:** `supabase/seed.sql` (Block 2, lines 18–43)
- **Actual Issue:** Block 2 seeds `INITIAL_XIII_MEMBERS` whenever `NOT EXISTS (SELECT 1 FROM public.draft_members)`.
- **How It Fails:** If an administrator legitimately removes all members from `draft_members` (0 rows across teams) and later re-runs `supabase/seed.sql`, `NOT EXISTS (SELECT 1 FROM public.draft_members)` evaluates to `true`, silently re-inserting all 20 Team XIII members into the draft.
- **Recommended Correction:** Change the guard to `IF NOT EXISTS (SELECT 1 FROM public.draft_members) AND NOT EXISTS (SELECT 1 FROM public.presentation_revisions) THEN ...` so seeding only runs on an uninitialized database.

### Finding 5 — Service Worker Caches Redirected Navigation Responses
- **Severity:** **Low**
- **Location:** `public/sw.js` (`fetch` event listener, lines 67–87)
- **Actual Issue:** The HTML navigation handler calls `fetch(request.url, { cache: "no-store" })` and stores any `response && response.ok` in `SHELL_CACHE` without checking `!response.redirected`.
- **How It Fails:** If a user opens `/Presentation-Code` (without trailing slash) and the static host issues an HTTP redirect to `/Presentation-Code/`, `fetch()` follows it and returns `response.redirected === true`. Caching and later returning a redirected response from `event.respondWith()` causes Safari/WebKit to fail navigation with `"Response served by service worker has redirections"`.
- **Recommended Correction:** Guard caching with `if (response && response.ok && !response.redirected)` before `caches.put(...)`.

### Finding 6 — Public Signup Enabled by Default in New Supabase Projects (Operational Setting)
- **Severity:** **Low**
- **Location:** `supabase/schema.sql` (`admin_users` lines 9–13, `is_admin()` lines 16–28) & `supabase/seed.sql` (lines 61–67)
- **Actual Issue:** `admin_users` cannot be written by clients (no `INSERT` grant or policy), so strangers **cannot** elevate themselves to administrator even if they register an account. However, Supabase Free projects enable public email sign-ups by default via `/auth/v1/signup`.
- **How It Could Be Abused:** Anyone with the public `anon` key could create unwanted user rows in `auth.users` (though `is_admin()` in `AdminApp.jsx` lines 95–103 immediately signs them out and RLS blocks all table access).
- **Recommended Correction:** After creating your admin account in Supabase Auth, disable **"Allow new users to sign up"** in Supabase Dashboard (`Authentication -> Providers -> Email` / User Signups).

### Finding 7 — Admin Dashboard Falls Back to `INITIAL_TEAMS` When `teams` Table Is Empty
- **Severity:** **Low**
- **Location:** `src/admin/AdminApp.jsx` (`verifyAdminAndLoad` lines 131–133)
- **Actual Issue:** If `teamsRes.data` returns `[]` (e.g., `schema.sql` was run without `seed.sql`), line 132 falls back to `INITIAL_TEAMS` in React state without warning.
- **How It Fails:** Editing and clicking Save Draft then calls `save_team_draft`, which fails with `Unknown team_id` because the database `teams` rows do not exist. Additionally, if a session JWT expires while the tab sits idle before `onAuthStateChange` fires, RPC calls surface a generic PostgreSQL/JWT error toast rather than prompting re-login.
- **Recommended Correction:** Display an explicit setup error banner when `teamsRes.data.length === 0`, and handle `401`/expired JWT errors in `persistDirtyDrafts`, `handlePublish`, and `handleRollback` by prompting re-login.

### Finding 8 — Unnecessary `WHERE`-less `DELETE` and Unchecked Blank Name in `rollback_to_revision`
- **Severity:** **Low**
- **Location:** `supabase/schema.sql` (`rollback_to_revision` lines 353, 377–392)
- **Actual Issue:** Line 353 executes `DELETE FROM public.draft_members;` without a `WHERE` clause, and line 386 inserts `COALESCE(v_member->>'name', '')` without skipping empty strings (unlike `save_team_draft` line 228).
- **How It Fails:** If `pg_safeupdate` is ever enabled or if a manually altered revision snapshot contains an empty member name, `rollback_to_revision` will fail (`CHECK (char_length(btrim(full_name)) > 0)`).
- **Recommended Correction:** Use `DELETE FROM public.draft_members WHERE true;` and guard `IF char_length(btrim(COALESCE(v_member->>'name', ''))) > 0` before inserting.

### Finding 9 — Legacy Dead Files in Repository (`script.js` and `.github/workflows/.deploy.yml/.deploy.yml`)
- **Severity:** **Low**
- **Location:** Root `script.js` (line 17 `ROSTER_PASSCODE = "2026"`) and `.github/workflows/.deploy.yml/.deploy.yml`
- **Actual Issue:** `script.js` is not referenced by `index.html` or `vite.config.js`, so it is **not** included in `dist/` bundles, but it remains tracked in the repository alongside an unused nested workflow file.
- **How It Fails:** Future maintainers could mistake `script.js` for active code or assume `"2026"` is still in use.
- **Recommended Correction:** Remove `script.js` and `.github/workflows/.deploy.yml/` once approved (kept untouched during this review per repository rules).

---

## 3. Summary Checklist Against Questions 1–12

1. **`SECURITY DEFINER` abuse risk:** `build_draft_snapshot()` is revoked from `PUBLIC/anon/authenticated`. Privileged RPCs verify `is_admin()` internally, **but** default `PUBLIC` `EXECUTE` must be revoked (Finding 3).
2. **Every privileged RPC checks `is_admin()`:** **Yes** (`save_team_draft` L201, `publish_draft` L266, `rollback_to_revision` L336).
3. **RLS prevents unauthorized writes:** **Yes** (by SQL inspection: `anon` has `SELECT` only on `presentation_revisions WHERE is_current = true`; `draft_members`, `teams`, and `admin_users` have zero `anon` grants and zero client write policies for non-admins).
4. **Public users accessing drafts/unpublished names:** **Blocked** at DB level (`draft_members` & `teams` have no `anon` access; `presentation_revisions` restricts `anon` to `is_current = true`), and `?preview=draft` in `publicRoster.js` verifies both an active Auth session and `is_admin()`.
5. **Unauthorized admin self-registration:** **Blocked** (`admin_users` has no client `INSERT` grant/policy and no signup trigger; disable public signups in Supabase Auth Dashboard as Finding 6 recommends).
6. **Atomic publish & rollback:** **Yes** inside PostgreSQL (`publish_draft` and `rollback_to_revision` use `LOCK TABLE ... IN SHARE ROW EXCLUSIVE MODE` + single transaction + partial unique index `one_current_revision_idx`). However, client-side multi-team draft saving is sequential across RPCs (Finding 2).
7. **Seed script idempotency:** Teams and v1 revision are idempotent; `draft_members` check needs tightening (Finding 4).
8. **Fresh published names on online Reload:** **Yes** in code (`publicRoster.js` uses `cache: "no-store"` directly against Supabase REST; `sw.js` excludes `.supabase.co` and uses network-first `cache: "no-store"` for HTML). Pending live Supabase verification.
9. **Service Worker serving stale DB data:** **No** — `sw.js` (L55–64) never intercepts or caches Supabase requests; offline DB cache is isolated in `localStorage` with an explicit stale/offline banner. (Minor Safari redirect-caching fix noted in Finding 5.)
10. **Secrets/credentials leaking into public bundles:** **None found** — verified in `dist/` build output (`service_role`, admin auth code, and publish RPCs are absent from public bundles). Only `.github/workflows/deploy.yml` needs public `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` repo variables for CI builds (Finding 1).
11. **Unnecessary admin functionality:** **None** — `AdminApp.jsx` is strictly scoped to team leaders, member names/roles, ordering, team assignment, draft/preview/publish, revision history/rollback, and name backup export/import.
12. **100% Free operation without billing:** **Yes** — `package.json`, GitHub Pages, GitHub Actions (public repo), and Supabase Free require no card and have no auto-billing (noting Supabase Free's 7-day inactivity pause rule).

---

## 4. Final Verdict

**Verdict: `B. Needs code corrections before setup.`**

The core architecture is solid and requires **no redesign**, and it operates 100% free. Before running `supabase/schema.sql` / `supabase/seed.sql` and deploying to GitHub Pages, apply the targeted fixes for Findings **1–5** (and optionally **7–9**):
1. Revoke default `PUBLIC` / `anon` `EXECUTE` grants on RPCs and harden `rollback_to_revision` + add an atomic multi-team `save_all_drafts` RPC in `supabase/schema.sql`.
2. Tighten the `draft_members` emptiness check in `supabase/seed.sql`.
3. Add `!response.redirected` guard in `public/sw.js`.
4. Update `src/admin/AdminApp.jsx` to use atomic multi-team draft saving and warn cleanly if `teams` is unseeded.
5. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.github/workflows/deploy.yml` for GitHub Pages builds.
