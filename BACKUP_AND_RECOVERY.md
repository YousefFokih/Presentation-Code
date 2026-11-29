# Backup & Recovery Guide (`BACKUP_AND_RECOVERY.md`)

## 1. Local Project & Original Asset Backups (Verified Phase 0)

Two independent backup copies were created outside the active working directory before any edits or image optimization:

- **Primary Backup (Full mirror including `.git`, source, original `Images/`, `dist/`, configs):**
  `E:\Presentation\Backups\backup-primary-20261129`
  - Verified: 40 non-`.git` files, `109,120,377` bytes, `0` SHA-256 hash mismatches.
- **Secondary Backup (Compressed ZIP archive):**
  `E:\Presentation\Backups\backup-secondary-20261129.zip`
  - Verified: `108,310,966` bytes.
- **Preserved Original Images:**
  `E:\Presentation\Backups\original-images-20261129` (all 13 original files including `1.png` at 41.6 MB and `12.png` at 5.5 MB).

### How to Restore the Project from Local Backup

1. Copy `E:\Presentation\Backups\backup-primary-20261129` (or extract `backup-secondary-20261129.zip`) to a clean folder.
2. Open a terminal inside that folder and run:
   ```powershell
   npm ci
   npm run build
   ```
3. To restore only original unoptimized images into `Images/`, copy from `E:\Presentation\Backups\original-images-20261129\*` into `Images\`.

---

## 2. Database Backup & Recovery (100% Free)

Because Supabase Free does not include automated paid PITR backups, name data is protected at three layers:

1. **In-Database Immutable Revision History (`public.presentation_revisions`)**:
   - Every publish creates a new numbered snapshot (`v1`, `v2`, `v3`, ...) without deleting previous versions.
   - Inside `/Presentation-Code/admin/`, click **"عرض الأسماء"** to inspect any historical version and **"استعادة هذه النسخة"** to roll back atomically.
2. **One-Click JSON Backup from Admin Dashboard**:
   - Click **"تصدير نسخة احتياطية JSON"** in the Admin Dashboard to download all draft teams, leaders, members, and the active published snapshot.
   - To restore from a JSON backup file, click **"استيراد ملف JSON"** in the Admin Dashboard, review, save draft, and publish.
3. **Browser `localStorage` Recovery (Legacy Per-Device Data)**:
   - Legacy visitor/device edits stored under `a3lmy100_team_*_v1` are **never silently overwritten**.
   - On the device where those local edits were made, open `/Presentation-Code/admin/` and click **"استيراد من هذا المتصفح"** to pull those local names into the centralized draft non-destructively.
   - Note: `localStorage` on other people's devices is isolated to their browsers and cannot be accessed remotely unless they export/share it.
4. **Full SQL Schema & Initial Seed Recovery**:
   - Re-create the entire database cleanly in any new Supabase Free project by running [supabase/schema.sql](file:///e:/Presentation/Presentation%20Code/supabase/schema.sql) followed by [supabase/seed.sql](file:///e:/Presentation/Presentation%20Code/supabase/seed.sql).
