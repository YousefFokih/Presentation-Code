-- ============================================================================
-- A3LMY100 Presentation — Safe Idempotent Initial Name Seed (Phase 3)
-- Run AFTER supabase/schema.sql. Safe to re-run: never overwrites existing data.
-- ============================================================================

-- 1. Seed the 5 existing teams (if not already present)
INSERT INTO public.teams (
  id, slide_number, team_name, mode, leader_primary, leader_secondary, placeholder_slots, display_order
) VALUES
  ('xiii',  7,  'impact • XIII', 'single_leader', 'يؤانا طارق',   '',               0,  1),
  ('xviii', 8,  'IMPACT XVIII',  'dual_x',        'فادي كمال',    'مرثا نعمت الله', 15, 2),
  ('ix',    9,  'IMPACT IX',     'dual_x',        'مادونا هاني',  'مايكل إكرامي',  15, 3),
  ('ii',    10, 'IMPACT II',     'dual_x',        'فيرو اشرف',    'يوسف ممدوح',     15, 4),
  ('xiv',   11, 'IMPACT XIV',    'dual_x',        'يوسف فوكية',   'بولا رأفت',      15, 5)
ON CONFLICT (id) DO NOTHING;

-- 2. Seed initial 20 members of Team XIII ONLY if draft_members is currently empty
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.draft_members) THEN
    INSERT INTO public.draft_members (team_id, full_name, role_label, display_order) VALUES
      ('xiii', 'ماريو جرجس',     '', 1),
      ('xiii', 'فيرو اشرف',      '', 2),
      ('xiii', 'جورج موسي',      '', 3),
      ('xiii', 'ابانوب اسامة',   '', 4),
      ('xiii', 'مايكل نبيل',     '', 5),
      ('xiii', 'افرايم نبيل',    '', 6),
      ('xiii', 'كيرلس عزت',      '', 7),
      ('xiii', 'ابانوب فتحي',    '', 8),
      ('xiii', 'عبدالله فتحي',   '', 9),
      ('xiii', 'ميرهان غبريال',  '', 10),
      ('xiii', 'توماس اشرف',     '', 11),
      ('xiii', 'جون حنا',        '', 12),
      ('xiii', 'مادونا هاني',    '', 13),
      ('xiii', 'مينا رزق',       '', 14),
      ('xiii', 'يوسف فوكية',     '', 15),
      ('xiii', 'بولا عصام',      '', 16),
      ('xiii', 'عادل عيد',       '', 17),
      ('xiii', 'مارينا ميخائيل', '', 18),
      ('xiii', 'ابانوب جرجس',    '', 19),
      ('xiii', 'كيرلس نان',      '', 20);
  END IF;
END $$;

-- 3. Create initial published v1 revision ONLY if no revisions exist yet
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.presentation_revisions) THEN
    INSERT INTO public.presentation_revisions (
      version_number, snapshot, notes, is_current, created_by_email
    ) VALUES (
      1,
      public.build_draft_snapshot(),
      'النسخة الأساسية الأولية (Initial seed)',
      true,
      'system-seed'
    );
  END IF;
END $$;

-- ============================================================================
-- 4. Grant Admin Access (Run once after creating your user in Auth -> Users)
-- Replace the email below with your Supabase Auth admin email:
--
-- INSERT INTO public.admin_users (user_id, email)
-- SELECT id, email FROM auth.users WHERE email = 'your-admin@example.com'
-- ON CONFLICT (user_id) DO NOTHING;
-- ============================================================================
