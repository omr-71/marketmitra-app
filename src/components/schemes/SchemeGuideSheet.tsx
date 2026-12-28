import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Globe,
  Phone,
  RotateCcw,
  Share2,
  Smartphone,
  X,
} from "lucide-react";

import { track } from "@/lib/analytics";
import type { Lang } from "@/lib/crops";
import {
  buildMissingDocsWhatsAppUrl,
  extractCleanDomain,
  extractSchemeShortMetric,
  formatCompactCardTitle,
  getDocumentMicroTip,
  getRelatedSchemesWithReason,
  getStateNameByCode,
  type FarmerScheme,
} from "@/lib/schemes";
import { useSchemeDocChecklist } from "@/lib/schemes-client";
import { SchemeEmblem } from "./SchemeEmblems";
import { SCHEMES_GLASS_COPY, isSafeExternalUrl, openOfficialPortalUrl } from "./schemes-i18n";

type SheetTab = "overview" | "steps" | "documents" | "faqs";

const TAB_ORDER: readonly SheetTab[] = ["overview", "steps", "documents", "faqs"];
const DISMISS_DISTANCE_PX = 110;
const DISMISS_VELOCITY_PX_MS = 0.55;

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function formatConciseAgency(raw: string | null | undefined): string {
  const s = (raw ?? "").trim();
  if (!s) return "Official Portal";
  if (/government of maharashtra|dept\.?\s*of agriculture.*maharashtra/i.test(s)) {
    return "Govt of Maharashtra";
  }
  if (/ministry of agriculture/i.test(s)) return "MoA&FW";
  if (/mahadbt/i.test(s)) return "MahaDBT";
  if (/nabard/i.test(s)) return "NABARD";
  if (/pm-kisan/i.test(s)) return "PM-KISAN";
  if (/pmfby/i.test(s)) return "PMFBY";
  if (/agristack/i.test(s)) return "AgriStack";
  return s.split(/[·—–|]/)[0]?.trim() || s;
}

function CircularProgressRing({ done, total }: { done: number; total: number }) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const pct = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  const r = 19;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - pct);

  return (
    <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient
          id={`mm-ring-${uid}`}
          x1="0"
          y1="0"
          x2="46"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--emerald-bright)" />
          <stop offset="100%" stopColor="var(--emerald)" />
        </linearGradient>
      </defs>
      <circle cx="23" cy="23" r={r} fill="none" stroke="var(--track-bg)" strokeWidth="4" />
      <circle
        cx="23"
        cy="23"
        r={r}
        fill="none"
        stroke={`url(#mm-ring-${uid})`}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 23 23)"
        style={{ transition: "stroke-dashoffset 320ms var(--spring-soft)" }}
      />
      <text
        x="23"
        y="26.5"
        textAnchor="middle"
        fill="var(--ink)"
        fontSize="11"
        fontWeight="700"
        className="tabular"
      >
        {Math.round(pct * 100)}%
      </text>
    </svg>
  );
}

function SingleGuideSheet({
  scheme,
  allSchemes,
  userStateCode,
  lang,
  saved,
  stackIndex,
  stackLength,
  onToggleSave,
  onPushScheme,
  onPop,
  onCloseAll,
  onToast,
}: {
  scheme: FarmerScheme;
  allSchemes: readonly FarmerScheme[];
  userStateCode: string;
  lang: Lang;
  saved: boolean;
  stackIndex: number;
  stackLength: number;
  onToggleSave: (slug: string) => void;
  onPushScheme: (next: FarmerScheme) => void;
  onPop: () => void;
  onCloseAll: () => void;
  onToast: (message: string) => void;
}) {
  const copy = SCHEMES_GLASS_COPY[lang];
  const isTop = stackIndex === stackLength - 1;
  const isReceded = !isTop;

  const [activeTab, setActiveTab] = useState<SheetTab>("overview");
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const sheetRef = useRef<HTMLElement | null>(null);
  const headerMidRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const tabTrackRef = useRef<HTMLDivElement | null>(null);
  const tabThumbRef = useRef<HTMLDivElement | null>(null);
  const tabBtnRefs = useRef<(HTMLButtonElement | null)[]>([null, null, null, null]);
  const tabThumbWidthRef = useRef<number>(72);
  const tabDragRef = useRef<{ active: boolean; pointerId: number; startX: number; moved: boolean }>(
    { active: false, pointerId: -1, startX: 0, moved: false },
  );

  const dragStateRef = useRef<{
    active: boolean;
    dragging: boolean;
    pointerId: number;
    startY: number;
    startTime: number;
    fromHandle: boolean;
  }>({
    active: false,
    dragging: false,
    pointerId: -1,
    startY: 0,
    startTime: 0,
    fromHandle: false,
  });

  useEffect(() => {
    setActiveTab("overview");
    setOpenFaqIdx(0);
    headerMidRef.current?.classList.remove("show");
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [scheme.slug]);

  // Passive rAF scroll listener for sticky sheet header title (DOM updates only on threshold flip!)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let rafId = 0;
    let prevShow = false;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const nextShow = el.scrollTop > 100;
        if (nextShow !== prevShow) {
          prevShow = nextShow;
          headerMidRef.current?.classList.toggle("show", nextShow);
        }
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [scheme.slug]);

  const measureTabs = useCallback(() => {
    const idx = TAB_ORDER.indexOf(activeTab);
    const btn = tabBtnRefs.current[idx];
    const thumb = tabThumbRef.current;
    if (!btn || !thumb) return;
    tabThumbWidthRef.current = btn.offsetWidth;
    thumb.style.width = `${btn.offsetWidth}px`;
    thumb.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
  }, [activeTab]);

  useIsomorphicLayoutEffect(() => {
    measureTabs();
    const el = tabTrackRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureTabs);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measureTabs, lang, scheme.slug]);

  const handleTabPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    tabDragRef.current = { active: true, pointerId: e.pointerId, startX: e.clientX, moved: false };
  };

  const handleTabPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = tabDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    if (!st.moved && Math.abs(e.clientX - st.startX) < 6) return;
    if (!st.moved) {
      st.moved = true;
      tabThumbRef.current?.classList.add("dragging");
    }

    const track = tabTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const relX = e.clientX - rect.left;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < TAB_ORDER.length; i += 1) {
      const btn = tabBtnRefs.current[i];
      if (!btn) continue;
      const dist = Math.abs(relX - (btn.offsetLeft + btn.offsetWidth / 2));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const nextTab = TAB_ORDER[bestIdx]!;
    if (nextTab !== activeTab) setActiveTab(nextTab);
    const thumbW = tabThumbWidthRef.current;
    const clampedLeft = Math.min(
      Math.max(3, relX - thumbW / 2),
      Math.max(3, rect.width - thumbW - 3),
    );
    if (tabThumbRef.current) {
      tabThumbRef.current.style.transform = `translate3d(${clampedLeft}px, 0, 0)`;
    }
  };

  const handleTabPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = tabDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    st.pointerId = -1;
    tabThumbRef.current?.classList.remove("dragging");
    measureTabs();
  };

  const { checkedIds, toggleDoc, resetDocs } = useSchemeDocChecklist(scheme.slug);

  const relatedItems = useMemo(
    () => getRelatedSchemesWithReason(scheme, allSchemes, userStateCode, lang, 4),
    [allSchemes, lang, scheme, userStateCode],
  );

  const agristackScheme = useMemo(
    () => allSchemes.find((s) => s.slug?.toLowerCase() === "agristack-farmer-id"),
    [allSchemes],
  );

  const documents = Array.isArray(scheme.documents) ? scheme.documents : [];
  const faqs = Array.isArray(scheme.faqs) ? scheme.faqs : [];
  const whoEligible = Array.isArray(scheme.whoEligible?.[lang]) ? scheme.whoEligible[lang] : [];
  const whoExcluded = Array.isArray(scheme.whoExcluded?.[lang]) ? scheme.whoExcluded[lang] : [];
  const applySteps = Array.isArray(scheme.applySteps?.[lang]) ? scheme.applySteps[lang] : [];

  const totalDocs = documents.length;
  const doneDocs = documents.filter((d) => checkedIds.includes(d.id)).length;
  const missingDocs = documents.filter((d) => !checkedIds.includes(d.id));
  const allDocsReady = totalDocs > 0 && doneDocs === totalDocs;

  const originLabel =
    scheme.level === "central" ? copy.centralScope : getStateNameByCode(scheme.stateCode, lang);
  const cleanTitle = formatCompactCardTitle(scheme, lang);
  const shortMetric = extractSchemeShortMetric(scheme, lang);
  const conciseAgency = formatConciseAgency(scheme.dept?.[lang] || scheme.sourceName);
  const cleanDomain = extractCleanDomain(scheme.portalUrl || "");
  const hasValidPortal = isSafeExternalUrl(scheme.portalUrl);

  const handleToggleDocWithToast = useCallback(
    (docId: string) => {
      const wasChecked = checkedIds.includes(docId);
      toggleDoc(docId);
      const nextDone = wasChecked ? Math.max(0, doneDocs - 1) : Math.min(totalDocs, doneDocs + 1);
      onToast(copy.toastDocChecked(nextDone, totalDocs));
    },
    [checkedIds, copy, doneDocs, onToast, toggleDoc, totalDocs],
  );

  const handleShare = useCallback(async () => {
    const shareUrl = `https://www.marketmitra.app/schemes/${scheme.slug}`;
    const shareText = `${cleanTitle} (${shortMetric}) — ${scheme.benefitHeadline?.[lang] ?? ""}`;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: cleanTitle, text: shareText, url: shareUrl });
        track("scheme_portal_clicked", { label: `${scheme.slug}:native-share` });
        return;
      } catch {
        // Fall back to clipboard
      }
    }

    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
        onToast(copy.toastLinkCopied);
        return;
      } catch {
        // Ignore clipboard errors
      }
    }

    onToast(copy.toastLinkCopied);
  }, [
    cleanTitle,
    copy.toastLinkCopied,
    lang,
    onToast,
    scheme.benefitHeadline,
    scheme.slug,
    shortMetric,
  ]);

  const beginDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, fromHandle: boolean) => {
      if (!isTop) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (!fromHandle) {
        const scroller = scrollRef.current;
        if (scroller && scroller.scrollTop > 0) return;
      }
      dragStateRef.current = {
        active: true,
        dragging: false,
        pointerId: e.pointerId,
        startY: e.clientY,
        startTime: performance.now(),
        fromHandle,
      };
    },
    [isTop],
  );

  const moveDrag = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const dy = e.clientY - st.startY;
    if (dy <= 0) {
      if (st.dragging && sheetRef.current) {
        sheetRef.current.style.transform = "";
      }
      return;
    }
    if (!st.fromHandle) {
      const scroller = scrollRef.current;
      if (scroller && scroller.scrollTop > 0) {
        st.active = false;
        return;
      }
    }
    if (!st.dragging && dy > 8) {
      st.dragging = true;
      sheetRef.current?.classList.add("dragging");
    }
    if (dy > 8 && sheetRef.current) {
      sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
    }
  }, []);

  const endDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
      const st = dragStateRef.current;
      if (!st.active || st.pointerId !== e.pointerId) return;
      const dy = Math.max(0, e.clientY - st.startY);
      const dt = Math.max(1, performance.now() - st.startTime);
      const velocity = dy / dt;

      st.active = false;
      st.dragging = false;
      st.pointerId = -1;
      if (sheetRef.current) {
        sheetRef.current.classList.remove("dragging");
        sheetRef.current.style.transform = "";
      }

      if (
        !cancelled &&
        (dy >= DISMISS_DISTANCE_PX || (dy > 45 && velocity >= DISMISS_VELOCITY_PX_MS))
      ) {
        onPop();
      }
    },
    [onPop],
  );

  return (
    <section
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label={cleanTitle}
      className={`floating-sheet${entered ? " open" : ""}${isReceded ? " receded" : ""}`}
      style={{
        zIndex: 120 + stackIndex * 4,
        pointerEvents: isTop ? "auto" : "none",
      }}
    >
      {/* Drag Handle */}
      <div
        className="grab-zone"
        onPointerDown={(e) => beginDrag(e, true)}
        onPointerMove={moveDrag}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
      >
        <div className="grab-bar" />
      </div>

      {/* Sheet Topbar */}
      <div className="sheet-topbar">
        <button
          type="button"
          onClick={stackLength > 1 ? onPop : onCloseAll}
          aria-label={stackLength > 1 ? copy.finderBack : copy.closeSheet}
          className="circle-btn lg"
        >
          {stackLength > 1 ? <ChevronLeft className="size-5" /> : <X className="size-4" />}
        </button>

        <div ref={headerMidRef} className="sheet-topbar-mid">
          <div className="size-6 shrink-0 overflow-hidden rounded-[7px]">
            <SchemeEmblem slug={scheme.slug} category={scheme.category} size={24} />
          </div>
          <span className="truncate text-[15px] font-bold">{cleanTitle}</span>
        </div>

        <button
          type="button"
          onClick={onCloseAll}
          aria-label={copy.closeSheet}
          className="circle-btn lg"
          style={{
            opacity: stackLength > 1 ? 1 : 0,
            pointerEvents: stackLength > 1 ? "auto" : "none",
          }}
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div
        ref={scrollRef}
        className="sheet-body no-scrollbar"
        onPointerDown={(e) => beginDrag(e, false)}
        onPointerMove={moveDrag}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
      >
        {/* Guide Hero Card */}
        <div className="guide-hero">
          <div className="flex items-center gap-3.5">
            <div className="size-14 shrink-0 overflow-hidden rounded-[16px] shadow-md">
              <SchemeEmblem slug={scheme.slug} category={scheme.category} size={56} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap gap-1.5">
                <span className="tiny-tag">{conciseAgency}</span>
              </div>
              <h2 className="text-[20px] font-extrabold leading-tight tracking-[-0.025em]">
                {cleanTitle}
              </h2>
            </div>
          </div>

          <div className="mt-3.5 mb-3 flex items-baseline justify-between gap-2">
            <span
              className="tabular text-[28px] font-extrabold tracking-[-0.03em]"
              style={{ color: "var(--emerald)" }}
            >
              {shortMetric}
            </span>
            <span className="tiny-tag">{originLabel}</span>
          </div>

          <div
            className="grid gap-2 pt-3"
            style={{
              borderTop: "0.5px solid var(--divider)",
              gridTemplateColumns: "0.85fr 1fr 1.3fr",
            }}
          >
            <div className="min-w-0">
              <div
                className="text-[9.5px] font-bold uppercase tracking-wider"
                style={{ color: "var(--ink-tertiary)" }}
              >
                {copy.metaKeyBenefit}
              </div>
              <div className="tabular mt-0.5 text-[12px] font-bold leading-snug">{shortMetric}</div>
            </div>
            <div className="min-w-0">
              <div
                className="text-[9.5px] font-bold uppercase tracking-wider"
                style={{ color: "var(--ink-tertiary)" }}
              >
                {copy.metaAgency}
              </div>
              <div className="mt-0.5 line-clamp-2 text-[12px] font-bold leading-snug">
                {conciseAgency}
              </div>
            </div>
            <div className="min-w-0">
              <div
                className="text-[9.5px] font-bold uppercase tracking-wider"
                style={{ color: "var(--ink-tertiary)" }}
              >
                {copy.metaPortal}
              </div>
              <div
                className="mt-0.5 overflow-hidden text-ellipsis whitespace-nowrap text-[11px] font-bold leading-snug"
                style={{ color: "var(--emerald)" }}
              >
                {cleanDomain}
              </div>
            </div>
          </div>
        </div>

        {/* 4-Tab Segmented Pill */}
        <div
          ref={tabTrackRef}
          role="tablist"
          aria-label="Scheme guide tabs"
          onPointerDown={handleTabPointerDown}
          onPointerMove={handleTabPointerMove}
          onPointerUp={handleTabPointerEnd}
          onPointerCancel={handleTabPointerEnd}
          className="guide-tabs"
        >
          <div ref={tabThumbRef} aria-hidden="true" className="guide-tab-thumb" />
          {(
            [
              { id: "overview" as const, label: copy.tabOverview },
              { id: "steps" as const, label: copy.tabSteps },
              { id: "documents" as const, label: copy.tabDocuments },
              { id: "faqs" as const, label: copy.tabFaqs },
            ] as const
          ).map((tab, idx) => (
            <button
              key={tab.id}
              ref={(el) => {
                tabBtnRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`guide-tab-btn${activeTab === tab.id ? " active" : ""}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <div key="tab-overview" className="tab-panel-in">
            <div className="sec-head">
              <span>{copy.highlightsHeading}</span>
            </div>
            <div className="glass-group space-y-2 p-4 text-[13.5px] leading-relaxed">
              <p className="font-semibold">{scheme.benefitHeadline?.[lang] ?? ""}</p>
              <p style={{ color: "var(--ink-secondary)" }}>{scheme.summary?.[lang] ?? ""}</p>
            </div>

            {whoEligible.length > 0 && (
              <>
                <div className="sec-head">
                  <span>{copy.whoCanApplyHeading}</span>
                </div>
                <div className="glass-group p-4 text-[13.5px] leading-relaxed">
                  <ul className="space-y-1.5">
                    {whoEligible.map((point, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span
                          className="mt-2 size-1.5 shrink-0 rounded-full"
                          style={{ background: "var(--emerald)" }}
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            <div className="sec-head">
              <span>{copy.keepInMindHeading}</span>
            </div>
            <div
              className="glass-group space-y-1.5 p-4 text-[13px] leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              <p>
                <strong style={{ color: "var(--ink)" }}>{scheme.applyMode?.[lang] ?? ""}</strong> ·{" "}
                {scheme.deadlineText?.[lang] ?? ""}
              </p>
              {whoExcluded.map((ex, idx) => (
                <p key={idx}>• {ex}</p>
              ))}
            </div>

            {relatedItems.length > 0 && (
              <>
                <div className="sec-head">
                  <span>{copy.relatedSchemes}</span>
                </div>
                <div className="glass-group">
                  {relatedItems.map(({ scheme: rel }) => (
                    <button
                      key={rel.slug}
                      type="button"
                      onClick={() => {
                        track("scheme_viewed", { label: rel.slug });
                        onPushScheme(rel);
                      }}
                      className="scheme-row"
                    >
                      <div className="emblem-box" style={{ width: 40, height: 40 }}>
                        <SchemeEmblem slug={rel.slug} category={rel.category} size={40} />
                      </div>
                      <div className="row-main">
                        <div className="row-title line-clamp-2" style={{ fontSize: 14.5 }}>
                          {formatCompactCardTitle(rel, lang)}
                        </div>
                        <div className="row-meta-line">
                          <span className="tiny-tag">
                            {rel.level === "central"
                              ? copy.centralScope
                              : getStateNameByCode(rel.stateCode, lang)}
                          </span>
                        </div>
                      </div>
                      <span className="benefit-pill tabular">
                        {extractSchemeShortMetric(rel, lang)}
                      </span>
                      <ChevronRight
                        className="size-4 shrink-0"
                        style={{ color: "var(--ink-tertiary)" }}
                      />
                    </button>
                  ))}
                </div>
              </>
            )}

            <p
              className="px-2 pb-2 text-center text-[11.5px]"
              style={{ color: "var(--ink-tertiary)" }}
            >
              {copy.sourceNote(scheme.sourceName || conciseAgency)}
            </p>
          </div>
        )}

        {/* TAB 2: HOW TO APPLY */}
        {activeTab === "steps" && (
          <div key="tab-steps" className="tab-panel-in">
            <div className="sec-head">
              <span>{copy.stepByStepHeading}</span>
            </div>
            <div className="glass-group p-4">
              <ol className="relative space-y-3.5 pl-0.5">
                {applySteps.map((step, idx, arr) => (
                  <li key={idx} className="relative flex items-start gap-3">
                    {idx < arr.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="absolute left-[12px] top-7 bottom-[-16px] w-[1.5px]"
                        style={{ background: "var(--divider)" }}
                      />
                    )}
                    <span
                      className="tabular relative z-10 flex size-[26px] shrink-0 items-center justify-center rounded-full text-[12px] font-extrabold"
                      style={{ background: "var(--emerald-tint)", color: "var(--emerald)" }}
                    >
                      {idx + 1}
                    </span>
                    <p className="pt-0.5 text-[13.5px] leading-snug">{step}</p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="glass-group flex flex-wrap gap-2 p-3.5">
              {hasValidPortal && (
                <a
                  href={scheme.portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track("scheme_portal_clicked", { label: scheme.slug })}
                  className="benefit-pill inline-flex items-center gap-1.5 px-3 py-2"
                >
                  <Globe className="size-3.5" />
                  <span>{cleanDomain}</span>
                  <ArrowUpRight className="size-3" />
                </a>
              )}
              {scheme.helpline && (
                <a
                  href={`tel:${scheme.helpline.replace(/[^0-9+]/g, "")}`}
                  onClick={() =>
                    track("scheme_portal_clicked", { label: `${scheme.slug}:helpline` })
                  }
                  className="tabular inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-bold"
                  style={{ background: "var(--track-bg)", color: "var(--ink)" }}
                >
                  <Phone className="size-3.5" style={{ color: "var(--emerald)" }} />
                  <span>
                    {copy.helplineLabel}: {scheme.helpline}
                  </span>
                </a>
              )}
              {scheme.appName && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-medium"
                  style={{ background: "var(--track-bg)", color: "var(--ink-secondary)" }}
                >
                  <Smartphone className="size-3.5" style={{ color: "var(--emerald)" }} />
                  <span>
                    {copy.officialApp}: {scheme.appName}
                  </span>
                </span>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: DOCUMENTS */}
        {activeTab === "documents" && (
          <div key="tab-documents" className="tab-panel-in">
            <div className="glass-group flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3.5">
                <CircularProgressRing done={doneDocs} total={totalDocs} />
                <div className="min-w-0">
                  <div
                    className="tabular text-[15px] font-bold"
                    style={{ color: allDocsReady ? "var(--emerald)" : "var(--ink)" }}
                  >
                    {allDocsReady ? copy.allDocsReady : copy.docsReadyCounter(doneDocs, totalDocs)}
                  </div>
                  <div className="truncate text-[12px]" style={{ color: "var(--ink-secondary)" }}>
                    {copy.docsHint}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {!allDocsReady && totalDocs > 0 && (
                  <a
                    href={buildMissingDocsWhatsAppUrl(scheme, missingDocs, lang)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      track("scheme_portal_clicked", { label: `${scheme.slug}:missing-docs` })
                    }
                    className="benefit-pill inline-flex items-center gap-1"
                  >
                    <Share2 className="size-3" />
                    <span>{copy.shareMissing}</span>
                  </a>
                )}
                {doneDocs > 0 && (
                  <button
                    type="button"
                    onClick={resetDocs}
                    aria-label={copy.resetChecklist}
                    className="flex size-7 items-center justify-center rounded-full"
                    style={{ background: "var(--track-bg)", color: "var(--ink-secondary)" }}
                  >
                    <RotateCcw className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="glass-group">
              {documents.map((doc, idx) => {
                const checked = checkedIds.includes(doc.id);
                const tipInfo = getDocumentMicroTip(doc, lang);
                const showAgriLink =
                  Boolean(tipInfo?.linkSlug) &&
                  Boolean(agristackScheme) &&
                  scheme.slug.toLowerCase() !== tipInfo?.linkSlug;

                return (
                  <div key={doc.id}>
                    {idx > 0 && (
                      <div
                        className="h-[0.5px]"
                        style={{ marginLeft: 50, background: "var(--divider)" }}
                      />
                    )}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => handleToggleDocWithToast(doc.id)}
                      className="flex w-full items-start gap-3 px-4 py-3 text-left"
                    >
                      <span
                        className="mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.8px] transition-all"
                        style={
                          checked
                            ? {
                                background: "var(--emerald)",
                                borderColor: "var(--emerald)",
                                color: "#ffffff",
                              }
                            : {
                                borderColor: "var(--ink-tertiary)",
                                background: "transparent",
                              }
                        }
                      >
                        {checked && <Check className="size-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[14px] font-medium leading-snug ${
                            checked ? "line-through opacity-50" : ""
                          }`}
                        >
                          {doc.label?.[lang] ?? doc.label?.en ?? ""}
                        </p>
                        {tipInfo && (
                          <p
                            className="mt-0.5 text-[11.5px] leading-snug"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            {tipInfo.tip}
                          </p>
                        )}
                      </div>
                    </button>

                    {showAgriLink && agristackScheme && tipInfo?.linkLabel && (
                      <div className="px-4 pb-2.5 pl-12">
                        <button
                          type="button"
                          onClick={() => onPushScheme(agristackScheme)}
                          className="inline-flex items-center gap-1 text-[12px] font-semibold"
                          style={{ color: "var(--emerald)" }}
                        >
                          <span>{tipInfo.linkLabel}</span>
                          <ArrowUpRight className="size-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 4: FAQS */}
        {activeTab === "faqs" && (
          <div key="tab-faqs" className="tab-panel-in">
            {faqs.length === 0 ? (
              <div className="glass-group p-5 text-center">
                <p className="text-[13.5px]" style={{ color: "var(--ink-secondary)" }}>
                  {copy.noFaqsYet}
                </p>
              </div>
            ) : (
              <div className="glass-group">
                {faqs.map((faq, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={idx}>
                      {idx > 0 && (
                        <div
                          className="h-[0.5px]"
                          style={{ marginLeft: 15, background: "var(--divider)" }}
                        />
                      )}
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-[14px] font-semibold"
                      >
                        <span>{faq.q?.[lang] ?? faq.q?.en ?? ""}</span>
                        <ChevronDown
                          className="size-4 shrink-0 transition-transform duration-200"
                          style={{
                            color: "var(--ink-tertiary)",
                            transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                          }}
                        />
                      </button>
                      <div className={`acc-grid${isOpen ? " open" : ""}`}>
                        <div className="acc-inner">
                          <div
                            className="px-4 pb-3.5 text-[13px] leading-relaxed"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            {faq.a?.[lang] ?? faq.a?.en ?? ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Detached Floating Sheet Bottom Dock (Guaranteed ABOVE BottomNav!) */}
      <div className="sheet-dock">
        <button
          type="button"
          onClick={() => onToggleSave(scheme.slug)}
          aria-label={saved ? copy.savedBtn : copy.saveBtn}
          aria-pressed={saved}
          className={`dock-circle lg${saved ? " saved" : ""}`}
        >
          <Bookmark className={`size-5 ${saved ? "fill-current" : ""}`} />
        </button>

        <button
          type="button"
          onClick={() => void handleShare()}
          aria-label={copy.shareBtn}
          className="dock-circle lg"
        >
          <Share2 className="size-4.5" />
        </button>

        {hasValidPortal ? (
          <button
            type="button"
            onClick={() => {
              track("scheme_portal_clicked", { label: scheme.slug });
              openOfficialPortalUrl(scheme.portalUrl);
            }}
            className="apply-cta"
          >
            <span className="truncate">{copy.applyOfficially}</span>
            <ArrowUpRight className="size-4 shrink-0" />
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="apply-cta opacity-55"
            style={{ background: "var(--track-bg)", color: "var(--ink-secondary)" }}
          >
            {copy.portalUnavailable}
          </button>
        )}
      </div>
    </section>
  );
}

export function SchemeGuideSheetStack({
  stack,
  allSchemes,
  userStateCode,
  lang,
  isSaved,
  onToggleSave,
  onPushScheme,
  onPop,
  onCloseAll,
  onToast,
}: {
  stack: readonly FarmerScheme[];
  allSchemes: readonly FarmerScheme[];
  userStateCode: string;
  lang: Lang;
  isSaved: (slug: string) => boolean;
  onToggleSave: (slug: string) => void;
  onPushScheme: (next: FarmerScheme) => void;
  onPop: () => void;
  onCloseAll: () => void;
  onToast: (message: string) => void;
}) {
  const [scrimOpen, setScrimOpen] = useState(false);

  useEffect(() => {
    if (stack.length === 0) {
      setScrimOpen(false);
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      setScrimOpen(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [stack.length]);

  if (stack.length === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div className="mm-schemes-portal" data-lang={lang}>
      <div aria-hidden="true" className={`scrim${scrimOpen ? " open" : ""}`} onClick={onPop} />
      {stack.map((scheme, idx) => (
        <SingleGuideSheet
          key={`${scheme.slug}-${idx}`}
          scheme={scheme}
          allSchemes={allSchemes}
          userStateCode={userStateCode}
          lang={lang}
          saved={isSaved(scheme.slug)}
          stackIndex={idx}
          stackLength={stack.length}
          onToggleSave={onToggleSave}
          onPushScheme={onPushScheme}
          onPop={onPop}
          onCloseAll={onCloseAll}
          onToast={onToast}
        />
      ))}
    </div>,
    document.body,
  );
}
