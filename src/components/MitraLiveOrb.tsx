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
  compact: 96,
  popup: 144,
  call: 164,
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

// Vibrant glowing botanical emerald palette matching MarketMitra's flagship orb
const EMERALD_HIGHLIGHT: Rgb = [167, 243, 208]; // #A7F3D0
const EMERALD_CORE: Rgb = [110, 231, 183]; // #6EE7B7
const EMERALD_BODY: Rgb = [16, 185, 129]; // #10B981
const EMERALD_EDGE: Rgb = [5, 150, 105]; // #059669
const EMERALD_SHADOW: Rgb = [4, 120, 87]; // #047857

// Slightly softer sage-emerald for muted / mic-blocked / error states (never flat grey or black)
const SAGE_HIGHLIGHT: Rgb = [167, 226, 204];
const SAGE_CORE: Rgb = [110, 198, 168];
const SAGE_BODY: Rgb = [52, 168, 130];
const SAGE_EDGE: Rgb = [22, 126, 98];
const SAGE_SHADOW: Rgb = [15, 96, 76];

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
      const baseR = px * 0.305;

      // Calm idle emerald breathe when silent; lively organic expansion when speaking/listening
      const idleBreathe = reducedMotion
        ? 0
        : Math.sin(now * 0.00185) * (isMutedOrBlocked ? 0.014 : 0.024);
      const voiceExpand = reducedMotion ? smoothLevel * 0.025 : smoothLevel * 0.095;
      const radius = baseR * (1 + idleBreathe + voiceExpand);

      // Blend vibrant botanical emerald -> slightly softer sage-emerald when muted/blocked
      const highlightColor = lerpRgb(EMERALD_HIGHLIGHT, SAGE_HIGHLIGHT, smoothMutedMix);
      const coreColor = lerpRgb(EMERALD_CORE, SAGE_CORE, smoothMutedMix);
      const bodyColor = lerpRgb(EMERALD_BODY, SAGE_BODY, smoothMutedMix);
      const edgeColor = lerpRgb(EMERALD_EDGE, SAGE_EDGE, smoothMutedMix);
      const shadowColor = lerpRgb(EMERALD_SHADOW, SAGE_SHADOW, smoothMutedMix);

      // 1. Soft luminous outer emerald halo / aura (both light & dark modes)
      const haloIntensity = isDark ? 0.42 : 0.34;
      const mutedHaloScale = lerp(1, 0.65, smoothMutedMix);
      const haloAlpha =
        (haloIntensity + smoothLevel * 0.22 + smoothSpeaking * 0.06) * mutedHaloScale;
      const haloRadius = radius * (1.72 + smoothLevel * 0.24);
      const haloGrad = ctx.createRadialGradient(cx, cy, radius * 0.52, cx, cy, haloRadius);
      haloGrad.addColorStop(0, rgba(bodyColor, haloAlpha));
      haloGrad.addColorStop(0.45, rgba(coreColor, haloAlpha * 0.54));
      haloGrad.addColorStop(0.78, rgba(edgeColor, haloAlpha * 0.16));
      haloGrad.addColorStop(1, rgba(bodyColor, 0));

      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // 2. Delicate translucent emerald concentric pulse rings driven by real audio RMS
      const ringCount = 3;
      const showRings =
        !reducedMotion &&
        (smoothLevel > 0.025 || isConnecting || curStatus === "listening" || isSpeaking);
      if (showRings) {
        const activity = isMutedOrBlocked
          ? 0.08
          : Math.max(smoothLevel, isConnecting ? 0.28 : 0.14);

        for (let i = 0; i < ringCount; i++) {
          const cycle =
            (now * (isConnecting ? 0.00055 : 0.00038 + smoothLevel * 0.0003) + i / ringCount) % 1;
          const easeOut = 1 - (1 - cycle) * (1 - cycle);
          const ringR = radius * (1.03 + easeOut * (0.42 + smoothLevel * 0.28));
          const fade = Math.sin(cycle * Math.PI);
          const ringAlpha =
            fade *
            (isDark ? 0.38 : 0.32) *
            Math.min(1, activity * 1.45) *
            lerp(1, 0.35, smoothMutedMix);

          if (ringAlpha < 0.012) continue;
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(i === 0 ? coreColor : bodyColor, ringAlpha);
          ctx.lineWidth = 1.35 + (1 - cycle) * 0.9;
          ctx.stroke();
        }
      }

      // 3. Soft emerald-tinted grounding shadow beneath sphere
      const dropGrad = ctx.createRadialGradient(
        cx,
        cy + radius * 0.86,
        radius * 0.08,
        cx,
        cy + radius * 0.86,
        radius * 1.05,
      );
      dropGrad.addColorStop(0, rgba(shadowColor, isDark ? 0.34 : 0.22));
      dropGrad.addColorStop(1, rgba(shadowColor, 0));
      ctx.fillStyle = dropGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + radius * 0.86, radius * 0.92, radius * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4. Layered 3D botanical emerald sphere with organic drifting luminous core
      const driftX = reducedMotion
        ? -radius * 0.24
        : -radius * 0.24 + Math.cos(driftPhase * 0.85) * radius * (0.06 + smoothLevel * 0.1);
      const driftY = reducedMotion
        ? -radius * 0.28
        : -radius * 0.28 + Math.sin(driftPhase * 0.72) * radius * (0.06 + smoothLevel * 0.09);

      const sphereGrad = ctx.createRadialGradient(
        cx + driftX,
        cy + driftY,
        radius * 0.05,
        cx + radius * 0.06,
        cy + radius * 0.08,
        radius * 1.12,
      );
      sphereGrad.addColorStop(0, rgba(highlightColor, 1));
      sphereGrad.addColorStop(0.26, rgba(coreColor, 1));
      sphereGrad.addColorStop(0.58, rgba(bodyColor, 1));
      sphereGrad.addColorStop(0.84, rgba(edgeColor, 1));
      sphereGrad.addColorStop(1, rgba(shadowColor, 1));

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = sphereGrad;
      ctx.fill();
      ctx.clip();

      // 5. Living inner emerald bloom shifting gently with real voice energy
      const bloomX = cx + Math.sin(driftPhase * 1.1) * radius * (0.18 + smoothLevel * 0.14);
      const bloomY = cy + Math.cos(driftPhase * 0.9) * radius * (0.16 + smoothLevel * 0.12);
      const bloomGrad = ctx.createRadialGradient(bloomX, bloomY, 0, bloomX, bloomY, radius * 0.76);
      bloomGrad.addColorStop(0, rgba(highlightColor, 0.34 + smoothLevel * 0.22));
      bloomGrad.addColorStop(0.55, rgba(coreColor, 0.12 + smoothLevel * 0.1));
      bloomGrad.addColorStop(1, rgba(bodyColor, 0));
      ctx.fillStyle = bloomGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // 6. Subtle top-left glass specular sheen
      const specX = cx - radius * 0.32;
      const specY = cy - radius * 0.34;
      const specGrad = ctx.createRadialGradient(specX, specY, 0, specX, specY, radius * 0.56);
      specGrad.addColorStop(0, "rgba(255, 255, 255, 0.5)");
      specGrad.addColorStop(0.42, "rgba(236, 253, 245, 0.18)");
      specGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.ellipse(specX, specY, radius * 0.48, radius * 0.32, -Math.PI / 6, 0, Math.PI * 2);
      ctx.fill();

      // 7. Soft lower emerald bounce rim light for volumetric depth
      const rimGrad = ctx.createRadialGradient(
        cx + radius * 0.18,
        cy + radius * 0.48,
        radius * 0.1,
        cx,
        cy,
        radius,
      );
      rimGrad.addColorStop(0, rgba(coreColor, 0.24));
      rimGrad.addColorStop(0.65, rgba(coreColor, 0));
      rimGrad.addColorStop(1, rgba(highlightColor, 0.14));
      ctx.fillStyle = rimGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      ctx.restore();

      // 8. Fine luminous glass rim
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(highlightColor, isDark ? 0.36 : 0.44);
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
