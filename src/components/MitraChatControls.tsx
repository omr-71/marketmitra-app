import type { UIMessage } from "ai";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  Camera,
  Check,
  CloudSun,
  Copy,
  FileSpreadsheet,
  Image as ImageIcon,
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
import { toast } from "sonner";

import { buildWhatsAppShareText } from "@/components/MitraInlineCards";
import { IosRefresh, IosShare, IosSpeaker } from "@/components/navigation/IosIcons";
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

  const wordCount = body.trim().split(/\s+/).filter(Boolean).length;
  const isShortCasual = wordCount < 15;
  // Skip cluttered action rows on trivial short greetings (e.g. "Hey Om!", "Namaste!")
  const hasToolParts =
    Array.isArray(parts) && parts.some((p) => p.type !== "text" && p.type !== "reasoning");
  if (wordCount <= 8 && !hasToolParts && !isSpeakingThis) {
    return null;
  }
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
    "press grid size-8.5 shrink-0 place-items-center rounded-full text-[#5b6460] transition-transform duration-150 hover:bg-black/[0.05] hover:text-[#0b6e46] active:scale-[0.92] dark:text-[#a1a1a6] dark:hover:bg-white/[0.08] dark:hover:text-[#28d18a]";

  return (
    <div className="mm-mitra-control mt-2 flex flex-nowrap items-center gap-0.5">
      {/* Copy */}
      <button
        type="button"
        onClick={() => {
          vibrateLight(6);
          onCopy();
        }}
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
        aria-label={isSpeakingThis ? "Stop reading" : "Listen"}
        className={`${iconBtn} ${
          isSpeakingThis
            ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
            : ""
        }`}
      >
        {isSpeakingThis ? (
          <VolumeX className="size-[16px] animate-pulse" strokeWidth={1.9} />
        ) : (
          <IosSpeaker className="size-[16px]" />
        )}
      </button>

      {/* WhatsApp / System Share */}
      <button
        type="button"
        onClick={() => void handleShare()}
        aria-label={shared ? "Shared" : "Share"}
        className={iconBtn}
      >
        {shared ? (
          <Check className="size-4 text-emerald-700 dark:text-emerald-400" strokeWidth={2.2} />
        ) : (
          <IosShare className="size-[16px]" />
        )}
      </button>

      {/* Regenerate Popover */}
      {isLatestAssistant && (
        <div ref={regenMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setRegenOpen((prev) => !prev)}
            aria-expanded={regenOpen}
            aria-label="Regenerate options"
            className={`${iconBtn} ${
              regenOpen
                ? "bg-black/[0.06] text-[#0b6e46] dark:bg-white/[0.1] dark:text-[#28d18a]"
                : ""
            }`}
          >
            <IosRefresh className="size-[15px]" />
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
  const cameraFileRef = useRef<HTMLInputElement | null>(null);
  const galleryFileRef = useRef<HTMLInputElement | null>(null);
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

    if (file.size > 10 * 1024 * 1024) {
      toast.error(
        lang === "mr"
          ? "फाइल 10 MB पेक्षा लहान असावी"
          : lang === "hi"
            ? "फ़ाइल 10 MB से छोटी होनी चाहिए"
            : "File must be under 10 MB",
      );
      return;
    }

    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      toast.info(
        lang === "mr"
          ? "कृपया बाजार पावतीचा फोटो (JPG/PNG) अपलोड करा"
          : lang === "hi"
            ? "कृपया बाज़ार रसीद की साफ़ फ़ोटो (JPG/PNG) चुनें"
            : "Please attach a clear photo (JPG/PNG) of your market bill",
      );
      return;
    }

    if (!file.type.startsWith("image/")) {
      toast.error(
        lang === "mr"
          ? "फक्त फोटो फाइल समर्थित आहे"
          : lang === "hi"
            ? "केवल इमेज फ़ाइल समर्थित है"
            : "Please select an image file",
      );
      return;
    }

    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      onAttachImage({ dataUrl, kind, name: file.name });
      vibrateLight(6);
    } catch (err) {
      console.error("Failed to read attached image", err);
      toast.error(
        lang === "mr"
          ? "फोटो वाचता आला नाही"
          : lang === "hi"
            ? "फ़ोटो पढ़ा नहीं जा सका"
            : "Could not read that photo",
      );
    }
  };

  const cleanArea =
    place && !/^(?:none|null|undefined|n\/a)$/i.test(place.trim()) ? place.trim() : "";

  return (
    <div ref={menuRef} className="relative shrink-0">
      <input
        ref={cameraFileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFilePicked(e, "crop")}
      />
      <input
        ref={galleryFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFilePicked(e, "crop")}
      />
      <input
        ref={receiptFileRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => void handleFilePicked(e, "receipt")}
      />

      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          vibrateLight(6);
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-label={
          lang === "mr"
            ? "जोडा किंवा जलद पर्याय"
            : lang === "hi"
              ? "फ़ोटो या त्वरित विकल्प"
              : "Attach or quick actions"
        }
        className={`press grid size-9 place-items-center rounded-full transition-all duration-150 active:scale-[0.92] disabled:opacity-40 ${
          open
            ? "bg-[#0b6e46]/14 text-[#0b6e46] dark:bg-[#28d18a]/20 dark:text-[#28d18a]"
            : "text-[#4F6257] hover:bg-black/[0.05] hover:text-[#0c120e] dark:text-[#a1a1a6] dark:hover:bg-white/[0.08] dark:hover:text-white"
        }`}
      >
        {icon === "sliders" ? (
          <SlidersHorizontal className="size-[16px]" strokeWidth={1.9} />
        ) : (
          <Plus
            className={`size-[19px] transition-transform duration-200 ${open ? "rotate-45" : ""}`}
            strokeWidth={2.1}
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.94 }}
            transition={{ duration: 0.24, ease: [0.32, 1.24, 0.45, 1] }}
            className="mm-attach-popover absolute bottom-full left-0 z-40 mb-2.5"
          >
            {/* Group 1: Attach Media */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => cameraFileRef.current?.click()}
                className="flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2 text-left text-[13.5px] font-medium text-[#0c120e] transition-colors hover:bg-black/[0.04] active:scale-[0.98] dark:text-white dark:hover:bg-white/[0.06]"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-emerald-500/14 text-[#0b6e46] dark:bg-emerald-400/18 dark:text-[#28d18a]">
                  <Camera className="size-[16px]" strokeWidth={2} />
                </span>
                <span className="truncate">
                  {lang === "mr"
                    ? "पानाचा फोटो घ्या"
                    : lang === "hi"
                      ? "पत्ती की फ़ोटो लें"
                      : "Take Leaf Photo"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => galleryFileRef.current?.click()}
                className="flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2 text-left text-[13.5px] font-medium text-[#0c120e] transition-colors hover:bg-black/[0.04] active:scale-[0.98] dark:text-white dark:hover:bg-white/[0.06]"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-sky-500/14 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300">
                  <ImageIcon className="size-[16px]" strokeWidth={2} />
                </span>
                <span className="truncate">
                  {lang === "mr"
                    ? "फोटो गॅलरी"
                    : lang === "hi"
                      ? "फ़ोटो लाइब्रेरी"
                      : "Photo Library"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => receiptFileRef.current?.click()}
                className="flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2 text-left text-[13.5px] font-medium text-[#0c120e] transition-colors hover:bg-black/[0.04] active:scale-[0.98] dark:text-white dark:hover:bg-white/[0.06]"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-amber-500/14 text-amber-700 dark:bg-amber-400/18 dark:text-amber-300">
                  <FileSpreadsheet className="size-[16px]" strokeWidth={2} />
                </span>
                <span className="truncate">
                  {lang === "mr"
                    ? "बाजार पावती / बिल"
                    : lang === "hi"
                      ? "बाज़ार रसीद / बिल"
                      : "Market Bill / Receipt"}
                </span>
              </button>
            </div>

            <div className="my-1.5 h-[0.5px] bg-black/[0.08] dark:bg-white/[0.11]" />

            {/* Group 2: Quick Actions */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onQuickPrompt(
                    cleanArea
                      ? `Check today's ${cropName} APMC market rates in and around ${cleanArea}, and tell me where I can net more.`
                      : `Check today's ${cropName} market rates in nearby APMC markets.`,
                  );
                }}
                className="flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2 text-left text-[13.5px] font-medium text-[#0c120e] transition-colors hover:bg-black/[0.04] active:scale-[0.98] dark:text-white dark:hover:bg-white/[0.06]"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-emerald-500/12 text-[#0b6e46] dark:bg-emerald-400/15 dark:text-[#28d18a]">
                  <TrendingUp className="size-[15px]" strokeWidth={2} />
                </span>
                <span className="truncate">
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
                    cleanArea
                      ? `What is today's weather forecast, rain chance, and safest spraying window in ${cleanArea}?`
                      : "What is today's weather forecast, rain chance, and safest spraying window?",
                  );
                }}
                className="flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2 text-left text-[13.5px] font-medium text-[#0c120e] transition-colors hover:bg-black/[0.04] active:scale-[0.98] dark:text-white dark:hover:bg-white/[0.06]"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                  <CloudSun className="size-[15px]" strokeWidth={2} />
                </span>
                <span className="truncate">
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
                    cleanArea
                      ? `Compare ${cropName} net profit across nearby markets around ${cleanArea} for 20 quintals.`
                      : `Compare ${cropName} net profit across top nearby APMC markets for 20 quintals.`,
                  );
                }}
                className="flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2 text-left text-[13.5px] font-medium text-[#0c120e] transition-colors hover:bg-black/[0.04] active:scale-[0.98] dark:text-white dark:hover:bg-white/[0.06]"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-black/[0.06] text-[#374151] dark:bg-white/[0.10] dark:text-[#e5e7eb]">
                  <ArrowLeftRight className="size-[15px]" strokeWidth={2} />
                </span>
                <span className="truncate">
                  {lang === "mr"
                    ? "बाजार तुलना करा"
                    : lang === "hi"
                      ? "बाज़ार तुलना करें"
                      : "Compare Markets"}
                </span>
              </button>
            </div>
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
    <div className="mb-2 inline-flex items-center gap-2.5 rounded-[18px] border border-black/[0.08] bg-white/88 py-1.5 pr-2.5 pl-1.5 text-[12.5px] text-[#0c120e] shadow-[inset_0_1px_0_#ffffff,0_6px_18px_-6px_rgba(12,18,14,0.14)] backdrop-blur-md dark:border-white/[0.14] dark:bg-[#222226]/90 dark:text-white">
      <div className="relative size-12 shrink-0 overflow-hidden rounded-[12px] bg-black/5 dark:bg-white/10">
        <img src={image.dataUrl} alt={image.name} className="size-full object-cover" />
      </div>
      <div className="min-w-0 max-w-[170px]">
        <p className="truncate font-semibold leading-tight">
          {image.kind === "receipt"
            ? lang === "mr"
              ? "बाजार बिल फोटो"
              : lang === "hi"
                ? "बाज़ार बिल फ़ोटो"
                : "Market bill photo"
            : lang === "mr"
              ? "पीक / पान फोटो"
              : lang === "hi"
                ? "फसल / पत्ती फ़ोटो"
                : "Crop leaf photo"}
        </p>
        <p className="mt-0.5 truncate text-[11px] opacity-60">{image.name}</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove attached photo"
        className="grid size-[20px] shrink-0 place-items-center rounded-full bg-black/10 text-[#0c120e] transition-transform hover:bg-black/20 active:scale-[0.9] dark:bg-white/15 dark:text-white dark:hover:bg-white/25"
      >
        <X className="size-3" strokeWidth={2.4} />
      </button>
    </div>
  );
}
