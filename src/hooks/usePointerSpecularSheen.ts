import { useEffect } from "react";

/**
 * Single delegated pointermove/pointerout listener guarded strictly by
 * `(hover: hover) and (pointer: fine)` so Android WebView touch incurs ZERO overhead.
 */
export function usePointerSpecularSheen() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;

    let activeEl: HTMLElement | null = null;

    const clearActive = () => {
      if (activeEl) {
        activeEl.style.setProperty("--glow-o", "0");
        activeEl = null;
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse") return;
      const target = ev.target instanceof Element ? ev.target : null;
      const glassEl = target?.closest<HTMLElement>(".mm-nav-glass") ?? null;

      if (glassEl !== activeEl) {
        clearActive();
        activeEl = glassEl;
      }

      if (!glassEl) return;
      const rect = glassEl.getBoundingClientRect();
      const mx = `${(ev.clientX - rect.left).toFixed(1)}px`;
      const my = `${(ev.clientY - rect.top).toFixed(1)}px`;
      glassEl.style.setProperty("--mx", mx);
      glassEl.style.setProperty("--my", my);
      glassEl.style.setProperty("--glow-o", "1");
    };

    const onPointerOut = (ev: PointerEvent) => {
      if (!activeEl) return;
      const related = ev.relatedTarget instanceof Node ? ev.relatedTarget : null;
      if (!related || !activeEl.contains(related)) {
        clearActive();
      }
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerout", onPointerOut, { passive: true });
    window.addEventListener("blur", clearActive);

    return () => {
      clearActive();
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      window.removeEventListener("blur", clearActive);
    };
  }, []);
}
