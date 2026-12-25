import { useEffect, useRef, type RefObject } from "react";

import type { MitraAudioLevels, MitraLiveStatus } from "@/hooks/useMitraLive";
import { useReducedMotion } from "@/lib/motion";

export type MitraLiveOrbProps = {
  status: MitraLiveStatus;
  audioLevelsRef?: RefObject<MitraAudioLevels>;
  size?: "call" | "popup" | "compact";
  mode?: "orb" | "ribbons";
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
};

const SIZE_PX: Record<NonNullable<MitraLiveOrbProps["size"]>, number> = {
  compact: 32,
  popup: 96,
  call: 104,
};

type Rgb = [number, number, number];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function rgba(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

// Volumetric emerald cloud marble palette
const EMERALD_CORE: Rgb = [110, 231, 183]; // #6EE7B7
const EMERALD_BODY: Rgb = [16, 185, 129]; // #10B981

function readIsDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

/**
 * Audio-reactive glowing botanical emerald sphere driven at 60fps by real Web Audio
 * `AnalyserNode` RMS (`audioLevelsRef`). Smooth lerp damping drives gentle radius
 * breathing, organic inner emerald gradient drift, and delicate translucent emerald
 * concentric pulse rings; calms cleanly when silent or mic-blocked without turning black.
 */
function MitraFluidOrb({
  status,
  audioLevelsRef,
  size,
  className = "",
  onClick,
  ariaLabel,
}: {
  status: MitraLiveStatus;
  audioLevelsRef?: RefObject<MitraAudioLevels>;
  size: NonNullable<MitraLiveOrbProps["size"]>;
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<MitraLiveStatus>(status);
  statusRef.current = status;

  const px = SIZE_PX[size];
  // Extra transparent canvas margin so max outer emerald pulse rings (up to ~1.73x radius)
  // and luminous halo NEVER clip into a flat edge at the bottom or sides.
  const canvasPad = Math.round(px * 0.38);
  const canvasPx = px + canvasPad * 2;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvasPx * dpr);
    canvas.height = Math.round(canvasPx * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let smoothLevel = 0;
    let smoothSpeaking = 0;
    let smoothMutedMix =
      statusRef.current === "muted" ||
      statusRef.current === "error" ||
      statusRef.current === "limit_reached"
        ? 1
        : 0;
    let driftPhase = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;

      const curStatus = statusRef.current;
      const isMutedOrBlocked =
        curStatus === "muted" || curStatus === "error" || curStatus === "limit_reached";
      const isSpeaking = curStatus === "speaking";
      const isConnecting = curStatus === "connecting" || curStatus === "thinking";
      const isDark = readIsDark();

      const levels = audioLevelsRef?.current;
      const rawLevel = isMutedOrBlocked
        ? 0
        : isSpeaking
          ? Math.max(levels?.remote ?? 0, (levels?.mic ?? 0) * 0.2)
          : Math.max(levels?.mic ?? 0, (levels?.remote ?? 0) * 0.45);

      const attackRate = rawLevel > smoothLevel ? 14 : 6.5;
      smoothLevel += (Math.min(1, rawLevel * 1.45) - smoothLevel) * Math.min(1, dt * attackRate);
      smoothSpeaking += ((isSpeaking ? 1 : 0) - smoothSpeaking) * Math.min(1, dt * 5);
      smoothMutedMix += ((isMutedOrBlocked ? 1 : 0) - smoothMutedMix) * Math.min(1, dt * 4.5);

      const driftSpeed = reducedMotion
        ? 0
        : 0.72 + smoothLevel * 1.9 + smoothSpeaking * 0.55 + (isConnecting ? 0.65 : 0);
      driftPhase += dt * driftSpeed;

      ctx.clearRect(0, 0, canvasPx, canvasPx);

      const cx = canvasPx / 2;
      const cy = canvasPx / 2;
      const baseR = px * 0.44;

      // Smooth compact fluid breathing (ChatGPT-exact crisp marble silhouette, zero huge smudgy halo)
      const idleBreathe = reducedMotion
        ? 0
        : Math.sin(now * 0.0017) * (isMutedOrBlocked ? 0.008 : 0.014);
      const voiceExpand = reducedMotion ? smoothLevel * 0.02 : smoothLevel * 0.085;
      const radius = baseR * (1 + idleBreathe + voiceExpand);

      // Blend vibrant botanical emerald -> calm sage-slate when muted
      const deepPine = lerpRgb([4, 120, 87], [30, 86, 72], smoothMutedMix); // #047857
      const richEmerald = lerpRgb([5, 150, 105], [46, 118, 96], smoothMutedMix); // #059669
      const vividJade = lerpRgb([16, 185, 129], [78, 150, 124], smoothMutedMix); // #10B981
      const brightMint = lerpRgb([52, 211, 153], [120, 178, 156], smoothMutedMix); // #34D399
      const cloudWhite: Rgb = lerpRgb([240, 253, 244], [218, 232, 224], smoothMutedMix); // #F0FDF4
      const cloudIvory: Rgb = lerpRgb([236, 253, 245], [210, 226, 218], smoothMutedMix); // #ECFDF5
      const cloudMint: Rgb = lerpRgb([167, 243, 208], [164, 204, 188], smoothMutedMix); // #A7F3D0

      // 1. ONLY ONE whisper-soft outer emerald ring strictly while speaking or loud mic input (max alpha 0.28)
      const showActiveRing =
        !reducedMotion && !isMutedOrBlocked && (curStatus === "speaking" || smoothLevel > 0.08);
      if (showActiveRing) {
        const ringCycle = (now * 0.00085) % 1;
        const ringR = radius * (1.02 + ringCycle * 0.2);
        const ringAlpha = Math.sin(ringCycle * Math.PI) * 0.28 * Math.min(1, 0.55 + smoothLevel);
        if (ringAlpha > 0.01) {
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(brightMint, ringAlpha);
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }

      // 2. Subtle crisp grounding contact shadow (no muddy outer blur smear on white canvas)
      const dropGrad = ctx.createRadialGradient(
        cx,
        cy + radius * 0.96,
        radius * 0.04,
        cx,
        cy + radius * 0.96,
        radius * 0.92,
      );
      dropGrad.addColorStop(0, rgba(deepPine, isDark ? 0.34 : 0.22));
      dropGrad.addColorStop(1, rgba(deepPine, 0));
      ctx.fillStyle = dropGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + radius * 0.96, radius * 0.78, radius * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. Clipped atmospheric sky base gradient (deep pine-emerald top -> vivid jade horizon)
      const isThinking = curStatus === "thinking";
      const swirlSpeed = isThinking ? 2.2 : isSpeaking ? 1.45 : isConnecting ? 0.9 : 0.65;
      const t = driftPhase * swirlSpeed;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const skyGrad = ctx.createLinearGradient(cx, cy - radius, cx, cy + radius);
      skyGrad.addColorStop(0, rgba(deepPine, 1));
      skyGrad.addColorStop(0.45, rgba(richEmerald, 1));
      skyGrad.addColorStop(0.82, rgba(vividJade, 1));
      skyGrad.addColorStop(1, rgba(brightMint, 1));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // 4. Volumetric drifting sunlit cloud bands (screen blend -> ChatGPT exact luminous marble crest!)
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const clouds: Array<{
        x: number;
        y: number;
        rx: number;
        ry: number;
        rot: number;
        color: Rgb;
        alpha: number;
      }> = [
        {
          x: cx + Math.sin(t * 0.72) * radius * 0.34,
          y: cy + radius * (isSpeaking ? 0.08 : 0.26) + Math.cos(t * 0.54) * radius * 0.14,
          rx: radius * 0.96,
          ry: radius * 0.56,
          rot: -0.25 + Math.sin(t * 0.38) * 0.16,
          color: cloudWhite,
          alpha: (isMutedOrBlocked ? 0.35 : 0.68) + smoothLevel * 0.2,
        },
        {
          x: cx - Math.cos(t * 0.88 + 1.1) * radius * 0.32,
          y: cy - radius * (isThinking ? 0.16 : 0.08) + Math.sin(t * 0.62) * radius * 0.18,
          rx: radius * 0.82,
          ry: radius * 0.44,
          rot: 0.32 + Math.cos(t * 0.45) * 0.18,
          color: cloudIvory,
          alpha: (isMutedOrBlocked ? 0.26 : 0.54) + smoothLevel * 0.18,
        },
        {
          x: cx + Math.cos(t * 1.05 + 2.4) * radius * 0.28,
          y: cy + radius * 0.38 - Math.sin(t * 0.85) * radius * 0.14,
          rx: radius * 0.88,
          ry: radius * 0.42,
          rot: 0.12 - Math.sin(t * 0.52) * 0.15,
          color: cloudMint,
          alpha: (isMutedOrBlocked ? 0.28 : 0.62) + smoothLevel * 0.15,
        },
        {
          x: cx + Math.sin(t * 0.55 + 4.1) * radius * 0.2,
          y: cy - radius * 0.42 + Math.cos(t * 0.72) * radius * 0.12,
          rx: radius * 0.65,
          ry: radius * 0.3,
          rot: -0.18,
          color: cloudMint,
          alpha: isMutedOrBlocked ? 0.15 : 0.32 + smoothSpeaking * 0.14,
        },
      ];

      for (const c of clouds) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.scale(1, c.ry / c.rx);
        const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, c.rx);
        cg.addColorStop(0, rgba(c.color, c.alpha));
        cg.addColorStop(0.52, rgba(c.color, c.alpha * 0.46));
        cg.addColorStop(1, rgba(c.color, 0));
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 5. Subtle crystal marble inner edge shading + crisp upper lip highlight
      const innerShade = ctx.createRadialGradient(
        cx,
        cy - radius * 0.08,
        radius * 0.56,
        cx,
        cy,
        radius * 1.02,
      );
      innerShade.addColorStop(0, "rgba(0, 0, 0, 0)");
      innerShade.addColorStop(0.84, rgba(deepPine, 0.12));
      innerShade.addColorStop(1, rgba(deepPine, 0.34));
      ctx.fillStyle = innerShade;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      const lipGrad = ctx.createRadialGradient(
        cx - radius * 0.24,
        cy - radius * 0.42,
        0,
        cx - radius * 0.24,
        cy - radius * 0.42,
        radius * 0.52,
      );
      lipGrad.addColorStop(0, "rgba(255, 255, 255, 0.42)");
      lipGrad.addColorStop(0.55, "rgba(255, 255, 255, 0.08)");
      lipGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = lipGrad;
      ctx.beginPath();
      ctx.ellipse(
        cx - radius * 0.2,
        cy - radius * 0.44,
        radius * 0.48,
        radius * 0.2,
        -0.18,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.restore();

      // 6. Razor-subtle glass marble outer rim
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw(performance.now());
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [audioLevelsRef, canvasPx, px, reducedMotion]);

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? "Mitra Live Voice"}
        className={`group relative flex cursor-pointer items-center justify-center overflow-visible rounded-full select-none transition-transform duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${className}`}
        style={{ width: px, height: px }}
      >
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute max-w-none"
          style={{
            width: canvasPx,
            height: canvasPx,
            left: -canvasPad,
            top: -canvasPad,
          }}
        />
      </button>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center overflow-visible select-none ${className}`}
      style={{ width: px, height: px }}
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute max-w-none"
        style={{
          width: canvasPx,
          height: canvasPx,
          left: -canvasPad,
          top: -canvasPad,
        }}
      />
    </div>
  );
}

/**
 * Minimal audio-reactive emerald waveform ribbon (only draws when real audio is present).
 */
function MitraAcousticWave({
  status,
  audioLevelsRef,
  className = "",
}: {
  status: MitraLiveStatus;
  audioLevelsRef?: RefObject<MitraAudioLevels>;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<MitraLiveStatus>(status);
  statusRef.current = status;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let smoothAmp = 0;
    let phaseT = 0;
    let lastTs = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;

      if (width > 0 && height > 0) {
        const curStatus = statusRef.current;
        const isMuted =
          curStatus === "muted" || curStatus === "error" || curStatus === "limit_reached";
        const isSpeaking = curStatus === "speaking";
        const levels = audioLevelsRef?.current;
        const raw = isMuted
          ? 0
          : isSpeaking
            ? Math.max(levels?.remote ?? 0, (levels?.mic ?? 0) * 0.2)
            : (levels?.mic ?? 0);

        const rate = raw > smoothAmp ? 16 : 7;
        smoothAmp += (Math.min(1, raw * 1.45) - smoothAmp) * Math.min(1, dt * rate);
        phaseT += dt * (1.2 + smoothAmp * 3.8);

        ctx.clearRect(0, 0, width, height);

        if (smoothAmp > 0.025) {
          const midY = height / 2;
          const maxH = height * 0.34;
          const amp = maxH * smoothAmp;

          for (let layer = 0; layer < 2; layer++) {
            const freq = layer === 0 ? 0.015 : 0.022;
            const speed = layer === 0 ? 1 : -1.25;
            ctx.beginPath();
            for (let x = 0; x <= width; x += 3) {
              const nx = x / width;
              const env = Math.sin(nx * Math.PI) ** 1.7;
              const y =
                midY +
                Math.sin(x * freq + phaseT * speed + layer * 1.4) *
                  amp *
                  env *
                  (layer === 0 ? 1 : 0.58);
              if (x === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = rgba(
              layer === 0 ? EMERALD_BODY : EMERALD_CORE,
              layer === 0 ? 0.45 : 0.28,
            );
            ctx.lineWidth = layer === 0 ? 1.75 : 1.15;
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw(performance.now());
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [audioLevelsRef, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}

/**
 * Audio-reactive Live Voice visual for Mitra AI.
 */
export function MitraLiveOrb({
  status,
  audioLevelsRef,
  size = "popup",
  mode = "orb",
  className = "",
  onClick,
  ariaLabel,
}: MitraLiveOrbProps) {
  if (mode === "ribbons") {
    return (
      <MitraAcousticWave
        status={status}
        {...(audioLevelsRef ? { audioLevelsRef } : {})}
        className={className}
      />
    );
  }

  return (
    <MitraFluidOrb
      status={status}
      {...(audioLevelsRef ? { audioLevelsRef } : {})}
      size={size}
      className={className}
      {...(onClick ? { onClick } : {})}
      {...(ariaLabel ? { ariaLabel } : {})}
    />
  );
}
