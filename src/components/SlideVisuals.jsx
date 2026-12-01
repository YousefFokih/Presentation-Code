import React, { useState, useEffect, useRef, memo } from "react";

/**
 * Fullscreen background image using <picture> (WebP + JPEG fallback)
 * with async decoding so image decode never blocks the main thread.
 */
export const FullscreenBackground = memo(function FullscreenBackground({
  slideId,
  bg,
}) {
  if (!bg) return null;
  return (
    <>
      <picture key={`bg-${slideId}`} className="fullscreen-bg-picture" aria-hidden="true">
        <source type="image/webp" srcSet={bg.webp} />
        <img
          src={bg.fallback}
          alt=""
          className="fullscreen-bg-layer"
          decoding="async"
          fetchPriority="high"
        />
      </picture>
      <div className="fullscreen-vignette-overlay" />
    </>
  );
});

/**
 * Isolated typewriter hero for Slide 1 so typing ticks don't re-render App.
 */
export const TypewriterHero = memo(function TypewriterHero() {
  const [typed, setTyped] = useState("");
  const [subReady, setSubReady] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const fullText = "A3LMY100";

    if (prefersReduced) {
      setTyped(fullText);
      setSubReady(true);
      return;
    }

    let i = 0;
    let subTimer;
    const timer = setInterval(() => {
      i += 1;
      setTyped(fullText.slice(0, i));
      if (i >= fullText.length) {
        clearInterval(timer);
        subTimer = setTimeout(() => setSubReady(true), 250);
      }
    }, 110);

    return () => {
      clearInterval(timer);
      if (subTimer) clearTimeout(subTimer);
    };
  }, []);

  return (
    <section className="slide-inner slide-1">
      <h1 className="hero-typewriter">
        {typed}
        <span className="typing-cursor">|</span>
      </h1>
      <p className={`hero-subtitle ${subReady ? "show" : ""}`}>
        اللجنة الإعلامية — مجموعة أم النور الكشفية
      </p>
      <div className={`hero-season-glow ${subReady ? "show" : ""}`}>
        2026 / 2027
      </div>
    </section>
  );
});

/**
 * Isolated Matthew 5:16 verse reveal for Slide 4.
 * Preserves click-to-complete / immediate full readability as well as typing reveal.
 */
export const TypewriterVerse = memo(function TypewriterVerse() {
  const verse =
    "«فَلْيُضِئْ نُورُكُمْ هكَذَا قُدَّامَ النَّاسِ، لِكَيْ يَرَوْا أَعْمَالَكُمُ الْحَسَنَةَ، وَيُمَجِّدُوا أَبَاكُمُ الَّذِي فِي السَّمَاوَاتِ»";
  const [refReady, setRefReady] = useState(false);
  const textContainerRef = useRef(null);
  const textNodeRef = useRef(null);
  const completedRef = useRef(false);
  const timerRef = useRef(null);
  const refTimerRef = useRef(null);

  useEffect(() => {
    const textContainer = textContainerRef.current;
    if (!textContainer) return undefined;

    const textNode = document.createTextNode("");
    textContainer.replaceChildren(textNode);
    textNodeRef.current = textNode;

    const showCompleteVerse = () => {
      completedRef.current = true;
      textNode.data = verse;
    };

    if (completedRef.current) {
      showCompleteVerse();
      setRefReady(true);
      return () => {
        if (textNodeRef.current === textNode) textNodeRef.current = null;
      };
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      showCompleteVerse();
      setRefReady(true);
      return () => {
        if (textNodeRef.current === textNode) textNodeRef.current = null;
      };
    }

    let i = 0;
    timerRef.current = setInterval(() => {
      if (completedRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
        return;
      }

      i += 1;
      textNode.appendData(verse[i - 1]);
      if (i >= verse.length) {
        clearInterval(timerRef.current);
        timerRef.current = null;
        refTimerRef.current = setTimeout(() => setRefReady(true), 300);
      }
    }, 38);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (refTimerRef.current) clearTimeout(refTimerRef.current);
      if (textNodeRef.current === textNode) textNodeRef.current = null;
    };
  }, [verse]);

  const handleRevealNow = () => {
    completedRef.current = true;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (refTimerRef.current) {
      clearTimeout(refTimerRef.current);
      refTimerRef.current = null;
    }
    if (!refReady) {
      if (textNodeRef.current) textNodeRef.current.data = verse;
      setRefReady(true);
    }
  };

  return (
    <section
      className="slide-inner slide-2"
      role="button"
      tabIndex={0}
      aria-label="انقر أو اضغط Enter لعرض الآية كاملة"
      aria-expanded={refReady}
      onClick={handleRevealNow}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleRevealNow();
        }
      }}
    >
      <div className="verse-handwriting-box">
        <p className="verse-handwriting-text" ref={textContainerRef} />
        <div className={`verse-ref-glow ${refReady ? "show" : ""}`}>
          (متى ٥: ١٦)
        </div>
      </div>
    </section>
  );
});
