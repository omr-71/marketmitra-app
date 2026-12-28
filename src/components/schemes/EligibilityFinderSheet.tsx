import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Banknote,
  Check,
  ChevronLeft,
  ChevronRight,
  Droplets,
  IndianRupee,
  LayoutGrid,
  Leaf,
  MapPin,
  RotateCcw,
  Shield,
  Tractor,
  X,
} from "lucide-react";

import type { Lang } from "@/lib/crops";
import {
  INDIA_STATES_UTS,
  extractSchemeShortMetric,
  formatCompactCardTitle,
  getStateNameByCode,
  isStubStateScheme,
  type FarmerScheme,
  type SchemeCategoryId,
} from "@/lib/schemes";
import { SchemeEmblem } from "./SchemeEmblems";
import { SCHEMES_GLASS_COPY } from "./schemes-i18n";

type FarmerProfileOption = "all" | "land" | "small" | "women_fpo";
type GoalOption =
  "all" | "income" | "insurance" | "irrigation_solar" | "loans" | "equipment" | "organic_storage";

const GOAL_CATEGORIES: Record<GoalOption, readonly SchemeCategoryId[] | null> = {
  all: null,
  income: ["cash"],
  insurance: ["insurance"],
  irrigation_solar: ["irrigation", "solar"],
  loans: ["loans"],
  equipment: ["machinery"],
  organic_storage: ["organic", "livestock", "storage", "market"],
};

function matchesFarmerProfile(scheme: FarmerScheme, profile: FarmerProfileOption): boolean {
  if (profile === "all") return true;
  const hay = [
    scheme.title?.en ?? "",
    scheme.summary?.en ?? "",
    ...(Array.isArray(scheme.whoEligible?.en) ? scheme.whoEligible.en : []),
  ]
    .join(" ")
    .toLowerCase();

  if (profile === "land") {
    return (
      /land|cultivable|7\/12|khatauni|farmer|all farmers|krishi/i.test(hay) ||
      scheme.level === "central"
    );
  }
  if (profile === "small") {
    return /small|marginal|tenant|sharecropper|lessee|all farmers|any farmer|2 hectare/i.test(hay);
  }
  if (profile === "women_fpo") {
    return /women|shg|self[- ]help|fpo|group|cooperative|drone didi|all farmers|any farmer/i.test(
      hay,
    );
  }
  return true;
}

export function EligibilityFinderSheet({
  open,
  lang,
  defaultStateCode,
  schemes,
  onClose,
  onSelectScheme,
}: {
  open: boolean;
  lang: Lang;
  defaultStateCode: string;
  schemes: readonly FarmerScheme[];
  onClose: () => void;
  onSelectScheme: (scheme: FarmerScheme) => void;
}) {
  const copy = SCHEMES_GLASS_COPY[lang];
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stateCode, setStateCode] = useState<string>(defaultStateCode || "MH");
  const [showStatePicker, setShowStatePicker] = useState(false);
  const [profile, setProfile] = useState<FarmerProfileOption>("all");
  const [goal, setGoal] = useState<GoalOption>("all");
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [open]);

  const matchedSchemes = useMemo(() => {
    const allowedCats = GOAL_CATEGORIES[goal];
    const targetCode = stateCode.trim().toUpperCase();
    const list = schemes.filter((s) => {
      const sCode = (s.stateCode || "IN").trim().toUpperCase();
      if (isStubStateScheme(s) && sCode !== targetCode) return false;
      if (s.level === "state" && sCode !== targetCode) return false;
      if (allowedCats && !allowedCats.includes(s.category)) return false;
      if (!matchesFarmerProfile(s, profile)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      const score = (s: FarmerScheme) => {
        let sc = 0;
        if (s.level === "state" && (s.stateCode || "").trim().toUpperCase() === targetCode)
          sc += 30;
        if (s.slug === "pm-kisan" || s.slug === "namo-shetkari-mahasanman") sc += 20;
        if (s.slug === "pmfby" || s.slug === "kcc") sc += 15;
        return sc;
      };
      return score(b) - score(a) || a.slug.localeCompare(b.slug);
    });
  }, [goal, profile, schemes, stateCode]);

  if (!open || typeof document === "undefined") return null;

  const stateName = getStateNameByCode(stateCode, lang);

  const handleStartOver = () => {
    setStep(1);
    setProfile("all");
    setGoal("all");
    setShowStatePicker(false);
  };

  return createPortal(
    <div className="mm-schemes-portal" data-lang={lang}>
      <div aria-hidden="true" className={`scrim${entered ? " open" : ""}`} onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={copy.finderTitle}
        className={`floating-sheet half${entered ? " open" : ""}`}
        style={{ zIndex: 125 }}
      >
        <div className="grab-zone">
          <div className="grab-bar" />
        </div>

        <div className="sheet-topbar">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep(step === 3 ? 2 : 1)}
                aria-label={copy.finderBack}
                className="circle-btn lg"
                style={{ width: 34, height: 34 }}
              >
                <ChevronLeft className="size-4.5" />
              </button>
            )}
            <div>
              <p
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: "var(--emerald)" }}
              >
                {copy.finderTitle} ·{" "}
                {step === 1 ? "Step 1 of 2" : step === 2 ? "Step 2 of 2" : "Matches"}
              </p>
              <h2 className="text-[17px] font-bold tracking-[-0.02em]">
                {step === 1
                  ? copy.finderStep1Title
                  : step === 2
                    ? copy.finderStep2Title
                    : copy.finderResultsTitle(matchedSchemes.length)}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={copy.closeSheet}
            className="circle-btn lg"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="sheet-body no-scrollbar">
          {step === 1 && (
            <div key="step-1" className="tab-panel-in space-y-3">
              <div className="glass-group p-3.5" style={{ marginBottom: 12 }}>
                <p
                  className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wider"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {copy.finderYourState}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStateCode("MH");
                      setShowStatePicker(false);
                    }}
                    className="flex items-center justify-between rounded-2xl px-3.5 py-3 text-left text-[13.5px] font-semibold"
                    style={
                      stateCode === "MH"
                        ? { background: "var(--emerald)", color: "var(--emerald-ink)" }
                        : { background: "var(--track-bg)", color: "var(--ink)" }
                    }
                  >
                    <span className="truncate">{getStateNameByCode("MH", lang)}</span>
                    {stateCode === "MH" && <Check className="size-4 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowStatePicker((v) => !v)}
                    className="flex items-center justify-between rounded-2xl px-3.5 py-3 text-left text-[13.5px] font-semibold"
                    style={
                      stateCode !== "MH"
                        ? { background: "var(--emerald)", color: "var(--emerald-ink)" }
                        : { background: "var(--track-bg)", color: "var(--ink)" }
                    }
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <MapPin className="size-3.5 shrink-0" />
                      <span className="truncate">
                        {stateCode !== "MH" ? stateName : copy.finderOtherState}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 opacity-75" />
                  </button>
                </div>

                {showStatePicker && (
                  <div
                    className="mt-3 grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pt-2"
                    style={{ borderTop: "0.5px solid var(--divider)" }}
                  >
                    {INDIA_STATES_UTS.map((st) => (
                      <button
                        key={st.code}
                        type="button"
                        onClick={() => {
                          setStateCode(st.code);
                          setShowStatePicker(false);
                        }}
                        className="truncate rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium"
                        style={
                          stateCode === st.code
                            ? { background: "var(--emerald-tint)", color: "var(--emerald)" }
                            : { color: "var(--ink)" }
                        }
                      >
                        {st.name[lang]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="glass-group p-3.5" style={{ marginBottom: 0 }}>
                <p
                  className="mb-2.5 text-[11.5px] font-bold uppercase tracking-wider"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {copy.finderFarmerProfile}
                </p>
                <div className="space-y-2">
                  {(
                    [
                      { id: "all" as const, label: copy.finderProfileAll },
                      { id: "land" as const, label: copy.finderProfileLand },
                      { id: "small" as const, label: copy.finderProfileSmall },
                      { id: "women_fpo" as const, label: copy.finderProfileWomenFpo },
                    ] as const
                  ).map((opt) => {
                    const active = profile === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setProfile(opt.id)}
                        className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left text-[13.5px] font-semibold"
                        style={
                          active
                            ? { background: "var(--emerald-tint)", color: "var(--emerald)" }
                            : { background: "var(--track-bg)", color: "var(--ink)" }
                        }
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="size-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div key="step-2" className="tab-panel-in grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  { id: "all" as const, label: copy.finderGoalAll, Icon: LayoutGrid },
                  { id: "income" as const, label: copy.finderGoalIncome, Icon: IndianRupee },
                  { id: "insurance" as const, label: copy.finderGoalInsurance, Icon: Shield },
                  {
                    id: "irrigation_solar" as const,
                    label: copy.finderGoalIrrigationSolar,
                    Icon: Droplets,
                  },
                  { id: "loans" as const, label: copy.finderGoalLoans, Icon: Banknote },
                  { id: "equipment" as const, label: copy.finderGoalEquipment, Icon: Tractor },
                  {
                    id: "organic_storage" as const,
                    label: copy.finderGoalOrganicStorage,
                    Icon: Leaf,
                  },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = goal === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setGoal(id);
                      setStep(3);
                    }}
                    className="glass-group flex items-center justify-between gap-3 px-4 py-3.5 text-left"
                    style={{
                      marginBottom: 0,
                      ...(active
                        ? { background: "var(--emerald-tint)", color: "var(--emerald)" }
                        : { color: "var(--ink)" }),
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                        style={{
                          background: active ? "var(--emerald)" : "var(--track-bg)",
                          color: active ? "var(--emerald-ink)" : "var(--emerald)",
                        }}
                      >
                        <Icon className="size-4.5" />
                      </span>
                      <span className="text-[14px] font-semibold">{label}</span>
                    </div>
                    <ChevronRight className="size-4 shrink-0 opacity-60" />
                  </button>
                );
              })}
            </div>
          )}

          {step === 3 && (
            <div key="step-3" className="tab-panel-in">
              {matchedSchemes.length === 0 ? (
                <div className="glass-group px-5 py-8 text-center" style={{ marginBottom: 0 }}>
                  <p className="text-[15px] font-bold">{copy.finderZeroTitle}</p>
                  <p className="mt-1 text-[13px]" style={{ color: "var(--ink-secondary)" }}>
                    {copy.finderZeroBody}
                  </p>
                  <button
                    type="button"
                    onClick={handleStartOver}
                    className="apply-cta mx-auto mt-4 max-w-[180px]"
                    style={{ height: 42 }}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>{copy.finderStartOver}</span>
                  </button>
                </div>
              ) : (
                <div className="glass-group" style={{ marginBottom: 0 }}>
                  {matchedSchemes.map((scheme) => (
                    <button
                      key={scheme.slug}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectScheme(scheme);
                      }}
                      className="scheme-row"
                    >
                      <div className="emblem-box" style={{ width: 40, height: 40 }}>
                        <SchemeEmblem slug={scheme.slug} category={scheme.category} size={40} />
                      </div>
                      <div className="row-main">
                        <div className="row-title" style={{ fontSize: 14.5 }}>
                          {formatCompactCardTitle(scheme, lang)}
                        </div>
                        <div className="row-desc">{scheme.summary?.[lang] ?? ""}</div>
                      </div>
                      <span className="benefit-pill tabular">
                        {extractSchemeShortMetric(scheme, lang)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="flex shrink-0 items-center gap-2.5 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
          style={{ borderTop: "0.5px solid var(--divider)" }}
        >
          {step === 1 && (
            <button type="button" onClick={() => setStep(2)} className="apply-cta">
              <span>{copy.finderNext}</span>
              <ChevronRight className="size-4" />
            </button>
          )}
          {step === 2 && (
            <button type="button" onClick={() => setStep(3)} className="apply-cta">
              <span>{copy.finderResultsTitle(matchedSchemes.length)}</span>
              <ChevronRight className="size-4" />
            </button>
          )}
          {step === 3 && (
            <>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex h-[50px] flex-1 items-center justify-center gap-1.5 rounded-full text-[14px] font-semibold"
                style={{ background: "var(--track-bg)", color: "var(--ink)" }}
              >
                <ChevronLeft className="size-4" />
                <span>{copy.finderBack}</span>
              </button>
              <button type="button" onClick={handleStartOver} className="apply-cta">
                <RotateCcw className="size-3.5" />
                <span>{copy.finderStartOver}</span>
              </button>
            </>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
