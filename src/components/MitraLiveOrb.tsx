import { useEffect, useId, useRef, type RefObject } from "react";

import type { MitraAudioLevels, MitraLiveStatus } from "@/hooks/useMitraLive";

type Rgb = [number, number, number];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function desaturateRgb(rgb: Rgb, amount: number): Rgb {
  if (amount <= 0.001) return rgb;
  const luma = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
  const sage: Rgb = [luma * 0.9, luma * 0.98, luma * 0.94];
  return mixRgb(rgb, sage, Math.min(1, amount));
}

function rgba(rgb: Rgb, alpha: number): string {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

// Luminous Botanical Jade / Emerald / Mint palette (zero heavy black-green, zero blue)
const JADE_EDGE: Rgb = [4, 120, 87]; // #047857
const EMERALD_DEEP: Rgb = [5, 150, 105]; // #059669
const EMERALD_MID: Rgb = [16, 185, 129]; // #10B981
const JADE_BRIGHT: Rgb = [52, 211, 153]; // #34D399
const SUNLIT_MINT: Rgb = [110, 231, 183]; // #6EE7B7
const MORNING_DEW: Rgb = [167, 243, 208]; // #A7F3D0
const MIST_WHITE: Rgb = [236, 253, 245]; // #ECFDF5
const MINT_GOLD_SHEEN: Rgb = [217, 249, 157]; // #D9F99D

// Warm Sunlit Gold / Amber palette for Main Call right-flowing Mitra ribbons
const GOLD_DEEP: Rgb = [217, 119, 6]; // #D97706
const GOLD_MID: Rgb = [245, 158, 11]; // #F59E0B
const GOLD_LIGHT: Rgb = [252, 211, 77]; // #FCD34D

// Calm muted slate for flat hairline
const SLATE_DARK: Rgb = [148, 163, 184];
const SLATE_LIGHT: Rgb = [100, 116, 139];

type OrbTargets = {
  speed: number;
  scaleBase: number;
  audioGain: number;
  bobAmplitude: number;
  goldSheen: number;
  desaturate: number;
  luminance: number;
};

function targetsForOrb(status: MitraLiveStatus): OrbTargets {
  switch (status) {
    case "connecting":
      return {
        speed: 0.5,
        scaleBase: 0.98,
        audioGain: 0.025,
        bobAmplitude: 3.2,
        goldSheen: 0.0,
        desaturate: 0.06,
        luminance: 0.95,
      };
    case "listening":
      return {
        speed: 0.68,
        scaleBase: 1.0,
        audioGain: 0.1,
        bobAmplitude: 4.4,
        goldSheen: 0.0,
        desaturate: 0.0,
        luminance: 1.02,
      };
    case "thinking":
      return {
        speed: 1.18,
        scaleBase: 1.01,
        audioGain: 0.05,
        bobAmplitude: 4.6,
        goldSheen: 0.55,
        desaturate: 0.0,
        luminance: 1.06,
      };
    case "speaking":
      return {
        speed: 1.46,
        scaleBase: 1.03,
        audioGain: 0.15,
        bobAmplitude: 5.2,
        goldSheen: 0.12,
        desaturate: 0.0,
        luminance: 1.14,
      };
    case "muted":
      return {
        speed: 0.22,
        scaleBase: 0.96,
        audioGain: 0,
        bobAmplitude: 1.8,
        goldSheen: 0,
        desaturate: 0.72,
        luminance: 0.86,
      };
    case "error":
    case "limit_reached":
      return {
        speed: 0.06,
        scaleBase: 0.96,
        audioGain: 0,
        bobAmplitude: 0,
        goldSheen: 0,
        desaturate: 0.82,
        luminance: 0.84,
      };
    default:
      return {
        speed: 0.46,
        scaleBase: 1.0,
        audioGain: 0,
        bobAmplitude: 3.6,
        goldSheen: 0,
        desaturate: 0.04,
        luminance: 1.0,
      };
  }
}

type OrbMistRibbon = {
  color: Rgb;
  orbitX: number;
  orbitY: number;
  freqX: number;
  freqY: number;
  phase: number;
  radiusX: number;
  radiusY: number;
  rotSpeed: number;
  opacity: number;
  goldWeight: number;
};

const ORB_MIST_RIBBONS: readonly OrbMistRibbon[] = [
  {
    color: EMERALD_MID,
    orbitX: 0.28,
    orbitY: 0.24,
    freqX: 0.56,
    freqY: 0.44,
    phase: 0.3,
    radiusX: 0.88,
    radiusY: 0.66,
    rotSpeed: 0.28,
    opacity: 0.72,
    goldWeight: 0.0,
  },
  {
    color: JADE_BRIGHT,
    orbitX: 0.32,
    orbitY: 0.28,
    freqX: -0.5,
    freqY: 0.64,
    phase: 1.9,
    radiusX: 0.78,
    radiusY: 0.56,
    rotSpeed: -0.34,
    opacity: 0.74,
    goldWeight: 0.16,
  },
  {
    color: SUNLIT_MINT,
    orbitX: 0.3,
    orbitY: 0.32,
    freqX: 0.72,
    freqY: -0.52,
    phase: 3.4,
    radiusX: 0.68,
    radiusY: 0.46,
    rotSpeed: 0.42,
    opacity: 0.68,
    goldWeight: 0.42,
  },
  {
    color: MORNING_DEW,
    orbitX: 0.26,
    orbitY: 0.24,
    freqX: -0.66,
    freqY: -0.54,
    phase: 4.8,
    radiusX: 0.58,
    radiusY: 0.4,
    rotSpeed: -0.38,
    opacity: 0.62,
    goldWeight: 0.58,
  },
  {
    color: MIST_WHITE,
    orbitX: 0.22,
    orbitY: 0.2,
    freqX: 0.44,
    freqY: 0.72,
    phase: 1.15,
    radiusX: 0.48,
    radiusY: 0.32,
    rotSpeed: 0.3,
    opacity: 0.48,
    goldWeight: 0.32,
  },
];

type RippleSlot = {
  active: boolean;
  progress: number;
  strength: number;
};

function MitraOrbSphere({
  status,
  audioLevelsRef,
  size = "call",
  onClick,
  ariaLabel,
}: {
  status: MitraLiveStatus;
  audioLevelsRef: RefObject<MitraAudioLevels>;
  size?: "call" | "popup";
  onClick?: () => void;
  ariaLabel?: string;
}) {
  const arcGradId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const haloRef = useRef<HTMLSpanElement | null>(null);
  const orbitArcRef = useRef<SVGSVGElement | null>(null);
  const rippleRefs = useRef<Array<HTMLSpanElement | null>>([null, null, null]);
  const statusRef = useRef<MitraLiveStatus>(status);
  statusRef.current = status;

  useEffect(() => {
    const canvas = canvasRef.current;
    const button = buttonRef.current;
    if (!canvas || !button) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalSize = 140;
    canvas.width = Math.round(logicalSize * dpr);
    canvas.height = Math.round(logicalSize * dpr);

    let rafId = 0;
    let driftTime = 0;
    let orbitAngleDeg = 0;
    let orbitOpacity = 0;
    let smoothEnergy = 0;
    let smoothMic = 0;
    let smoothScale = 1;
    let smoothGold = 0;
    let smoothDesat = 0;
    let smoothLum = 1;
    let lastTs = performance.now();
    let lastRippleSpawnMs = 0;
    let nextRippleSlot = 0;

    const ripples: RippleSlot[] = [
      { active: false, progress: 0, strength: 0 },
      { active: false, progress: 0, strength: 0 },
      { active: false, progress: 0, strength: 0 },
    ];

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const curStatus = statusRef.current;
      const targets = targetsForOrb(curStatus);
      const levels = audioLevelsRef.current;

      const rawMic = curStatus === "listening" ? levels.mic : 0;
      const rawEnergy =
        curStatus === "speaking"
          ? Math.max(levels.remote, 0.2 + 0.1 * Math.sin(now * 0.0062))
          : curStatus === "listening"
            ? levels.mic
            : curStatus === "thinking"
              ? 0.28 + 0.07 * Math.sin(now * 0.0042)
              : curStatus === "connecting"
                ? 0.14 + 0.06 * Math.sin(now * 0.003)
                : 0;

      const rate = 1 - Math.exp(-8.5 * dt);
      smoothEnergy += (rawEnergy - smoothEnergy) * rate;
      smoothMic += (rawMic - smoothMic) * rate;
      smoothGold += (targets.goldSheen - smoothGold) * (1 - Math.exp(-5.0 * dt));
      smoothDesat += (targets.desaturate - smoothDesat) * (1 - Math.exp(-5.5 * dt));
      smoothLum += (targets.luminance - smoothLum) * (1 - Math.exp(-6.0 * dt));

      const targetScale = targets.scaleBase + smoothEnergy * targets.audioGain;
      smoothScale += (targetScale - smoothScale) * (1 - Math.exp(-10.5 * dt));

      const speedBoost = curStatus === "speaking" ? 1.65 : 0.78;
      const effectiveSpeed = targets.speed + smoothEnergy * speedBoost;
      driftTime += dt * (prefersReduced ? effectiveSpeed * 0.15 : effectiveSpeed);

      const bobY = prefersReduced ? 0 : Math.sin(now * 0.002) * targets.bobAmplitude;
      button.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) scale(${smoothScale.toFixed(4)})`;

      // 1. Soft breathing jade halo synced to active voice energy
      const halo = haloRef.current;
      if (halo) {
        const haloStrength =
          curStatus === "listening"
            ? Math.min(1, 0.15 + smoothMic * 1.3)
            : curStatus === "speaking"
              ? Math.min(0.95, 0.3 + smoothEnergy * 0.9)
              : curStatus === "thinking"
                ? 0.28 + 0.1 * Math.sin(now * 0.004)
                : curStatus === "connecting"
                  ? 0.16 + 0.07 * Math.sin(now * 0.003)
                  : 0;
        const haloScale = 1.05 + haloStrength * 0.22;
        const haloOpacity = prefersReduced
          ? haloStrength * 0.22
          : Math.max(0, Math.min(0.45, haloStrength * 0.38));
        halo.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) scale(${haloScale.toFixed(4)})`;
        halo.style.opacity = haloOpacity.toFixed(3);
      }

      // 2. Delicate outward listening ripples synced to mic RMS
      if (!prefersReduced) {
        const spawnCooldown = Math.max(380, 860 - smoothMic * 440);
        if (
          curStatus === "listening" &&
          smoothMic > 0.07 &&
          now - lastRippleSpawnMs > spawnCooldown
        ) {
          lastRippleSpawnMs = now;
          const slot = ripples[nextRippleSlot]!;
          slot.active = true;
          slot.progress = 0;
          slot.strength = Math.min(1, 0.38 + smoothMic * 0.9);
          nextRippleSlot = (nextRippleSlot + 1) % ripples.length;
        }

        for (let i = 0; i < ripples.length; i += 1) {
          const slot = ripples[i]!;
          const el = rippleRefs.current[i];
          if (!el) continue;
          if (!slot.active) {
            el.style.opacity = "0";
            continue;
          }
          slot.progress += dt * (0.68 + slot.strength * 0.3);
          if (slot.progress >= 1) {
            slot.active = false;
            el.style.opacity = "0";
            continue;
          }
          const eased = 1 - Math.pow(1 - slot.progress, 2.3);
          const rScale = 1.04 + eased * (0.68 + slot.strength * 0.28);
          const rOpacity = Math.sin(slot.progress * Math.PI) * (0.34 * slot.strength);
          el.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) scale(${rScale.toFixed(4)})`;
          el.style.opacity = rOpacity.toFixed(3);
        }
      }

      // 3. Sleek orbiting mint-gold arc around the orb while `thinking` (zero spinner icon)
      const orbitEl = orbitArcRef.current;
      if (orbitEl) {
        const targetOrbitOpacity = curStatus === "thinking" ? 0.92 : 0;
        orbitOpacity += (targetOrbitOpacity - orbitOpacity) * (1 - Math.exp(-7.5 * dt));
        if (orbitOpacity > 0.01) {
          orbitAngleDeg = (orbitAngleDeg + dt * (prefersReduced ? 35 : 152)) % 360;
          orbitEl.style.opacity = orbitOpacity.toFixed(3);
          orbitEl.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) scale(${(smoothScale * 1.06).toFixed(4)}) rotate(${orbitAngleDeg.toFixed(1)}deg)`;
        } else {
          orbitEl.style.opacity = "0";
        }
      }

      // 4. Luminous, silky translucent jade/emerald/mint liquid sphere on Canvas 2D
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(cx, cy) - 1.8 * dpr;

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const cCenter = desaturateRgb(
        smoothGold > 0.04 ? mixRgb(SUNLIT_MINT, MINT_GOLD_SHEEN, smoothGold * 0.26) : SUNLIT_MINT,
        smoothDesat,
      );
      const cMid = desaturateRgb(EMERALD_MID, smoothDesat);
      const cRim = desaturateRgb(EMERALD_DEEP, smoothDesat);
      const cEdge = desaturateRgb(JADE_EDGE, smoothDesat);

      const baseGrad = ctx.createRadialGradient(
        cx - r * 0.16,
        cy - r * 0.22,
        r * 0.04,
        cx + r * 0.06,
        cy + r * 0.08,
        r * 1.08,
      );
      baseGrad.addColorStop(0, rgba(cCenter, 0.96));
      baseGrad.addColorStop(0.46, rgba(cMid, 0.97));
      baseGrad.addColorStop(0.82, rgba(cRim, 0.97));
      baseGrad.addColorStop(1, rgba(cEdge, 0.95));
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      // Silky swirling internal mist ribbons
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < ORB_MIST_RIBBONS.length; i += 1) {
        const rib = ORB_MIST_RIBBONS[i]!;
        const angleX = driftTime * rib.freqX + rib.phase;
        const angleY = driftTime * rib.freqY + rib.phase * 1.25;
        const energyDrift = 1 + smoothEnergy * (curStatus === "speaking" ? 0.36 : 0.18);
        const lx = cx + Math.sin(angleX) * r * rib.orbitX * energyDrift;
        const ly = cy + Math.cos(angleY) * r * rib.orbitY * energyDrift;
        const pulse = 0.94 + smoothEnergy * 0.2 + 0.05 * Math.sin(driftTime * 0.9 + i);
        const rx = r * rib.radiusX * pulse;
        const ry = r * rib.radiusY * pulse;
        const rot = driftTime * rib.rotSpeed + rib.phase;

        let col = rib.color;
        if (smoothGold > 0.01 && rib.goldWeight > 0) {
          col = mixRgb(col, MINT_GOLD_SHEEN, smoothGold * rib.goldWeight);
        }
        col = desaturateRgb(col, smoothDesat);

        const alpha = Math.min(0.88, rib.opacity * smoothLum * (0.86 + smoothEnergy * 0.24));

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, rx * 0.04, 0, 0, rx);
        g.addColorStop(0, rgba(col, alpha));
        g.addColorStop(0.55, rgba(col, alpha * 0.36));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Luminous inner jade glow
      const coreGlowColor = desaturateRgb(
        smoothGold > 0.05 ? mixRgb(MORNING_DEW, MINT_GOLD_SHEEN, smoothGold * 0.32) : MORNING_DEW,
        smoothDesat,
      );
      const coreGlow = ctx.createRadialGradient(
        cx + Math.sin(driftTime * 0.45) * r * 0.12,
        cy + Math.cos(driftTime * 0.38) * r * 0.12,
        r * 0.02,
        cx,
        cy,
        r * 0.72,
      );
      coreGlow.addColorStop(0, rgba(MIST_WHITE, 0.34 + smoothEnergy * 0.12));
      coreGlow.addColorStop(0.48, rgba(coreGlowColor, 0.22 + smoothEnergy * 0.08));
      coreGlow.addColorStop(1, rgba(coreGlowColor, 0));
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, w, h);

      // Feathered translucent inner edge (never dark heavy black)
      ctx.globalCompositeOperation = "source-over";
      const featherGrad = ctx.createRadialGradient(cx, cy, r * 0.66, cx, cy, r);
      featherGrad.addColorStop(0, "rgba(5, 150, 105, 0)");
      featherGrad.addColorStop(0.84, rgba(desaturateRgb(EMERALD_DEEP, smoothDesat), 0.14));
      featherGrad.addColorStop(1, rgba(desaturateRgb(JADE_EDGE, smoothDesat), 0.26));
      ctx.fillStyle = featherGrad;
      ctx.fillRect(0, 0, w, h);

      // Soft curved top-left specular crescent highlight (no harsh white dot)
      const sheenColor = desaturateRgb(
        smoothGold > 0.05 ? mixRgb(MIST_WHITE, MINT_GOLD_SHEEN, smoothGold * 0.3) : MIST_WHITE,
        smoothDesat,
      );
      ctx.strokeStyle = rgba(sheenColor, 0.3 + smoothEnergy * 0.1);
      ctx.lineWidth = 2.2 * dpr;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(cx, cy, r - 4.4 * dpr, Math.PI * 1.13, Math.PI * 1.45);
      ctx.stroke();

      // Delicate morning-dew rim
      ctx.strokeStyle = rgba(desaturateRgb(MORNING_DEW, smoothDesat), 0.36 + smoothEnergy * 0.1);
      ctx.lineWidth = 1.3 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 0.8 * dpr, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [audioLevelsRef]);

  const ambientShadowClass =
    status === "speaking"
      ? "shadow-[0_18px_50px_-8px_rgba(16,185,129,0.46)] dark:shadow-[0_16px_54px_-6px_rgba(52,211,153,0.42)]"
      : status === "muted" || status === "error" || status === "limit_reached"
        ? "shadow-[0_14px_30px_-14px_rgba(5,150,105,0.22)] dark:shadow-[0_14px_32px_-12px_rgba(0,0,0,0.72)]"
        : "shadow-[0_16px_42px_-10px_rgba(16,185,129,0.36)] dark:shadow-[0_14px_44px_-10px_rgba(52,211,153,0.32)]";

  const sizeClass =
    size === "popup" ? "size-[102px] md:size-[110px]" : "size-[88px] md:size-[96px]";

  return (
    <div className={`relative grid shrink-0 place-items-center ${sizeClass}`}>
      {/* Delicate outward listening ripples (3 GPU-composited rings, zero React re-renders) */}
      {[0, 1, 2].map((idx) => (
        <span
          key={idx}
          ref={(el) => {
            rippleRefs.current[idx] = el;
          }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full border border-emerald-400/50 opacity-0 will-change-[transform,opacity] dark:border-emerald-300/40"
        />
      ))}

      {/* Soft breathing jade halo */}
      <span
        ref={haloRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-[-4px] rounded-full border border-emerald-400/35 bg-emerald-400/[0.05] opacity-0 will-change-[transform,opacity] dark:border-emerald-300/30 dark:bg-emerald-400/[0.06]"
      />

      {/* Orbiting Mint-Gold Tool-Fetch Arc (`thinking`) */}
      <svg
        ref={orbitArcRef}
        viewBox="0 0 112 112"
        aria-hidden="true"
        className="pointer-events-none absolute inset-[-6px] size-[calc(100%+12px)] opacity-0 will-change-[transform,opacity]"
      >
        <defs>
          <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0" />
            <stop offset="55%" stopColor="#A7F3D0" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#D9F99D" stopOpacity="0.96" />
          </linearGradient>
        </defs>
        <circle
          cx="56"
          cy="56"
          r="53"
          fill="none"
          stroke={`url(#${arcGradId})`}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeDasharray="96 240"
        />
      </svg>

      {/* Core Canvas 2D Luminous Translucent Botanical Emerald Orb */}
      <button
        ref={buttonRef}
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? "Mitra voice"}
        className={`relative grid size-full cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 outline-none will-change-transform active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${ambientShadowClass}`}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none block size-full rounded-full"
        />
      </button>
    </div>
  );
}

type SilkRibbonSpec = {
  side: "user" | "mitra" | "braid";
  freq1: number;
  freq2: number;
  speed1: number;
  speed2: number;
  phase: number;
  ampScale: number;
  thickness: number;
  fillHeight: number;
  colorDark: Rgb;
  colorLight: Rgb;
  alphaDark: number;
  alphaLight: number;
};

const SILK_RIBBONS: readonly SilkRibbonSpec[] = [
  {
    side: "user",
    freq1: 2.0,
    freq2: 3.6,
    speed1: 1.5,
    speed2: -2.0,
    phase: 0.2,
    ampScale: 1.0,
    thickness: 2.0,
    fillHeight: 0.9,
    colorDark: JADE_BRIGHT,
    colorLight: EMERALD_DEEP,
    alphaDark: 0.68,
    alphaLight: 0.56,
  },
  {
    side: "user",
    freq1: 2.75,
    freq2: 4.4,
    speed1: 1.85,
    speed2: 1.35,
    phase: 1.5,
    ampScale: 0.72,
    thickness: 1.4,
    fillHeight: 0.64,
    colorDark: EMERALD_MID,
    colorLight: EMERALD_MID,
    alphaDark: 0.52,
    alphaLight: 0.4,
  },
  {
    side: "mitra",
    freq1: 2.15,
    freq2: 3.85,
    speed1: -1.65,
    speed2: 2.15,
    phase: 0.85,
    ampScale: 1.0,
    thickness: 2.0,
    fillHeight: 0.9,
    colorDark: GOLD_LIGHT,
    colorLight: GOLD_DEEP,
    alphaDark: 0.7,
    alphaLight: 0.55,
  },
  {
    side: "mitra",
    freq1: 2.95,
    freq2: 4.7,
    speed1: -2.05,
    speed2: -1.4,
    phase: 2.2,
    ampScale: 0.7,
    thickness: 1.4,
    fillHeight: 0.62,
    colorDark: GOLD_MID,
    colorLight: GOLD_MID,
    alphaDark: 0.52,
    alphaLight: 0.38,
  },
  {
    side: "braid",
    freq1: 2.4,
    freq2: 4.1,
    speed1: 1.75,
    speed2: -1.85,
    phase: 4.1,
    ampScale: 0.62,
    thickness: 1.45,
    fillHeight: 0.5,
    colorDark: JADE_BRIGHT,
    colorLight: EMERALD_MID,
    alphaDark: 0.56,
    alphaLight: 0.42,
  },
];

function MitraSilkRibbons({
  status,
  audioLevelsRef,
  className = "",
}: {
  status: MitraLiveStatus;
  audioLevelsRef: RefObject<MitraAudioLevels>;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<MitraLiveStatus>(status);
  statusRef.current = status;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let phaseTime = 0;
    let smoothMic = 0;
    let smoothRemote = 0;
    let smoothBraid = 0;
    let smoothMuted = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const curStatus = statusRef.current;
      const levels = audioLevelsRef.current;
      const isDark =
        typeof document !== "undefined" && document.documentElement.classList.contains("dark");

      const isFlat =
        curStatus === "muted" || curStatus === "error" || curStatus === "limit_reached";
      const isThinking = curStatus === "thinking";
      const isSpeaking = curStatus === "speaking";
      const isListening = curStatus === "listening";
      const isConnecting = curStatus === "connecting";

      const rawMic = isListening
        ? Math.max(levels.mic, 0.12 + 0.04 * Math.sin(now * 0.0032))
        : isConnecting
          ? 0.09 + 0.03 * Math.sin(now * 0.0028)
          : isThinking
            ? 0.18
            : curStatus === "idle"
              ? 0.08
              : 0.04;

      const rawRemote = isSpeaking
        ? Math.max(levels.remote, 0.24 + 0.11 * Math.sin(now * 0.0058))
        : isThinking
          ? 0.22 + 0.06 * Math.sin(now * 0.0044)
          : isConnecting
            ? 0.07 + 0.03 * Math.cos(now * 0.0026)
            : 0.03;

      const rate = 1 - Math.exp(-9.0 * dt);
      smoothMic += ((isFlat ? 0 : rawMic) - smoothMic) * rate;
      smoothRemote += ((isFlat ? 0 : rawRemote) - smoothRemote) * rate;
      smoothBraid += ((isThinking ? 1 : 0) - smoothBraid) * (1 - Math.exp(-5.0 * dt));
      smoothMuted += ((isFlat ? 1 : 0) - smoothMuted) * (1 - Math.exp(-6.5 * dt));

      const speedMult = isFlat
        ? 0.15
        : isSpeaking
          ? 1.25 + smoothRemote * 1.05
          : isThinking
            ? 1.38
            : isListening
              ? 0.85 + smoothMic * 0.85
              : 0.55;

      phaseTime += dt * (prefersReduced ? 0.12 : speedMult);

      ctx.clearRect(0, 0, width, height);

      const cy = height * 0.5;
      const maxAmp = height * 0.34;
      const steps = Math.max(68, Math.min(130, Math.round(width / 6)));

      // Calm flat horizontal slate hairline when Muted / Error / Limit reached
      if (smoothMuted > 0.02) {
        const slateCol = isDark ? SLATE_DARK : SLATE_LIGHT;
        const hairlineGrad = ctx.createLinearGradient(0, cy, width, cy);
        hairlineGrad.addColorStop(0, rgba(slateCol, 0));
        hairlineGrad.addColorStop(0.18, rgba(slateCol, 0.32 * smoothMuted));
        hairlineGrad.addColorStop(0.5, rgba(slateCol, 0.52 * smoothMuted));
        hairlineGrad.addColorStop(0.82, rgba(slateCol, 0.32 * smoothMuted));
        hairlineGrad.addColorStop(1, rgba(slateCol, 0));

        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = hairlineGrad;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(width, cy);
        ctx.stroke();
        ctx.restore();
      }

      // Multi-layered Glowing Silk-Ribbon Harmonics flanking & behind the orb stage
      const liveVisibility = 1 - smoothMuted * 0.94;
      if (liveVisibility > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        for (let rIdx = 0; rIdx < SILK_RIBBONS.length; rIdx += 1) {
          const spec = SILK_RIBBONS[rIdx]!;

          let energy = 0;
          if (spec.side === "user") {
            energy = smoothMic * 0.95 + smoothRemote * 0.2 + smoothBraid * 0.34;
          } else if (spec.side === "mitra") {
            energy = smoothRemote * 1.05 + smoothMic * 0.16 + smoothBraid * 0.36;
          } else {
            energy = Math.max(smoothMic, smoothRemote) * 0.85 + smoothBraid * 0.42;
          }

          const amp = maxAmp * spec.ampScale * Math.min(1.05, 0.1 + energy * 0.9) * liveVisibility;
          const strokeGrad = ctx.createLinearGradient(0, cy, width, cy);
          const baseAlpha =
            (isDark ? spec.alphaDark : spec.alphaLight) *
            liveVisibility *
            (0.68 + Math.min(0.4, energy * 0.42));

          if (spec.side === "user") {
            const col = isDark ? spec.colorDark : spec.colorLight;
            const blendMid = mixRgb(col, isDark ? GOLD_LIGHT : GOLD_MID, smoothBraid * 0.35);
            strokeGrad.addColorStop(0, rgba(col, 0));
            strokeGrad.addColorStop(0.14, rgba(col, baseAlpha * 0.85));
            strokeGrad.addColorStop(0.48, rgba(col, baseAlpha));
            strokeGrad.addColorStop(0.76, rgba(blendMid, baseAlpha * 0.38));
            strokeGrad.addColorStop(1, rgba(blendMid, 0));
          } else if (spec.side === "mitra") {
            const col = isDark ? spec.colorDark : spec.colorLight;
            const blendMid = mixRgb(col, isDark ? JADE_BRIGHT : EMERALD_MID, smoothBraid * 0.35);
            strokeGrad.addColorStop(0, rgba(blendMid, 0));
            strokeGrad.addColorStop(0.24, rgba(blendMid, baseAlpha * 0.38));
            strokeGrad.addColorStop(0.54, rgba(col, baseAlpha));
            strokeGrad.addColorStop(0.86, rgba(col, baseAlpha * 0.85));
            strokeGrad.addColorStop(1, rgba(col, 0));
          } else {
            const leftCol = isDark ? JADE_BRIGHT : EMERALD_MID;
            const rightCol = isDark ? GOLD_LIGHT : GOLD_MID;
            strokeGrad.addColorStop(0, rgba(leftCol, 0));
            strokeGrad.addColorStop(0.22, rgba(leftCol, baseAlpha * 0.8));
            strokeGrad.addColorStop(0.5, rgba(mixRgb(leftCol, rightCol, 0.5), baseAlpha));
            strokeGrad.addColorStop(0.78, rgba(rightCol, baseAlpha * 0.8));
            strokeGrad.addColorStop(1, rgba(rightCol, 0));
          }

          const xs: number[] = new Array(steps + 1);
          const ys: number[] = new Array(steps + 1);
          for (let i = 0; i <= steps; i += 1) {
            const t = i / steps;
            const x = t * width;
            const edgeEnv = Math.pow(Math.sin(Math.PI * t), 1.55);
            const sideBias =
              spec.side === "user"
                ? 0.55 + 0.55 * Math.pow(1 - t * 0.72, 1.2)
                : spec.side === "mitra"
                  ? 0.55 + 0.55 * Math.pow(0.28 + t * 0.72, 1.2)
                  : 1.0;

            const w1 = Math.sin(
              t * Math.PI * 2 * spec.freq1 + phaseTime * spec.speed1 + spec.phase,
            );
            const w2 =
              Math.sin(t * Math.PI * 2 * spec.freq2 + phaseTime * spec.speed2 + spec.phase * 1.4) *
              0.4;
            const w3 =
              Math.cos(t * Math.PI * 2 * (spec.freq1 * 0.65) - phaseTime * 0.9 + rIdx) * 0.16;

            xs[i] = x;
            ys[i] = cy + (w1 + w2 + w3) * amp * edgeEnv * sideBias;
          }

          const trailCol =
            spec.side === "mitra"
              ? isDark
                ? GOLD_MID
                : GOLD_DEEP
              : isDark
                ? EMERALD_MID
                : EMERALD_DEEP;
          const trailAlpha =
            (isDark ? 0.11 : 0.075) * spec.fillHeight * liveVisibility * (0.5 + energy * 0.65);
          const fillGrad = ctx.createLinearGradient(0, cy - maxAmp, 0, cy + maxAmp);
          fillGrad.addColorStop(0, rgba(trailCol, 0));
          fillGrad.addColorStop(0.5, rgba(trailCol, trailAlpha));
          fillGrad.addColorStop(1, rgba(trailCol, 0));

          ctx.beginPath();
          ctx.moveTo(xs[0]!, cy);
          for (let i = 0; i <= steps; i += 1) {
            ctx.lineTo(xs[i]!, ys[i]!);
          }
          ctx.lineTo(xs[steps]!, cy);
          ctx.closePath();
          ctx.fillStyle = fillGrad;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(xs[0]!, ys[0]!);
          for (let i = 1; i <= steps; i += 1) {
            ctx.lineTo(xs[i]!, ys[i]!);
          }
          ctx.strokeStyle = strokeGrad;
          ctx.lineWidth = spec.thickness * 2.5;
          ctx.globalAlpha = isDark ? 0.22 : 0.15;
          ctx.stroke();

          ctx.lineWidth = spec.thickness;
          ctx.globalAlpha = 1;
          ctx.stroke();
        }

        ctx.restore();
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    if (!prefersReduced) {
      rafId = window.requestAnimationFrame(drawFrame);
    }

    return () => {
      ro.disconnect();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      ctx.clearRect(0, 0, width, height);
    };
  }, [audioLevelsRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-[126px] w-full md:h-[144px] ${className}`}
    />
  );
}

/**
 * Pure Canvas 2D visualizers for Mitra Live Voice (zero WebGL, zero per-frame React state).
 * - `mode="orb"`: Luminous silky translucent botanical jade/emerald orb (`size="call"` or `size="popup"`).
 * - `mode="ribbons"`: Main Call horizontal dual-tone silk-ribbon waveform (Emerald left / Sunlit Gold right).
 */
export function MitraLiveOrb({
  mode = "orb",
  status,
  audioLevelsRef,
  size = "call",
  className,
  onClick,
  ariaLabel,
}: {
  mode?: "orb" | "ribbons";
  status: MitraLiveStatus;
  audioLevelsRef: RefObject<MitraAudioLevels>;
  size?: "call" | "popup";
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  if (mode === "ribbons") {
    return (
      <MitraSilkRibbons
        status={status}
        audioLevelsRef={audioLevelsRef}
        {...(className !== undefined ? { className } : {})}
      />
    );
  }
  return (
    <MitraOrbSphere
      status={status}
      audioLevelsRef={audioLevelsRef}
      size={size}
      {...(onClick !== undefined ? { onClick } : {})}
      {...(ariaLabel !== undefined ? { ariaLabel } : {})}
    />
  );
}
