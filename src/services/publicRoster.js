import { INITIAL_TEAMS } from "../data/presentationData";

const PUBLISHED_CACHE_KEY = "a3lmy100_published_cache_v1";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export function hasPublicSupabaseConfig() {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      !SUPABASE_URL.includes("YOUR_PROJECT_REF") &&
      !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY")
  );
}

function normalizeTeamsSnapshot(rawTeams) {
  const byId = new Map((rawTeams || []).map((t) => [t.id, t]));
  return INITIAL_TEAMS.map((baseTeam) => {
    const remote = byId.get(baseTeam.id);
    if (!remote) return baseTeam;
    const members = Array.isArray(remote.members)
      ? remote.members
          .filter((m) => m && typeof m.name === "string" && m.name.trim())
          .map((m, idx) => ({
            id: m.id || `${baseTeam.id}-${idx + 1}`,
            name: m.name.trim(),
            role: typeof m.role === "string" ? m.role.trim() : "",
            order: typeof m.order === "number" ? m.order : idx + 1,
          }))
      : baseTeam.members;

    return {
      ...baseTeam,
      teamName: remote.teamName || baseTeam.teamName,
      leader:
        baseTeam.mode === "single_leader"
          ? remote.leader ?? baseTeam.leader
          : "",
      leftLeader:
        baseTeam.mode === "dual_x"
          ? remote.leftLeader ?? baseTeam.leftLeader
          : "",
      rightLeader:
        baseTeam.mode === "dual_x"
          ? remote.rightLeader ?? baseTeam.rightLeader
          : "",
      placeholderSlots:
        typeof remote.placeholderSlots === "number"
          ? remote.placeholderSlots
          : baseTeam.placeholderSlots,
      members,
    };
  });
}

export function readCachedPublishedSnapshot() {
  try {
    const raw = localStorage.getItem(PUBLISHED_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.teams)) return null;
    return {
      teams: normalizeTeamsSnapshot(parsed.teams),
      version: parsed.version ?? null,
      publishedAt: parsed.publishedAt ?? null,
      fetchedAt: parsed.fetchedAt ?? null,
    };
  } catch {
    return null;
  }
}

function writeCachedPublishedSnapshot(payload) {
  try {
    localStorage.setItem(PUBLISHED_CACHE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn("Could not write published roster cache:", e);
  }
}

/**
 * Non-destructively exports any legacy per-device localStorage rosters
 * created before centralized publishing existed.
 */
export function exportLegacyLocalStorageRosters() {
  const exported = {};
  for (const team of INITIAL_TEAMS) {
    try {
      const raw = localStorage.getItem(team.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          exported[team.id] = parsed
            .filter((item) => typeof item === "string" && item.trim())
            .map((name) => name.trim());
        }
      }
    } catch {
      // Ignore malformed legacy entry without modifying it
    }
  }
  return exported;
}

async function fetchDraftPreviewIfAuthorized() {
  const { getSupabaseClient, isSupabaseConfigured } = await import(
    "./supabaseClient"
  );
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const { data: isAdmin, error: adminErr } = await supabase.rpc("is_admin");
  if (adminErr || !isAdmin) return null;

  const [{ data: teamsRows, error: tErr }, { data: memberRows, error: mErr }] =
    await Promise.all([
      supabase.from("teams").select("*").order("display_order", { ascending: true }),
      supabase
        .from("draft_members")
        .select("*")
        .order("display_order", { ascending: true }),
    ]);

  if (tErr || mErr || !Array.isArray(teamsRows)) return null;

  const grouped = new Map();
  for (const m of memberRows || []) {
    if (!grouped.has(m.team_id)) grouped.set(m.team_id, []);
    grouped.get(m.team_id).push({
      id: m.id,
      name: m.full_name,
      role: m.role_label || "",
      order: m.display_order,
    });
  }

  const mapped = teamsRows.map((t) => ({
    id: t.id,
    slideNumber: t.slide_number,
    teamName: t.team_name,
    mode: t.mode,
    leader: t.mode === "single_leader" ? t.leader_primary : "",
    leftLeader: t.mode === "dual_x" ? t.leader_primary : "",
    rightLeader: t.mode === "dual_x" ? t.leader_secondary : "",
    placeholderSlots: t.placeholder_slots,
    displayOrder: t.display_order,
    members: grouped.get(t.id) || [],
  }));

  return {
    teams: normalizeTeamsSnapshot(mapped),
    source: "draft-preview",
    isPreview: true,
    isStale: false,
    offline: false,
    version: null,
    publishedAt: null,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Loads the latest published names via lightweight REST fetch (no SDK overhead).
 * On offline/network errors, gracefully falls back to last cached snapshot
 * with an explicit stale indicator.
 */
export async function loadPresentationTeams({ previewDraft = false } = {}) {
  if (previewDraft) {
    try {
      const preview = await fetchDraftPreviewIfAuthorized();
      if (preview) return preview;
    } catch (e) {
      console.warn("Draft preview unavailable, falling back to published:", e);
    }
  }

  const isOffline =
    typeof navigator !== "undefined" && navigator.onLine === false;

  if (hasPublicSupabaseConfig() && !isOffline) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const endpoint = `${SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/presentation_revisions?is_current=eq.true&select=version_number,snapshot,created_at&limit=1`;
      const res = await fetch(endpoint, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: "application/json",
        },
      });
      clearTimeout(timer);

      if (res.ok) {
        const rows = await res.json();
        const current = Array.isArray(rows) ? rows[0] : null;
        if (current?.snapshot?.teams) {
          const normalized = normalizeTeamsSnapshot(current.snapshot.teams);
          const fetchedAt = new Date().toISOString();
          writeCachedPublishedSnapshot({
            teams: normalized,
            version: current.version_number,
            publishedAt: current.created_at,
            fetchedAt,
          });
          return {
            teams: normalized,
            source: "live",
            isPreview: false,
            isStale: false,
            offline: false,
            version: current.version_number,
            publishedAt: current.created_at,
            fetchedAt,
          };
        }
      }
    } catch (e) {
      clearTimeout(timer);
      console.warn("Failed to fetch live published names:", e);
    }
  }

  const cached = readCachedPublishedSnapshot();
  if (cached) {
    return {
      teams: cached.teams,
      source: "cache",
      isPreview: false,
      isStale: true,
      offline: isOffline,
      version: cached.version,
      publishedAt: cached.publishedAt,
      fetchedAt: cached.fetchedAt,
    };
  }

  return {
    teams: INITIAL_TEAMS,
    source: "seed",
    isPreview: false,
    isStale: hasPublicSupabaseConfig() || isOffline,
    offline: isOffline,
    version: null,
    publishedAt: null,
    fetchedAt: null,
  };
}
