import type { UIMessage } from "ai";
import { AnimatePresence, motion } from "motion/react";
import {
  Camera,
  Check,
  CloudSun,
  Copy,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sprout,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { buildWhatsAppShareText } from "@/components/MitraInlineCards";
import { track } from "@/lib/analytics";
import type { Lang } from "@/lib/crops";
import { recordFeedback } from "@/lib/mitra-memory";
import { useReducedMotion } from "@/lib/motion";

export type AttachedChatImage = {
  dataUrl: string;
  kind: "crop" | "receipt";
  name: string;
};

export function vibrateLight(ms = 6) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore vibration restrictions
    }
  }
}

/**
 * Strips Markdown tables, pipes, and raw formatting so Read Aloud speaks a clean,
 * natural bottom-line summary instead of reciting table rows aloud.
 */
export function buildSpokenSummary(rawMarkdown: string): string {
  const withoutTables = rawMarkdown
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (trimmed.startsWith("|") && trimmed.endsWith("|")) return false;
      if (/^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)) return false;
      return true;
    })
    .join("\n");

  const cleaned = withoutTables
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^[#>*\-\s]+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned)
    return rawMarkdown
      .replace(/[#*|`_~]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 420);
  // Keep spoken readout focused and crisp (~3–4 sentences max)
  const sentences = cleaned.split(/(?<=[.!?।])\s+/).filter(Boolean);
  return sentences.slice(0, 4).join(" ").slice(0, 520);
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image"));
      el.src = objectUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

type RegenerateOption = {
  id: string;
  label: string;
  prompt?: string;
};

/**
 * Compact, single-row icon-only reply action bar (zero wrapping on 360px mobile).
 * 32×32px hit targets with accessible aria-labels, desktop tooltips, and haptic taps.
 */
export function MitraReplyActionBar({
  body,
  parts,
  isLatestAssistant,
  lang,
  copied,
  isSpeakingThis,
  onCopy,
  onToggleSpeak,
  onRetry,
  onRefine,
}: {
  messageId: string;
  body: string;
  parts: UIMessage["parts"];
  isLatestAssistant: boolean;
  lang: Lang;
  copied: boolean;
  isSpeakingThis: boolean;
  onCopy: () => void;
  onToggleSpeak: (spokenText: string) => void;
  onRetry: () => void;
  onRefine: (instruction: string) => void;
}) {
  const reducedMotion = useReducedMotion();
  const [regenOpen, setRegenOpen] = useState(false);
  const [shared, setShared] = useState(false);
  const [feedback, setFeedback] = useState<"up" | "down" | null>(null);
  const regenMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!regenOpen) return;
    const onOutside = (event: MouseEvent) => {
      if (regenMenuRef.current && !regenMenuRef.current.contains(event.target as Node)) {
        setRegenOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRegenOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [regenOpen]);

  const handleShare = async () => {
    vibrateLight(6);
    const shareText = buildWhatsAppShareText(body, parts);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: "MarketMitra",
          text: shareText,
        });
      } else {
        const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
        window.open(waUrl, "_blank", "noopener,noreferrer");
      }
      setShared(true);
      window.setTimeout(() => setShared(false), 1500);
      track("mitra_share_reply");
    } catch {
      // User dismissed share sheet
    }
  };

  const handleFeedback = (vote: "up" | "down") => {
    vibrateLight(6);
    const next = feedback === vote ? null : vote;
    setFeedback(next);
    recordFeedback(next, body);
    if (next) {
      track("mitra_feedback");
    }
  };

  const isShortCasual = body.trim().split(/\s+/).filter(Boolean).length < 15;
  const regenOptions: RegenerateOption[] = isShortCasual
    ? [
        {
          id: "again",
          label:
            lang === "mr" ? "पुन्हा प्रयत्न करा" : lang === "hi" ? "फिर से लिखें" : "Try again",
        },
      ]
    : [
        {
          id: "again",
          label:
            lang === "mr" ? "पुन्हा प्रयत्न करा" : lang === "hi" ? "फिर से लिखें" : "Try again",
        },
        {
          id: "shorter",
          label: lang === "mr" ? "थोडक्यात सांगा" : lang === "hi" ? "और छोटा करें" : "Shorter",
          prompt: "Give me a shorter, crisp 2-3 bullet version of your previous answer.",
        },
        {
          id: "detail",
          label:
            lang === "mr" ? "सविस्तर सांगा" : lang === "hi" ? "विस्तार से बताएं" : "More detail",
          prompt:
            "Give me more practical detail and step-by-step action points for your previous answer.",
        },
        {
          id: "mr",
          label: "मराठीत",
          prompt: "Translate and explain your previous answer in simple, natural Marathi.",
        },
        {
          id: "hi",
          label: "हिंदी में",
          prompt: "अपने पिछले जवाब को सरल, बोलचाल की हिंदी में बताएं।",
        },
        {
          id: "en",
          label: "In English",
          prompt: "Explain your previous answer clearly in simple English.",
        },
      ];

  const iconBtn =
    "press grid size-8 shrink-0 place-items-center rounded-full text-[#6B7280] transition-colors hover:bg-black/[0.05] hover:text-[#14532D] active:scale-[0.94] dark:text-[#8E9B94] dark:hover:bg-white/[0.08] dark:hover:text-[#34D399]";

  return (
    <div className="mm-mitra-control mt-2 flex flex-nowrap items-center gap-0.5">
      {/* Copy */}
      <button
        type="button"
        onClick={() => {
          vibrateLight(6);
          onCopy();
        }}
        title={copied ? "Copied" : "Copy"}
        aria-label={copied ? "Copied" : "Copy"}
        className={iconBtn}
      >
        {copied ? (
          <Check className="size-4 text-emerald-700 dark:text-emerald-400" strokeWidth={2.2} />
        ) : (
          <Copy className="size-[15px]" strokeWidth={1.85} />
        )}
      </button>

      {/* Listen / Stop (reads clean summary, never raw tables) */}
      <button
        type="button"
        onClick={() => {
          vibrateLight(6);
          onToggleSpeak(buildSpokenSummary(body));
        }}
        title={isSpeakingThis ? "Stop reading" : "Listen"}
        aria-label={isSpeakingThis ? "Stop reading" : "Listen"}
        className={`${iconBtn} ${
          isSpeakingThis
            ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
            : ""
        }`}
      >
        {isSpeakingThis ? (
          <VolumeX className="size-[15px] animate-pulse" strokeWidth={2} />
        ) : (
          <Volume2 className="size-[15px]" strokeWidth={1.85} />
        )}
      </button>

      {/* WhatsApp / System Share */}
      <button
        type="button"
        onClick={() => void handleShare()}
        title={shared ? "Shared" : "Share"}
        aria-label={shared ? "Shared" : "Share"}
        className={iconBtn}
      >
        {shared ? (
          <Check className="size-4 text-emerald-700 dark:text-emerald-400" strokeWidth={2.2} />
        ) : (
          <Share2 className="size-[15px]" strokeWidth={1.85} />
        )}
      </button>

      {/* Regenerate Popover */}
      {isLatestAssistant && (
        <div ref={regenMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setRegenOpen((prev) => !prev)}
            aria-expanded={regenOpen}
            title="Regenerate"
            aria-label="Regenerate options"
            className={`${iconBtn} ${
              regenOpen
                ? "bg-black/[0.06] text-[#14532D] dark:bg-white/[0.1] dark:text-[#34D399]"
                : ""
            }`}
          >
            <RotateCcw className="size-[15px]" strokeWidth={1.85} />
          </button>

          <AnimatePresence>
            {regenOpen && (
              <motion.div
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="absolute bottom-full left-0 z-40 mb-2 w-40 overflow-hidden rounded-2xl border border-black/[0.09] bg-white/95 p-1 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.22)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#111614]/95 dark:shadow-none"
              >
                {regenOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setRegenOpen(false);
                      vibrateLight(6);
                      if (opt.prompt) {
                        onRefine(opt.prompt);
                      } else {
                        onRetry();
                      }
                    }}
                    className="flex w-full items-center rounded-xl px-2.5 py-1.5 text-left text-[12.5px] font-medium text-[#1F2937] transition-colors hover:bg-emerald-500/[0.09] hover:text-emerald-800 dark:text-[#E5E7EB] dark:hover:bg-emerald-400/15 dark:hover:text-emerald-300"
                  >
                    {opt.label}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Thumbs Up / Thumbs Down on the exact same row */}
      <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-black/[0.08] dark:bg-white/[0.1]" />
      <button
        type="button"
        onClick={() => handleFeedback("up")}
        title="Helpful"
        aria-label="Helpful"
        aria-pressed={feedback === "up"}
        className={`${iconBtn} ${
          feedback === "up"
            ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-400"
            : ""
        }`}
      >
        <ThumbsUp className="size-[15px]" strokeWidth={1.85} />
      </button>
      <button
        type="button"
        onClick={() => handleFeedback("down")}
        title="Not helpful"
        aria-label="Not helpful"
        aria-pressed={feedback === "down"}
        className={`${iconBtn} ${
          feedback === "down"
            ? "bg-rose-500/12 text-rose-600 dark:bg-rose-400/15 dark:text-rose-400"
            : ""
        }`}
      >
        <ThumbsDown className="size-[15px]" strokeWidth={1.85} />
      </button>
    </div>
  );
}

export function MitraAttachMenu({
  lang,
  disabled,
  cropName,
  place,
  icon = "plus",
  onAttachImage,
  onQuickPrompt,
}: {
  lang: Lang;
  disabled: boolean;
  cropName: string;
  place: string | null;
  icon?: "plus" | "sliders";
  onAttachImage: (img: AttachedChatImage) => void;
  onQuickPrompt: (prompt: string) => void;
}) {
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const cropFileRef = useRef<HTMLInputElement | null>(null);
  const receiptFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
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

  const handleFilePicked = async (
    event: React.ChangeEvent<HTMLInputElement>,
    kind: "crop" | "receipt",
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setOpen(false);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      onAttachImage({ dataUrl, kind, name: file.name });
      vibrateLight(6);
    } catch (err) {
      console.error("Failed to read attached image", err);
    }
  };

  const area = place || "";

  return (
    <div ref={menuRef} className="relative shrink-0">
      <input
        ref={cropFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFilePicked(e, "crop")}
      />
      <input
        ref={receiptFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFilePicked(e, "receipt")}
      />

      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          lang === "mr"
            ? "जोडा किंवा जलद पर्याय"
            : lang === "hi"
              ? "फ़ोटो या त्वरित विकल्प"
              : "Attach or quick actions"
        }
        className={`press grid size-8 place-items-center rounded-full transition-colors disabled:opacity-40 ${
          open
            ? "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300"
            : "text-[#4F6257] hover:bg-black/[0.05] hover:text-[#0B120E] dark:text-[#9BAEA3] dark:hover:bg-white/[0.08] dark:hover:text-white"
        }`}
      >
        {icon === "sliders" ? (
          <SlidersHorizontal className="size-[16px]" strokeWidth={1.9} />
        ) : (
          <Plus
            className={`size-4.5 transition-transform duration-150 ${open ? "rotate-45" : ""}`}
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            className="absolute bottom-full left-0 z-40 mb-2.5 w-60 overflow-hidden rounded-2xl border border-black/[0.09] bg-white/95 p-1.5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.22)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#111614]/95 dark:shadow-none"
          >
            <button
              type="button"
              onClick={() => cropFileRef.current?.click()}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111827] transition-colors hover:bg-emerald-500/[0.08] dark:text-[#F3F4F6] dark:hover:bg-emerald-400/15"
            >
              <Camera className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === "mr"
                  ? "पीक / पानाचा फोटो तपासणी"
                  : lang === "hi"
                    ? "फसल / पत्ती की फ़ोटो जाँच"
                    : "Crop leaf photo"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => receiptFileRef.current?.click()}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#111827] transition-colors hover:bg-emerald-500/[0.08] dark:text-[#F3F4F6] dark:hover:bg-emerald-400/15"
            >
              <FileSpreadsheet className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === "mr"
                  ? "बाजार पावती / बिल वाचा"
                  : lang === "hi"
                    ? "बाज़ार रसीद / बिल पढ़ें"
                    : "Market bill / receipt"}
              </span>
            </button>

            <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onQuickPrompt(
                  area
                    ? `Check today's ${cropName} APMC market rates in and around ${area}, and tell me where I can net more.`
                    : `Check today's ${cropName} market rates in nearby APMC markets.`,
                );
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-black/[0.04] dark:text-[#D1D5DB] dark:hover:bg-white/[0.06]"
            >
              <Sprout className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === "mr"
                  ? "माझे पीक आणि बाजारभाव"
                  : lang === "hi"
                    ? "मेरी फसल और बाज़ार भाव"
                    : "My Crop & Market"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onQuickPrompt(
                  area
                    ? `What is today's weather forecast, rain chance, and safest spraying window in ${area}?`
                    : "What is today's weather forecast, rain chance, and safest spraying window?",
                );
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-black/[0.04] dark:text-[#D1D5DB] dark:hover:bg-white/[0.06]"
            >
              <CloudSun className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === "mr"
                  ? "आज फवारणी योग्य का?"
                  : lang === "hi"
                    ? "आज छिड़काव जाँच"
                    : "Spray Check"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onQuickPrompt(
                  area
                    ? `Compare ${cropName} net profit across nearby markets around ${area} for 20 quintals.`
                    : `Compare ${cropName} net profit across top nearby APMC markets for 20 quintals.`,
                );
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-black/[0.04] dark:text-[#D1D5DB] dark:hover:bg-white/[0.06]"
            >
              <TrendingUp className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === "mr"
                  ? "बाजार तुलना करा"
                  : lang === "hi"
                    ? "बाज़ार तुलना करें"
                    : "Compare Markets"}
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function AttachedImagePreviewPill({
  image,
  lang,
  onRemove,
}: {
  image: AttachedChatImage;
  lang: Lang;
  onRemove: () => void;
}) {
  return (
    <div className="mb-2 inline-flex items-center gap-2 rounded-2xl border border-emerald-600/20 bg-emerald-500/[0.06] py-1 pr-2 pl-1.5 text-[12px] text-[#111827] dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-[#F3F4F6]">
      <img src={image.dataUrl} alt={image.name} className="size-8 rounded-xl object-cover" />
      <span className="max-w-[170px] truncate font-medium">
        {image.kind === "receipt"
          ? lang === "mr"
            ? "बाजार बिल फोटो"
            : lang === "hi"
              ? "बाज़ार बिल फ़ोटो"
              : "Market receipt photo"
          : lang === "mr"
            ? "पीक / पान फोटो"
            : lang === "hi"
              ? "फसल / पत्ती फ़ोटो"
              : "Crop leaf photo"}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove attached photo"
        className="grid size-5 place-items-center rounded-full bg-black/10 text-[#374151] transition-colors hover:bg-black/20 dark:bg-white/15 dark:text-white dark:hover:bg-white/25"
      >
        <X className="size-3" />
      </button>
    </div>
  );
}
