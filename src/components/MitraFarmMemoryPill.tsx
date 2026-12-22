import { AnimatePresence, motion } from "motion/react";
import { Check, Sprout, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { Lang } from "@/lib/crops";
import { useReducedMotion } from "@/lib/motion";

export type MitraFarmMemory = {
  crop: string;
  district: string;
  quintals: number;
  acres: number | null;
};

const FARM_MEMORY_STORAGE_KEY = "mm-mitra-farm-memory:v1";

export function readStoredFarmMemory(): Partial<MitraFarmMemory> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(FARM_MEMORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<MitraFarmMemory>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeStoredFarmMemory(memory: MitraFarmMemory) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FARM_MEMORY_STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // Ignore storage limits
  }
}

export function MitraFarmMemoryPill({
  memory,
  lang,
  onSave,
}: {
  memory: MitraFarmMemory;
  lang: Lang;
  onSave: (next: MitraFarmMemory) => void;
}) {
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [crop, setCrop] = useState(memory.crop);
  const [district, setDistrict] = useState(memory.district);
  const [quintals, setQuintals] = useState(String(memory.quintals));
  const [acres, setAcres] = useState(memory.acres ? String(memory.acres) : "");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCrop(memory.crop);
    setDistrict(memory.district);
    setQuintals(String(memory.quintals));
    setAcres(memory.acres ? String(memory.acres) : "");
  }, [memory]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = Math.min(500, Math.max(5, Math.round(Number(quintals) || 20)));
    const a = acres.trim() ? Math.max(0.5, Math.round(Number(acres) * 10) / 10) : null;
    onSave({
      crop: crop.trim() || memory.crop,
      district: district.trim() || memory.district,
      quintals: q,
      acres: Number.isFinite(a) ? a : null,
    });
    setOpen(false);
  };

  const label = [memory.crop, memory.district, `${memory.quintals}q`].filter(Boolean).join(" · ");

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="press inline-flex max-w-full items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/90 px-2.5 py-1 text-[11.5px] font-medium text-[#374151] shadow-[0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-md transition-colors hover:border-emerald-600/30 hover:text-emerald-800 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#D1D5DB] dark:hover:border-emerald-400/35 dark:hover:text-emerald-300"
      >
        <Sprout className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="truncate">
          {lang === "mr" ? "माझे शेत: " : lang === "hi" ? "मेरा खेत: " : "My Farm: "}
          {label}
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute top-full left-1/2 z-50 mt-2 w-64 -translate-x-1/2 rounded-2xl border border-black/[0.09] bg-white/95 p-3.5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.22)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#111614]/95 dark:shadow-none"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-[12.5px] font-semibold text-[#111827] dark:text-white">
                {lang === "mr"
                  ? "माझ्या शेताची माहिती"
                  : lang === "hi"
                    ? "मेरे खेत की जानकारी"
                    : "My Farm Memory"}
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="grid size-6 place-items-center rounded-full text-[#6B7280] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-2.5 text-[12px]">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                  Main crop
                </span>
                <input
                  type="text"
                  value={crop}
                  onChange={(e) => setCrop(e.target.value)}
                  placeholder="Onion, Tomato..."
                  className="h-8 w-full rounded-xl border border-black/[0.1] bg-black/[0.02] px-2.5 text-[#111827] focus:border-emerald-600/40 focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-white"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                  District / town
                </span>
                <input
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="Yeola, Nashik..."
                  className="h-8 w-full rounded-xl border border-black/[0.1] bg-black/[0.02] px-2.5 text-[#111827] focus:border-emerald-600/40 focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-white"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                    Load (q)
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={quintals}
                    onChange={(e) => setQuintals(e.target.value)}
                    className="h-8 w-full rounded-xl border border-black/[0.1] bg-black/[0.02] px-2.5 tabular-nums text-[#111827] focus:border-emerald-600/40 focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                    Acres
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={500}
                    value={acres}
                    onChange={(e) => setAcres(e.target.value)}
                    placeholder="Optional"
                    className="h-8 w-full rounded-xl border border-black/[0.1] bg-black/[0.02] px-2.5 tabular-nums text-[#111827] focus:border-emerald-600/40 focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-white"
                  />
                </label>
              </div>

              <button
                type="submit"
                className="press flex w-full items-center justify-center gap-1.5 rounded-full bg-[#14532D] py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#114425] dark:bg-emerald-400 dark:text-black"
              >
                <Check className="size-3.5" />
                <span>Save My Farm</span>
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
