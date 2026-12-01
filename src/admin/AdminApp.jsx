import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "../services/supabaseClient";
import { exportLegacyLocalStorageRosters } from "../services/publicRoster";

function mapRowsToTeams(teamRows, memberRows) {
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

  return (teamRows || []).map((t) => ({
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
}

function formatDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export default function AdminApp() {
  const configured = isSupabaseConfigured();
  const supabase = getSupabaseClient();

  const [authLoading, setAuthLoading] = useState(configured);
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Login form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  // Dashboard state
  const [teams, setTeams] = useState([]);
  const [databaseSetupError, setDatabaseSetupError] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState("xiii");
  const [dirtyTeams, setDirtyTeams] = useState(() => new Set());
  const [revisions, setRevisions] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [feedback, setFeedback] = useState(null);

  // Add/Edit member form state
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("");
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [editMemberName, setEditMemberName] = useState("");
  const [editMemberRole, setEditMemberRole] = useState("");
  const [moveTargets, setMoveTargets] = useState({});

  // Publish & Revision inspect state
  const [publishNotes, setPublishNotes] = useState("");
  const [inspectedRevision, setInspectedRevision] = useState(null);
  const importFileRef = useRef(null);

  const showToast = useCallback((type, text) => {
    setFeedback({ type, text });
  }, []);

  const verifyAdminAndLoad = useCallback(
    async (activeSession) => {
      if (!supabase || !activeSession) {
        setIsAdmin(false);
        setAuthLoading(false);
        return;
      }
      setAuthLoading(true);
      const { data: allowed, error: rpcErr } = await supabase.rpc("is_admin");
      if (rpcErr || !allowed) {
        await supabase.auth.signOut();
        setSession(null);
        setIsAdmin(false);
        setLoginError("هذا الحساب غير مصرح له بإدارة الأسماء.");
        setAuthLoading(false);
        return;
      }

      setIsAdmin(true);
      setAuthLoading(false);
      setLoadingData(true);

      const [teamsRes, membersRes, revRes] = await Promise.all([
        supabase.from("teams").select("*").order("display_order", { ascending: true }),
        supabase
          .from("draft_members")
          .select("*")
          .order("display_order", { ascending: true }),
        supabase
          .from("presentation_revisions")
          .select("id, version_number, notes, is_current, created_at, created_by_email, snapshot")
          .order("version_number", { ascending: false })
          .limit(30),
      ]);

      if (teamsRes.error || membersRes.error || revRes.error) {
        setDatabaseSetupError(false);
        showToast(
          "error",
          teamsRes.error?.message ||
            membersRes.error?.message ||
            revRes.error?.message ||
            "تعذر تحميل البيانات"
        );
      } else {
        const mapped = mapRowsToTeams(teamsRes.data, membersRes.data);
        setDatabaseSetupError(mapped.length === 0);
        setTeams(mapped);
        setRevisions(revRes.data || []);
        setDirtyTeams(new Set());
      }
      setLoadingData(false);
    },
    [supabase, showToast]
  );

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) {
        verifyAdminAndLoad(data.session);
      } else {
        setAuthLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setIsAdmin(false);
        setTeams([]);
        setRevisions([]);
        setDatabaseSetupError(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [supabase, verifyAdminAndLoad]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setLoginError("");
    setSigningIn(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setSigningIn(false);
    if (error) {
      setLoginError("بيانات الدخول غير صحيحة أو انتهت الجلسة.");
      return;
    }
    setPassword("");
    setSession(data.session);
    await verifyAdminAndLoad(data.session);
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setIsAdmin(false);
    setFeedback(null);
  };

  const markTeamDirty = (teamId) => {
    setDirtyTeams((prev) => {
      const next = new Set(prev);
      next.add(teamId);
      return next;
    });
  };

  const selectedTeam =
    teams.find((t) => t.id === selectedTeamId) || teams[0] || null;

  const updateSelectedTeam = (updater) => {
    if (!selectedTeam) return;
    setTeams((prev) =>
      prev.map((t) => (t.id === selectedTeam.id ? updater(t) : t))
    );
    markTeamDirty(selectedTeam.id);
  };

  const handleAddMember = (e) => {
    e.preventDefault();
    const trimmed = newMemberName.trim();
    if (!trimmed || !selectedTeam) return;
    updateSelectedTeam((t) => ({
      ...t,
      members: [
        ...t.members,
        {
          id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: trimmed,
          role: newMemberRole.trim(),
          order: t.members.length + 1,
        },
      ],
    }));
    setNewMemberName("");
    setNewMemberRole("");
  };

  const handleStartEdit = (member) => {
    setEditingMemberId(member.id);
    setEditMemberName(member.name);
    setEditMemberRole(member.role || "");
  };

  const handleSaveMemberEdit = (memberId) => {
    const trimmed = editMemberName.trim();
    if (!trimmed) return;
    updateSelectedTeam((t) => ({
      ...t,
      members: t.members.map((m) =>
        m.id === memberId
          ? { ...m, name: trimmed, role: editMemberRole.trim() }
          : m
      ),
    }));
    setEditingMemberId(null);
  };

  const handleDeleteMember = (memberId) => {
    updateSelectedTeam((t) => ({
      ...t,
      members: t.members.filter((m) => m.id !== memberId),
    }));
  };

  const handleMoveOrder = (index, delta) => {
    if (!selectedTeam) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= selectedTeam.members.length) return;
    updateSelectedTeam((t) => {
      const copy = [...t.members];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return { ...t, members: copy };
    });
  };

  const handleReassignTeam = (member, targetTeamId) => {
    if (!selectedTeam || !targetTeamId || targetTeamId === selectedTeam.id) return;
    setTeams((prev) =>
      prev.map((t) => {
        if (t.id === selectedTeam.id) {
          return {
            ...t,
            members: t.members.filter((m) => m.id !== member.id),
          };
        }
        if (t.id === targetTeamId) {
          return {
            ...t,
            members: [
              ...t.members,
              { ...member, order: t.members.length + 1 },
            ],
          };
        }
        return t;
      })
    );
    markTeamDirty(selectedTeam.id);
    markTeamDirty(targetTeamId);
    showToast("info", `تم نقل "${member.name}" إلى المسودة — لا تنسَ حفظ المسودة.`);
  };

  const persistDirtyDrafts = async () => {
    if (!supabase) return true;
    const idsToSave = Array.from(dirtyTeams);
    for (const tid of idsToSave) {
      const team = teams.find((t) => t.id === tid);
      if (!team) continue;
      const leaderPrimary =
        team.mode === "single_leader" ? team.leader : team.leftLeader;
      const leaderSecondary =
        team.mode === "dual_x" ? team.rightLeader : "";
      const payloadMembers = team.members.map((m) => ({
        name: m.name,
        role: m.role || "",
      }));
      const { error } = await supabase.rpc("save_team_draft", {
        p_team_id: team.id,
        p_leader_primary: leaderPrimary || "",
        p_leader_secondary: leaderSecondary || "",
        p_members: payloadMembers,
      });
      if (error) {
        showToast("error", `خطأ أثناء حفظ مسودة ${team.teamName}: ${error.message}`);
        return false;
      }
    }
    setDirtyTeams(new Set());
    return true;
  };

  const handleSaveDraft = async () => {
    setBusyAction("save");
    const ok = await persistDirtyDrafts();
    setBusyAction("");
    if (ok) {
      showToast("success", "تم حفظ المسودة بنجاح (لم تُنشر للزوار بعد).");
    }
  };

  const handlePublish = async () => {
    if (!supabase) return;
    setBusyAction("publish");
    const ok = await persistDirtyDrafts();
    if (!ok) {
      setBusyAction("");
      return;
    }
    const { data, error } = await supabase.rpc("publish_draft", {
      p_notes: publishNotes.trim(),
    });
    setBusyAction("");
    if (error) {
      showToast("error", `فشل النشر: ${error.message}`);
      return;
    }
    setPublishNotes("");
    showToast(
      "success",
      `تم نشر النسخة v${data?.version_number || ""} بنجاح لجميع الزوار!`
    );
    await verifyAdminAndLoad(session);
  };

  const handleRollback = async (revision) => {
    if (!supabase) return;
    const confirmed = window.confirm(
      `هل تريد استعادة النسخة v${revision.version_number} ونشرها مباشرة؟`
    );
    if (!confirmed) return;

    setBusyAction("rollback");
    const { data, error } = await supabase.rpc("rollback_to_revision", {
      p_revision_id: revision.id,
      p_notes: `استعادة النسخة v${revision.version_number}`,
    });
    setBusyAction("");
    if (error) {
      showToast("error", `فشلت الاستعادة: ${error.message}`);
      return;
    }
    setInspectedRevision(null);
    showToast(
      "success",
      `تمت استعادة النسخة v${data?.restored_from_version} في إصدار جديد v${data?.version_number}.`
    );
    await verifyAdminAndLoad(session);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      draftTeams: teams,
      currentPublishedRevision: revisions.find((r) => r.is_current) || null,
      revisionsCount: revisions.length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `a3lmy100-names-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLocalStorage = () => {
    const legacy = exportLegacyLocalStorageRosters();
    const keys = Object.keys(legacy);
    if (!keys.length) {
      showToast("info", "لا توجد بيانات قديمة محفوظة في localStorage على هذا المتصفح.");
      return;
    }
    setTeams((prev) =>
      prev.map((team) => {
        const list = legacy[team.id];
        if (!Array.isArray(list)) return team;
        markTeamDirty(team.id);
        return {
          ...team,
          members: list.map((name, idx) => ({
            id: `ls-${team.id}-${idx + 1}-${Date.now()}`,
            name,
            role: "",
            order: idx + 1,
          })),
        };
      })
    );
    showToast(
      "success",
      `تم استيراد الأسماء من localStorage للمسودة (${keys.join(", ")}). اضغط حفظ المسودة ثم نشر.`
    );
  };

  const handleImportJsonFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const importedTeams =
        parsed.draftTeams || parsed.snapshot?.teams || parsed.teams;
      if (!Array.isArray(importedTeams)) {
        showToast("error", "ملف النسخة الاحتياطية غير صالح.");
        return;
      }
      const byId = new Map(importedTeams.map((t) => [t.id, t]));
      setTeams((prev) =>
        prev.map((team) => {
          const src = byId.get(team.id);
          if (!src) return team;
          markTeamDirty(team.id);
          return {
            ...team,
            leader: src.leader ?? team.leader,
            leftLeader: src.leftLeader ?? team.leftLeader,
            rightLeader: src.rightLeader ?? team.rightLeader,
            members: Array.isArray(src.members)
              ? src.members
                  .filter((m) => m && m.name)
                  .map((m, idx) => ({
                    id: `imp-${team.id}-${idx + 1}-${Date.now()}`,
                    name: String(m.name).trim(),
                    role: typeof m.role === "string" ? m.role.trim() : "",
                    order: idx + 1,
                  }))
              : team.members,
          };
        })
      );
      showToast("success", "تم استيراد ملف النسخة الاحتياطية إلى المسودة.");
    } catch {
      showToast("error", "تعذر قراءة ملف JSON.");
    }
  };

  if (!configured) {
    return (
      <div className="login-wrapper">
        <div className="login-card">
          <h1>إعداد قاعدة البيانات المجانية مطلوب</h1>
          <p>
            لم يتم ربط متغيرات Supabase العامة بعد (<code>VITE_SUPABASE_URL</code> و{" "}
            <code>VITE_SUPABASE_ANON_KEY</code>).
          </p>
          <div className="alert alert-info">
            1. أنشئ مشروعاً مجانياً على Supabase (بدون بطاقة بنكية).<br />
            2. نفّذ ملف <code>supabase/schema.sql</code> ثم <code>supabase/seed.sql</code> في SQL Editor.<br />
            3. أنشئ حساب المدير في Authentication &gt; Users وأضف بريده في <code>admin_users</code>.<br />
            4. أضف المتغيرين في <code>.env.local</code> أو GitHub Repository Variables ثم أعد البناء.
          </div>
          <a href="/Presentation-Code/" className="btn btn-primary">
            العودة إلى العرض العام
          </a>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="login-wrapper">
        <div className="login-card">
          <h1>جاري التحقق من الجلسة...</h1>
        </div>
      </div>
    );
  }

  if (!session || !isAdmin) {
    return (
      <div className="login-wrapper">
        <form className="login-card" onSubmit={handleLogin}>
          <h1>لوحة إدارة الأسماء — A3LMY100</h1>
          <p>تسجيل دخول المسؤولين المعتمدين فقط لإدارة أسماء الفرق والنشر.</p>

          {loginError && <div className="alert alert-error">{loginError}</div>}

          <div className="field">
            <label htmlFor="admin-email">البريد الإلكتروني</label>
            <input
              id="admin-email"
              type="email"
              className="input"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-password">كلمة المرور</label>
            <input
              id="admin-password"
              type="password"
              className="input"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%" }}
            disabled={signingIn}
          >
            {signingIn ? "جاري الدخول..." : "دخول المسؤول"}
          </button>

          <div style={{ marginTop: 14, textAlign: "center" }}>
            <a href="/Presentation-Code/" className="btn btn-sm">
              العودة إلى العرض العام
            </a>
          </div>
        </form>
      </div>
    );
  }

  const currentRev = revisions.find((r) => r.is_current);

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-brand">
          <div>
            <div className="admin-brand-title">A3LMY100 • Admin Dashboard</div>
            <div className="admin-brand-sub">
              إدارة أسماء الفرق فقط • {session.user.email}
            </div>
          </div>
          {currentRev && (
            <span className="badge live">
              المنشور حالياً: v{currentRev.version_number}
            </span>
          )}
          {dirtyTeams.size > 0 && (
            <span className="badge dirty">تغييرات غير محفوظة في المسودة</span>
          )}
        </div>

        <div className="admin-topbar-actions">
          <a
            href="/Presentation-Code/?preview=draft"
            target="_blank"
            rel="noreferrer"
            className="btn"
          >
            معاينة المسودة
          </a>
          <a
            href="/Presentation-Code/"
            target="_blank"
            rel="noreferrer"
            className="btn"
          >
            العرض المباشر
          </a>
          <button type="button" className="btn" onClick={handleExportJson}>
            تصدير نسخة احتياطية JSON
          </button>
          <button type="button" className="btn btn-danger" onClick={handleLogout}>
            تسجيل خروج
          </button>
        </div>
      </header>

      {feedback && (
        <div
          className={`alert alert-${feedback.type}`}
          role={feedback.type === "error" ? "alert" : "status"}
          aria-live={feedback.type === "error" ? "assertive" : "polite"}
        >
          {feedback.text}
        </div>
      )}

      {loadingData ? (
        <div className="card">جاري تحميل بيانات الفرق والمراجعات...</div>
      ) : databaseSetupError ? (
        <section className="card admin-setup-warning" role="alert">
          <h2>قاعدة البيانات لم تكتمل بعد</h2>
          <p>
            اتصل بمسؤول لإكمال إعداد الفرق في Supabase وتشغيل ملف البيانات الأولية. لن نعرض بيانات تجريبية أو نسمح بحفظها بدلاً من بيانات قاعدة البيانات.
          </p>
        </section>
      ) : (
        <>
          <div className="team-tabs" role="tablist" aria-label="الفرق">
            {teams.map((team) => (
              <button
                key={team.id}
                type="button"
                role="tab"
                aria-selected={selectedTeam?.id === team.id}
                className={`team-tab ${
                  selectedTeam?.id === team.id ? "active" : ""
                }`}
                onClick={() => {
                  setSelectedTeamId(team.id);
                  setEditingMemberId(null);
                }}
              >
                <span>{team.teamName}</span>
                <span className="team-tab-count">{team.members.length}</span>
                {dirtyTeams.has(team.id) && <span>•</span>}
              </button>
            ))}
          </div>

          <div className="grid-2">
            {/* Left column: Team editor */}
            {selectedTeam && (
              <section className="card">
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 14,
                  }}
                >
                  <h2>
                    {selectedTeam.teamName} (سلايد {selectedTeam.slideNumber})
                  </h2>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleImportLocalStorage}
                    >
                      استيراد من هذا المتصفح
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => importFileRef.current?.click()}
                    >
                      استيراد ملف JSON
                    </button>
                    <input
                      ref={importFileRef}
                      type="file"
                      accept="application/json"
                      hidden
                      onChange={handleImportJsonFile}
                    />
                  </div>
                </div>

                {/* Preserved Leaders / Roles */}
                <div className="leaders-row">
                  {selectedTeam.mode === "single_leader" ? (
                    <div className="field">
                      <label htmlFor="leader-single">قائد الفريق (LEADER)</label>
                      <input
                        id="leader-single"
                        className="input"
                        value={selectedTeam.leader}
                        onChange={(e) =>
                          updateSelectedTeam((t) => ({
                            ...t,
                            leader: e.target.value,
                          }))
                        }
                      />
                    </div>
                  ) : (
                    <>
                      <div className="field">
                        <label htmlFor="leader-left">القائد الأول (يمين/يسار X)</label>
                        <input
                          id="leader-left"
                          className="input"
                          value={selectedTeam.leftLeader}
                          onChange={(e) =>
                            updateSelectedTeam((t) => ({
                              ...t,
                              leftLeader: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="leader-right">القائد الثاني</label>
                        <input
                          id="leader-right"
                          className="input"
                          value={selectedTeam.rightLeader}
                          onChange={(e) =>
                            updateSelectedTeam((t) => ({
                              ...t,
                              rightLeader: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Add member */}
                <form className="add-form" onSubmit={handleAddMember}>
                  <input
                    className="input"
                    placeholder="أضف اسماً جديداً..."
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    maxLength={120}
                  />
                  <input
                    className="input"
                    placeholder="الدور أو الصفة (اختياري)"
                    value={newMemberRole}
                    onChange={(e) => setNewMemberRole(e.target.value)}
                    maxLength={80}
                  />
                  <button type="submit" className="btn btn-primary">
                    + إضافة
                  </button>
                </form>

                {/* Members list */}
                <div className="members-list">
                  {selectedTeam.members.length === 0 && (
                    <div className="alert alert-info">
                      لا يوجد أعضاء مضافون في مسودة هذا الفريق بعد.
                    </div>
                  )}

                  {selectedTeam.members.map((member, idx) => {
                    const isEditing = editingMemberId === member.id;
                    const targetMove =
                      moveTargets[member.id] ||
                      teams.find((t) => t.id !== selectedTeam.id)?.id ||
                      "";

                    return (
                      <div key={member.id} className="member-row">
                        {isEditing ? (
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 8,
                              width: "100%",
                            }}
                          >
                            <input
                              className="input"
                              style={{ flex: 1, minWidth: 160 }}
                              value={editMemberName}
                              onChange={(e) => setEditMemberName(e.target.value)}
                              autoFocus
                            />
                            <input
                              className="input"
                              style={{ flex: 1, minWidth: 130 }}
                              placeholder="الدور (اختياري)"
                              value={editMemberRole}
                              onChange={(e) => setEditMemberRole(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() => handleSaveMemberEdit(member.id)}
                            >
                              تطبيق
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setEditingMemberId(null)}
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="member-row-main">
                              <span className="member-order">#{idx + 1}</span>
                              <span className="member-name">{member.name}</span>
                              {member.role && (
                                <span className="member-role">{member.role}</span>
                              )}
                            </div>

                            <div className="member-actions">
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={idx === 0}
                                onClick={() => handleMoveOrder(idx, -1)}
                                title="تحريك لأعلى"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={idx === selectedTeam.members.length - 1}
                                onClick={() => handleMoveOrder(idx, 1)}
                                title="تحريك لأسفل"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleStartEdit(member)}
                              >
                                تعديل
                              </button>
                              <select
                                className="select"
                                style={{ width: "auto", padding: "4px 8px", fontSize: "0.78rem" }}
                                aria-label="نقل إلى فريق"
                                value={targetMove}
                                onChange={(e) =>
                                  setMoveTargets((prev) => ({
                                    ...prev,
                                    [member.id]: e.target.value,
                                  }))
                                }
                              >
                                {teams
                                  .filter((t) => t.id !== selectedTeam.id)
                                  .map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.teamName}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleReassignTeam(member, targetMove)}
                              >
                                نقل
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => handleDeleteMember(member.id)}
                              >
                                حذف
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Right column: Save Draft, Atomic Publish, Revision History */}
            <aside>
              <section className="card publish-box">
                <h2>الحفظ والنشر</h2>
                <button
                  type="button"
                  className="btn"
                  disabled={dirtyTeams.size === 0 || busyAction !== ""}
                  onClick={handleSaveDraft}
                >
                  {busyAction === "save" ? "جاري حفظ المسودة..." : "حفظ كمسودة (Draft)"}
                </button>

                <div className="field" style={{ marginBottom: 4 }}>
                  <label htmlFor="publish-notes">ملاحظة الإصدار (اختياري)</label>
                  <input
                    id="publish-notes"
                    className="input"
                    placeholder="مثال: تحديث أسماء فريق XVIII"
                    value={publishNotes}
                    onChange={(e) => setPublishNotes(e.target.value)}
                    maxLength={240}
                  />
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyAction !== ""}
                  onClick={handlePublish}
                >
                  {busyAction === "publish"
                    ? "جاري النشر الذري..."
                    : "نشر التغييرات لجميع الزوار"}
                </button>
              </section>

              <section className="card">
                <h2 style={{ marginBottom: 12 }}>سجل الإصدارات (Revisions)</h2>
                {revisions.length === 0 && (
                  <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
                    لا توجد نسخ منشورة بعد.
                  </p>
                )}

                {revisions.map((rev) => (
                  <div key={rev.id} className="revision-item">
                    <div className="revision-head">
                      <strong>النسخة v{rev.version_number}</strong>
                      {rev.is_current && <span className="badge live">منشورة</span>}
                    </div>
                    <div className="revision-meta">
                      {formatDate(rev.created_at)}
                      {rev.created_by_email ? ` • ${rev.created_by_email}` : ""}
                    </div>
                    {rev.notes && (
                      <div style={{ fontSize: "0.84rem", marginTop: 4 }}>
                        {rev.notes}
                      </div>
                    )}
                    <div className="revision-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setInspectedRevision(rev)}
                      >
                        عرض الأسماء
                      </button>
                      {!rev.is_current && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busyAction !== ""}
                          onClick={() => handleRollback(rev)}
                        >
                          استعادة هذه النسخة
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            </aside>
          </div>
        </>
      )}

      {inspectedRevision && (
        <div
          className="modal-backdrop"
          onClick={() => setInspectedRevision(null)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="revision-dialog-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setInspectedRevision(null);
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 14,
              }}
            >
              <h3 id="revision-dialog-title">
                محتوى النسخة v{inspectedRevision.version_number}
              </h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setInspectedRevision(null)}
              >
                إغلاق
              </button>
            </div>

            {(inspectedRevision.snapshot?.teams || []).map((t) => (
              <div key={t.id} style={{ marginBottom: 14 }}>
                <strong>
                  {t.teamName} ({(t.members || []).length})
                </strong>
                <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginBottom: 6 }}>
                  {t.mode === "single_leader"
                    ? `القائد: ${t.leader}`
                    : `القادة: ${t.leftLeader} & ${t.rightLeader}`}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {(t.members || []).map((m, i) => (
                    <span key={`${m.name}-${i}`} className="badge">
                      {m.name}
                      {m.role ? ` (${m.role})` : ""}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
