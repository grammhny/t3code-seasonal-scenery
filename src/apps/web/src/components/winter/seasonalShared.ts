/**
 * Shared Canvas 2D helpers, palettes, motif drawers and corner geometry for the
 * Spring, Summer and Fall engines. Zero DOM access and zero network calls.
 */

import {
  isAreaClearOfSafeZones,
  minSafeZoneDistance,
  safeZoneFalloffFactor,
  type SafeZoneRect,
} from "./safeZoneGeometry";
import type { SeasonId } from "./seasonalStore";
import { clamp01, mulberry32, type CardFrostOptions, type RidgeSpec } from "./winterSceneryEngine";

export type NonWinterSeasonId = Exclude<SeasonId, "winter">;

export interface SeasonalCardFrameOptions extends CardFrostOptions {
  readonly isDark?: boolean | undefined;
  /** Active scene id for this season (see sceneCatalog.ts); unknown ids draw the default scene. */
  readonly sceneId?: string | undefined;
}

export interface SeasonalSkyEngine {
  readonly season: NonWinterSeasonId;
  resize(w: number, h: number, rSpec: RidgeSpec): void;
  handlePointerMove(
    localX: number,
    localY: number,
    dx: number,
    dy: number,
    isDragging: boolean,
    nowSec: number,
    dtOverrideSec?: number,
  ): boolean;
  resetPointerTracking(): void;
  puff(count: number, retain: number): void;
  clearPuffs(): void;
  hasActivePuffs(): boolean;
  reset(): void;
  /** Switches the illustrated scene (see sceneCatalog.ts); unknown ids fall back to the default. */
  setScene(sceneId: string): void;
  stepAndDraw(ctx: CanvasRenderingContext2D, nowSec: number, dt: number, isDark: boolean): void;
}

/** Whole illustrated object placed on the card frame (card-space coordinates). */
export type SeasonalFramePlacementKind =
  | "leaf"
  | "petal"
  | "blossom"
  | "bud"
  | "sprig-leaf"
  | "twig"
  | "blade"
  | "pebble"
  | "shell"
  | "drift";

export interface SeasonalFramePlacement {
  readonly kind: SeasonalFramePlacementKind;
  readonly x: number;
  readonly y: number;
  /** Conservative bounding radius of the drawn shape (0 for drift contour samples). */
  readonly r: number;
}

/** Read-only diagnostics for tests and verification harnesses. */
export interface SeasonalSkyProbe {
  readonly ridgeHeights: Float32Array;
  readonly ambientCount: number;
  readonly transientCount: number;
  readonly anchoredSpans: ReadonlyArray<{ readonly startX: number; readonly endX: number }>;
  readonly sproutedFlowerCount?: number | undefined;
  readonly settledLeafCount?: number | undefined;
}

export const TAU = Math.PI * 2;
export const FAST_SWEEP_SPEED_PX_PER_SEC = 260;
/** Whole-object clearance from rounded control contours (stricter than the required 3px). */
export const FRAME_OBJECT_MARGIN = 7;
/** Pile / drift silhouettes stay at least this far from rounded control contours. */
export const FRAME_DRIFT_MARGIN = 6;
export const FRAME_FEATHER_PX = 10;
export const FLOW_INFLUENCE_PX = 36;
export const PROFILE_STEP = 2;
export const LEAF_BOUND = 1.14;
export const PETAL_BOUND = 1.0;
export const PEBBLE_BOUND = 1.3;
export const SHELL_BOUND = 1.1;

export function smooth01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

export function bump(x: number, center: number, width: number): number {
  if (width <= 0) return 0;
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

export function clampRange(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function sampleArray(arr: Float32Array, s: number, step: number): number {
  if (arr.length === 0 || s < 0) return 0;
  const f = s / step;
  const i = Math.floor(f);
  if (i >= arr.length - 1) return arr[arr.length - 1] ?? 0;
  const t = f - i;
  return (arr[i] ?? 0) * (1 - t) + (arr[i + 1] ?? 0) * t;
}

export function computeCornerDrop(rw: number, cornerR: number): Float32Array<ArrayBuffer> {
  const arr = new Float32Array(rw);
  for (let i = 0; i < rw; i++) {
    const dEdge = Math.min(i, rw - 1 - i);
    if (dEdge >= cornerR) {
      arr[i] = 0;
    } else {
      const dx = cornerR - dEdge;
      arr[i] = cornerR - Math.sqrt(Math.max(0, cornerR * cornerR - dx * dx));
    }
  }
  return arr;
}

export function computeEdgePad(cornerR: number): number {
  return Math.min(16, Math.max(8, Math.round(cornerR * 0.62)));
}

export function ridgeTaper(i: number, len: number, edgePad: number): number {
  return clamp01((Math.min(i, len - 1 - i) - edgePad) / 22);
}

export function pointerDtSec(
  nowSec: number,
  last: number | null,
  override: number | undefined,
): number {
  if (typeof override === "number" && override > 0) return override;
  if (last !== null) return Math.max(0.008, Math.min(0.08, nowSec - last));
  return 0.016;
}

export interface ShoulderLayout {
  readonly lc: number;
  readonly rc: number;
  readonly wl: number;
  readonly wr: number;
  readonly scale: number;
}

/** Left / right shoulder anchors along the ridge, leaving a calm open center. */
export function computeShoulders(len: number, edgePad: number): ShoulderLayout {
  const span = Math.max(0, len - edgePad * 2);
  const wide = clamp01((span - 220) / 320);
  return {
    lc: edgePad + 34 + 20 * wide,
    rc: len - 1 - edgePad - 38 - 24 * wide,
    wl: 18 + 14 * wide,
    wr: 20 + 16 * wide,
    scale: 0.74 + 0.26 * wide,
  };
}

export function shoulderHeight(
  i: number,
  sh: ShoulderLayout,
  peakL: number,
  peakR: number,
  taper: number,
): number {
  const l = peakL * (bump(i, sh.lc, sh.wl) + 0.45 * bump(i, sh.lc + sh.wl * 1.55, sh.wl * 0.85));
  const r = peakR * (bump(i, sh.rc, sh.wr) + 0.45 * bump(i, sh.rc - sh.wr * 1.6, sh.wr * 0.85));
  return (l + r) * sh.scale * taper;
}

export interface LeafTone {
  readonly fill: string;
  readonly shade: string;
  readonly hi: string;
}

export interface LeafInk {
  readonly vein: string;
  readonly rim: string;
  readonly shadow: string;
}

export type LeafHue = readonly [LeafTone, LeafTone, LeafTone];

// rust / warm ochre / deep burgundy, each [shaded under-leaf, midtone, sunlit top]
export const FALL_HUES: readonly LeafHue[] = [
  [
    { fill: "#8f3a1c", shade: "#5e220f", hi: "#b85a32" },
    { fill: "#b84a24", shade: "#7f2e14", hi: "#e0763f" },
    { fill: "#d95f2b", shade: "#a03e1a", hi: "#f59a5a" },
  ],
  [
    { fill: "#9c6a1e", shade: "#6a4310", hi: "#c48b33" },
    { fill: "#d6942a", shade: "#a0661a", hi: "#f0bb5a" },
    { fill: "#ebb347", shade: "#c08425", hi: "#fbd77e" },
  ],
  [
    { fill: "#5a1c22", shade: "#3a0f14", hi: "#7a2e34" },
    { fill: "#7a262c", shade: "#521519", hi: "#a8444a" },
    { fill: "#9e343a", shade: "#6e1f25", hi: "#c85a5e" },
  ],
];

export const FALL_INK_DARK: LeafInk = {
  vein: "rgba(52,18,6,0.62)",
  rim: "rgba(26,8,3,0.78)",
  shadow: "rgba(0,0,0,0.42)",
};
export const FALL_INK_LIGHT: LeafInk = {
  vein: "rgba(60,20,8,0.55)",
  rim: "rgba(74,26,10,0.62)",
  shadow: "rgba(70,32,12,0.2)",
};

export function fallTone(hue: number, tone: number): LeafTone {
  const h = FALL_HUES[hue % FALL_HUES.length] ?? FALL_HUES[0];
  const fallback: LeafTone = { fill: "#b84a24", shade: "#7f2e14", hi: "#e0763f" };
  if (!h) return fallback;
  return h[Math.max(0, Math.min(2, tone))] ?? fallback;
}

export interface PetalTone {
  readonly fill: string;
  readonly deep: string;
  readonly rim: string;
}

export const PETALS_DARK: readonly PetalTone[] = [
  { fill: "#f3a6bf", deep: "#d9728f", rim: "rgba(132,40,74,0.62)" },
  { fill: "#f8c6d4", deep: "#e595ad", rim: "rgba(132,48,80,0.55)" },
  { fill: "#fbe8de", deep: "#efc3b8", rim: "rgba(128,78,70,0.55)" },
  { fill: "#e8829f", deep: "#c45878", rim: "rgba(110,26,56,0.66)" },
];
export const PETALS_LIGHT: readonly PetalTone[] = [
  { fill: "#ec8fae", deep: "#cc5d80", rim: "rgba(128,34,68,0.62)" },
  { fill: "#f4b1c4", deep: "#dc7f9c", rim: "rgba(128,40,72,0.56)" },
  { fill: "#f7dccf", deep: "#e3b0a0", rim: "rgba(124,72,62,0.58)" },
  { fill: "#dc6f90", deep: "#b44a6c", rim: "rgba(104,22,50,0.66)" },
];

export function petalTone(isDark: boolean, idx: number): PetalTone {
  const list = isDark ? PETALS_DARK : PETALS_LIGHT;
  return (
    list[Math.abs(idx) % list.length] ?? {
      fill: "#f3a6bf",
      deep: "#d9728f",
      rim: "rgba(132,40,74,0.6)",
    }
  );
}

/** Soft pastel daisy palettes: crisp white, blush pink, lavender, buttercup yellow, sky blue. */
export const DAISY_DARK: readonly PetalTone[] = [
  { fill: "#f8f6f2", deep: "#ddd6cc", rim: "rgba(120,112,102,0.52)" },
  { fill: "#fbd1df", deep: "#e39ab4", rim: "rgba(138,62,92,0.52)" },
  { fill: "#dfd4fa", deep: "#b7a2e8", rim: "rgba(88,68,140,0.52)" },
  { fill: "#fcefbb", deep: "#e6c978", rim: "rgba(132,100,32,0.52)" },
  { fill: "#d2ebfa", deep: "#9ec9e6", rim: "rgba(56,96,132,0.52)" },
];
export const DAISY_LIGHT: readonly PetalTone[] = [
  { fill: "#ffffff", deep: "#ded7ce", rim: "rgba(116,106,96,0.58)" },
  { fill: "#f5bed1", deep: "#db8ea9", rim: "rgba(132,54,84,0.58)" },
  { fill: "#cfbff5", deep: "#a38ad9", rim: "rgba(80,58,132,0.58)" },
  { fill: "#f7e296", deep: "#dab654", rim: "rgba(126,92,24,0.58)" },
  { fill: "#badcf5", deep: "#85b9df", rim: "rgba(48,86,124,0.58)" },
];

export function daisyTone(isDark: boolean, idx: number): PetalTone {
  const list = isDark ? DAISY_DARK : DAISY_LIGHT;
  return (
    list[Math.abs(idx) % list.length] ?? {
      fill: "#f8f6f2",
      deep: "#ddd6cc",
      rim: "rgba(120,112,102,0.52)",
    }
  );
}

export interface SpringInk {
  readonly stamenCore: string;
  readonly stamenDot: string;
  readonly grass: readonly [string, string, string];
  readonly mossTop: string;
  readonly mossBase: string;
  readonly bark: string;
  readonly barkHi: string;
  readonly bud: string;
  readonly sepal: string;
  readonly leaf: string;
  readonly leafVein: string;
  readonly shadow: string;
  readonly shadowRgb: string;
  readonly shadowAlpha: number;
}

export const SPRING_DARK: SpringInk = {
  stamenCore: "#f5c84c",
  stamenDot: "#c9891c",
  grass: ["#4f7a3e", "#6f9c55", "#9cc977"],
  mossTop: "#6f9452",
  mossBase: "#34502a",
  bark: "#8a5a44",
  barkHi: "#c4917a",
  bud: "#e77f9f",
  sepal: "#5e8c45",
  leaf: "#7fae5e",
  leafVein: "rgba(40,70,30,0.6)",
  shadow: "rgba(0,0,0,0.36)",
  shadowRgb: "0,0,0",
  shadowAlpha: 0.46,
};
export const SPRING_LIGHT: SpringInk = {
  stamenCore: "#f0bd3a",
  stamenDot: "#b07412",
  grass: ["#3f6a30", "#5e8c45", "#86b862"],
  mossTop: "#6a9150",
  mossBase: "#3b5a2e",
  bark: "#6e4434",
  barkHi: "#a8735a",
  bud: "#d9668a",
  sepal: "#4e7c38",
  leaf: "#6a9c4c",
  leafVein: "rgba(30,60,22,0.6)",
  shadow: "rgba(70,40,30,0.16)",
  shadowRgb: "84,52,36",
  shadowAlpha: 0.2,
};

export interface SandPalette {
  readonly crest: string;
  readonly mid: string;
  readonly base: string;
  readonly baseRgb: string;
  readonly outline: string;
  readonly crestLine: string;
  readonly ripple: string;
  readonly rippleHi: string;
  readonly speck: readonly [string, string, string];
  readonly shadowRgb: string;
  readonly shadowAlpha: number;
  readonly mote: string;
  readonly grass: readonly [string, string];
}

export const SAND_DARK: SandPalette = {
  crest: "#f4dfad",
  mid: "#dcb46c",
  base: "#9b6b37",
  baseRgb: "155,107,55",
  outline: "rgba(52,30,10,0.72)",
  crestLine: "rgba(255,246,220,0.92)",
  ripple: "rgba(128,84,38,0.52)",
  rippleHi: "rgba(255,242,208,0.42)",
  speck: ["rgba(255,248,226,0.72)", "rgba(110,70,30,0.58)", "rgba(206,150,70,0.62)"],
  shadowRgb: "0,0,0",
  shadowAlpha: 0.5,
  mote: "#ffe3a3",
  grass: ["#7d8f4a", "#a8b86a"],
};
export const SAND_LIGHT: SandPalette = {
  crest: "#f1d79f",
  mid: "#d3a65b",
  base: "#8d5f2d",
  baseRgb: "141,95,45",
  outline: "rgba(96,58,22,0.66)",
  crestLine: "rgba(255,250,232,0.95)",
  ripple: "rgba(116,74,30,0.5)",
  rippleHi: "rgba(255,248,228,0.55)",
  speck: ["rgba(255,250,232,0.78)", "rgba(104,64,26,0.55)", "rgba(190,134,56,0.6)"],
  shadowRgb: "110,70,30",
  shadowAlpha: 0.24,
  mote: "#c98a2a",
  grass: ["#667a36", "#8ea052"],
};

export interface PebbleTone {
  readonly fill: string;
  readonly shade: string;
  readonly hi: string;
  readonly rim: string;
}

export const PEBBLES: readonly PebbleTone[] = [
  { fill: "#8a8f94", shade: "#5f656b", hi: "#d0d4d8", rim: "rgba(40,44,48,0.7)" },
  { fill: "#a08a74", shade: "#6f5c4a", hi: "#e0d0be", rim: "rgba(60,44,30,0.7)" },
  { fill: "#6b6660", shade: "#46423e", hi: "#b4aea6", rim: "rgba(30,28,26,0.72)" },
];

export function pebbleTone(idx: number): PebbleTone {
  return (
    PEBBLES[Math.abs(idx) % PEBBLES.length] ?? {
      fill: "#8a8f94",
      shade: "#5f656b",
      hi: "#d0d4d8",
      rim: "rgba(40,44,48,0.7)",
    }
  );
}

export interface ShellTone {
  readonly fill: string;
  readonly hi: string;
  readonly rib: string;
  readonly rim: string;
}

export const SCALLOP_TONE: ShellTone = {
  fill: "#f0a98f",
  hi: "#fbe6da",
  rib: "rgba(168,86,64,0.62)",
  rim: "rgba(118,56,40,0.72)",
};
export const CONCH_TONE: ShellTone = {
  fill: "#efd8bc",
  hi: "#fff3e2",
  rib: "rgba(150,98,58,0.85)",
  rim: "rgba(108,70,40,0.75)",
};

// Maple ring: [angle deg from tip (clockwise), radius, isSinus]
export const MAPLE_RING: ReadonlyArray<readonly [number, number, boolean]> = [
  [150, 0.34, true],
  [126, 0.66, false],
  [110, 0.46, true],
  [96, 0.8, false],
  [78, 1.0, false],
  [64, 0.72, false],
  [42, 0.44, true],
  [26, 0.78, false],
  [0, 1.08, false],
  [-26, 0.78, false],
  [-42, 0.44, true],
  [-64, 0.72, false],
  [-78, 1.0, false],
  [-96, 0.8, false],
  [-110, 0.46, true],
  [-126, 0.66, false],
  [-150, 0.34, true],
];

export const MAPLE_UNIT: ReadonlyArray<{
  readonly x: number;
  readonly y: number;
  readonly sinus: boolean;
}> = MAPLE_RING.map(([deg, r, sinus]) => {
  const a = (deg * Math.PI) / 180;
  return { x: Math.sin(a) * r, y: -Math.cos(a) * r, sinus };
});

export function traceMaple(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.moveTo(0, s * 0.3);
  for (let i = 0; i < MAPLE_UNIT.length; i++) {
    const p = MAPLE_UNIT[i];
    if (!p) continue;
    if (p.sinus) {
      const q = MAPLE_UNIT[i + 1];
      const nx = q ? (p.x + q.x) * 0.5 : 0;
      const ny = q ? (p.y + q.y) * 0.5 : 0.3;
      ctx.quadraticCurveTo(p.x * s, p.y * s, nx * s, ny * s);
    } else {
      ctx.lineTo(p.x * s, p.y * s);
    }
  }
  ctx.closePath();
}

// Scalloped oak lobes: [axis y, half-width]
export const OAK_LOBES: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0.34],
  [0.12, 0.5],
  [-0.26, 0.46],
  [-0.6, 0.3],
];

export function traceOak(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.moveTo(0, s * 0.82);
  for (const [ly, lw] of OAK_LOBES) {
    ctx.quadraticCurveTo(lw * 1.5 * s, ly * s, lw * 0.55 * s, (ly - 0.2) * s);
  }
  ctx.quadraticCurveTo(0.2 * s, -0.95 * s, 0, -1.02 * s);
  const last = OAK_LOBES[OAK_LOBES.length - 1];
  if (last) {
    ctx.quadraticCurveTo(-0.2 * s, -0.95 * s, -last[1] * 0.55 * s, (last[0] - 0.2) * s);
  }
  for (let k = OAK_LOBES.length - 1; k >= 0; k--) {
    const lobe = OAK_LOBES[k];
    if (!lobe) continue;
    const prev = OAK_LOBES[k - 1];
    const ex = prev ? -prev[1] * 0.55 * s : 0;
    const ey = prev ? (prev[0] - 0.2) * s : 0.82 * s;
    ctx.quadraticCurveTo(-lobe[1] * 1.5 * s, lobe[0] * s, ex, ey);
  }
  ctx.closePath();
}

export function traceLeafShape(ctx: CanvasRenderingContext2D, s: number, maple: boolean): void {
  if (maple) traceMaple(ctx, s);
  else traceOak(ctx, s);
}

export function drawLeafShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  flatten: number,
  maple: boolean,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.02 || size <= 0.6) return;
  ctx.save();
  ctx.translate(x + 0.7, y + 1.1);
  ctx.rotate(rot);
  ctx.scale(1, clampRange(flatten, 0.3, 1));
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  traceLeafShape(ctx, size, maple);
  ctx.fill();
  ctx.restore();
}

/** Shaded maple / oak leaf with folded half, sunlit highlight, rim, veins and stem. */
export function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  flatten: number,
  maple: boolean,
  tone: LeafTone,
  ink: LeafInk,
  alpha: number,
  sunlit: boolean,
): void {
  if (alpha <= 0.02 || size <= 0.6) return;
  const a = clamp01(alpha);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, clampRange(flatten, 0.3, 1));
  ctx.globalAlpha = a;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.beginPath();
  traceLeafShape(ctx, size, maple);
  ctx.fillStyle = tone.fill;
  ctx.fill();

  // Folded half + sunlit sheen, clipped inside the silhouette.
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.5;
  ctx.fillStyle = tone.shade;
  ctx.beginPath();
  ctx.rect(-size * 1.3, -size * 1.3, size * 1.3, size * 2.7);
  ctx.fill();
  if (sunlit) {
    ctx.globalAlpha = a * 0.6;
    ctx.fillStyle = tone.hi;
    ctx.beginPath();
    ctx.ellipse(size * 0.3, -size * 0.36, size * 0.3, size * 0.5, 0.35, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Crisp rim for separation between overlapping leaves.
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.rim;
  ctx.lineWidth = Math.max(0.5, size * 0.1);
  ctx.beginPath();
  traceLeafShape(ctx, size, maple);
  ctx.stroke();

  // Central + lateral veins.
  ctx.globalAlpha = a * 0.85;
  ctx.strokeStyle = ink.vein;
  ctx.lineWidth = Math.max(0.4, size * 0.075);
  ctx.beginPath();
  if (maple) {
    ctx.moveTo(0, size * 0.3);
    ctx.lineTo(0, -size * 0.9);
    ctx.moveTo(0, size * 0.12);
    ctx.lineTo(size * 0.8, -size * 0.17);
    ctx.moveTo(0, size * 0.12);
    ctx.lineTo(-size * 0.8, -size * 0.17);
    ctx.moveTo(0, size * 0.24);
    ctx.lineTo(size * 0.42, size * 0.31);
    ctx.moveTo(0, size * 0.24);
    ctx.lineTo(-size * 0.42, size * 0.31);
  } else {
    ctx.moveTo(0, size * 0.8);
    ctx.lineTo(0, -size * 0.9);
    for (const vy of [0.42, 0.04, -0.34]) {
      ctx.moveTo(0, vy * size);
      ctx.lineTo(size * 0.36, (vy - 0.18) * size);
      ctx.moveTo(0, vy * size);
      ctx.lineTo(-size * 0.36, (vy - 0.18) * size);
    }
  }
  ctx.stroke();

  // Hand-shaped stem.
  ctx.globalAlpha = a;
  ctx.strokeStyle = tone.shade;
  ctx.lineWidth = Math.max(0.5, size * 0.12);
  ctx.beginPath();
  const stemY = maple ? size * 0.3 : size * 0.8;
  ctx.moveTo(0, stemY);
  ctx.quadraticCurveTo(size * 0.06, stemY + size * 0.18, size * 0.16, stemY + size * 0.3);
  ctx.stroke();
  ctx.restore();
}

export function tracePetal(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.moveTo(0, s * 0.95);
  ctx.bezierCurveTo(-s * 0.9, s * 0.3, -s * 0.78, -s * 0.8, -s * 0.18, -s * 0.9);
  ctx.quadraticCurveTo(-s * 0.04, -s * 0.86, 0, -s * 0.64);
  ctx.quadraticCurveTo(s * 0.04, -s * 0.86, s * 0.18, -s * 0.9);
  ctx.bezierCurveTo(s * 0.78, -s * 0.8, s * 0.9, s * 0.3, 0, s * 0.95);
  ctx.closePath();
}

/** Crisp notched heart-shaped blossom petal with blush base, crease and rim. */
export function drawPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  rot: number,
  flatten: number,
  tone: PetalTone,
  alpha: number,
): void {
  if (alpha <= 0.02 || s <= 0.4) return;
  const a = clamp01(alpha);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, clampRange(flatten, 0.3, 1));
  ctx.globalAlpha = a;
  ctx.beginPath();
  tracePetal(ctx, s);
  ctx.fillStyle = tone.fill;
  ctx.fill();

  ctx.globalAlpha = a * 0.5;
  ctx.fillStyle = tone.deep;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.42, s * 0.3, s * 0.42, 0, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = a;
  ctx.strokeStyle = tone.rim;
  ctx.lineWidth = Math.max(0.35, s * 0.1);
  ctx.lineJoin = "round";
  ctx.beginPath();
  tracePetal(ctx, s);
  ctx.stroke();

  ctx.globalAlpha = a * 0.45;
  ctx.strokeStyle = tone.deep;
  ctx.lineWidth = Math.max(0.3, s * 0.07);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.7);
  ctx.quadraticCurveTo(s * 0.06, 0, 0, -s * 0.48);
  ctx.stroke();
  ctx.restore();
}

/** Whole 5-petal blossom with warm gold stamen dots. */
export function drawBlossom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  tone: PetalTone,
  ink: SpringInk,
  alpha: number,
  flatten = 1,
): void {
  if (alpha <= 0.02 || r <= 0.6) return;
  const a = clamp01(alpha);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, clampRange(flatten, 0.35, 1));
  for (let p = 0; p < 5; p++) {
    ctx.save();
    ctx.rotate((p * TAU) / 5);
    drawPetal(ctx, 0, -r * 0.52, r * 0.5, 0, 1, tone, a);
    ctx.restore();
  }
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.stamenCore;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.6, r * 0.2), 0, TAU);
  ctx.fill();
  ctx.fillStyle = ink.stamenDot;
  ctx.beginPath();
  for (let d = 0; d < 5; d++) {
    const ang = (d * TAU) / 5 + 0.6;
    const dr = Math.max(0.32, r * 0.075);
    ctx.moveTo(Math.cos(ang) * r * 0.32 + dr, Math.sin(ang) * r * 0.32);
    ctx.arc(Math.cos(ang) * r * 0.32, Math.sin(ang) * r * 0.32, dr, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

/** Delicate pastel daisy with slender rounded petals radiating from a warm sunny disc. */
export function drawDaisy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  petalCount: number,
  tone: PetalTone,
  ink: SpringInk,
  alpha: number,
  open = 1,
): void {
  const openness = clamp01(open);
  if (alpha <= 0.02 || r <= 0.5 || openness <= 0.08) return;
  const a = clamp01(alpha);
  const count = Math.max(5, Math.min(10, Math.round(petalCount)));
  const rad = r * (0.45 + 0.55 * openness);
  const petalLen = rad * (0.56 + 0.24 * openness);
  const petalW = rad * (0.2 + 0.08 * openness);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = a;
  for (let p = 0; p < count; p++) {
    ctx.save();
    ctx.rotate((p * TAU) / count);
    const cy = -(rad * 0.28 + petalLen * 0.44);
    ctx.beginPath();
    ctx.ellipse(0, cy, petalW, petalLen * 0.56, 0, 0, TAU);
    ctx.fillStyle = tone.fill;
    ctx.fill();
    ctx.strokeStyle = tone.rim;
    ctx.lineWidth = Math.max(0.32, rad * 0.08);
    ctx.stroke();
    ctx.globalAlpha = a * 0.35;
    ctx.fillStyle = tone.deep;
    ctx.beginPath();
    ctx.ellipse(0, cy + petalLen * 0.22, petalW * 0.58, petalLen * 0.24, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = a;
    ctx.restore();
  }
  const discR = Math.max(0.75, rad * 0.3);
  ctx.fillStyle = ink.stamenCore;
  ctx.beginPath();
  ctx.arc(0, 0, discR, 0, TAU);
  ctx.fill();
  ctx.fillStyle = ink.stamenDot;
  ctx.beginPath();
  for (let d = 0; d < 5; d++) {
    const ang = (d * TAU) / 5 + 0.4;
    const dr = Math.max(0.24, discR * 0.24);
    ctx.moveTo(Math.cos(ang) * discR * 0.48 + dr, Math.sin(ang) * discR * 0.48);
    ctx.arc(Math.cos(ang) * discR * 0.48, Math.sin(ang) * discR * 0.48, dr, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

/** Single slender pastel daisy petal for fluttering wipe bursts. */
export function drawDaisyPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  rot: number,
  flatten: number,
  tone: PetalTone,
  alpha: number,
): void {
  if (alpha <= 0.02 || s <= 0.4) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, clampRange(flatten, 0.35, 1));
  ctx.globalAlpha = clamp01(alpha);
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.42, s * 0.95, 0, 0, TAU);
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.strokeStyle = tone.rim;
  ctx.lineWidth = Math.max(0.3, s * 0.11);
  ctx.stroke();
  ctx.restore();
}

/** Curved tapered grass blade rooted at (x, y) with its tip at (x + lean, y - h). */
export function drawBlade(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  lean: number,
  w: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, y);
  ctx.quadraticCurveTo(x - w * 0.3 + lean * 0.35, y - h * 0.55, x + lean, y - h);
  ctx.quadraticCurveTo(x + w * 0.3 + lean * 0.45, y - h * 0.5, x + w * 0.5, y);
  ctx.closePath();
  ctx.fill();
}

export function drawBud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  ink: SpringInk,
  alpha: number,
): void {
  if (alpha <= 0.02 || r <= 0.4) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = clamp01(alpha);
  // Unopened teardrop bud pointing along +x with a green sepal cup.
  ctx.fillStyle = ink.bud;
  ctx.beginPath();
  ctx.moveTo(r * 1.05, 0);
  ctx.quadraticCurveTo(r * 0.3, -r * 0.82, -r * 0.45, -r * 0.28);
  ctx.quadraticCurveTo(-r * 0.6, 0, -r * 0.45, r * 0.28);
  ctx.quadraticCurveTo(r * 0.3, r * 0.82, r * 1.05, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = ink.sepal;
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, 0);
  ctx.quadraticCurveTo(-r * 0.2, -r * 0.62, r * 0.12, -r * 0.18);
  ctx.lineTo(-r * 0.12, 0);
  ctx.lineTo(r * 0.12, r * 0.18);
  ctx.quadraticCurveTo(-r * 0.2, r * 0.62, -r * 0.7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawSprigLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  ink: SpringInk,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = ink.leaf;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(size * 0.5, -size * 0.42, size, 0);
  ctx.quadraticCurveTo(size * 0.5, size * 0.42, 0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ink.leafVein;
  ctx.lineWidth = Math.max(0.3, size * 0.08);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(size * 0.86, 0);
  ctx.stroke();
  ctx.restore();
}

export function drawPebble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  tone: PebbleTone,
  alpha: number,
): void {
  if (alpha <= 0.02 || r <= 0.4) return;
  const a = clamp01(alpha);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.25, r * 0.85, 0, 0, TAU);
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.6;
  ctx.fillStyle = tone.shade;
  ctx.beginPath();
  ctx.ellipse(r * 0.25, r * 0.5, r * 1.3, r * 0.68, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = a * 0.85;
  ctx.fillStyle = tone.hi;
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.34, r * 0.42, r * 0.2, -0.3, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a;
  ctx.strokeStyle = tone.rim;
  ctx.lineWidth = Math.max(0.45, r * 0.16);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.25, r * 0.85, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

export function traceScallop(ctx: CanvasRenderingContext2D, s: number): void {
  const hingeY = s * 0.42;
  const n = 7;
  const a0 = -Math.PI * 0.86;
  const a1 = -Math.PI * 0.14;
  ctx.moveTo(0, hingeY);
  for (let k = 0; k <= n; k++) {
    const ang = a0 + ((a1 - a0) * k) / n;
    const px = Math.cos(ang) * s;
    const py = hingeY + Math.sin(ang) * s;
    if (k === 0) {
      ctx.lineTo(px, py);
    } else {
      const mid = a0 + ((a1 - a0) * (k - 0.5)) / n;
      ctx.quadraticCurveTo(Math.cos(mid) * s * 1.13, hingeY + Math.sin(mid) * s * 1.13, px, py);
    }
  }
  ctx.closePath();
}

/** Fluted coral / pearl scallop shell (hinge at the bottom). */
export function drawScallop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  rot: number,
  tone: ShellTone,
  alpha: number,
): void {
  if (alpha <= 0.02 || s <= 0.5) return;
  const a = clamp01(alpha);
  const hingeY = s * 0.42;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = a;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  traceScallop(ctx, s);
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.6;
  ctx.fillStyle = tone.hi;
  ctx.beginPath();
  ctx.ellipse(-s * 0.22, -s * 0.24, s * 0.46, s * 0.28, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = a;
  ctx.strokeStyle = tone.rib;
  ctx.lineWidth = Math.max(0.35, s * 0.07);
  ctx.beginPath();
  for (let k = 1; k < 7; k++) {
    const ang = -Math.PI * 0.86 + (Math.PI * 0.72 * k) / 7;
    ctx.moveTo(0, hingeY);
    ctx.lineTo(Math.cos(ang) * s * 0.96, hingeY + Math.sin(ang) * s * 0.96);
  }
  ctx.stroke();
  ctx.fillStyle = tone.fill;
  ctx.beginPath();
  ctx.moveTo(-s * 0.34, hingeY + s * 0.06);
  ctx.lineTo(-s * 0.16, hingeY - s * 0.16);
  ctx.lineTo(s * 0.16, hingeY - s * 0.16);
  ctx.lineTo(s * 0.34, hingeY + s * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = tone.rim;
  ctx.lineWidth = Math.max(0.4, s * 0.09);
  ctx.stroke();
  ctx.beginPath();
  traceScallop(ctx, s);
  ctx.stroke();
  ctx.restore();
}

export function traceConch(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.moveTo(-s * 0.9, 0);
  ctx.quadraticCurveTo(-s * 0.85, -s * 0.8, 0, -s * 0.62);
  ctx.quadraticCurveTo(s * 0.75, -s * 0.42, s * 1.05, 0);
  ctx.quadraticCurveTo(s * 0.7, s * 0.5, 0, s * 0.62);
  ctx.quadraticCurveTo(-s * 0.85, s * 0.78, -s * 0.9, 0);
  ctx.closePath();
}

/** Tiny coiled spiral / conch shell (spire pointing +x). */
export function drawConch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  rot: number,
  tone: ShellTone,
  alpha: number,
): void {
  if (alpha <= 0.02 || s <= 0.5) return;
  const a = clamp01(alpha);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = a;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  traceConch(ctx, s);
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.globalAlpha = a * 0.7;
  ctx.fillStyle = tone.hi;
  ctx.beginPath();
  ctx.ellipse(-s * 0.2, -s * 0.3, s * 0.36, s * 0.16, -0.2, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a;
  ctx.strokeStyle = tone.rib;
  ctx.lineWidth = Math.max(0.35, s * 0.09);
  ctx.beginPath();
  for (let t = 0; t <= 26; t++) {
    const ang = t * 0.44;
    const rr = s * 0.56 * (1 - t / 31);
    const px = -s * 0.22 + Math.cos(ang) * rr;
    const py = Math.sin(ang) * rr * 0.84;
    if (t === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.moveTo(s * 0.34, -s * 0.36);
  ctx.quadraticCurveTo(s * 0.62, -s * 0.12, s * 0.98, 0);
  ctx.stroke();
  ctx.strokeStyle = tone.rim;
  ctx.lineWidth = Math.max(0.4, s * 0.1);
  ctx.beginPath();
  traceConch(ctx, s);
  ctx.stroke();
  ctx.restore();
}

export function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rgb: string,
  alpha: number,
): void {
  if (rx <= 1 || ry <= 0.2 || alpha <= 0.01) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.62, `rgba(${rgb},${alpha * 0.45})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.globalAlpha = 1;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Mound body along the ridge (zero-height spans collapse onto the base line). */
export function fillRidgeMound(
  ctx: CanvasRenderingContext2D,
  ridge: RidgeSpec,
  cornerDrop: Float32Array,
  heights: Float32Array,
  k: number,
  edgePad: number,
  len: number,
  fill: CanvasGradient | string,
): void {
  if (len <= edgePad * 2 + 2) return;
  ctx.beginPath();
  ctx.moveTo(ridge.x + edgePad, ridge.y + (cornerDrop[edgePad] ?? 0) + 0.6);
  for (let i = edgePad; i < len - edgePad; i += 2) {
    ctx.lineTo(ridge.x + i, ridge.y + (cornerDrop[i] ?? 0) + 0.6 - (heights[i] ?? 0) * k);
  }
  const last = len - edgePad - 1;
  ctx.lineTo(ridge.x + last, ridge.y + (cornerDrop[last] ?? 0) + 0.6 - (heights[last] ?? 0) * k);
  for (let i = last; i >= edgePad; i -= 4) {
    ctx.lineTo(ridge.x + i, ridge.y + (cornerDrop[i] ?? 0) + 0.6);
  }
  ctx.lineTo(ridge.x + edgePad, ridge.y + (cornerDrop[edgePad] ?? 0) + 0.6);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export interface SandSpeck {
  readonly u: number;
  readonly v: number;
  readonly size: number;
  readonly tone: number;
}

/** Deterministic fine sand-grain speckle LUT (shared by the berm and the frame drift). */
export const SAND_SPECKS: readonly SandSpeck[] = (() => {
  const rng = mulberry32(4441);
  const out: SandSpeck[] = [];
  for (let i = 0; i < 220; i++) {
    const u = rng();
    const v = rng();
    const size = rng() < 0.82 ? 0.9 : 1.4;
    const t = rng();
    out.push({ u, v, size, tone: t < 0.42 ? 0 : t < 0.72 ? 1 : 2 });
  }
  return out;
})();

export interface RippleSpec {
  readonly u: number;
  readonly depth: number;
  readonly half: number;
  readonly bend: number;
}

export const BERM_RIPPLES: readonly RippleSpec[] = (() => {
  const rng = mulberry32(7717);
  const out: RippleSpec[] = [];
  for (let i = 0; i < 16; i++) {
    out.push({
      u: (i + 0.2 + rng() * 0.6) / 16,
      depth: 2.4 + rng() * 3.2,
      half: 7 + rng() * 7,
      bend: (rng() - 0.5) * 1.6,
    });
  }
  return out;
})();

export interface FrameCornerConfig {
  readonly corner: "tr" | "bl";
  readonly armA: number;
  readonly armB: number;
  readonly armBFrac: number;
  readonly depth: number;
  readonly maxItems: number;
  readonly seed: number;
}

export const FRAME_CORNERS: Readonly<Record<NonWinterSeasonId, readonly FrameCornerConfig[]>> = {
  fall: [
    { corner: "tr", armA: 132, armB: 84, armBFrac: 0.7, depth: 25, maxItems: 64, seed: 7 },
    { corner: "bl", armA: 150, armB: 26, armBFrac: 0.3, depth: 13, maxItems: 3, seed: 23 },
  ],
  spring: [
    { corner: "tr", armA: 128, armB: 64, armBFrac: 0.6, depth: 9, maxItems: 7, seed: 11 },
    { corner: "bl", armA: 140, armB: 24, armBFrac: 0.3, depth: 8, maxItems: 3, seed: 29 },
  ],
  summer: [
    { corner: "tr", armA: 124, armB: 58, armBFrac: 0.55, depth: 21, maxItems: 2, seed: 13 },
    { corner: "bl", armA: 132, armB: 22, armBFrac: 0.25, depth: 8, maxItems: 1, seed: 31 },
  ],
};

export interface CornerSpec {
  readonly tx: number;
  readonly ty: number;
  readonly sx: number;
  readonly sy: number;
  readonly rad: number;
  readonly armA: number;
  readonly armB: number;
  readonly depth: number;
  readonly scale: number;
  readonly seed: number;
  readonly maxItems: number;
  readonly hero: boolean;
  readonly zones: readonly SafeZoneRect[];
}

export interface CornerJoin {
  readonly ja: number;
  readonly ya: number;
  readonly xb: number;
  readonly jb: number;
  readonly cx: number;
  readonly cy: number;
}

export interface CornerProfile {
  readonly step: number;
  /** Thickness inward from the horizontal edge, sampled along local x. */
  readonly top: Float32Array;
  /** Thickness inward from the vertical edge, sampled along local y. */
  readonly side: Float32Array;
  readonly join: CornerJoin;
}

export interface PlacedLeaf {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rot: number;
  readonly flatten: number;
  readonly maple: boolean;
  readonly hue: number;
  readonly tone: number;
  readonly order: number;
}

export interface PlacedPetal {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rot: number;
  readonly flatten: number;
  readonly tone: number;
}

export interface PlacedBlossom {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly rot: number;
  readonly tone: number;
}

export interface PlacedBud {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly rot: number;
}

export interface PlacedSprigLeaf {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rot: number;
}

export interface SprigPoint {
  readonly x: number;
  readonly y: number;
  readonly a: number;
  readonly w: number;
}

export interface PlacedBlade {
  readonly x: number;
  readonly h: number;
  readonly lean: number;
  readonly w: number;
  readonly layer: number;
}

export interface PlacedPebble {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly rot: number;
  readonly tone: number;
}

export interface PlacedShell {
  readonly x: number;
  readonly y: number;
  readonly s: number;
  readonly rot: number;
  readonly scallop: boolean;
}

export interface CornerLayout {
  readonly spec: CornerSpec;
  readonly profile: CornerProfile;
  readonly leaves: PlacedLeaf[];
  readonly petals: PlacedPetal[];
  readonly blossoms: PlacedBlossom[];
  readonly buds: PlacedBud[];
  readonly sprigLeaves: PlacedSprigLeaf[];
  readonly branches: SprigPoint[][];
  readonly blades: PlacedBlade[];
  readonly pebbles: PlacedPebble[];
  readonly shells: PlacedShell[];
}

/** Keeps whole objects inside the card's rounded corner and off its straight edges. */
export function fitsCardCorner(x: number, y: number, r: number, rad: number): boolean {
  if (x < r * 0.85 || y < r * 0.85) return false;
  if (x < rad && y < rad) {
    return Math.hypot(rad - x, rad - y) + r * 0.85 <= rad;
  }
  return true;
}

/** Slides an object out of the clipped rounded-corner wedge so it rests whole inside the card. */
export function nudgeIntoCardCorner(
  x: number,
  y: number,
  r: number,
  rad: number,
): { x: number; y: number } {
  if (x >= rad || y >= rad) return { x, y };
  const dx = x - rad;
  const dy = y - rad;
  const d = Math.hypot(dx, dy);
  const maxD = Math.max(0, rad - r * 0.85);
  if (d <= maxD || d < 1e-6) return { x, y };
  return { x: rad + (dx / d) * maxD, y: rad + (dy / d) * maxD };
}

/** Shrinks an object until it fits whole outside every rounded control contour. */
export function fitClearRadius(
  x: number,
  y: number,
  r: number,
  minR: number,
  spec: CornerSpec,
): number {
  let rr = r;
  for (let t = 0; t < 5; t++) {
    if (
      rr >= minR &&
      fitsCardCorner(x, y, rr, spec.rad) &&
      isAreaClearOfSafeZones(x, y, rr, spec.zones, FRAME_OBJECT_MARGIN)
    ) {
      return rr;
    }
    rr *= 0.8;
  }
  return 0;
}

export function armBaseThickness(
  s: number,
  len: number,
  depth: number,
  phase: number,
  exponent: number,
): number {
  if (len <= 1 || s >= len) return 0;
  const u = s / len;
  const body = Math.pow(1 - u, exponent);
  // Hand-sculpted hummocks along the tail; the corner heap itself stays full and round.
  const wave = smooth01(u / 0.3);
  const hummock =
    1 + wave * (0.14 * Math.sin(u * 8.5 + phase) + 0.07 * Math.sin(u * 21 + phase * 1.9));
  return depth * body * hummock;
}

/** Largest thickness at arm position `s` that keeps the segment clear of every contour. */
export function allowedArmThickness(
  onTop: boolean,
  s: number,
  cap: number,
  zones: readonly SafeZoneRect[],
): number {
  if (zones.length === 0) return cap;
  let t = 0;
  for (let d = 0; d <= cap + 1e-3; d += 1) {
    const px = onTop ? s : d;
    const py = onTop ? d : s;
    if (minSafeZoneDistance(px, py, zones).dist < FRAME_DRIFT_MARGIN) break;
    t = d;
  }
  return t;
}

export function buildCornerProfile(spec: CornerSpec): CornerProfile {
  const step = PROFILE_STEP;
  const phase = spec.seed * 0.37;

  const build = (onTop: boolean, len: number): Float32Array => {
    const n = Math.max(3, Math.ceil(len / step) + 2);
    const arr = new Float32Array(n);
    const cap = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * step;
      // Hero corners heap into the corner; small tucks stay fuller so they can flow past a control.
      const exponent = spec.hero ? (onTop ? 1.6 : 1.25) : onTop ? 0.75 : 1.25;
      const base = armBaseThickness(s, len, spec.depth, phase, exponent);
      if (base <= 0.05) continue;
      const allowed = allowedArmThickness(onTop, s, spec.depth + 6, spec.zones);
      // Edge-contact falloff so the silhouette eases down as a control approaches the rim.
      const f = safeZoneFalloffFactor(onTop ? s : 0, onTop ? 0 : s, spec.zones, 26);
      const lim = Math.max(0, allowed - 1);
      cap[i] = lim;
      arr[i] = Math.min(base * (0.3 + 0.7 * f), lim);
    }
    // Slope-limit so the contour curves & tapers smoothly to 0px BEFORE any control.
    const slope = 0.45 * step;
    for (let i = 1; i < n; i++) arr[i] = Math.min(arr[i] ?? 0, (arr[i - 1] ?? 0) + slope);
    for (let i = n - 2; i >= 0; i--) arr[i] = Math.min(arr[i] ?? 0, (arr[i + 1] ?? 0) + slope);
    for (let pass = 0; pass < 2; pass++) {
      let prev = arr[0] ?? 0;
      for (let i = 1; i < n - 1; i++) {
        const cur = arr[i] ?? 0;
        const sm = prev * 0.25 + cur * 0.5 + (arr[i + 1] ?? 0) * 0.25;
        prev = cur;
        arr[i] = Math.min(sm, cap[i] ?? 0);
      }
    }
    for (let i = 0; i < n; i++) {
      if ((arr[i] ?? 0) < 0.5) arr[i] = 0;
    }
    arr[n - 1] = 0;
    return arr;
  };

  const top = build(true, spec.armA);
  const side = build(false, spec.armB);
  const d0 = Math.min(top[0] ?? 0, side[0] ?? 0);
  const ja = Math.max(step, d0 * 1.25);
  const jb = Math.max(step, d0 * 1.25);
  const ya = sampleArray(top, ja, step);
  const xb = sampleArray(side, jb, step);
  // Smooth C1 fillet: tangent to the top arm at A and to the side arm at B (classic drift corner).
  let cx = xb;
  let cy = ya;
  // Fall back to a straight join if the bulge would crowd a contour.
  if (spec.zones.length > 0 && minSafeZoneDistance(cx, cy, spec.zones).dist < FRAME_DRIFT_MARGIN) {
    cx = (ja + xb) * 0.5;
    cy = (ya + jb) * 0.5;
  }
  return { step, top, side, join: { ja, ya, xb, jb, cx, cy } };
}

export function traceCornerProfilePath(ctx: CanvasRenderingContext2D, prof: CornerProfile): void {
  const { top, side, step, join } = prof;
  ctx.beginPath();
  ctx.moveTo(-2, -2);
  ctx.lineTo((top.length - 1) * step, -2);
  for (let i = top.length - 1; i >= 0; i--) {
    const s = i * step;
    if (s <= join.ja) break;
    ctx.lineTo(s, top[i] ?? 0);
  }
  ctx.lineTo(join.ja, join.ya);
  ctx.quadraticCurveTo(join.cx, join.cy, join.xb, join.jb);
  for (let i = 0; i < side.length; i++) {
    const s = i * step;
    if (s <= join.jb) continue;
    ctx.lineTo(side[i] ?? 0, s);
  }
  ctx.lineTo(-2, (side.length - 1) * step);
  ctx.closePath();
}

/** Inner contour only (never strokes along the card rim where the arm is 0px). */
export function traceCornerContour(
  ctx: CanvasRenderingContext2D,
  prof: CornerProfile,
  frac: number,
  inset: number,
  gate?: (s: number) => boolean,
): void {
  const { top, side, step, join } = prof;
  ctx.beginPath();
  let pen = false;
  for (let i = top.length - 1; i >= 0; i--) {
    const s = i * step;
    if (s <= join.ja) break;
    const raw = top[i] ?? 0;
    const th = raw * frac - inset;
    if (raw > 0.6 && th > 0.2 && (!gate || gate(s))) {
      if (pen) ctx.lineTo(s, th);
      else ctx.moveTo(s, th);
      pen = true;
    } else {
      pen = false;
    }
  }
  const fullContour = frac >= 0.999 && inset <= 0.01;
  if (fullContour && join.ya > 0.6 && join.xb > 0.6) {
    if (pen) ctx.lineTo(join.ja, join.ya);
    else ctx.moveTo(join.ja, join.ya);
    ctx.quadraticCurveTo(join.cx, join.cy, join.xb, join.jb);
    pen = true;
  } else {
    pen = false;
  }
  for (let i = 0; i < side.length; i++) {
    const s = i * step;
    if (s <= join.jb) continue;
    const raw = side[i] ?? 0;
    const th = raw * frac - inset;
    if (raw > 0.6 && th > 0.2 && (!gate || gate(s + 1000))) {
      if (pen) ctx.lineTo(th, s);
      else ctx.moveTo(th, s);
      pen = true;
    } else {
      pen = false;
    }
  }
}

export function makeCornerLayout(spec: CornerSpec, profile: CornerProfile): CornerLayout {
  return {
    spec,
    profile,
    leaves: [],
    petals: [],
    blossoms: [],
    buds: [],
    sprigLeaves: [],
    branches: [],
    blades: [],
    pebbles: [],
    shells: [],
  };
}

/**
 * First spot along the horizontal rim (scanning outward from the corner) where a small
 * object of radius `r` fits whole; small tucks cluster there, nestled against the control.
 */
export function findTuckStart(spec: CornerSpec, profile: CornerProfile, r: number): number {
  for (let s = spec.rad * 0.6; s < spec.armA - r; s += 3) {
    const th = sampleArray(profile.top, s, profile.step);
    if (th < r * 1.2) continue;
    const y = Math.max(r * 0.9, th * 0.45);
    if (
      fitsCardCorner(s, y, r, spec.rad) &&
      isAreaClearOfSafeZones(s, y, r, spec.zones, FRAME_OBJECT_MARGIN)
    ) {
      return s;
    }
  }
  return -1;
}

export const skyProbes = new WeakMap<SeasonalSkyEngine, () => SeasonalSkyProbe>();

export interface DriftPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  phase: number;
  sway: number;
  kind: number;
  tone: number;
  settle: number;
}

export interface FlyingPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  life: number;
  max: number;
  size: number;
  kind: number;
  tone: number;
  hue?: number | undefined;
  daisyTone?: number | undefined;
  petalCount?: number | undefined;
}

export const DRIFT_SETTLE_SEC = 1.15;
