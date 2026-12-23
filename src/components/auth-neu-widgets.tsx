import { useEffect, useId, useRef, useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";

export type PadlockVisualState = "locked" | "busy" | "verified" | "error";

type AuthPadlockMedallionProps = {
  state: PadlockVisualState;
  size?: "desktop" | "mobile";
  tiltRef?: React.RefObject<HTMLDivElement | null>;
  className?: string;
};

/**
 * Raised tactile 3D neumorphic medallion housing a precision 3D Padlock SVG
 * that unlocks with a shackle lift, concentric emerald ripple, and spring checkmark
 * upon verified authentication.
 */
export function AuthPadlockMedallion({
  state,
  size = "desktop",
  tiltRef,
  className = "",
}: AuthPadlockMedallionProps) {
  const uid = useId().replace(/:/g, "");
  const isVerified = state === "verified";
  const isBusy = state === "busy";
  const isError = state === "error";
  const isDesktop = size === "desktop";

  return (
    <div
      className={`relative inline-flex items-center justify-center ${
        isDesktop ? "size-[184px]" : "size-[84px]"
      } ${className}`}
      data-unlock-state={state}
    >
      {/* Subtle outer halo ring */}
      <span
        aria-hidden="true"
        className={`mm-auth-medallion-ring pointer-events-none absolute inset-[-10px] rounded-[34px] transition-opacity duration-300 ${
          isDesktop ? "rounded-[42px]" : "inset-[-6px] rounded-[26px]"
        } ${
          isVerified
            ? "mm-auth-medallion-ring-verified opacity-100"
            : isBusy
              ? "opacity-90"
              : "opacity-65"
        }`}
      />

      {/* Concentric emerald unlock ripple rings (pure GPU transform + opacity) */}
      {isVerified && (
        <>
          <span
            aria-hidden="true"
            className={`mm-auth-unlock-ripple pointer-events-none absolute inset-0 ${
              isDesktop ? "rounded-[36px]" : "rounded-[22px]"
            }`}
          />
          <span
            aria-hidden="true"
            className={`mm-auth-unlock-ripple mm-auth-unlock-ripple-delay pointer-events-none absolute inset-0 ${
              isDesktop ? "rounded-[36px]" : "rounded-[22px]"
            }`}
          />
        </>
      )}

      {/* Raised tactile 3D neumorphic pillow */}
      <div
        ref={tiltRef}
        className={`mm-auth-neu-medallion relative flex items-center justify-center ${
          isDesktop ? "size-[164px] rounded-[34px]" : "size-[80px] rounded-[22px]"
        } ${isVerified ? "mm-auth-neu-medallion-verified" : ""}`}
      >
        {/* Top-right live status dot (slate/amber locked, pulsing emerald busy, glowing emerald verified) */}
        <span
          aria-hidden="true"
          className={`mm-auth-status-dot absolute ${
            isDesktop ? "top-4 right-4 size-2.5" : "top-2.5 right-2.5 size-2"
          } rounded-full transition-colors duration-300 ${
            isVerified
              ? "bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.85)]"
              : isError
                ? "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.65)]"
                : isBusy
                  ? "bg-emerald-400 mm-auth-dot-pulse"
                  : "bg-amber-400/90 dark:bg-emerald-300/65"
          }`}
        />

        {/* 3D Padlock layer (lifts shackle & cross-fades out cleanly on unlock) */}
        <div
          className={`mm-auth-padlock-layer ${
            isVerified ? "mm-auth-padlock-unlocked" : ""
          } flex items-center justify-center`}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 88 88"
            className={isDesktop ? "size-[88px]" : "size-[46px]"}
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              {/* Soft metallic 3D shackle gradient */}
              <linearGradient
                id={`${uid}-shackle`}
                x1="26"
                y1="12"
                x2="62"
                y2="44"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="42%" stopColor="#94A3B8" />
                <stop offset="78%" stopColor="#64748B" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>
              {/* Soft sculpted lock body */}
              <linearGradient
                id={`${uid}-body`}
                x1="22"
                y1="36"
                x2="68"
                y2="78"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="48%" stopColor="#ECFDF5" />
                <stop offset="100%" stopColor="#D1FAE5" />
              </linearGradient>
              <linearGradient
                id={`${uid}-body-dark`}
                x1="20"
                y1="36"
                x2="68"
                y2="78"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#26332C" />
                <stop offset="52%" stopColor="#17221C" />
                <stop offset="100%" stopColor="#0E1511" />
              </linearGradient>
              {/* Emerald accent plate */}
              <linearGradient
                id={`${uid}-core`}
                x1="36"
                y1="48"
                x2="52"
                y2="68"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="55%" stopColor="#10B981" />
                <stop offset="100%" stopColor="#059669" />
              </linearGradient>
              <filter
                id={`${uid}-drop`}
                x="12"
                y="32"
                width="64"
                height="52"
                filterUnits="userSpaceOnUse"
              >
                <feDropShadow
                  dx="0"
                  dy="5"
                  stdDeviation="4"
                  floodColor="#0F172A"
                  floodOpacity="0.14"
                />
              </filter>
            </defs>

            {/* Inner shackle depth shadow + curved metallic shackle (lifts on unlock) */}
            <g className={`mm-auth-shackle ${isVerified ? "mm-auth-shackle-open" : ""}`}>
              <path
                d="M31 40V29.5C31 22.0442 36.8203 16 44 16C51.1797 16 57 22.0442 57 29.5V40"
                stroke={`url(#${uid}-shackle)`}
                strokeWidth="7.5"
                strokeLinecap="round"
              />
              {/* Specular rim highlight along outer arch */}
              <path
                d="M31 37V29.5C31 22.8 36.5 17.3 43.3 17"
                stroke="rgba(255,255,255,0.72)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>

            {/* Sculpted 3D lock body (Light) */}
            <g filter={`url(#${uid}-drop)`} className="dark:hidden">
              <rect
                x="21"
                y="37"
                width="46"
                height="38"
                rx="13"
                fill={`url(#${uid}-body)`}
                stroke="rgba(5, 150, 105, 0.22)"
                strokeWidth="1.25"
              />
              {/* Top specular bevel */}
              <path
                d="M27 38.6H61"
                stroke="rgba(255,255,255,0.95)"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </g>

            {/* Sculpted 3D lock body (Dark) */}
            <g filter={`url(#${uid}-drop)`} className="hidden dark:block">
              <rect
                x="21"
                y="37"
                width="46"
                height="38"
                rx="13"
                fill={`url(#${uid}-body-dark)`}
                stroke="rgba(52, 211, 153, 0.26)"
                strokeWidth="1.25"
              />
              <path
                d="M27 38.6H61"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </g>

            {/* Recessed keyhole medallion + emerald core */}
            <circle
              cx="44"
              cy="55.5"
              r="11.5"
              className="fill-slate-900/[0.045] dark:fill-black/40"
            />
            <circle cx="44" cy="53.5" r="4.3" fill={`url(#${uid}-core)`} />
            <path
              d="M42.2 56.5H45.8L46.6 63.2C46.7 64 46.1 64.7 45.3 64.7H42.7C41.9 64.7 41.3 64 41.4 63.2L42.2 56.5Z"
              fill={`url(#${uid}-core)`}
            />
          </svg>
        </div>

        {/* 3D Raised Emerald Checkmark (springs in cleanly on unlock) */}
        <div
          className={`mm-auth-check-layer ${
            isVerified ? "mm-auth-check-visible" : ""
          } pointer-events-none absolute inset-0 flex items-center justify-center`}
          aria-hidden="true"
        >
          <span
            className={`mm-auth-check-disc flex items-center justify-center rounded-full ${
              isDesktop ? "size-[74px]" : "size-[42px]"
            }`}
          >
            <Check className={`text-white ${isDesktop ? "size-9" : "size-5"}`} strokeWidth={3} />
          </span>
        </div>
      </div>
    </div>
  );
}

type AuthOtpCodeInputProps = {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  onInputFocus?: (event: React.FocusEvent<HTMLInputElement>) => void;
};

const OTP_LENGTH = 6;
const PEEK_DURATION_MS = 420;

/**
 * Signature 6-box tactile inset digit row for email verification / password recovery codes.
 * - Fits cleanly across 360px mobile screens via `grid-cols-6 gap-2`.
 * - Auto-advance on digit entry, Backspace move-back, ArrowLeft/ArrowRight navigation.
 * - Full clipboard paste support (`123456` or `123 456`).
 * - Brief peek-then-dot masking (~420ms) with optional show/hide toggle.
 */
export function AuthOtpCodeInput({
  value,
  onChange,
  disabled = false,
  onInputFocus,
}: AuthOtpCodeInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const peekTimersRef = useRef<Map<number, number>>(new Map());
  const [peekingIndices, setPeekingIndices] = useState<Set<number>>(() => new Set());
  const [revealAll, setRevealAll] = useState(false);

  const digits = Array.from({ length: OTP_LENGTH }, (_, idx) => value[idx] ?? "");

  useEffect(() => {
    const timers = peekTimersRef.current;
    return () => {
      for (const id of timers.values()) {
        window.clearTimeout(id);
      }
      timers.clear();
    };
  }, []);

  const triggerPeek = (index: number) => {
    const existing = peekTimersRef.current.get(index);
    if (existing) window.clearTimeout(existing);

    setPeekingIndices((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });

    const timerId = window.setTimeout(() => {
      peekTimersRef.current.delete(index);
      setPeekingIndices((prev) => {
        if (!prev.has(index)) return prev;
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }, PEEK_DURATION_MS);

    peekTimersRef.current.set(index, timerId);
  };

  const commitDigits = (nextArr: string[]) => {
    const joined = nextArr
      .map((d) => (d ? d.replace(/\D/g, "").slice(0, 1) : ""))
      .join("")
      .slice(0, OTP_LENGTH);
    onChange(joined);
  };

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      commitDigits(next);
      return;
    }

    // Handle multi-character autofill / SMS / paste into a single box
    if (cleaned.length > 1) {
      const next = [...digits];
      let lastFilled = index;
      for (let i = 0; i < cleaned.length && index + i < OTP_LENGTH; i += 1) {
        next[index + i] = cleaned[i] ?? "";
        triggerPeek(index + i);
        lastFilled = index + i;
      }
      commitDigits(next);
      const focusIdx = Math.min(lastFilled + 1, OTP_LENGTH - 1);
      inputsRef.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    commitDigits(next);
    triggerPeek(index);

    if (index < OTP_LENGTH - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      const next = [...digits];
      if (next[index]) {
        next[index] = "";
        commitDigits(next);
      } else if (index > 0) {
        next[index - 1] = "";
        commitDigits(next);
        inputsRef.current[index - 1]?.focus();
      }
      return;
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputsRef.current[index - 1]?.focus();
      return;
    }

    if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      event.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    const next = Array.from({ length: OTP_LENGTH }, (_, idx) => pasted[idx] ?? "");
    for (let i = 0; i < pasted.length; i += 1) {
      triggerPeek(i);
    }
    commitDigits(next);
    const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
    inputsRef.current[focusIdx]?.focus();
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-[#9AA8A0]">
          6-Digit Code
        </span>
        <button
          type="button"
          onClick={() => setRevealAll((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-slate-500 transition-colors hover:text-emerald-700 dark:text-[#9AA8A0] dark:hover:text-emerald-300"
          aria-label={revealAll ? "Mask code digits" : "Show code digits"}
        >
          {revealAll ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          <span>{revealAll ? "Hide" : "Show"}</span>
        </button>
      </div>

      <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-digit verification code">
        {digits.map((digit, index) => {
          const hasDigit = digit.length > 0;
          const isMasked = hasDigit && !revealAll && !peekingIndices.has(index);
          return (
            <div key={index} className="relative">
              <input
                ref={(el) => {
                  inputsRef.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                maxLength={6}
                disabled={disabled}
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                onFocus={(e) => {
                  e.currentTarget.select();
                  onInputFocus?.(e);
                }}
                aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
                className={`mm-auth-neu-otp-box h-12 w-full rounded-[14px] text-center font-mono text-[18px] font-bold outline-none transition-all duration-150 ${
                  isMasked
                    ? "text-transparent caret-emerald-600 dark:caret-emerald-400"
                    : "text-slate-900 dark:text-[#F2F5F3]"
                }`}
              />
              {isMasked && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <span className="size-2.5 rounded-full bg-emerald-600 shadow-[0_0_6px_rgba(16,185,129,0.35)] dark:bg-emerald-400" />
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
