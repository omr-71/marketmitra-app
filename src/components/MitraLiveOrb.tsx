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

// Volumetric Botanical Jade / Emerald / Mint sky-cloud palette (no dark rubber rim, no blue)
const JADE_DEPTH: Rgb = [4, 120, 87]; // #047857
const EMERALD_DEEP: Rgb = [5, 150, 105]; // #059669
const EMERALD_MID: Rgb = [16, 185, 129]; // #10B981
const JADE_BRIGHT: Rgb = [52, 211, 153]; // #34D399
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
  speckAlpha: number;
  waveDistortion: number;
};

function targetsForOrb(status: MitraLiveStatus): OrbTargets {
  switch (status) {
    case "connecting":
      return {
        speed: 0.62,
        scaleBase: 0.96,
        audioGain: 0.03,
        bobAmplitude: 3.4,
        goldSheen: 0.05,
        desaturate: 0.05,
        luminance: 0.96,
        speckAlpha: 0.35,
        waveDistortion: 0.14,
      };
    case "listening":
      return {
        speed: 0.72,
        scaleBase: 1.0,
        audioGain: 0.1,
        bobAmplitude: 4.2,
        goldSheen: 0.0,
        desaturate: 0.0,
        luminance: 1.02,
        speckAlpha: 0.55,
        waveDistortion: 0.2,
      };
    case "thinking":
      return {
        speed: 1.15,
        scaleBase: 1.01,
        audioGain: 0.06,
        bobAmplitude: 4.4,
        goldSheen: 0.68,
        desaturate: 0.0,
        luminance: 1.08,
        speckAlpha: 0.72,
        waveDistortion: 0.32,
      };
    case "speaking":
      return {
        speed: 1.48,
        scaleBase: 1.03,
        audioGain: 0.15,
        bobAmplitude: 5.0,
        goldSheen: 0.16,
        desaturate: 0.0,
        luminance: 1.16,
        speckAlpha: 0.92,
        waveDistortion: 0.92,
      };
    case "muted":
      return {
        speed: 0.18,
        scaleBase: 0.95,
        audioGain: 0,
        bobAmplitude: 1.4,
        goldSheen: 0,
        desaturate: 0.76,
        luminance: 0.84,
        speckAlpha: 0.0,
        waveDistortion: 0.0,
      };
    case "error":
    case "limit_reached":
      return {
        speed: 0.05,
        scaleBase: 0.95,
        audioGain: 0,
        bobAmplitude: 0,
        goldSheen: 0,
        desaturate: 0.85,
        luminance: 0.82,
        speckAlpha: 0.0,
        waveDistortion: 0.0,
      };
    default:
      return {
        speed: 0.48,
        scaleBase: 0.99,
        audioGain: 0,
        bobAmplitude: 3.2,
        goldSheen: 0,
        desaturate: 0.04,
        luminance: 0.98,
        speckAlpha: 0.25,
        waveDistortion: 0.08,
      };
  }
}

type MistCloudLayer = {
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

const MIST_CLOUD_LAYERS: readonly MistCloudLayer[] = [
  {
    color: JADE_DEPTH,
    orbitX: 0.22,
    orbitY: 0.2,
    freqX: 0.42,
    freqY: 0.36,
    phase: 0.2,
    radiusX: 0.96,
    radiusY: 0.78,
    rotSpeed: 0.2,
    opacity: 0.62,
    goldWeight: 0.0,
  },
  {
    color: EMERALD_MID,
    orbitX: 0.32,
    orbitY: 0.26,
    freqX: 0.58,
    freqY: -0.46,
    phase: 1.35,
    radiusX: 0.86,
    radiusY: 0.62,
    rotSpeed: -0.28,
    opacity: 0.76,
    goldWeight: 0.08,
  },
  {
    color: JADE_BRIGHT,
    orbitX: 0.34,
    orbitY: 0.3,
    freqX: -0.54,
    freqY: 0.66,
    phase: 2.6,
    radiusX: 0.78,
    radiusY: 0.52,
    rotSpeed: 0.36,
    opacity: 0.78,
    goldWeight: 0.24,
  },
  {
    color: MORNING_DEW,
    orbitX: 0.3,
    orbitY: 0.32,
    freqX: 0.7,
    freqY: 0.52,
    phase: 4.1,
    radiusX: 0.66,
    radiusY: 0.44,
    rotSpeed: -0.4,
    opacity: 0.68,
    goldWeight: 0.55,
  },
  {
    color: MIST_WHITE,
    orbitX: 0.26,
    orbitY: 0.24,
    freqX: -0.62,
    freqY: -0.58,
    phase: 5.3,
    radiusX: 0.54,
    radiusY: 0.34,
    rotSpeed: 0.32,
    opacity: 0.54,
    goldWeight: 0.42,
  },
  {
    color: MIST_WHITE,
    orbitX: 0.18,
    orbitY: 0.22,
    freqX: 0.48,
    freqY: 0.74,
    phase: 0.85,
    radiusX: 0.42,
    radiusY: 0.28,
    rotSpeed: -0.26,
    opacity: 0.44,
    goldWeight: 0.28,
  },
];

type InnerMistSpeck = {
  baseAngle: number;
  baseRadius: number;
  driftSpeed: number;
  radialSpeed: number;
  phase: number;
  size: number;
  twinkleSpeed: number;
};

// Tiny delicate shimmering micro-mist specks kept strictly INSIDE the clipped circle
const INNER_MIST_SPECKS: readonly InnerMistSpeck[] = [
  {
    baseAngle: 0.3,
    baseRadius: 0.36,
    driftSpeed: 0.42,
    radialSpeed: 0.6,
    phase: 0.1,
    size: 1.45,
    twinkleSpeed: 2.3,
  },
  {
    baseAngle: 1.05,
    baseRadius: 0.58,
    driftSpeed: -0.34,
    radialSpeed: 0.52,
    phase: 1.2,
    size: 1.15,
    twinkleSpeed: 2.8,
  },
  {
    baseAngle: 1.85,
    baseRadius: 0.44,
    driftSpeed: 0.38,
    radialSpeed: 0.7,
    phase: 2.4,
    size: 1.65,
    twinkleSpeed: 1.9,
  },
  {
    baseAngle: 2.55,
    baseRadius: 0.66,
    driftSpeed: -0.45,
    radialSpeed: 0.48,
    phase: 3.1,
    size: 1.05,
    twinkleSpeed: 3.1,
  },
  {
    baseAngle: 3.3,
    baseRadius: 0.32,
    driftSpeed: 0.5,
    radialSpeed: 0.64,
    phase: 4.0,
    size: 1.35,
    twinkleSpeed: 2.5,
  },
  {
    baseAngle: 4.1,
    baseRadius: 0.62,
    driftSpeed: -0.36,
    radialSpeed: 0.56,
    phase: 4.9,
    size: 1.2,
    twinkleSpeed: 2.2,
  },
  {
    baseAngle: 4.85,
    baseRadius: 0.48,
    driftSpeed: 0.44,
    radialSpeed: 0.74,
    phase: 5.5,
    size: 1.5,
    twinkleSpeed: 2.7,
  },
  {
    baseAngle: 5.55,
    baseRadius: 0.7,
    driftSpeed: -0.3,
    radialSpeed: 0.44,
    phase: 0.8,
    size: 0.95,
    twinkleSpeed: 3.4,
  },
  {
    baseAngle: 0.7,
    baseRadius: 0.24,
    driftSpeed: -0.48,
    radialSpeed: 0.82,
    phase: 1.9,
    size: 1.3,
    twinkleSpeed: 2.6,
  },
  {
    baseAngle: 2.2,
    baseRadius: 0.54,
    driftSpeed: 0.33,
    radialSpeed: 0.58,
    phase: 3.7,
    size: 1.1,
    twinkleSpeed: 2.1,
  },
  {
    baseAngle: 3.8,
    baseRadius: 0.4,
    driftSpeed: -0.4,
    radialSpeed: 0.66,
    phase: 5.1,
    size: 1.4,
    twinkleSpeed: 2.9,
  },
  {
    baseAngle: 5.2,
    baseRadius: 0.28,
    driftSpeed: 0.46,
    radialSpeed: 0.76,
    phase: 2.8,
    size: 1.0,
    twinkleSpeed: 3.0,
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
    const logicalSize = 148;
    canvas.width = Math.round(logicalSize * dpr);
    canvas.height = Math.round(logicalSize * dpr);

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let driftTime = 0;
    let orbitAngleDeg = 0;
    let orbitOpacity = 0;
    let smoothEnergy = 0;
    let smoothMic = 0;
    let smoothRemote = 0;
    let smoothScale = prefersReduced ? 1 : 0.34;
    let smoothGold = 0;
    let smoothDesat = 0;
    let smoothLum = 1;
    let smoothSpeck = 0;
    let smoothWave = 0;
    const mountTs = performance.now();
    let lastTs = mountTs;
    let lastRippleSpawnMs = 0;
    let nextRippleSlot = 0;

    const ripples: RippleSlot[] = [
      { active: false, progress: 0, strength: 0 },
      { active: false, progress: 0, strength: 0 },
      { active: false, progress: 0, strength: 0 },
    ];

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const curStatus = statusRef.current;
      const targets = targetsForOrb(curStatus);
      const levels = audioLevelsRef.current;

      // Smooth seed-to-sphere morph on mount from frame 1 (zero dead silent freeze)
      const morphT = prefersReduced ? 1 : Math.min(1, (now - mountTs) / 360);
      const morphEase = 1 - Math.pow(1 - morphT, 3);

      const rawMic = curStatus === "listening" ? levels.mic : 0;
      const rawRemote =
        curStatus === "speaking" ? Math.max(levels.remote, 0.22 + 0.1 * Math.sin(now * 0.0064)) : 0;
      const rawEnergy =
        curStatus === "speaking"
          ? rawRemote
          : curStatus === "listening"
            ? levels.mic
            : curStatus === "thinking"
              ? 0.3 + 0.08 * Math.sin(now * 0.0044)
              : curStatus === "connecting"
                ? 0.2 + 0.09 * Math.sin(now * 0.0048)
                : 0;

      const rate = 1 - Math.exp(-8.5 * dt);
      smoothEnergy += (rawEnergy - smoothEnergy) * rate;
      smoothMic += (rawMic - smoothMic) * rate;
      smoothRemote += (rawRemote - smoothRemote) * rate;
      smoothGold += (targets.goldSheen - smoothGold) * (1 - Math.exp(-5.0 * dt));
      smoothDesat += (targets.desaturate - smoothDesat) * (1 - Math.exp(-5.5 * dt));
      smoothLum += (targets.luminance - smoothLum) * (1 - Math.exp(-6.0 * dt));
      smoothSpeck += (targets.speckAlpha - smoothSpeck) * (1 - Math.exp(-4.5 * dt));
      smoothWave += (targets.waveDistortion - smoothWave) * (1 - Math.exp(-6.0 * dt));

      const breathPulse =
        prefersReduced || curStatus === "error" || curStatus === "limit_reached"
          ? 0
          : Math.sin(now * (curStatus === "connecting" ? 0.0042 : 0.0024)) *
            (curStatus === "connecting" ? 0.032 : 0.016);
      const targetScale =
        (targets.scaleBase + breathPulse + smoothEnergy * targets.audioGain) *
        (0.28 + 0.72 * morphEase);
      smoothScale += (targetScale - smoothScale) * (1 - Math.exp(-11.0 * dt));

      const speedBoost = curStatus === "speaking" ? 1.85 : 0.85;
      const effectiveSpeed = targets.speed + smoothEnergy * speedBoost;
      driftTime += dt * (prefersReduced ? effectiveSpeed * 0.15 : effectiveSpeed);

      const bobY = prefersReduced ? 0 : Math.sin(now * 0.002) * targets.bobAmplitude * morphEase;
      button.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) scale(${smoothScale.toFixed(4)})`;

      // 1. Soft breathing jade halo synced to active voice energy
      const halo = haloRef.current;
      if (halo) {
        const haloStrength =
          curStatus === "listening"
            ? Math.min(1, 0.16 + smoothMic * 1.25)
            : curStatus === "speaking"
              ? Math.min(0.95, 0.3 + smoothRemote * 0.9)
              : curStatus === "thinking"
                ? 0.3 + 0.1 * Math.sin(now * 0.004)
                : curStatus === "connecting"
                  ? 0.22 + 0.1 * Math.sin(now * 0.0046)
                  : 0;
        const haloScale = (1.06 + haloStrength * 0.22) * (0.4 + 0.6 * morphEase);
        const haloOpacity = prefersReduced
          ? haloStrength * 0.2
          : Math.max(0, Math.min(0.42, haloStrength * 0.36 * morphEase));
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
          const rOpacity = Math.sin(slot.progress * Math.PI) * (0.3 * slot.strength);
          el.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) scale(${rScale.toFixed(4)})`;
          el.style.opacity = rOpacity.toFixed(3);
        }
      }

      // 3. Sleek orbiting mint-gold arc around the orb while `thinking` (zero spinner icon)
      const orbitEl = orbitArcRef.current;
      if (orbitEl) {
        const targetOrbitOpacity = curStatus === "thinking" ? 0.9 : 0;
        orbitOpacity += (targetOrbitOpacity - orbitOpacity) * (1 - Math.exp(-7.5 * dt));
        if (orbitOpacity > 0.01) {
          orbitAngleDeg = (orbitAngleDeg + dt * (prefersReduced ? 35 : 148)) % 360;
          orbitEl.style.opacity = orbitOpacity.toFixed(3);
          orbitEl.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) scale(${(smoothScale * 1.06).toFixed(4)}) rotate(${orbitAngleDeg.toFixed(1)}deg)`;
        } else {
          orbitEl.style.opacity = "0";
        }
      }

      // 4. Volumetric Shifting Botanical-Emerald Mist Sphere on Canvas 2D
      //    (zero harsh white dot, zero heavy dark rubber rim — soft atmospheric clouds inside glass)
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(cx, cy) - 2.5 * dpr;

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      // Atmospheric emerald-jade gradient backdrop (no dark outer shell)
      const cCenter = desaturateRgb(
        smoothGold > 0.04 ? mixRgb(MORNING_DEW, MINT_GOLD_SHEEN, smoothGold * 0.34) : MORNING_DEW,
        smoothDesat,
      );
      const cMid = desaturateRgb(JADE_BRIGHT, smoothDesat);
      const cOuter = desaturateRgb(EMERALD_MID, smoothDesat);
      const cDeep = desaturateRgb(EMERALD_DEEP, smoothDesat);

      const driftOriginX = cx + Math.sin(driftTime * 0.52) * r * 0.16;
      const driftOriginY = cy + Math.cos(driftTime * 0.44) * r * 0.16;
      const baseGrad = ctx.createRadialGradient(
        driftOriginX,
        driftOriginY,
        r * 0.05,
        cx,
        cy,
        r * 1.06,
      );
      baseGrad.addColorStop(0, rgba(cCenter, 0.94));
      baseGrad.addColorStop(0.42, rgba(cMid, 0.94));
      baseGrad.addColorStop(0.78, rgba(cOuter, 0.92));
      baseGrad.addColorStop(1, rgba(cDeep, 0.86));
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      // Silky volumetric drifting emerald sky-cloud layers
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < MIST_CLOUD_LAYERS.length; i += 1) {
        const layer = MIST_CLOUD_LAYERS[i]!;
        const angleX = driftTime * layer.freqX + layer.phase;
        const angleY = driftTime * layer.freqY + layer.phase * 1.2;
        const energySpread = 1 + smoothEnergy * (curStatus === "speaking" ? 0.4 : 0.2);
        const lx = cx + Math.sin(angleX) * r * layer.orbitX * energySpread;
        const ly = cy + Math.cos(angleY) * r * layer.orbitY * energySpread;
        const pulse =
          0.92 +
          smoothEnergy * 0.22 +
          0.07 * Math.sin(driftTime * 1.05 + i * 1.1) +
          smoothWave * 0.08 * Math.cos(driftTime * 2.2 + i);
        const rx = r * layer.radiusX * pulse;
        const ry = r * layer.radiusY * pulse;
        const rot = driftTime * layer.rotSpeed + layer.phase;

        let col = layer.color;
        if (smoothGold > 0.01 && layer.goldWeight > 0) {
          col = mixRgb(col, MINT_GOLD_SHEEN, smoothGold * layer.goldWeight);
        }
        col = desaturateRgb(col, smoothDesat);

        const alpha = Math.min(0.84, layer.opacity * smoothLum * (0.82 + smoothEnergy * 0.26));

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
        g.addColorStop(0, rgba(col, alpha));
        g.addColorStop(0.52, rgba(col, alpha * 0.4));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Lively internal rippling wave-distortion mist ribbons synced tightly to remote WebRTC voice
      if (smoothWave > 0.02) {
        const waveEnergy = Math.max(smoothRemote, smoothEnergy * 0.7);
        const bandCount = 3;
        for (let b = 0; b < bandCount; b += 1) {
          const yBase = cy + (b - 1) * r * 0.34;
          const waveAmp = r * (0.08 + waveEnergy * 0.22) * smoothWave;
          const bandCol = desaturateRgb(
            b === 1
              ? mixRgb(MIST_WHITE, MINT_GOLD_SHEEN, smoothGold * 0.45)
              : mixRgb(MORNING_DEW, MINT_GOLD_SHEEN, smoothGold * 0.3),
            smoothDesat,
          );
          const bandAlpha = Math.min(0.46, (0.14 + waveEnergy * 0.32) * smoothWave);

          ctx.save();
          ctx.beginPath();
          const segs = 28;
          for (let s = 0; s <= segs; s += 1) {
            const t = s / segs;
            const px = cx - r * 1.15 + t * r * 2.3;
            const env = Math.sin(t * Math.PI);
            const ripple =
              Math.sin(t * Math.PI * (2.4 + b * 0.6) + driftTime * (2.6 + b * 0.5) + b * 1.7) +
              0.42 * Math.cos(t * Math.PI * 4.2 - driftTime * 3.1 + b);
            const py = yBase + ripple * waveAmp * env;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = rgba(bandCol, bandAlpha);
          ctx.lineWidth = (5.5 + waveEnergy * 5.0) * dpr;
          ctx.lineCap = "round";
          ctx.stroke();

          ctx.strokeStyle = rgba(MIST_WHITE, bandAlpha * 0.62);
          ctx.lineWidth = (1.6 + waveEnergy * 1.4) * dpr;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Soft diffused internal light core (fluid, organic — no harsh glossy dot)
      const diffusionColor = desaturateRgb(
        smoothGold > 0.05 ? mixRgb(MORNING_DEW, MINT_GOLD_SHEEN, smoothGold * 0.42) : MORNING_DEW,
        smoothDesat,
      );
      const diffGlow = ctx.createRadialGradient(
        cx - Math.cos(driftTime * 0.42) * r * 0.14,
        cy - Math.sin(driftTime * 0.38) * r * 0.14,
        r * 0.02,
        cx,
        cy,
        r * 0.8,
      );
      diffGlow.addColorStop(0, rgba(MIST_WHITE, 0.36 + smoothEnergy * 0.14));
      diffGlow.addColorStop(0.5, rgba(diffusionColor, 0.2 + smoothEnergy * 0.08));
      diffGlow.addColorStop(1, rgba(diffusionColor, 0));
      ctx.fillStyle = diffGlow;
      ctx.fillRect(0, 0, w, h);

      // Tiny delicate shimmering micro-mist specks drifting strictly INSIDE the circle
      if (smoothSpeck > 0.02 && !prefersReduced) {
        const speckBoost = 0.72 + smoothEnergy * 0.65;
        for (let i = 0; i < INNER_MIST_SPECKS.length; i += 1) {
          const sp = INNER_MIST_SPECKS[i]!;
          const ang = sp.baseAngle + driftTime * sp.driftSpeed;
          const radFrac = sp.baseRadius + Math.sin(driftTime * sp.radialSpeed + sp.phase) * 0.12;
          const sx = cx + Math.cos(ang) * r * Math.min(0.82, radFrac);
          const sy = cy + Math.sin(ang) * r * Math.min(0.82, radFrac);
          const twinkle =
            0.35 + 0.65 * (0.5 + 0.5 * Math.sin(driftTime * sp.twinkleSpeed + sp.phase));
          const alpha = Math.min(0.75, smoothSpeck * twinkle * speckBoost * 0.55);
          const speckCol = desaturateRgb(
            smoothGold > 0.15 ? mixRgb(MIST_WHITE, MINT_GOLD_SHEEN, smoothGold * 0.4) : MIST_WHITE,
            smoothDesat,
          );
          const sr = sp.size * dpr * (0.85 + smoothEnergy * 0.3);

          const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.1);
          sg.addColorStop(0, rgba(speckCol, alpha));
          sg.addColorStop(0.5, rgba(speckCol, alpha * 0.32));
          sg.addColorStop(1, rgba(speckCol, 0));
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sx, sy, sr * 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Soft feathered edge mask so the sphere dissolves atmospherically into its glow (no plastic outline)
      ctx.globalCompositeOperation = "destination-in";
      const softEdge = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r);
      softEdge.addColorStop(0, "rgba(0,0,0,1)");
      softEdge.addColorStop(0.82, "rgba(0,0,0,0.96)");
      softEdge.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = softEdge;
      ctx.fillRect(0, 0, w, h);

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
      ? "shadow-[0_14px_46px_-6px_rgba(16,185,129,0.44)] dark:shadow-[0_14px_52px_-6px_rgba(52,211,153,0.38)]"
      : status === "muted" || status === "error" || status === "limit_reached"
        ? "shadow-[0_12px_28px_-14px_rgba(5,150,105,0.2)] dark:shadow-[0_12px_30px_-12px_rgba(0,0,0,0.65)]"
        : "shadow-[0_14px_38px_-10px_rgba(16,185,129,0.34)] dark:shadow-[0_14px_42px_-10px_rgba(52,211,153,0.28)]";

  const sizeClass =
    size === "popup" ? "size-[104px] md:size-[112px]" : "size-[90px] md:size-[98px]";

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
          className="pointer-events-none absolute inset-0 rounded-full border border-emerald-400/45 opacity-0 will-change-[transform,opacity] dark:border-emerald-300/35"
        />
      ))}

      {/* Soft breathing jade halo */}
      <span
        ref={haloRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-[-5px] rounded-full bg-emerald-400/[0.08] opacity-0 blur-[6px] will-change-[transform,opacity] dark:bg-emerald-400/[0.1]"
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
          strokeWidth="2.0"
          strokeLinecap="round"
          strokeDasharray="92 244"
        />
      </svg>

      {/* Core Canvas 2D Volumetric Shifting Botanical-Emerald Mist Sphere */}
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

// Softer, subtler, wider-feathered silk ribbons that frame the orb rather than sticking out like stiff wires
const SILK_RIBBONS: readonly SilkRibbonSpec[] = [
  {
    side: "user",
    freq1: 1.7,
    freq2: 3.1,
    speed1: 1.25,
    speed2: -1.6,
    phase: 0.25,
    ampScale: 0.92,
    thickness: 1.35,
    fillHeight: 1.05,
    colorDark: JADE_BRIGHT,
    colorLight: EMERALD_MID,
    alphaDark: 0.42,
    alphaLight: 0.34,
  },
  {
    side: "user",
    freq1: 2.35,
    freq2: 3.8,
    speed1: 1.55,
    speed2: 1.15,
    phase: 1.65,
    ampScale: 0.64,
    thickness: 0.95,
    fillHeight: 0.78,
    colorDark: EMERALD_MID,
    colorLight: EMERALD_DEEP,
    alphaDark: 0.3,
    alphaLight: 0.24,
  },
  {
    side: "mitra",
    freq1: 1.85,
    freq2: 3.3,
    speed1: -1.35,
    speed2: 1.75,
    phase: 0.95,
    ampScale: 0.92,
    thickness: 1.35,
    fillHeight: 1.05,
    colorDark: GOLD_LIGHT,
    colorLight: GOLD_MID,
    alphaDark: 0.44,
    alphaLight: 0.32,
  },
  {
    side: "mitra",
    freq1: 2.5,
    freq2: 4.05,
    speed1: -1.7,
    speed2: -1.2,
    phase: 2.35,
    ampScale: 0.62,
    thickness: 0.95,
    fillHeight: 0.75,
    colorDark: GOLD_MID,
    colorLight: GOLD_DEEP,
    alphaDark: 0.3,
    alphaLight: 0.22,
  },
  {
    side: "braid",
    freq1: 2.05,
    freq2: 3.55,
    speed1: 1.45,
    speed2: -1.5,
    phase: 4.1,
    ampScale: 0.56,
    thickness: 1.0,
    fillHeight: 0.65,
    colorDark: MORNING_DEW,
    colorLight: EMERALD_MID,
    alphaDark: 0.34,
    alphaLight: 0.24,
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
        ? Math.max(levels.mic, 0.1 + 0.035 * Math.sin(now * 0.003))
        : isConnecting
          ? 0.08 + 0.03 * Math.sin(now * 0.0028)
          : isThinking
            ? 0.16
            : curStatus === "idle"
              ? 0.06
              : 0.035;

      const rawRemote = isSpeaking
        ? Math.max(levels.remote, 0.22 + 0.1 * Math.sin(now * 0.0054))
        : isThinking
          ? 0.2 + 0.05 * Math.sin(now * 0.0042)
          : isConnecting
            ? 0.06 + 0.025 * Math.cos(now * 0.0026)
            : 0.025;

      const rate = 1 - Math.exp(-8.5 * dt);
      smoothMic += ((isFlat ? 0 : rawMic) - smoothMic) * rate;
      smoothRemote += ((isFlat ? 0 : rawRemote) - smoothRemote) * rate;
      smoothBraid += ((isThinking ? 1 : 0) - smoothBraid) * (1 - Math.exp(-5.0 * dt));
      smoothMuted += ((isFlat ? 1 : 0) - smoothMuted) * (1 - Math.exp(-6.5 * dt));

      const speedMult = isFlat
        ? 0.12
        : isSpeaking
          ? 1.15 + smoothRemote * 0.95
          : isThinking
            ? 1.25
            : isListening
              ? 0.78 + smoothMic * 0.78
              : 0.48;

      phaseTime += dt * (prefersReduced ? 0.1 : speedMult);

      ctx.clearRect(0, 0, width, height);

      const cy = height * 0.56;
      const maxAmp = height * 0.28;
      const steps = Math.max(68, Math.min(130, Math.round(width / 6)));

      // Calm flat horizontal slate hairline when Muted / Error / Limit reached
      if (smoothMuted > 0.02) {
        const slateCol = isDark ? SLATE_DARK : SLATE_LIGHT;
        const hairlineGrad = ctx.createLinearGradient(0, cy, width, cy);
        hairlineGrad.addColorStop(0, rgba(slateCol, 0));
        hairlineGrad.addColorStop(0.24, rgba(slateCol, 0.22 * smoothMuted));
        hairlineGrad.addColorStop(0.5, rgba(slateCol, 0.34 * smoothMuted));
        hairlineGrad.addColorStop(0.76, rgba(slateCol, 0.22 * smoothMuted));
        hairlineGrad.addColorStop(1, rgba(slateCol, 0));

        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = hairlineGrad;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(width, cy);
        ctx.stroke();
        ctx.restore();
      }

      // Soft feathered atmospheric silk-ribbon harmonics framing the lower orb stage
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
            energy = smoothMic * 0.92 + smoothRemote * 0.18 + smoothBraid * 0.32;
          } else if (spec.side === "mitra") {
            energy = smoothRemote * 1.0 + smoothMic * 0.14 + smoothBraid * 0.34;
          } else {
            energy = Math.max(smoothMic, smoothRemote) * 0.8 + smoothBraid * 0.38;
          }

          const amp = maxAmp * spec.ampScale * Math.min(1.0, 0.12 + energy * 0.82) * liveVisibility;
          const strokeGrad = ctx.createLinearGradient(0, cy, width, cy);
          const baseAlpha =
            (isDark ? spec.alphaDark : spec.alphaLight) *
            liveVisibility *
            (0.65 + Math.min(0.4, energy * 0.42));

          if (spec.side === "user") {
            const col = isDark ? spec.colorDark : spec.colorLight;
            const blendMid = mixRgb(col, isDark ? GOLD_LIGHT : GOLD_MID, smoothBraid * 0.32);
            strokeGrad.addColorStop(0, rgba(col, 0));
            strokeGrad.addColorStop(0.2, rgba(col, baseAlpha * 0.7));
            strokeGrad.addColorStop(0.46, rgba(col, baseAlpha));
            strokeGrad.addColorStop(0.74, rgba(blendMid, baseAlpha * 0.25));
            strokeGrad.addColorStop(1, rgba(blendMid, 0));
          } else if (spec.side === "mitra") {
            const col = isDark ? spec.colorDark : spec.colorLight;
            const blendMid = mixRgb(col, isDark ? JADE_BRIGHT : EMERALD_MID, smoothBraid * 0.32);
            strokeGrad.addColorStop(0, rgba(blendMid, 0));
            strokeGrad.addColorStop(0.26, rgba(blendMid, baseAlpha * 0.25));
            strokeGrad.addColorStop(0.54, rgba(col, baseAlpha));
            strokeGrad.addColorStop(0.8, rgba(col, baseAlpha * 0.7));
            strokeGrad.addColorStop(1, rgba(col, 0));
          } else {
            const leftCol = isDark ? JADE_BRIGHT : EMERALD_MID;
            const rightCol = isDark ? GOLD_LIGHT : GOLD_MID;
            strokeGrad.addColorStop(0, rgba(leftCol, 0));
            strokeGrad.addColorStop(0.25, rgba(leftCol, baseAlpha * 0.65));
            strokeGrad.addColorStop(0.5, rgba(mixRgb(leftCol, rightCol, 0.5), baseAlpha * 0.85));
            strokeGrad.addColorStop(0.75, rgba(rightCol, baseAlpha * 0.65));
            strokeGrad.addColorStop(1, rgba(rightCol, 0));
          }

          const xs: number[] = new Array(steps + 1);
          const ys: number[] = new Array(steps + 1);
          for (let i = 0; i <= steps; i += 1) {
            const t = i / steps;
            const x = t * width;
            // Wider smooth feathering at both ends
            const edgeEnv = Math.pow(Math.sin(Math.PI * t), 2.1);
            const sideBias =
              spec.side === "user"
                ? 0.48 + 0.52 * Math.pow(1 - t * 0.76, 1.25)
                : spec.side === "mitra"
                  ? 0.48 + 0.52 * Math.pow(0.24 + t * 0.76, 1.25)
                  : 0.92;

            const w1 = Math.sin(
              t * Math.PI * 2 * spec.freq1 + phaseTime * spec.speed1 + spec.phase,
            );
            const w2 =
              Math.sin(t * Math.PI * 2 * spec.freq2 + phaseTime * spec.speed2 + spec.phase * 1.4) *
              0.38;
            const w3 =
              Math.cos(t * Math.PI * 2 * (spec.freq1 * 0.62) - phaseTime * 0.85 + rIdx) * 0.14;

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
            (isDark ? 0.13 : 0.085) * spec.fillHeight * liveVisibility * (0.45 + energy * 0.65);
          const fillGrad = ctx.createLinearGradient(0, cy - maxAmp * 1.15, 0, cy + maxAmp * 1.15);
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

          // Soft atmospheric ribbon halo stroke
          ctx.beginPath();
          ctx.moveTo(xs[0]!, ys[0]!);
          for (let i = 1; i <= steps; i += 1) {
            ctx.lineTo(xs[i]!, ys[i]!);
          }
          ctx.strokeStyle = strokeGrad;
          ctx.lineWidth = spec.thickness * 4.2;
          ctx.globalAlpha = isDark ? 0.16 : 0.11;
          ctx.stroke();

          // Delicate silk core hairline
          ctx.lineWidth = spec.thickness;
          ctx.globalAlpha = 0.85;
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
 * - `mode="orb"`: Volumetric shifting botanical-emerald mist sphere (`size="call"` or `size="popup"`).
 * - `mode="ribbons"`: Main Call soft feathered dual-tone silk-ribbon waveform framing the lower orb stage.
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
