# Free Services & Cost Audit (`FREE_SERVICES_AND_COST_AUDIT.md`)

This project is engineered to operate **100% free** with zero paid subscriptions, zero payment cards, zero auto-upgrades, and zero hidden charges.

---

## 1. External Services & Hosting Inventory

| Service | Purpose | Free-Tier Limits | Database / Bandwidth Limits | Inactivity / Pausing Rules | Card Required? | When Quotas Exceeded | Auto-Billing Possible? | Essential? | Free Alternative |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **GitHub Pages** | Static hosting & CDN for public presentation (`/Presentation-Code/`) and Admin Dashboard (`/Presentation-Code/admin/`) | Public repos: unlimited sites within soft limits | 1 GB max site size (~1.7 MB used after optimization); 100 GB/month soft bandwidth | None (always online) | **No** | Soft-throttled or notified by GitHub | **No** (no billing on free account) | Yes (hosting) | Cloudflare Pages Free, Netlify Free, Vercel Hobby |
| **GitHub Actions** | Automated CI build & GitHub Pages deployment on push to `main` | Public repos: unlimited minutes | Standard runner bandwidth | Workflows pause after 60 days without repo commits (can be re-enabled manually in 1 click) | **No** | Queue/skip builds on private repos; public repos are free | **No** | No (local `npm run build` works too) | Local build + manual deploy, Cloudflare Pages Git integration |
| **Supabase Free** | PostgreSQL name database, Admin Email/Password Auth, RLS, atomic publish/rollback RPCs | 2 free projects, 50,000 MAU Auth, unlimited API requests | 500 MB PostgreSQL storage (<1 MB used); 5 GB cached + 5 GB uncached egress/month; max 200 concurrent connections | **Pauses after 7 days of zero API activity**; unpauses for free in Supabase Dashboard (~1-2 min) | **No** | Requests temporarily throttled/rejected until next billing cycle or upgrade | **No** (no payment method on file) | Yes (centralized admin publishing) | Firebase Spark Plan (Firestore + Auth Free), Cloudflare Workers + D1 Free |
| **Google Fonts** | `Cairo`, `Outfit`, `Amiri` web fonts (loaded asynchronously with `display=swap` & system fallbacks) | Unlimited personal/commercial web font usage | Served via Google CDN; zero account needed | None | **No** | Falls back cleanly to system Arabic/Latin fonts | **No** | No (presentation works offline with system fonts) | Self-hosted `@fontsource` / local `.woff2` files in repo |

---

## 2. Open-Source Libraries & Development Tools (100% Free / MIT / Apache-2.0)

| Dependency | Purpose | License | Cost |
| :--- | :--- | :--- | :--- |
| `react` & `react-dom` (`^18.3.1`) | UI rendering for presentation and admin dashboard | MIT | \$0 |
| `vite` (`^8.4.0`) & `@vitejs/plugin-react` (`^6.3.0`) | Build tool & multi-page bundler | MIT | \$0 |
| `@supabase/supabase-js` (`^2.119.2`) | Used **only** in the Admin Dashboard & optional admin draft preview | MIT | \$0 |
| `sharp` (`^0.35.5`) | Dev-only image compression (WebP/JPEG + PWA icons) | Apache-2.0 | \$0 |
| Custom Web App Manifest + `public/sw.js` | Zero-dependency PWA installability & offline caching | Project-owned | \$0 |

---

## 3. Excluded Paid Features & Cost Safeguards

- **Supabase Storage**: Not used (all images/icons are static optimized assets in the repo).
- **Supabase Paid Add-ons / Point-in-Time Recovery (PITR)**: Not used; replaced by immutable `presentation_revisions` snapshots in PostgreSQL + JSON export in Admin Dashboard.
- **Custom Paid Domains / DNS / Paid CDNs**: Not used; hosted directly on free `github.io`.
- **Paid Analytics / Error Tracking**: Not used.
- **Automatic Upgrades**: Disabled by never entering any credit/debit card on GitHub or Supabase.
