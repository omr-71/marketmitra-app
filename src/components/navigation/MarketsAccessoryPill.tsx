import { useRouter, useRouterState } from "@tanstack/react-router";
import { memo, useEffect, useRef } from "react";

import { useTabNav } from "@/components/app-shell";
import { useNavBridge } from "@/components/navigation/NavContext";
import { MAIN_PAGER_TABS } from "@/hooks/useTabSwipeNavigation";
import { useLang } from "@/lib/i18n";

export const MarketsAccessoryPill = memo(function MarketsAccessoryPill() {
  const { lang } = useLang();
  const router = useRouter();
  const { activePagerTabIndex } = useTabNav();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { marketsAccessory } = useNavBridge();
  const accRef = useRef<HTMLDivElement | null>(null);

  const normPath = pathname.replace(/\/+$/, "") || "/";
  const isMainPath = (MAIN_PAGER_TABS as readonly string[]).includes(normPath);
  const isInPager = isMainPath && activePagerTabIndex !== null && activePagerTabIndex !== undefined;
  const activeTabPath = isInPager ? MAIN_PAGER_TABS[activePagerTabIndex] : normPath;
  const isMarketsRoot = activeTabPath === "/crops";

  const show = Boolean(isMarketsRoot && marketsAccessory);
  const compareLabel = lang === "mr" ? "तुलना करा" : lang === "hi" ? "तुलना करें" : "Compare";

  // Safely blur focused descendants before hiding so Chrome never logs an aria-hidden focus warning
  useEffect(() => {
    if (!show && accRef.current && document.activeElement instanceof HTMLElement) {
      if (accRef.current.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
  }, [show]);

  return (
    <div
      ref={accRef}
      data-no-tab-swipe="true"
      aria-hidden={!show}
      className={`mm-nav-acc mm-nav-glass${show ? " show" : ""}`}
    >
      <button
        type="button"
        tabIndex={show ? 0 : -1}
        className="mm-acc-crop-btn"
        onClick={() => {
          if (marketsAccessory?.onPickCrop) {
            marketsAccessory.onPickCrop();
            return;
          }
          const panels = document.querySelectorAll<HTMLElement>(".mm-tab-panel");
          panels[1]?.scrollTo({ top: 0, behavior: "smooth" });
        }}
      >
        <span className="mm-acc-dot" aria-hidden="true" />
        <span>
          {marketsAccessory
            ? `${marketsAccessory.cropLabel} · ${marketsAccessory.qty} ${marketsAccessory.unitShort}`
            : ""}
        </span>
      </button>

      <button
        type="button"
        tabIndex={show ? 0 : -1}
        className="mm-acc-compare"
        disabled={marketsAccessory ? !marketsAccessory.canCompare : true}
        style={marketsAccessory && !marketsAccessory.canCompare ? { opacity: 0.55 } : undefined}
        onClick={() => {
          if (!marketsAccessory) return;
          if (marketsAccessory.onCompare) {
            marketsAccessory.onCompare();
            return;
          }
          void router.navigate({
            to: "/markets",
            search: { crop: marketsAccessory.cropId, qty: marketsAccessory.qty },
          });
        }}
      >
        {compareLabel}
      </button>
    </div>
  );
});
