# Cloudflare Workers Free + D1 Review

**Checked:** 2026-11-29
**Decision:** No-go for migration pending owner verification
**Scope:** Documentation and source review only. No account, project, migration, billing setting, hosting setting, or credential was created or changed.

## Current project architecture

- React 18 + Vite presentation hosted on GitHub Pages at the existing `/Presentation-Code/` base path.
- Public and Admin are separate Vite entry points. The Admin entry is isolated from public code splitting.
- Supabase client and schema remain in the repository. Public roster reads use a separate service module and direct fetch. Live Supabase configuration was not verified.
- Existing tables/RPCs include `admin_users`, `teams`, `draft_members`, `presentation_revisions`, `is_admin`, `build_draft_snapshot`, `save_team_draft`, `publish_draft`, and `rollback_to_revision`.

## Candidate architecture (not approved or implemented)

Keep GitHub Pages and its base path unchanged. If the owner later approves Cloudflare after checking account and billing requirements, a separate Worker could host a JSON API and use D1. The public presentation would request only published data; the separate Admin app would call authenticated draft, publish, history, and rollback endpoints. A Worker URL is public configuration, never a secret. Do not move media to paid storage; current static assets remain on GitHub Pages.

A candidate D1 schema would use:

- `teams`: stable ID, slide number, names/leader fields, mode, display order, update metadata.
- `draft_members`: stable member ID, team ID, name, role, display order, update metadata.
- `presentation_revisions`: immutable revision ID, monotonically increasing version, complete JSON snapshot, author, timestamp, and published/current marker.
- `admin_accounts` and `auth_attempts` only if a reviewed Worker-managed auth design is selected.
- Foreign keys, input constraints, unique revision/version rules, deny-by-default Worker routes, and atomic D1 batch operations for draft saves, publish, and rollback.

This schema is a sketch only. It is not a migration plan and must not replace the existing Supabase schema without approval and tested export/restore procedures.

## Official Free-tier facts and limits reviewed

The official pages below document Workers Free at 100,000 requests per day and a 10 ms CPU time limit per invocation. D1 Free documents daily row-read/write quotas and storage limits; exceeding quotas can cause operations to fail. D1 Time Travel is a limited recovery window (7 days in the reviewed documentation), not a durable backup plan. Quotas or prices can change; re-check immediately before any future decision.

The pages reviewed do **not** explicitly guarantee that account creation and Free Workers/D1 activation can be completed without a payment method. Cloudflare's 2026-11-25 subscription-activation notice says activating Pay-as-you-go products requires a billing profile with a payment method. No billing profile was created. The owner must stop signup if payment information is requested and must never enable paid products under the zero-cost requirement.

No inactivity pause surfaced in the reviewed Workers/D1 quota documentation. This is an absence in the checked pages, not a guarantee that an account cannot be suspended or service changed. The reviewed terms and pricing pages do not promise 12 months of uninterrupted free service. Therefore, the strict one-year, zero-total-cost requirement is not currently verified.

## Security and operational implications

A Worker + D1 replacement would require custom authentication, authorization, rate limiting, session expiry, MFA/passkey strategy, recovery, secret rotation, audit history, and secure CORS handling. GitHub Pages and `workers.dev` are separate origins; browser compatibility must be tested rather than assumed. Every admin operation must authorize on the server and validate data before writes. D1 batching should make each multi-team draft save, publish, and rollback atomic. Avoid storing administrator bearer tokens in persistent browser storage unless a reviewed threat model accepts it.

The official Workers Web Crypto reference reviewed does not substantiate the earlier draft's asserted hard 100,000-iteration PBKDF2 ceiling or precise per-operation timings. The 10 ms CPU limit is real; any password-hashing design would need a benchmark on the actual Worker runtime and an independent security review. Custom auth is a substantial security cost compared with the existing Supabase Auth/RLS approach.

Backups must include scheduled D1 exports outside the 7-day Time Travel window, a protected copy of schema and migration files, verified restore drills, and retained project/source backups. In-database revisions are not a substitute for independent backups. Quota exhaustion and Worker errors also need a graceful public fallback to the last validated cached roster with a clear stale-data notice.

## Existing Supabase issues still requiring correction before live setup

Source review found the following prior security review findings still present:

1. `.github/workflows/deploy.yml` does not pass the required public Supabase build variables.
2. Admin saves dirty teams in separate RPCs, so a multi-team edit can partially save.
3. Explicit `PUBLIC`/`anon` execute revokes are missing for privileged RPCs (body checks exist but are not a replacement for least privilege).
4. `supabase/seed.sql` may restore initial roster names when draft rows are intentionally empty.
5. `public/sw.js` may cache redirected navigation responses.
6. An empty teams table falls back to local initial teams without a clear setup warning.
7. Rollback edge cases need more validation.
8. An unused legacy `script.js` contains an old roster passcode; it remains untouched and should not be mistaken for active auth.

No live database, auth, storage policy, or deployment was tested. Do not treat the existing Admin UI as production-secure until these findings are fixed and authorized/unauthorized server-side tests pass.

## Verdict

**NO-GO for backend migration now.** Keep Supabase source and the current GitHub Pages host/base path untouched. Reconsider only after the owner verifies that free account onboarding requires no payment method, accepts that no 12-month continuity guarantee was found, and approves a detailed auth design, backup/recovery plan, migration rehearsal, and quota monitoring plan. No credentials are requested or included here.

## Official documentation checked (2026-11-29)

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Cloudflare billing FAQ](https://developers.cloudflare.com/billing/understand/faq/)
- [Subscription activation notice, 2026-11-25](https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/)
- [Workers Web Crypto API](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
