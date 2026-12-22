import type { UIMessage } from "ai";
import { AnimatePresence, motion } from "motion/react";
import {
  Camera,
  Check,
  CloudSun,
  Copy,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Share2,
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

export function MitraReplyActionBar({
  messageId,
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
  onToggleSpeak: () => void;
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
      window.setTimeout(() => setShared(false), 1800);
      track("mitra_share_reply");
    } catch {
      // User dismissed share sheet
    }
  };

  const handleFeedback = (vote: "up" | "down") => {
    vibrateLight(6);
    const next = feedback === vote ? null : vote;
    setFeedback(next);
    if (next) {
      track("mitra_feedback");
    }
  };

  const regenOptions: RegenerateOption[] = [
    {
      id: "again",
      label: lang === "mr" ? "पुन्हा प्रयत्न करा" : lang === "hi" ? "फिर से लिखें" : "Try again",
    },
    {
      id: "shorter",
      label: lang === "mr" ? "थोडक्यात सांगा" : lang === "hi" ? "और छोटा करें" : "Shorter",
      prompt: "Give me a shorter, crisp 2-3 bullet version of your previous answer.",
    },
    {
      id: "detail",
      label: lang === "mr" ? "सविस्तर सांगा" : lang === "hi" ? "विस्तार से बताएं" : "More detail",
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

  const isSubstantive = body.trim().length >= 60;

  return (
    <div className="mm-mitra-control mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12px] font-medium text-[#6B7280] dark:text-[#9AA8A0]">
      {/* Copy */}
      <button
        type="button"
        onClick={() => {
          vibrateLight(6);
          onCopy();
        }}
        aria-label={copied ? "Copied" : "Copy"}
        className="press inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:text-[#14532D] dark:hover:text-[#34D399]"
      >
        {copied ? (
          <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" />
        ) : (
          <Copy className="size-3.5" />
        )}
        <span className={copied ? "text-emerald-700 dark:text-emerald-400" : ""}>
          {copied
            ? lang === "mr"
              ? "कॉपी झाले"
              : lang === "hi"
                ? "कॉपी हुआ"
                : "Copied"
            : lang === "mr"
              ? "कॉपी"
              : lang === "hi"
                ? "कॉपी"
                : "Copy"}
        </span>
      </button>

      {/* On-demand Read Aloud */}
      <button
        type="button"
        onClick={() => {
          vibrateLight(6);
          onToggleSpeak();
        }}
        aria-label={isSpeakingThis ? "Stop reading" : "Listen"}
        className={`press inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:text-[#14532D] dark:hover:text-[#34D399] ${
          isSpeakingThis ? "text-emerald-700 dark:text-emerald-400" : ""
        }`}
      >
        {isSpeakingThis ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
        <span>
          {isSpeakingThis
            ? lang === "mr"
              ? "थांबवा"
              : lang === "hi"
                ? "रोकें"
                : "Stop"
            : lang === "mr"
              ? "ऐका"
              : lang === "hi"
                ? "सुनें"
                : "Listen"}
        </span>
      </button>

      {/* WhatsApp / System Share on substantive replies */}
      {isSubstantive && (
        <button
          type="button"
          onClick={() => void handleShare()}
          aria-label="Share"
          className="press inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:text-[#14532D] dark:hover:text-[#34D399]"
        >
          {shared ? (
            <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <Share2 className="size-3.5" />
          )}
          <span className={shared ? "text-emerald-700 dark:text-emerald-400" : ""}>
            {shared
              ? lang === "mr"
                ? "शेअर झाले"
                : lang === "hi"
                  ? "शेयर हुआ"
                  : "Shared"
              : lang === "mr"
                ? "शेअर"
                : lang === "hi"
                  ? "शेयर"
                  : "Share"}
          </span>
        </button>
      )}

      {/* Smart Regenerate Menu */}
      {isLatestAssistant && (
        <div ref={regenMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setRegenOpen((prev) => !prev)}
            aria-expanded={regenOpen}
            aria-label="Regenerate options"
            className="press inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:text-[#14532D] dark:hover:text-[#34D399]"
          >
            <RefreshCw className="size-3.5" />
            <span>{lang === "mr" ? "पुन्हा" : lang === "hi" ? "दोबारा" : "Regenerate"}</span>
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

      {/* Compact 👍 / 👎 feedback */}
      <div className="ml-auto inline-flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => handleFeedback("up")}
          aria-label="Helpful"
          aria-pressed={feedback === "up"}
          className={`press rounded-md p-1 transition-colors ${
            feedback === "up"
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-[#9CA3AF] hover:text-[#374151] dark:text-[#7D8C84] dark:hover:text-[#E5E7EB]"
          }`}
        >
          <ThumbsUp className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleFeedback("down")}
          aria-label="Not helpful"
          aria-pressed={feedback === "down"}
          className={`press rounded-md p-1 transition-colors ${
            feedback === "down"
              ? "text-rose-600 dark:text-rose-400"
              : "text-[#9CA3AF] hover:text-[#374151] dark:text-[#7D8C84] dark:hover:text-[#E5E7EB]"
          }`}
        >
          <ThumbsDown className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

export function MitraAttachMenu({
  lang,
  disabled,
  cropName,
  place,
  onAttachImage,
  onQuickPrompt,
}: {
  lang: Lang;
  disabled: boolean;
  cropName: string;
  place: string | null;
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
            : "text-[#4B5563] hover:bg-black/[0.05] hover:text-[#111827] dark:text-[#9AA8A0] dark:hover:bg-white/[0.08] dark:hover:text-white"
        }`}
      >
        <Plus className={`size-4.5 transition-transform duration-150 ${open ? "rotate-45" : ""}`} />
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
