import React, { useState, useEffect, useCallback, useRef, useMemo, memo } from "react";
import { flushSync } from "react-dom";
import "./styles.css";
import {
  INITIAL_TEAMS,
  LOGO_ASSET,
  MEDIA_TRACKS,
  SLIDES_META,
} from "./data/presentationData";
import {
  FullscreenBackground,
  TypewriterHero,
  TypewriterVerse,
} from "./components/SlideVisuals";
import { loadPresentationTeams } from "./services/publicRoster";

const TOTAL_SLIDES = SLIDES_META.length - 1; // 0..13 (14 slides total)
const SUPPORTS_VIEW_TRANSITIONS =
  typeof document !== "undefined" &&
  typeof document.startViewTransition === "function";

const RosterSlide = memo(function RosterSlide({ config }) {
  const [leadersRevealed, setLeadersRevealed] = useState(
    config.mode === "single_leader"
  );

  const members = config.members || [];
  const remainingPlaceholders = Math.max(
    0,
    (config.placeholderSlots || 0) - members.length
  );

  return (
    <div className="slide-inner roster-slide">
      <div className="roster-top-bar">
        <div className="team-badge-glow">{config.teamName}</div>
      </div>

      {config.mode === "single_leader" ? (
        <div className="single-leader-header">
          <span className="leader-crown-tag">LEADER</span>
          <h2 className="single-leader-name">{config.leader}</h2>
        </div>
      ) : (
        <div className="dual-leader-stage">
          <div
            className={`dual-leader-name left-entry ${
              leadersRevealed ? "revealed" : ""
            }`}
          >
            {config.leftLeader}
          </div>

          <button
            type="button"
            className={`x-trigger-btn ${leadersRevealed ? "active" : ""}`}
            onClick={() => setLeadersRevealed(true)}
            title="اضغط لإظهار القادة"
          >
            <span>X</span>
          </button>

          <div
            className={`dual-leader-name right-entry ${
              leadersRevealed ? "revealed" : ""
            }`}
          >
            {config.rightLeader}
          </div>
        </div>
      )}

      <div
        className={`members-grid-container ${
          leadersRevealed ? "grid-visible" : "grid-dimmed"
        }`}
      >
        {members.map((member, idx) => (
          <div
            key={member.id || `${member.name}-${idx}`}
            className="member-pill-card"
            style={{ animationDelay: `${idx * 0.04}s` }}
          >
            <span className="member-pill-text">{member.name}</span>
            {member.role && (
              <span className="member-role-badge">{member.role}</span>
            )}
          </div>
        ))}

        {Array.from({ length: remainingPlaceholders }).map((_, i) => (
          <div
            key={`slot-${i}`}
            className="member-pill-card empty-slot-card"
            aria-hidden="true"
          >
            <span className="slot-dash">—</span>
          </div>
        ))}
      </div>
    </div>
  );
});

function preloadBackground(bg) {
  if (!bg || typeof Image === "undefined") return;
  const img = new Image();
  img.decoding = "async";
  img.src = bg.webp;
}

function formatShortTimestamp(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("ar-EG", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return "";
  }
}

export default function App() {
  const [currentSlide, setCurrentSlide] = useState(0);
  const currentSlideRef = useRef(currentSlide);
  currentSlideRef.current = currentSlide;
  const [introExiting, setIntroExiting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Centralized team roster state (published or admin draft preview)
  const [rosterState, setRosterState] = useState({
    teams: INITIAL_TEAMS,
    source: "seed",
    isPreview: false,
    isStale: false,
    offline: typeof navigator !== "undefined" ? !navigator.onLine : false,
    version: null,
    publishedAt: null,
    fetchedAt: null,
  });

  // Slide 2: Committee Structure
  const [s3Opened, setS3Opened] = useState(false);

  // Slide 3: IMPACT X 5
  const [s4Revealed, setS4Revealed] = useState(false);
  const [s4Expanded, setS4Expanded] = useState(false);

  // Slide 5: Media Tracks
  const [s5OpenTrack, setS5OpenTrack] = useState(null);

  // Slide 6: Top Leader stages (0 = "؟", 1 = "TOP LEADER", 2 = Names)
  const [s6Stage, setS6Stage] = useState(0);

  // Slide 12: Podcast announcement
  const [podcastRevealed, setPodcastRevealed] = useState(false);

  const touchStartRef = useRef(null);
  const preloadedIdsRef = useRef(new Set());
  const viewTransitionRef = useRef(null);
  const rosterRequestRef = useRef(0);

  const isPreviewQuery = useMemo(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("preview") === "draft";
  }, []);

  const refreshTeams = useCallback(async () => {
    const requestId = ++rosterRequestRef.current;
    const result = await loadPresentationTeams({ previewDraft: isPreviewQuery });
    if (requestId === rosterRequestRef.current) {
      setRosterState(result);
    }
  }, [isPreviewQuery]);

  useEffect(() => {
    refreshTeams();

    const handleOnline = () => {
      refreshTeams();
    };
    const handleOffline = () => {
      rosterRequestRef.current += 1;
      setRosterState((prev) => ({ ...prev, offline: true, isStale: true }));
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      rosterRequestRef.current += 1;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [refreshTeams]);

  const teamBySlide = useMemo(
    () => Object.fromEntries(rosterState.teams.map((t) => [t.slideNumber, t])),
    [rosterState.teams]
  );

  const navigateToSlide = useCallback((target) => {
    const previous = currentSlideRef.current;
    const next = typeof target === "function" ? target(previous) : target;
    if (next === previous) return;

    currentSlideRef.current = next;
    document.documentElement.dataset.slideDirection =
      next > previous ? "forward" : "backward";

    const prefersReducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (
      !prefersReducedMotion &&
      typeof document.startViewTransition === "function"
    ) {
      try {
        // A rapid second input should replace the in-flight visual transition
        // immediately instead of asking the browser to implicitly cancel it.
        const previousTransition = viewTransitionRef.current;
        if (previousTransition) {
          viewTransitionRef.current = null;
          try {
            previousTransition.skipTransition();
          } catch {
            // The transition may have settled between the ref check and skip.
          }
        }

        const transition = document.startViewTransition(() =>
          flushSync(() => setCurrentSlide(next))
        );
        viewTransitionRef.current = transition;

        // All lifecycle promises can reject when a transition is interrupted
        // or its update callback fails. Observe each promise independently so
        // neither expected skips nor callback failures become unhandled.
        transition.updateCallbackDone?.catch(() => {});
        transition.ready?.catch(() => {});
        transition.finished?.then(
          () => {
            if (viewTransitionRef.current === transition) {
              viewTransitionRef.current = null;
            }
          },
          () => {
            if (viewTransitionRef.current === transition) {
              viewTransitionRef.current = null;
            }
          }
        );
        return;
      } catch {
        // Older or constrained browsers continue with the CSS entrance fallback.
        viewTransitionRef.current = null;
      }
    }

    setCurrentSlide(next);
  }, []);

  const handleNextSlide = useCallback(() => {
    navigateToSlide((prev) => (prev < TOTAL_SLIDES ? prev + 1 : prev));
  }, [navigateToSlide]);

  const handlePrevSlide = useCallback(() => {
    navigateToSlide((prev) => (prev > 0 ? prev - 1 : prev));
  }, [navigateToSlide]);

  const handleEnterFromLogo = useCallback(() => {
    if (introExiting) return;
    setIntroExiting(true);
    setTimeout(() => {
      navigateToSlide(1);
      setIntroExiting(false);
    }, 360);
  }, [introExiting, navigateToSlide]);

  // Reset per-slide interactions & preload ONLY next slide image
  useEffect(() => {
    setMenuOpen(false);
    setS3Opened(false);
    setS4Revealed(false);
    setS4Expanded(false);
    setPodcastRevealed(false);
    setS5OpenTrack(null);
    setS6Stage(0);

    const nextSlideMeta = SLIDES_META[currentSlide + 1];
    if (nextSlideMeta?.bg && !preloadedIdsRef.current.has(nextSlideMeta.id)) {
      const schedulePreload = () => {
        preloadedIdsRef.current.add(nextSlideMeta.id);
        preloadBackground(nextSlideMeta.bg);
      };
      if (currentSlide === 0 && typeof window.requestIdleCallback === "function") {
        const idleId = window.requestIdleCallback(schedulePreload, { timeout: 1200 });
        return () => window.cancelIdleCallback(idleId);
      }
      const t = setTimeout(schedulePreload, currentSlide === 0 ? 500 : 120);
      return () => clearTimeout(t);
    }
  }, [currentSlide]);

  // Keyboard navigation + Escape closes menu
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        return;
      }
      if (
        document.activeElement &&
        ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowDown" ||
        e.key === "PageDown"
      ) {
        navigateToSlide((prev) => (prev < TOTAL_SLIDES ? prev + 1 : prev));
      } else if (
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "PageUp"
      ) {
        navigateToSlide((prev) => (prev > 0 ? prev - 1 : prev));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigateToSlide]);

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0) handleNextSlide();
    else handlePrevSlide();
  };

  const activeSlideMeta = SLIDES_META[currentSlide] || SLIDES_META[0];
  const activeTeamConfig = teamBySlide[currentSlide];
  const lastUpdatedText = formatShortTimestamp(
    rosterState.publishedAt || rosterState.fetchedAt
  );

  return (
    <div
      className={`presentation-viewport${
        SUPPORTS_VIEW_TRANSITIONS ? " has-view-transitions" : ""
      }`}
      dir="rtl"
      onClick={() => {
        if (menuOpen) setMenuOpen(false);
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Fullscreen Animated Background Image (Hidden on Slide 0 Black Screen) */}
      {currentSlide !== 0 && activeSlideMeta.bg && (
        <FullscreenBackground slideId={currentSlide} bg={activeSlideMeta.bg} />
      )}

      {/* Non-intrusive Status Pill (Draft Preview / Offline / Stale Cache) */}
      {(rosterState.isPreview || rosterState.offline || rosterState.isStale) &&
        currentSlide !== 0 && (
          <div
            className={`data-status-pill ${
              rosterState.isPreview ? "preview" : "stale"
            }`}
            role="status"
            aria-live="polite"
            onClick={(e) => e.stopPropagation()}
          >
            {rosterState.isPreview ? (
              <>
                <span>معاينة المسودة (غير منشورة)</span>
                <a href="/Presentation-Code/admin/">لوحة الإدارة</a>
              </>
            ) : (
              <>
                <span>
                  {rosterState.offline
                    ? "وضع عدم الاتصال — قد تكون الأسماء غير محدثة"
                    : "بيانات مخزنة مؤقتاً — قد تكون غير محدثة"}
                  {lastUpdatedText ? ` (${lastUpdatedText})` : ""}
                </span>
                {!rosterState.offline && (
                  <button type="button" onClick={refreshTeams}>
                    تحديث
                  </button>
                )}
              </>
            )}
          </div>
        )}

      {/* Logo Trigger Button for Slides Menu (Closed by Default) */}
      {currentSlide !== 0 && (
        <div
          className="top-corner-menu-wrap"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={`logo-menu-btn ${menuOpen ? "open" : ""}`}
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="فتح أو إغلاق قائمة التنقل"
            aria-expanded={menuOpen}
            title="قائمة السلايدات"
          >
            <span className="logo-continuous-aura" aria-hidden="true" />
            <picture>
              <source type="image/webp" srcSet={LOGO_ASSET.webp} />
              <img
                src={LOGO_ASSET.fallback}
                alt="Om ElNour Logo"
                className="logo-trigger-img"
                width="54"
                height="54"
                decoding="async"
              />
            </picture>
          </button>

          {menuOpen && (
            <nav className="corner-slides-drawer" aria-label="السلايدات">
              <div className="drawer-header">
                <span className="dock-brand">
                  A3LMY100 <span>• 2026/2027</span>
                </span>
                <span className="dock-counter" dir="ltr">
                  {currentSlide} / {TOTAL_SLIDES}
                </span>
              </div>

              <div className="drawer-slides-list">
                {SLIDES_META.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    className={`drawer-slide-item ${
                      currentSlide === slide.id ? "active" : ""
                    }`}
                    style={{ "--idx": idx }}
                    onClick={() => {
                      navigateToSlide(slide.id);
                      setMenuOpen(false);
                    }}
                  >
                    <span className="drawer-item-index">
                      {String(slide.id).padStart(2, "0")}
                    </span>
                    <span className="drawer-item-label">{slide.label}</span>
                  </button>
                ))}
              </div>
            </nav>
          )}
        </div>
      )}

      {/* Main Slide Stage */}
      <main className="slides-stage">
        {/* SLIDE 0: BLACK SCREEN + LOGO ENTRY */}
        {currentSlide === 0 && (
          <section
            className={`slide-inner slide-0-splash ${
              introExiting ? "is-exiting" : ""
            }`}
          >
            <button
              type="button"
              className="splash-logo-btn"
              onClick={handleEnterFromLogo}
              aria-label="اضغط للدخول إلى العرض"
              title="اضغط للدخول"
            >
              <span className="splash-logo-halo" aria-hidden="true" />
              <picture>
                <source type="image/webp" srcSet={LOGO_ASSET.webp} />
                <img
                  src={LOGO_ASSET.fallback}
                  alt="Om ElNour Media Logo"
                  className="splash-logo-img"
                  width="250"
                  height="250"
                  fetchPriority="high"
                />
              </picture>
            </button>
          </section>
        )}

        {/* SLIDE 1: A3LMY100 */}
        {currentSlide === 1 && <TypewriterHero />}

        {/* SLIDE 2: COMMITTEE STRUCTURE */}
        {currentSlide === 2 && (
          <section className="slide-inner slide-3">
            <button
              type="button"
              className={`structure-main-trigger ${s3Opened ? "opened" : ""}`}
              onClick={() => setS3Opened(true)}
              aria-expanded={s3Opened}
            >
              هيكل اللجنة
            </button>

            {s3Opened && (
              <div className="structure-tree-reveal">
                <div className="structure-year-badge">قيادة 2026 / 2027</div>

                <div className="leader-node-group">
                  <span className="node-role-label">قائد اللجنة</span>
                  <div className="structure-bar primary-bar">ق. كيرلس نان</div>
                </div>

                <div className="dual-arrows-svg-wrap">
                  <svg
                    viewBox="0 0 400 90"
                    className="animated-branch-svg"
                    preserveAspectRatio="none"
                  >
                    <path
                      d="M 200 0 C 200 45, 95 40, 95 82"
                      className="branch-line"
                    />
                    <polygon
                      points="95,90 88,76 102,76"
                      className="branch-head"
                    />

                    <path
                      d="M 200 0 C 200 45, 305 40, 305 82"
                      className="branch-line"
                    />
                    <polygon
                      points="305,90 298,76 312,76"
                      className="branch-head"
                    />
                  </svg>
                </div>

                <div className="assistants-dual-row">
                  <div className="structure-bar assistant-bar left-bar">
                    م.ق ش/ يؤانا طارق
                  </div>
                  <div className="structure-bar assistant-bar right-bar">
                    م.ق ق/يوسف فوكية
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* SLIDE 3: IMPACT X 5 */}
        {currentSlide === 3 && (
          <section className="slide-inner slide-4">
            <button
              type="button"
              className={`impact-hero-trigger ${s4Expanded ? "expanded" : ""}`}
              aria-label={s4Revealed ? "Reveal the IMPACT details" : "Reveal IMPACT"}
              aria-expanded={s4Expanded}
              onClick={() => {
                if (!s4Revealed) setS4Revealed(true);
                else setS4Expanded(true);
              }}
            >
              {s4Revealed ? (
                <span className="impact-word">IMPACT</span>
              ) : (
                <span className="impact-symbol" aria-hidden="true">
                  |
                </span>
              )}
              <span className="impact-x5-burst">X 5</span>
            </button>

            {s4Expanded && (
              <div className="impact-details-cascade">
                <div className="tagline-sequence">
                  <span className="tag-part p1">ONE TEAM</span>
                  <span className="tag-sep s1">|</span>
                  <span className="tag-part p2">MANY TALENTS</span>
                  <span className="tag-sep s2">|</span>
                  <span className="tag-part p3">ONE IMPACT</span>
                </div>

                <p className="impact-footer-signature">
                  إعلامية — مجموعة أم النور الكشفية 2026 / 2027
                </p>
              </div>
            )}
          </section>
        )}

        {/* SLIDE 4: MATTHEW 5:16 */}
        {currentSlide === 4 && <TypewriterVerse />}

        {/* SLIDE 5: MEDIA COMMITTEE */}
        {currentSlide === 5 && (
          <section className="slide-inner slide-5">
            <h2 className="tracks-main-heading">اللجنة الإعلامية</h2>

            <div className="tracks-elements-grid">
              {MEDIA_TRACKS.map((track, idx) => {
                const isOpen = s5OpenTrack === track.id;
                return (
                  <div
                    key={track.id}
                    className={`track-element-card ${isOpen ? "open" : ""}`}
                    style={{ animationDelay: `${idx * 0.08}s` }}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    onClick={() => setS5OpenTrack(isOpen ? null : track.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setS5OpenTrack(isOpen ? null : track.id);
                      }
                    }}
                  >
                    <div className="track-element-front">
                      <span className="track-icon-orb">{track.icon}</span>
                      <span className="track-en-title">{track.en}</span>
                    </div>

                    <div className="track-element-drawer">
                      <h3>{track.ar}</h3>
                      <p>{track.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* SLIDE 6: TOP LEADER */}
        {currentSlide === 6 && (
          <section className="slide-inner slide-6">
            {s6Stage === 0 && (
              <button
                type="button"
                className="mystery-question-orb"
                onClick={() => setS6Stage(1)}
                aria-label="Reveal the top leader"
                title="اضغط لاكتشاف المفاجأة"
              >
                <span>؟</span>
              </button>
            )}

            {s6Stage >= 1 && (
              <div className="top-leader-reveal-stage">
                <button
                  type="button"
                  className={`top-leader-title-btn ${
                    s6Stage === 2 ? "lifted" : ""
                  }`}
                  onClick={() => setS6Stage(2)}
                  aria-expanded={s6Stage === 2}
                >
                  TOP LEADER
                </button>

                {s6Stage === 2 && (
                  <div className="top-leaders-names-drop">
                    <div className="top-leader-name-card card-1">
                      ميرهان غبريال
                    </div>
                    <div className="top-leader-amp">&amp;</div>
                    <div className="top-leader-name-card card-2">
                      جورج موسي
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* SLIDES 7, 8, 9, 10, 11: TEAM ROSTERS (READ-ONLY PUBLIC) */}
        {activeTeamConfig && (
          <RosterSlide key={`roster-${currentSlide}`} config={activeTeamConfig} />
        )}

        {/* SLIDE 12: PODCAST ANNOUNCEMENT */}
        {currentSlide === 12 && (
          <section className="slide-inner podcast-slide" aria-live="polite">
            {!podcastRevealed ? (
              <button
                type="button"
                className="podcast-trigger"
                onClick={() => setPodcastRevealed(true)}
                aria-label="Reveal the podcast announcement"
              >
                !
              </button>
            ) : (
              <div className="podcast-announcement">
                <h1 className="podcast-word">PODCAST</h1>
                <h2 className="podcast-leader">BISHOY MICHAEL</h2>
                <p className="podcast-role">Podcast Leader</p>
                <button
                  type="button"
                  className="podcast-replay"
                  onClick={() => setPodcastRevealed(false)}
                  aria-label="Replay the podcast announcement"
                >
                  ↺
                </button>
              </div>
            )}
          </section>
        )}

        {/* SLIDE 13: THANK YOU */}
        {currentSlide === 13 && (
          <section className="slide-inner slide-13">
            <div className="thank-you-showcase" dir="ltr">
              <div className="ty-aura-ring" aria-hidden="true" />
              <div className="ty-scan-beam" aria-hidden="true" />

              <h1 className="thank-you-kinetic-word" aria-label="Thank You">
                {"Thank You".split("").map((char, idx) => (
                  <span
                    key={`${char}-${idx}`}
                    className={`ty-char ${char === " " ? "ty-space" : ""}`}
                    style={{ "--i": idx }}
                  >
                    {char === " " ? "\u00A0" : char}
                  </span>
                ))}
              </h1>

              <div className="ty-accent-bar" aria-hidden="true" />
            </div>
          </section>
        )}
      </main>

      {/* Bottom Right & Left Navigation Arrows (Mobile Friendly) */}
      <div
        className="bottom-nav-arrows"
        role="group"
        aria-label="التنقل بين الصفحات"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="bottom-arrow-btn arrow-right-btn"
          onClick={handleNextSlide}
          disabled={currentSlide === TOTAL_SLIDES}
          aria-label="الصفحة التالية"
          title="التالي"
        >
          ›
        </button>

        <span className="bottom-slide-indicator" dir="ltr">
          {currentSlide} / {TOTAL_SLIDES}
        </span>

        <button
          type="button"
          className="bottom-arrow-btn arrow-left-btn"
          onClick={handlePrevSlide}
          disabled={currentSlide === 0}
          aria-label="الصفحة السابقة"
          title="السابق"
        >
          ‹
        </button>
      </div>
    </div>
  );
}
