-- ============================================================================
-- A3LMY100 Presentation — Centralized Name Management Schema (Supabase Free)
-- Scope: Team & Member Names Only (Drafts, Atomic Publishing, Revision Rollback)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authorized administrators allowlist (maps to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Helper: checks whether the current JWT belongs to an explicit admin user
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
  );
$$;

-- 2. Presentation team slides (Slides 7..11)
CREATE TABLE IF NOT EXISTS public.teams (
  id text PRIMARY KEY,
  slide_number int NOT NULL UNIQUE CHECK (slide_number BETWEEN 7 AND 11),
  team_name text NOT NULL CHECK (char_length(btrim(team_name)) > 0 AND char_length(team_name) <= 80),
  mode text NOT NULL CHECK (mode IN ('single_leader', 'dual_x')),
  leader_primary text NOT NULL DEFAULT '' CHECK (char_length(leader_primary) <= 120),
  leader_secondary text NOT NULL DEFAULT '' CHECK (char_length(leader_secondary) <= 120),
  placeholder_slots int NOT NULL DEFAULT 0 CHECK (placeholder_slots >= 0 AND placeholder_slots <= 60),
  display_order int NOT NULL CHECK (display_order > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Working draft members (visible & editable ONLY by admins)
CREATE TABLE IF NOT EXISTS public.draft_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id text NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) > 0 AND char_length(full_name) <= 120),
  role_label text NOT NULL DEFAULT '' CHECK (char_length(role_label) <= 80),
  display_order int NOT NULL CHECK (display_order >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id)
);

CREATE INDEX IF NOT EXISTS draft_members_team_order_idx
  ON public.draft_members (team_id, display_order);

-- 4. Immutable published snapshots & revision history
CREATE TABLE IF NOT EXISTS public.presentation_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number int NOT NULL UNIQUE CHECK (version_number > 0),
  snapshot jsonb NOT NULL,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 240),
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  created_by_email text NOT NULL DEFAULT ''
);

-- Guarantee at most ONE active published version at a time
CREATE UNIQUE INDEX IF NOT EXISTS one_current_revision_idx
  ON public.presentation_revisions (is_current)
  WHERE is_current = true;

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draft_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.presentation_revisions ENABLE ROW LEVEL SECURITY;

-- admin_users: only authenticated admins can read; no client writes
DROP POLICY IF EXISTS "admin_users_select_admin" ON public.admin_users;
CREATE POLICY "admin_users_select_admin"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- teams: admins can read & update team leader names/metadata; public reads published snapshot
DROP POLICY IF EXISTS "teams_select_admin" ON public.teams;
CREATE POLICY "teams_select_admin"
  ON public.teams FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "teams_update_admin" ON public.teams;
CREATE POLICY "teams_update_admin"
  ON public.teams FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- draft_members: strictly admin-only
DROP POLICY IF EXISTS "draft_members_all_admin" ON public.draft_members;
CREATE POLICY "draft_members_all_admin"
  ON public.draft_members FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- presentation_revisions:
-- Public anon can ONLY read the single current published revision.
-- Admins can read all historical revisions.
-- Direct INSERT/UPDATE/DELETE are blocked for all clients; use atomic RPCs below.
DROP POLICY IF EXISTS "revisions_select_public_current" ON public.presentation_revisions;
CREATE POLICY "revisions_select_public_current"
  ON public.presentation_revisions FOR SELECT
  TO anon
  USING (is_current = true);

DROP POLICY IF EXISTS "revisions_select_authenticated" ON public.presentation_revisions;
CREATE POLICY "revisions_select_authenticated"
  ON public.presentation_revisions FOR SELECT
  TO authenticated
  USING (is_current = true OR public.is_admin());

-- ============================================================================
-- Helper to assemble snapshot JSONB from current teams + draft_members
-- ============================================================================

CREATE OR REPLACE FUNCTION public.build_draft_snapshot()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'teams',
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'slideNumber', t.slide_number,
            'teamName', t.team_name,
            'mode', t.mode,
            'leader', CASE WHEN t.mode = 'single_leader' THEN t.leader_primary ELSE '' END,
            'leftLeader', CASE WHEN t.mode = 'dual_x' THEN t.leader_primary ELSE '' END,
            'rightLeader', CASE WHEN t.mode = 'dual_x' THEN t.leader_secondary ELSE '' END,
            'placeholderSlots', t.placeholder_slots,
            'displayOrder', t.display_order,
            'members', COALESCE(
              (
                SELECT jsonb_agg(
                  jsonb_build_object(
                    'id', m.id,
                    'name', m.full_name,
                    'role', m.role_label,
                    'order', m.display_order
                  )
                  ORDER BY m.display_order ASC, m.updated_at ASC
                )
                FROM public.draft_members m
                WHERE m.team_id = t.id
              ),
              '[]'::jsonb
            )
          )
          ORDER BY t.display_order ASC
        )
        FROM public.teams t
      ),
      '[]'::jsonb
    )
  );
$$;

-- ============================================================================
-- Atomic Draft Save RPC (updates leaders + ordered member list in one TX)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.save_team_draft(
  p_team_id text,
  p_leader_primary text,
  p_leader_secondary text,
  p_members jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_elem jsonb;
  v_idx int := 0;
  v_name text;
  v_role text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.teams WHERE id = p_team_id) THEN
    RAISE EXCEPTION 'Unknown team_id: %', p_team_id;
  END IF;

  IF jsonb_typeof(p_members) <> 'array' THEN
    RAISE EXCEPTION 'p_members must be a JSON array';
  END IF;

  UPDATE public.teams
  SET
    leader_primary = btrim(COALESCE(p_leader_primary, '')),
    leader_secondary = btrim(COALESCE(p_leader_secondary, '')),
    updated_at = now()
  WHERE id = p_team_id;

  DELETE FROM public.draft_members WHERE team_id = p_team_id;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_members)
  LOOP
    v_idx := v_idx + 1;
    v_name := btrim(COALESCE(v_elem->>'name', ''));
    v_role := btrim(COALESCE(v_elem->>'role', ''));

    IF char_length(v_name) > 0 THEN
      INSERT INTO public.draft_members (
        team_id,
        full_name,
        role_label,
        display_order,
        updated_at,
        updated_by
      ) VALUES (
        p_team_id,
        v_name,
        v_role,
        v_idx,
        now(),
        auth.uid()
      );
    END IF;
  END LOOP;
END;
$$;

-- ============================================================================
-- Atomic Publish RPC (creates immutable revision & flips is_current in 1 TX)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.publish_draft(p_notes text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next_version int;
  v_snapshot jsonb;
  v_new_id uuid;
  v_created_at timestamptz;
  v_email text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  LOCK TABLE public.presentation_revisions IN SHARE ROW EXCLUSIVE MODE;

  SELECT email INTO v_email FROM public.admin_users WHERE user_id = auth.uid();

  SELECT COALESCE(MAX(version_number), 0) + 1
  INTO v_next_version
  FROM public.presentation_revisions;

  v_snapshot := public.build_draft_snapshot();

  UPDATE public.presentation_revisions
  SET is_current = false
  WHERE is_current = true;

  INSERT INTO public.presentation_revisions (
    version_number,
    snapshot,
    notes,
    is_current,
    created_by,
    created_by_email
  )
  VALUES (
    v_next_version,
    v_snapshot,
    btrim(COALESCE(p_notes, '')),
    true,
    auth.uid(),
    COALESCE(v_email, '')
  )
  RETURNING id, created_at INTO v_new_id, v_created_at;

  RETURN jsonb_build_object(
    'id', v_new_id,
    'version_number', v_next_version,
    'created_at', v_created_at
  );
END;
$$;

-- ============================================================================
-- Atomic Rollback RPC (restores draft + publishes new current revision in 1 TX)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rollback_to_revision(
  p_revision_id uuid,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target public.presentation_revisions%ROWTYPE;
  v_team jsonb;
  v_member jsonb;
  v_team_id text;
  v_mode text;
  v_idx int;
  v_next_version int;
  v_new_id uuid;
  v_created_at timestamptz;
  v_email text;
  v_note text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  LOCK TABLE public.presentation_revisions IN SHARE ROW EXCLUSIVE MODE;

  SELECT * INTO v_target
  FROM public.presentation_revisions
  WHERE id = p_revision_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Revision not found';
  END IF;

  SELECT email INTO v_email FROM public.admin_users WHERE user_id = auth.uid();

  -- Restore teams & draft_members from the target snapshot
  DELETE FROM public.draft_members;

  FOR v_team IN SELECT * FROM jsonb_array_elements(v_target.snapshot->'teams')
  LOOP
    v_team_id := v_team->>'id';
    v_mode := v_team->>'mode';

    UPDATE public.teams
    SET
      leader_primary = CASE
        WHEN v_mode = 'single_leader' THEN COALESCE(v_team->>'leader', '')
        ELSE COALESCE(v_team->>'leftLeader', '')
      END,
      leader_secondary = CASE
        WHEN v_mode = 'dual_x' THEN COALESCE(v_team->>'rightLeader', '')
        ELSE ''
      END,
      updated_at = now()
    WHERE id = v_team_id;

    v_idx := 0;
    FOR v_member IN SELECT * FROM jsonb_array_elements(COALESCE(v_team->'members', '[]'::jsonb))
    LOOP
      v_idx := v_idx + 1;
      INSERT INTO public.draft_members (
        team_id,
        full_name,
        role_label,
        display_order,
        updated_at,
        updated_by
      ) VALUES (
        v_team_id,
        COALESCE(v_member->>'name', ''),
        COALESCE(v_member->>'role', ''),
        v_idx,
        now(),
        auth.uid()
      );
    END LOOP;
  END LOOP;

  SELECT COALESCE(MAX(version_number), 0) + 1
  INTO v_next_version
  FROM public.presentation_revisions;

  v_note := btrim(COALESCE(p_notes, ''));
  IF v_note = '' THEN
    v_note := 'استعادة النسخة v' || v_target.version_number;
  END IF;

  UPDATE public.presentation_revisions
  SET is_current = false
  WHERE is_current = true;

  INSERT INTO public.presentation_revisions (
    version_number,
    snapshot,
    notes,
    is_current,
    created_by,
    created_by_email
  )
  VALUES (
    v_next_version,
    public.build_draft_snapshot(),
    v_note,
    true,
    auth.uid(),
    COALESCE(v_email, '')
  )
  RETURNING id, created_at INTO v_new_id, v_created_at;

  RETURN jsonb_build_object(
    'id', v_new_id,
    'restored_from_version', v_target.version_number,
    'version_number', v_next_version,
    'created_at', v_created_at
  );
END;
$$;

-- ============================================================================
-- Least-Privilege Grants
-- ============================================================================

REVOKE ALL ON public.admin_users FROM anon, authenticated;
REVOKE ALL ON public.teams FROM anon, authenticated;
REVOKE ALL ON public.draft_members FROM anon, authenticated;
REVOKE ALL ON public.presentation_revisions FROM anon, authenticated;

-- Public visitors: read-only on current published snapshot ONLY
GRANT SELECT ON public.presentation_revisions TO anon;

-- Authenticated users (further restricted by RLS is_admin())
GRANT SELECT ON public.admin_users TO authenticated;
GRANT SELECT, UPDATE ON public.teams TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.draft_members TO authenticated;
GRANT SELECT ON public.presentation_revisions TO authenticated;

REVOKE ALL ON FUNCTION public.build_draft_snapshot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_team_draft(text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_draft(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_to_revision(uuid, text) TO authenticated;
