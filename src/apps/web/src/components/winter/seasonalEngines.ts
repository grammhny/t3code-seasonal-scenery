/**
 * Pure Canvas 2D seasonal engines for Spring, Summer, and Fall (v2.1 illustrated pass).
 *
 * Art direction mirrors Winter: tangible stylized cartoon scenery resting on the
 * composer edge, with layered silhouettes, hand-shaped detail, grounded contact
 * shadows and clean shading. There are no glowing borders, haze boxes or bokeh orbs.
 *
 * - `drawSeasonalCardFrame`: illustrated corner tucks (fall leaf piles, a spring
 *   blossom sprig, a summer sand drift) whose silhouettes are shaped by the rounded
 *   composer control contours. Pile and drift edges come from allowed-thickness
 *   profiles that taper smoothly to 0px before reaching a control. Sprigs are steered
 *   by `safeZoneFlowField`, and every discrete object is placed whole, only where
 *   `isAreaClearOfSafeZones` holds. `punchOutSafeZones` is just a finishing fallback.
 * - `createSeasonalSkyEngine`: 116px composer-sky engines matching the `SnowEngine`
 *   lifecycle: grounded shoulder piles with a calm open center, a few gently drifting
 *   pieces, soft pointer interaction, dark & light themes, and `dt === 0` static
 *   reduced-motion parity.
 *
 * Zero DOM access and zero network calls.
 */

import {
  isAreaClearOfSafeZones,
  minSafeZoneDistance,
  punchOutSafeZones,
  safeZoneFalloffFactor,
  safeZoneFlowField,
  transformSafeZonesToCorner,
  type SafeZoneRect,
} from "./safeZoneGeometry";
import type { SeasonId } from "./seasonalStore";
import {
  MAX_FROST_RADIUS,
  clamp01,
  mulberry32,
  type CardFrostOptions,
  type RidgeSpec,
} from "./winterSceneryEngine";

export type NonWinterSeasonId = Exclude<SeasonId, "winter">;

export interface SeasonalCardFrameOptions extends CardFrostOptions {
  readonly isDark?: boolean | undefined;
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
  stepAndDraw(
    ctx: CanvasRenderingContext2D,
    nowSec: number,
    dt: number,
    isDark: boolean,
  ): void;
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

const TAU = Math.PI * 2;
const FAST_SWEEP_SPEED_PX_PER_SEC = 260;
/** Whole-object clearance from rounded control contours (stricter than the required 3px). */
const FRAME_OBJECT_MARGIN = 7;
/** Pile / drift silhouettes stay at least this far from rounded control contours. */
const FRAME_DRIFT_MARGIN = 6;
const FRAME_FEATHER_PX = 10;
const FLOW_INFLUENCE_PX = 36;
const PROFILE_STEP = 2;
const LEAF_BOUND = 1.14;
const PETAL_BOUND = 1.0;
const PEBBLE_BOUND = 1.3;
const SHELL_BOUND = 1.1;

/* ============================================================================
 * Small math helpers
 * ========================================================================== */

function smooth01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function bump(x: number, center: number, width: number): number {
  if (width <= 0) return 0;
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

function clampRange(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sampleArray(arr: Float32Array, s: number, step: number): number {
  if (arr.length === 0 || s < 0) return 0;
  const f = s / step;
  const i = Math.floor(f);
  if (i >= arr.length - 1) return arr[arr.length - 1] ?? 0;
  const t = f - i;
  return (arr[i] ?? 0) * (1 - t) + (arr[i + 1] ?? 0) * t;
}

function computeCornerDrop(rw: number, cornerR: number): Float32Array<ArrayBuffer> {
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

function computeEdgePad(cornerR: number): number {
  return Math.min(16, Math.max(8, Math.round(cornerR * 0.62)));
}

function ridgeTaper(i: number, len: number, edgePad: number): number {
  return clamp01((Math.min(i, len - 1 - i) - edgePad) / 22);
}

function pointerDtSec(nowSec: number, last: number | null, override: number | undefined): number {
  if (typeof override === "number" && override > 0) return override;
  if (last !== null) return Math.max(0.008, Math.min(0.08, nowSec - last));
  return 0.016;
}

interface ShoulderLayout {
  readonly lc: number;
  readonly rc: number;
  readonly wl: number;
  readonly wr: number;
  readonly scale: number;
}

/** Left / right shoulder anchors along the ridge, leaving a calm open center. */
function computeShoulders(len: number, edgePad: number): ShoulderLayout {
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

function shoulderHeight(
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

/* ============================================================================
 * Palettes
 * ========================================================================== */

interface LeafTone {
  readonly fill: string;
  readonly shade: string;
  readonly hi: string;
}

interface LeafInk {
  readonly vein: string;
  readonly rim: string;
  readonly shadow: string;
}

type LeafHue = readonly [LeafTone, LeafTone, LeafTone];

// rust / warm ochre / deep burgundy, each [shaded under-leaf, midtone, sunlit top]
const FALL_HUES: readonly LeafHue[] = [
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

const FALL_INK_DARK: LeafInk = {
  vein: "rgba(52,18,6,0.62)",
  rim: "rgba(26,8,3,0.78)",
  shadow: "rgba(0,0,0,0.42)",
};
const FALL_INK_LIGHT: LeafInk = {
  vein: "rgba(60,20,8,0.55)",
  rim: "rgba(74,26,10,0.62)",
  shadow: "rgba(70,32,12,0.2)",
};

function fallTone(hue: number, tone: number): LeafTone {
  const h = FALL_HUES[hue % FALL_HUES.length] ?? FALL_HUES[0];
  const fallback: LeafTone = { fill: "#b84a24", shade: "#7f2e14", hi: "#e0763f" };
  if (!h) return fallback;
  return h[Math.max(0, Math.min(2, tone))] ?? fallback;
}

interface PetalTone {
  readonly fill: string;
  readonly deep: string;
  readonly rim: string;
}

const PETALS_DARK: readonly PetalTone[] = [
  { fill: "#f3a6bf", deep: "#d9728f", rim: "rgba(132,40,74,0.62)" },
  { fill: "#f8c6d4", deep: "#e595ad", rim: "rgba(132,48,80,0.55)" },
  { fill: "#fbe8de", deep: "#efc3b8", rim: "rgba(128,78,70,0.55)" },
  { fill: "#e8829f", deep: "#c45878", rim: "rgba(110,26,56,0.66)" },
];
const PETALS_LIGHT: readonly PetalTone[] = [
  { fill: "#ec8fae", deep: "#cc5d80", rim: "rgba(128,34,68,0.62)" },
  { fill: "#f4b1c4", deep: "#dc7f9c", rim: "rgba(128,40,72,0.56)" },
  { fill: "#f7dccf", deep: "#e3b0a0", rim: "rgba(124,72,62,0.58)" },
  { fill: "#dc6f90", deep: "#b44a6c", rim: "rgba(104,22,50,0.66)" },
];

function petalTone(isDark: boolean, idx: number): PetalTone {
  const list = isDark ? PETALS_DARK : PETALS_LIGHT;
  return list[Math.abs(idx) % list.length] ?? { fill: "#f3a6bf", deep: "#d9728f", rim: "rgba(132,40,74,0.6)" };
}

/** Soft pastel daisy palettes: crisp white, blush pink, lavender, buttercup yellow, sky blue. */
const DAISY_DARK: readonly PetalTone[] = [
  { fill: "#f8f6f2", deep: "#ddd6cc", rim: "rgba(120,112,102,0.52)" },
  { fill: "#fbd1df", deep: "#e39ab4", rim: "rgba(138,62,92,0.52)" },
  { fill: "#dfd4fa", deep: "#b7a2e8", rim: "rgba(88,68,140,0.52)" },
  { fill: "#fcefbb", deep: "#e6c978", rim: "rgba(132,100,32,0.52)" },
  { fill: "#d2ebfa", deep: "#9ec9e6", rim: "rgba(56,96,132,0.52)" },
];
const DAISY_LIGHT: readonly PetalTone[] = [
  { fill: "#ffffff", deep: "#ded7ce", rim: "rgba(116,106,96,0.58)" },
  { fill: "#f5bed1", deep: "#db8ea9", rim: "rgba(132,54,84,0.58)" },
  { fill: "#cfbff5", deep: "#a38ad9", rim: "rgba(80,58,132,0.58)" },
  { fill: "#f7e296", deep: "#dab654", rim: "rgba(126,92,24,0.58)" },
  { fill: "#badcf5", deep: "#85b9df", rim: "rgba(48,86,124,0.58)" },
];

function daisyTone(isDark: boolean, idx: number): PetalTone {
  const list = isDark ? DAISY_DARK : DAISY_LIGHT;
  return list[Math.abs(idx) % list.length] ?? { fill: "#f8f6f2", deep: "#ddd6cc", rim: "rgba(120,112,102,0.52)" };
}

interface SpringInk {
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

const SPRING_DARK: SpringInk = {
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
const SPRING_LIGHT: SpringInk = {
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

interface SandPalette {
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

const SAND_DARK: SandPalette = {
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
const SAND_LIGHT: SandPalette = {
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

interface PebbleTone {
  readonly fill: string;
  readonly shade: string;
  readonly hi: string;
  readonly rim: string;
}

const PEBBLES: readonly PebbleTone[] = [
  { fill: "#8a8f94", shade: "#5f656b", hi: "#d0d4d8", rim: "rgba(40,44,48,0.7)" },
  { fill: "#a08a74", shade: "#6f5c4a", hi: "#e0d0be", rim: "rgba(60,44,30,0.7)" },
  { fill: "#6b6660", shade: "#46423e", hi: "#b4aea6", rim: "rgba(30,28,26,0.72)" },
];

function pebbleTone(idx: number): PebbleTone {
  return PEBBLES[Math.abs(idx) % PEBBLES.length] ?? {
    fill: "#8a8f94",
    shade: "#5f656b",
    hi: "#d0d4d8",
    rim: "rgba(40,44,48,0.7)",
  };
}

interface ShellTone {
  readonly fill: string;
  readonly hi: string;
  readonly rib: string;
  readonly rim: string;
}

const SCALLOP_TONE: ShellTone = {
  fill: "#f0a98f",
  hi: "#fbe6da",
  rib: "rgba(168,86,64,0.62)",
  rim: "rgba(118,56,40,0.72)",
};
const CONCH_TONE: ShellTone = {
  fill: "#efd8bc",
  hi: "#fff3e2",
  rib: "rgba(150,98,58,0.85)",
  rim: "rgba(108,70,40,0.75)",
};

/* ============================================================================
 * Hand-shaped motif drawing (leaves, petals, blossoms, grass, shells, pebbles)
 * ========================================================================== */

// Maple ring: [angle deg from tip (clockwise), radius, isSinus]
const MAPLE_RING: ReadonlyArray<readonly [number, number, boolean]> = [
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

const MAPLE_UNIT: ReadonlyArray<{ readonly x: number; readonly y: number; readonly sinus: boolean }> =
  MAPLE_RING.map(([deg, r, sinus]) => {
    const a = (deg * Math.PI) / 180;
    return { x: Math.sin(a) * r, y: -Math.cos(a) * r, sinus };
  });

function traceMaple(ctx: CanvasRenderingContext2D, s: number): void {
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
const OAK_LOBES: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0.34],
  [0.12, 0.5],
  [-0.26, 0.46],
  [-0.6, 0.3],
];

function traceOak(ctx: CanvasRenderingContext2D, s: number): void {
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

function traceLeafShape(ctx: CanvasRenderingContext2D, s: number, maple: boolean): void {
  if (maple) traceMaple(ctx, s);
  else traceOak(ctx, s);
}

function drawLeafShadow(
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
function drawLeaf(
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

function tracePetal(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.moveTo(0, s * 0.95);
  ctx.bezierCurveTo(-s * 0.9, s * 0.3, -s * 0.78, -s * 0.8, -s * 0.18, -s * 0.9);
  ctx.quadraticCurveTo(-s * 0.04, -s * 0.86, 0, -s * 0.64);
  ctx.quadraticCurveTo(s * 0.04, -s * 0.86, s * 0.18, -s * 0.9);
  ctx.bezierCurveTo(s * 0.78, -s * 0.8, s * 0.9, s * 0.3, 0, s * 0.95);
  ctx.closePath();
}

/** Crisp notched heart-shaped blossom petal with blush base, crease and rim. */
function drawPetal(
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
function drawBlossom(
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
function drawDaisy(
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
function drawDaisyPetal(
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
function drawBlade(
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

function drawBud(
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

function drawSprigLeaf(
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

function drawPebble(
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

function traceScallop(ctx: CanvasRenderingContext2D, s: number): void {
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
function drawScallop(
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
    const ang = -Math.PI * 0.86 + ((Math.PI * 0.72) * k) / 7;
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

function traceConch(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.moveTo(-s * 0.9, 0);
  ctx.quadraticCurveTo(-s * 0.85, -s * 0.8, 0, -s * 0.62);
  ctx.quadraticCurveTo(s * 0.75, -s * 0.42, s * 1.05, 0);
  ctx.quadraticCurveTo(s * 0.7, s * 0.5, 0, s * 0.62);
  ctx.quadraticCurveTo(-s * 0.85, s * 0.78, -s * 0.9, 0);
  ctx.closePath();
}

/** Tiny coiled spiral / conch shell (spire pointing +x). */
function drawConch(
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

function drawGroundShadow(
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
function fillRidgeMound(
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

interface SandSpeck {
  readonly u: number;
  readonly v: number;
  readonly size: number;
  readonly tone: number;
}

/** Deterministic fine sand-grain speckle LUT (shared by the berm and the frame drift). */
const SAND_SPECKS: readonly SandSpeck[] = (() => {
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

interface RippleSpec {
  readonly u: number;
  readonly depth: number;
  readonly half: number;
  readonly bend: number;
}

const BERM_RIPPLES: readonly RippleSpec[] = (() => {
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

/* ============================================================================
 * Card frame: contour-molded corner profiles
 * ========================================================================== */

interface FrameCornerConfig {
  readonly corner: "tr" | "bl";
  readonly armA: number;
  readonly armB: number;
  readonly armBFrac: number;
  readonly depth: number;
  readonly maxItems: number;
  readonly seed: number;
}

const FRAME_CORNERS: Readonly<Record<NonWinterSeasonId, readonly FrameCornerConfig[]>> = {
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

interface CornerSpec {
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

interface CornerJoin {
  readonly ja: number;
  readonly ya: number;
  readonly xb: number;
  readonly jb: number;
  readonly cx: number;
  readonly cy: number;
}

interface CornerProfile {
  readonly step: number;
  /** Thickness inward from the horizontal edge, sampled along local x. */
  readonly top: Float32Array;
  /** Thickness inward from the vertical edge, sampled along local y. */
  readonly side: Float32Array;
  readonly join: CornerJoin;
}

interface PlacedLeaf {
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

interface PlacedPetal {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rot: number;
  readonly flatten: number;
  readonly tone: number;
}

interface PlacedBlossom {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly rot: number;
  readonly tone: number;
}

interface PlacedBud {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly rot: number;
}

interface PlacedSprigLeaf {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rot: number;
}

interface SprigPoint {
  readonly x: number;
  readonly y: number;
  readonly a: number;
  readonly w: number;
}

interface PlacedBlade {
  readonly x: number;
  readonly h: number;
  readonly lean: number;
  readonly w: number;
  readonly layer: number;
}

interface PlacedPebble {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly rot: number;
  readonly tone: number;
}

interface PlacedShell {
  readonly x: number;
  readonly y: number;
  readonly s: number;
  readonly rot: number;
  readonly scallop: boolean;
}

interface CornerLayout {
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
function fitsCardCorner(x: number, y: number, r: number, rad: number): boolean {
  if (x < r * 0.85 || y < r * 0.85) return false;
  if (x < rad && y < rad) {
    return Math.hypot(rad - x, rad - y) + r * 0.85 <= rad;
  }
  return true;
}

/** Slides an object out of the clipped rounded-corner wedge so it rests whole inside the card. */
function nudgeIntoCardCorner(x: number, y: number, r: number, rad: number): { x: number; y: number } {
  if (x >= rad || y >= rad) return { x, y };
  const dx = x - rad;
  const dy = y - rad;
  const d = Math.hypot(dx, dy);
  const maxD = Math.max(0, rad - r * 0.85);
  if (d <= maxD || d < 1e-6) return { x, y };
  return { x: rad + (dx / d) * maxD, y: rad + (dy / d) * maxD };
}

/** Shrinks an object until it fits whole outside every rounded control contour. */
function fitClearRadius(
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

function armBaseThickness(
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
  const hummock = 1 + wave * (0.14 * Math.sin(u * 8.5 + phase) + 0.07 * Math.sin(u * 21 + phase * 1.9));
  return depth * body * hummock;
}

/** Largest thickness at arm position `s` that keeps the segment clear of every contour. */
function allowedArmThickness(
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

function buildCornerProfile(spec: CornerSpec): CornerProfile {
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
  if (
    spec.zones.length > 0 &&
    minSafeZoneDistance(cx, cy, spec.zones).dist < FRAME_DRIFT_MARGIN
  ) {
    cx = (ja + xb) * 0.5;
    cy = (ya + jb) * 0.5;
  }
  return { step, top, side, join: { ja, ya, xb, jb, cx, cy } };
}

function traceCornerProfilePath(ctx: CanvasRenderingContext2D, prof: CornerProfile): void {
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
function traceCornerContour(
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

function makeCornerLayout(spec: CornerSpec, profile: CornerProfile): CornerLayout {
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
function findTuckStart(spec: CornerSpec, profile: CornerProfile, r: number): number {
  for (let s = spec.rad * 0.6; s < spec.armA - r; s += 3) {
    const th = sampleArray(profile.top, s, profile.step);
    if (th < r * 1.2) continue;
    const y = Math.max(r * 0.9, th * 0.45);
    if (fitsCardCorner(s, y, r, spec.rad) && isAreaClearOfSafeZones(s, y, r, spec.zones, FRAME_OBJECT_MARGIN)) {
      return s;
    }
  }
  return -1;
}

/* ---------------------------- Fall: leaf piles ---------------------------- */

function layoutFallCorner(layout: CornerLayout): void {
  const { spec, profile } = layout;
  const rng = mulberry32(spec.seed * 977 + 31);
  const candidates = spec.hero ? 240 : 30;
  const total = Math.max(1, spec.armA + spec.armB);
  const sizeK = clampRange(spec.scale, 0.7, 1.05);
  const tuck = spec.hero ? -1 : findTuckStart(spec, profile, 4.2 * sizeK);
  if (!spec.hero && tuck < 0) return;
  for (let k = 0; k < candidates; k++) {
    // Draw all random values up front so layouts stay stable as `grow` animates.
    const rArm = rng();
    const rS = rng();
    const rV = rng();
    const rSz = rng();
    const rRot = rng();
    const rFl = rng();
    const rKind = rng();
    const rHue = rng();
    if (layout.leaves.length >= spec.maxItems) continue;
    const onTop = spec.hero ? rArm < spec.armA / total : true;
    const len = onTop ? spec.armA : spec.armB;
    const s = spec.hero ? Math.pow(rS, 1.45) * len : tuck + rS * 20 * sizeK;
    const th = sampleArray(onTop ? profile.top : profile.side, s, profile.step);
    if (th < (spec.hero ? 3 : 1.5)) continue;
    const fullness = clamp01(th / Math.max(1, spec.depth));
    // Leaves taper smaller where the pile thins around rounded control contours.
    const size0 = spec.hero
      ? (3.8 + 3.0 * rSz) * sizeK * (0.55 + 0.45 * fullness)
      : (4.0 + 1.6 * rSz) * sizeK;
    const r0 = size0 * LEAF_BOUND;
    const v = rV;
    // Whole leaf sits inside the pile: from resting against the rim up to the crest.
    const perp = r0 * 0.9 + v * Math.max(0, th - r0 * 0.5);
    if (perp - r0 * 0.4 > th) continue;
    const pt = nudgeIntoCardCorner(onTop ? s : perp, onTop ? perp : s, r0, spec.rad);
    const x = pt.x;
    const y = pt.y;
    const r = fitClearRadius(x, y, r0, 2.4, spec);
    if (r <= 0) continue;
    const ratio = clamp01(perp / Math.max(1, th));
    layout.leaves.push({
      x,
      y,
      size: r / LEAF_BOUND,
      rot: rRot * TAU,
      flatten: 0.62 + 0.34 * rFl,
      maple: rKind < 0.56,
      hue: rHue < 0.42 ? 0 : rHue < 0.76 ? 1 : 2,
      tone: ratio < 0.4 ? 0 : ratio < 0.7 ? 1 : 2,
      order: ratio,
    });
  }
  layout.leaves.sort((a, b) => a.order - b.order);
}

function renderFallCorner(
  ctx: CanvasRenderingContext2D,
  layout: CornerLayout,
  isDark: boolean,
  alphaMul: number,
): void {
  const { spec } = layout;
  const ink = isDark ? FALL_INK_DARK : FALL_INK_LIGHT;
  ctx.save();
  ctx.translate(spec.tx, spec.ty);
  ctx.scale(spec.sx, spec.sy);
  // Each leaf casts its own soft contact shadow onto the glass (no flat pile-shaped wash).
  for (const leaf of layout.leaves) {
    drawLeafShadow(ctx, leaf.x, leaf.y, leaf.size, leaf.rot, leaf.flatten, leaf.maple, ink.shadow, alphaMul);
    drawLeaf(
      ctx,
      leaf.x,
      leaf.y,
      leaf.size,
      leaf.rot,
      leaf.flatten,
      leaf.maple,
      fallTone(leaf.hue, leaf.tone),
      ink,
      alphaMul,
      leaf.tone === 2,
    );
  }
  ctx.restore();
}

/* ------------------------- Spring: blossom sprig -------------------------- */

const SPRIG_STEP = 3.5;

function growSprigBranch(
  x0: number,
  y0: number,
  a0: number,
  len: number,
  w0: number,
  spec: CornerSpec,
  curl: number,
  wigglePhase: number,
): SprigPoint[] {
  const pts: SprigPoint[] = [];
  if (len < 6) return pts;
  if (!isAreaClearOfSafeZones(x0, y0, w0 * 0.5 + 2.6, spec.zones, FRAME_OBJECT_MARGIN)) return pts;
  let x = x0;
  let y = y0;
  let a = a0;
  pts.push({ x, y, a, w: w0 });
  const n = Math.floor(len / SPRIG_STEP);
  const maxY = spec.armB + 8;
  const maxX = spec.armA + 12;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const w = Math.max(0.55, w0 * (1 - 0.72 * t));
    const hx = Math.cos(a);
    const hy = Math.sin(a);
    // Curve gracefully along rounded control contours.
    const flow = safeZoneFlowField(x, y, hx, hy, spec.zones, FLOW_INFLUENCE_PX);
    const blend = flow.strength * 0.8;
    const dx = hx * (1 - blend) + flow.dirX * blend;
    const dy = hy * (1 - blend) + flow.dirY * blend;
    const na = Math.atan2(dy, dx) + curl + Math.sin(i * 1.7 + wigglePhase) * 0.07;
    const nx = x + Math.cos(na) * SPRIG_STEP;
    const ny = y + Math.sin(na) * SPRIG_STEP;
    // Taper to a bud tip before reaching any control (bud radius ~2.6px of headroom).
    if (!isAreaClearOfSafeZones(nx, ny, w * 0.5 + 2.6, spec.zones, FRAME_OBJECT_MARGIN)) break;
    if (nx < 1.5 || ny < 1.5 || nx > maxX || ny > maxY) break;
    if (!fitsCardCorner(nx, ny, w, spec.rad)) break;
    x = nx;
    y = ny;
    a = na;
    pts.push({ x, y, a, w });
  }
  return pts;
}

function layoutSpringCorner(layout: CornerLayout): void {
  const { spec, profile } = layout;
  const rng = mulberry32(spec.seed * 613 + 5);
  const sk = clampRange(spec.scale, 0.7, 1.05);

  if (spec.hero) {
    const rStart = rng();
    const rAng = rng();
    const forkJitter = [rng(), rng(), rng()];
    const startX = spec.rad * 0.55 + (18 + rStart * 6) * sk;
    const main = growSprigBranch(
      startX,
      0.5,
      0.6 + (rAng - 0.5) * 0.12,
      spec.armA * 0.8,
      2.3 * sk,
      spec,
      -0.014,
      spec.seed,
    );
    if (main.length >= 3) {
      layout.branches.push(main);
      const forks = [0.3, 0.52, 0.74];
      for (let f = 0; f < forks.length; f++) {
        const idx = Math.floor((forks[f] ?? 0.5) * (main.length - 1));
        const p = main[idx];
        if (!p) continue;
        const side = f % 2 === 0 ? 1 : -1;
        const jitter = forkJitter[f] ?? 0.5;
        const remaining = (main.length - idx) * SPRIG_STEP;
        const sub = growSprigBranch(
          p.x,
          p.y,
          p.a + side * (0.72 + jitter * 0.24),
          remaining * 0.42 + 8 * sk,
          p.w * 0.72,
          spec,
          -side * 0.028,
          spec.seed + f * 3.1,
        );
        if (sub.length >= 3) layout.branches.push(sub);
      }
    }

    // Unopened bud at every tip (the sprig always ends in a bud before any control).
    for (const br of layout.branches) {
      const tip = br[br.length - 1];
      if (!tip) continue;
      const budR = 2.1 * sk;
      const bx = tip.x + Math.cos(tip.a) * budR * 0.7;
      const by = tip.y + Math.sin(tip.a) * budR * 0.7;
      const r = fitClearRadius(bx, by, budR * 1.05, 1.4, spec);
      if (r > 0) layout.buds.push({ x: bx, y: by, r, rot: tip.a });
    }

    // Blossoms & small leaves nestled beside the branch nodes.
    const blossomFracs = [0.2, 0.44, 0.66, 0.88];
    let flip = 1;
    for (let b = 0; b < layout.branches.length; b++) {
      const br = layout.branches[b];
      if (!br || br.length < 4) continue;
      const fracs = b === 0 ? blossomFracs : [0.62];
      for (const fr of fracs) {
        const p = br[Math.floor(fr * (br.length - 1))];
        if (!p) continue;
        const nx = -Math.sin(p.a) * flip;
        const ny = Math.cos(p.a) * flip;
        const r0 = (4.3 + ((b * 7 + fr * 13) % 1.2)) * sk;
        const cx = p.x + nx * r0 * 0.7;
        const cy = p.y + ny * r0 * 0.7;
        const r = fitClearRadius(cx, cy, r0, 2.2, spec);
        if (r > 0) {
          layout.blossoms.push({ x: cx, y: cy, r, rot: p.a + fr * 3, tone: (b + Math.round(fr * 10)) % 4 });
        }
        const lx = p.x - nx * 1.2;
        const ly = p.y - ny * 1.2;
        const leafSize = 4.2 * sk;
        const la = Math.atan2(-ny, -nx) + 0.5 * flip;
        const tipX = lx + Math.cos(la) * leafSize * 0.55;
        const tipY = ly + Math.sin(la) * leafSize * 0.55;
        if (fitClearRadius(tipX, tipY, leafSize * 0.6, leafSize * 0.6, spec) > 0) {
          layout.sprigLeaves.push({ x: lx, y: ly, size: leafSize, rot: la });
        }
        flip = -flip;
      }
    }
  }

  // Fallen petals resting along the rim, only where they fit whole.
  const petalCandidates = spec.hero ? 20 : 12;
  const total = Math.max(1, spec.armA + spec.armB);
  const petalTuck = spec.hero ? -1 : findTuckStart(spec, profile, 3.2 * sk);
  for (let k = 0; k < petalCandidates; k++) {
    const rArm = rng();
    const rS = rng();
    const rV = rng();
    const rSz = rng();
    const rRot = rng();
    const rFl = rng();
    const rTone = rng();
    if (layout.petals.length >= spec.maxItems) continue;
    if (!spec.hero && petalTuck < 0) continue;
    const onTop = spec.hero ? rArm < spec.armA / total : true;
    const len = onTop ? spec.armA : spec.armB;
    const s = spec.hero ? (0.12 + 0.88 * rS) * len : petalTuck + rS * 22 * sk;
    const th = sampleArray(onTop ? profile.top : profile.side, s, profile.step);
    if (th < (spec.hero ? 2.4 : 1.2)) continue;
    const size0 = spec.hero
      ? (2.8 + 1.3 * rSz) * sk * (0.6 + 0.4 * clamp01(th / Math.max(1, spec.depth)))
      : (3.2 + 0.9 * rSz) * sk;
    const perp = Math.max(size0 * 0.95, (0.3 + 0.5 * rV) * th);
    const x = onTop ? s : perp;
    const y = onTop ? perp : s;
    const r = fitClearRadius(x, y, size0 * PETAL_BOUND, 1.6, spec);
    if (r <= 0) continue;
    layout.petals.push({
      x,
      y,
      size: r / PETAL_BOUND,
      rot: rRot * TAU,
      flatten: 0.5 + 0.4 * rFl,
      tone: Math.floor(rTone * 4),
    });
  }

  if (!spec.hero) {
    // Tiny grass-blade tuck rising from the rim, shortened to mold around nearby controls.
    const bladeSeeds = [rng(), rng(), rng(), rng(), rng(), rng(), rng(), rng()];
    let clusterX = -1;
    for (let x = spec.rad * 0.75 + 6; x < spec.armA; x += 4) {
      if (isAreaClearOfSafeZones(x, 6 * sk, 1.4, spec.zones, FRAME_OBJECT_MARGIN)) {
        clusterX = x;
        break;
      }
    }
    if (clusterX > 0) {
      for (let b = 0; b < 4; b++) {
        const r1 = bladeSeeds[b * 2] ?? 0.5;
        const r2 = bladeSeeds[b * 2 + 1] ?? 0.5;
        const bx = clusterX + (b - 1.5) * 2.4 * sk;
        let h = (7 + r1 * 5) * sk;
        const lean = ((b - 1.5) * 1.4 + (r2 - 0.5) * 2) * sk;
        const w = (1.5 + r2 * 0.5) * sk;
        let fits = false;
        while (h >= 3.5 && !fits) {
          fits = true;
          for (let t = 0; t <= 4; t++) {
            const u = t / 4;
            const px = bx + lean * u * u;
            const py = h * u;
            if (
              !fitsCardCorner(px, Math.max(py, w), 0.6, spec.rad) ||
              !isAreaClearOfSafeZones(px, py, w * 0.5 * (1 - u) + 0.4, spec.zones, FRAME_OBJECT_MARGIN)
            ) {
              fits = false;
              break;
            }
          }
          if (!fits) h *= 0.8;
        }
        if (fits) layout.blades.push({ x: bx, h, lean, w, layer: b % 3 });
      }
    }
  }
}

function fillTaperedBranch(ctx: CanvasRenderingContext2D, br: readonly SprigPoint[]): void {
  ctx.beginPath();
  for (let i = 0; i < br.length; i++) {
    const p = br[i];
    if (!p) continue;
    const nx = -Math.sin(p.a) * p.w * 0.5;
    const ny = Math.cos(p.a) * p.w * 0.5;
    if (i === 0) ctx.moveTo(p.x + nx, p.y + ny);
    else ctx.lineTo(p.x + nx, p.y + ny);
  }
  for (let i = br.length - 1; i >= 0; i--) {
    const p = br[i];
    if (!p) continue;
    ctx.lineTo(p.x + Math.sin(p.a) * p.w * 0.5, p.y - Math.cos(p.a) * p.w * 0.5);
  }
  ctx.closePath();
  ctx.fill();
}

function renderSpringCorner(
  ctx: CanvasRenderingContext2D,
  layout: CornerLayout,
  isDark: boolean,
  alphaMul: number,
): void {
  const { spec } = layout;
  const ink = isDark ? SPRING_DARK : SPRING_LIGHT;
  ctx.save();
  ctx.translate(spec.tx, spec.ty);
  ctx.scale(spec.sx, spec.sy);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Branch: soft contact shadow, woody tapered body, then a fine sunlit highlight.
  for (const br of layout.branches) {
    ctx.save();
    ctx.translate(0.7, 1.0);
    ctx.globalAlpha = alphaMul;
    ctx.fillStyle = ink.shadow;
    fillTaperedBranch(ctx, br);
    ctx.restore();
    ctx.globalAlpha = alphaMul;
    ctx.fillStyle = ink.bark;
    fillTaperedBranch(ctx, br);
    ctx.globalAlpha = alphaMul * 0.65;
    ctx.strokeStyle = ink.barkHi;
    ctx.lineWidth = Math.max(0.35, (br[0]?.w ?? 1) * 0.28);
    ctx.beginPath();
    for (let i = 0; i < br.length; i++) {
      const p = br[i];
      if (!p) continue;
      const ox = Math.sin(p.a) * p.w * 0.22;
      const oy = -Math.cos(p.a) * p.w * 0.22;
      if (i === 0) ctx.moveTo(p.x + ox, p.y + oy);
      else ctx.lineTo(p.x + ox, p.y + oy);
    }
    ctx.stroke();
  }

  for (const lf of layout.sprigLeaves) {
    drawSprigLeaf(ctx, lf.x, lf.y, lf.size, lf.rot, ink, alphaMul * 0.95);
  }
  for (const bd of layout.buds) {
    drawBud(ctx, bd.x, bd.y, bd.r / 1.05, bd.rot, ink, alphaMul);
  }

  // Grass tuck (back to front layers).
  for (let layer = 0; layer < 3; layer++) {
    ctx.globalAlpha = alphaMul;
    for (const bl of layout.blades) {
      if (bl.layer !== layer) continue;
      drawBlade(ctx, bl.x, 0, -bl.h, bl.lean, bl.w, ink.grass[layer] ?? ink.grass[1]);
    }
  }

  for (const pt of layout.petals) {
    ctx.save();
    ctx.globalAlpha = alphaMul * 0.5;
    ctx.fillStyle = ink.shadow;
    ctx.beginPath();
    ctx.ellipse(pt.x + 0.6, pt.y + 0.9, pt.size * 0.62, pt.size * 0.5, pt.rot, 0, TAU);
    ctx.fill();
    ctx.restore();
    drawPetal(ctx, pt.x, pt.y, pt.size, pt.rot, pt.flatten, petalTone(isDark, pt.tone), alphaMul);
  }

  for (const bl of layout.blossoms) {
    ctx.globalAlpha = alphaMul * 0.55;
    ctx.fillStyle = ink.shadow;
    ctx.beginPath();
    ctx.arc(bl.x + 0.7, bl.y + 1.0, bl.r * 0.78, 0, TAU);
    ctx.fill();
    drawBlossom(ctx, bl.x, bl.y, bl.r, bl.rot, petalTone(isDark, bl.tone), ink, alphaMul);
  }
  ctx.restore();
}

/* ---------------------------- Summer: sand drift -------------------------- */

function layoutSummerCorner(layout: CornerLayout): void {
  const { spec, profile } = layout;
  const rng = mulberry32(spec.seed * 389 + 17);
  const sk = clampRange(spec.scale, 0.7, 1.05);
  const rRot = [rng(), rng(), rng()];
  const tryPebble = (onTop: boolean, frac: number, maxR: number, tone: number, rot: number): void => {
    if (layout.pebbles.length + layout.shells.length >= spec.maxItems) return;
    const len = onTop ? spec.armA : spec.armB;
    const s = frac * len;
    const th = sampleArray(onTop ? profile.top : profile.side, s, profile.step);
    if (th < 4) return;
    const r0 = Math.min(maxR * sk, th * 0.34);
    const perp = Math.max(th * 0.52, r0 * PEBBLE_BOUND * 0.9);
    const x = onTop ? s : perp;
    const y = onTop ? perp : s;
    const rb = fitClearRadius(x, y, r0 * PEBBLE_BOUND, 1.8, spec);
    if (rb <= 0) return;
    layout.pebbles.push({ x, y, r: rb / PEBBLE_BOUND, rot: rot * Math.PI, tone });
  };
  const tryShell = (onTop: boolean, frac: number, maxS: number, rot: number): void => {
    if (layout.pebbles.length + layout.shells.length >= spec.maxItems) return;
    const len = onTop ? spec.armA : spec.armB;
    const s = frac * len;
    const th = sampleArray(onTop ? profile.top : profile.side, s, profile.step);
    if (th < 5) return;
    const s0 = Math.min(maxS * sk, th * 0.4);
    const perp = Math.max(th * 0.5, s0 * SHELL_BOUND * 0.9);
    const x = onTop ? s : perp;
    const y = onTop ? perp : s;
    const rb = fitClearRadius(x, y, s0 * SHELL_BOUND, 2.2, spec);
    if (rb <= 0) return;
    layout.shells.push({ x, y, s: rb / SHELL_BOUND, rot: (rot - 0.5) * 0.8, scallop: true });
  };
  if (spec.hero) {
    tryShell(true, 0.2, 4.6, rRot[0] ?? 0.5);
    tryPebble(false, 0.28, 3.4, 1, rRot[1] ?? 0.3);
    tryPebble(true, 0.34, 2.6, 0, rRot[2] ?? 0.6);
  } else {
    tryPebble(true, 0.62, 2.4, 2, rRot[0] ?? 0.4);
  }
}

function renderSummerCorner(
  ctx: CanvasRenderingContext2D,
  layout: CornerLayout,
  isDark: boolean,
  alphaMul: number,
): void {
  const { spec, profile } = layout;
  const pal = isDark ? SAND_DARK : SAND_LIGHT;
  ctx.save();
  ctx.translate(spec.tx, spec.ty);
  ctx.scale(spec.sx, spec.sy);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Soft contact shadow just past the sculpted contour.
  ctx.save();
  ctx.translate(0.8, 1.0);
  traceCornerProfilePath(ctx, profile);
  ctx.globalAlpha = alphaMul * (isDark ? 0.4 : 0.16);
  ctx.fillStyle = `rgb(${pal.shadowRgb})`;
  ctx.fill();
  ctx.restore();

  // Sand body.
  traceCornerProfilePath(ctx, profile);
  ctx.globalAlpha = alphaMul;
  ctx.fillStyle = pal.mid;
  ctx.fill();

  ctx.save();
  traceCornerProfilePath(ctx, profile);
  ctx.clip();
  // Toasted umber shading where the sand is packed against the rim.
  const shadeDepth = Math.max(4, spec.depth * 0.85);
  const gTop = ctx.createLinearGradient(0, 0, 0, shadeDepth);
  gTop.addColorStop(0, `rgba(${pal.baseRgb},0.85)`);
  gTop.addColorStop(1, `rgba(${pal.baseRgb},0)`);
  ctx.fillStyle = gTop;
  ctx.beginPath();
  ctx.rect(0, -2, spec.armA + 6, shadeDepth + 2);
  ctx.fill();
  const gSide = ctx.createLinearGradient(0, 0, shadeDepth, 0);
  gSide.addColorStop(0, `rgba(${pal.baseRgb},0.85)`);
  gSide.addColorStop(1, `rgba(${pal.baseRgb},0)`);
  ctx.fillStyle = gSide;
  ctx.beginPath();
  ctx.rect(-2, 0, shadeDepth + 2, spec.armB + 6);
  ctx.fill();
  // Sunlit cream crest band.
  traceCornerContour(ctx, profile, 1, 0);
  ctx.strokeStyle = pal.crest;
  ctx.globalAlpha = alphaMul * 0.85;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  // Wind ripples parallel to the crest.
  const phase = spec.seed * 0.9;
  traceCornerContour(ctx, profile, 0.56, 0, (s) => Math.sin(s * 0.11 + phase) > 0.25);
  ctx.strokeStyle = pal.ripple;
  ctx.globalAlpha = alphaMul;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  traceCornerContour(ctx, profile, 0.56, 0.9, (s) => Math.sin(s * 0.11 + phase) > 0.25);
  ctx.strokeStyle = pal.rippleHi;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  // Deterministic fine sand-grain speckles (batched per tone).
  for (let tone = 0; tone < 3; tone++) {
    ctx.beginPath();
    let any = false;
    for (let i = 0; i < SAND_SPECKS.length; i++) {
      const sp = SAND_SPECKS[i];
      if (!sp || sp.tone !== tone) continue;
      const onTop = i % 3 !== 0;
      const len = onTop ? spec.armA : spec.armB;
      const s = sp.u * len;
      const th = sampleArray(onTop ? profile.top : profile.side, s, profile.step);
      if (th < 2) continue;
      const d = 0.6 + sp.v * (th - 1.4);
      const x = onTop ? s : d;
      const y = onTop ? d : s;
      ctx.rect(x, y, sp.size * 0.8, sp.size * 0.8);
      any = true;
    }
    if (any) {
      ctx.fillStyle = pal.speck[tone] ?? pal.speck[0];
      ctx.globalAlpha = alphaMul;
      ctx.fill();
    }
  }
  ctx.restore();

  // Crisp outline + sunlit crest line for legibility in both themes.
  traceCornerContour(ctx, profile, 1, 0);
  ctx.globalAlpha = alphaMul;
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  traceCornerContour(ctx, profile, 1, 0.9);
  ctx.strokeStyle = pal.crestLine;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  for (const pb of layout.pebbles) {
    ctx.globalAlpha = alphaMul * 0.45;
    ctx.fillStyle = `rgb(${pal.shadowRgb})`;
    ctx.beginPath();
    ctx.ellipse(pb.x + 0.6, pb.y + 0.9, pb.r * 1.2, pb.r * 0.7, pb.rot, 0, TAU);
    ctx.fill();
    drawPebble(ctx, pb.x, pb.y, pb.r, pb.rot, pebbleTone(pb.tone), alphaMul);
  }
  for (const sh of layout.shells) {
    ctx.globalAlpha = alphaMul * 0.45;
    ctx.fillStyle = `rgb(${pal.shadowRgb})`;
    ctx.beginPath();
    ctx.ellipse(sh.x + 0.6, sh.y + 1.0, sh.s * 0.9, sh.s * 0.6, sh.rot, 0, TAU);
    ctx.fill();
    drawScallop(ctx, sh.x, sh.y, sh.s, sh.rot, SCALLOP_TONE, alphaMul);
  }
  ctx.restore();
}

/* ----------------------------- Frame assembly ----------------------------- */

function computeSeasonalFrameLayouts(
  season: NonWinterSeasonId,
  options: SeasonalCardFrameOptions,
): CornerLayout[] {
  const {
    width,
    height,
    grow,
    topRightRadius = 20,
    bottomLeftRadius = 20,
    safeZones = [],
  } = options;
  if (grow < 0.01 || width <= 0 || height <= 0) return [];
  const scale = Math.min(1, (width * 0.92) / MAX_FROST_RADIUS);
  if (scale <= 0.05) return [];
  const g = clamp01(grow);
  // Typing melt curve: corner tucks recede smoothly (arms shorten, piles flatten).
  const ext = 0.42 + 0.58 * smooth01(g);
  const depthK = 0.55 + 0.45 * g;
  const out: CornerLayout[] = [];
  for (const cfg of FRAME_CORNERS[season]) {
    const isTR = cfg.corner === "tr";
    const tx = isTR ? width : 0;
    const ty = isTR ? 0 : height;
    const sx = isTR ? -1 : 1;
    const sy = isTR ? 1 : -1;
    const armA = Math.min(width * 0.45, cfg.armA * scale * ext);
    const armB = Math.max(0, Math.min(height - 8, height * cfg.armBFrac, cfg.armB * scale * ext));
    const depth = Math.min(height * 0.3, cfg.depth * scale * depthK);
    if (armA < 8 || depth < 1) continue;
    const zones = transformSafeZonesToCorner(safeZones, tx, ty, sx, sy, Math.max(armA, armB) + 40, 24);
    const spec: CornerSpec = {
      tx,
      ty,
      sx,
      sy,
      rad: Math.max(1, isTR ? topRightRadius : bottomLeftRadius),
      armA,
      armB,
      depth,
      scale,
      seed: cfg.seed,
      maxItems: cfg.maxItems,
      hero: isTR,
      zones,
    };
    const layout = makeCornerLayout(spec, buildCornerProfile(spec));
    if (season === "fall") layoutFallCorner(layout);
    else if (season === "spring") layoutSpringCorner(layout);
    else layoutSummerCorner(layout);
    out.push(layout);
  }
  return out;
}

/**
 * Card-space placements of every illustrated object the frame would draw
 * (used by tests / verification to prove nothing touches a control contour).
 */
export function layoutSeasonalCardFrame(
  season: NonWinterSeasonId,
  options: SeasonalCardFrameOptions,
): SeasonalFramePlacement[] {
  const out: SeasonalFramePlacement[] = [];
  for (const layout of computeSeasonalFrameLayouts(season, options)) {
    const { tx, ty, sx, sy } = layout.spec;
    const push = (kind: SeasonalFramePlacementKind, x: number, y: number, r: number): void => {
      out.push({ kind, x: tx + sx * x, y: ty + sy * y, r });
    };
    for (const l of layout.leaves) push("leaf", l.x, l.y, l.size * LEAF_BOUND);
    for (const p of layout.petals) push("petal", p.x, p.y, p.size * PETAL_BOUND);
    for (const b of layout.blossoms) push("blossom", b.x, b.y, b.r);
    for (const b of layout.buds) push("bud", b.x, b.y, b.r);
    for (const lf of layout.sprigLeaves) {
      push(
        "sprig-leaf",
        lf.x + Math.cos(lf.rot) * lf.size * 0.55,
        lf.y + Math.sin(lf.rot) * lf.size * 0.55,
        lf.size * 0.6,
      );
    }
    for (const br of layout.branches) {
      for (const p of br) push("twig", p.x, p.y, p.w * 0.5);
    }
    for (const bl of layout.blades) {
      for (let t = 0; t <= 4; t++) {
        const u = t / 4;
        push("blade", bl.x + bl.lean * u * u, bl.h * u, bl.w * 0.5 * (1 - u) + 0.4);
      }
    }
    for (const pb of layout.pebbles) push("pebble", pb.x, pb.y, pb.r * PEBBLE_BOUND);
    for (const sh of layout.shells) push("shell", sh.x, sh.y, sh.s * SHELL_BOUND);
    const { top, side, step, join } = layout.profile;
    for (let i = 0; i < top.length; i++) {
      const th = top[i] ?? 0;
      if (th > 0.4) push("drift", i * step, th, 0);
    }
    for (let i = 0; i < side.length; i++) {
      const th = side[i] ?? 0;
      if (th > 0.4) push("drift", th, i * step, 0);
    }
    if (join.ya > 0.4 || join.xb > 0.4) push("drift", join.cx, join.cy, 0);
  }
  return out;
}

export function drawSeasonalCardFrame(
  season: NonWinterSeasonId,
  options: SeasonalCardFrameOptions,
): void {
  const { ctx, width, height, grow, isDark = true, safeZones = [] } = options;
  ctx.clearRect(0, 0, width, height);
  if (grow < 0.01 || width <= 0 || height <= 0) return;

  const alphaMul = clamp01(0.62 + 0.38 * grow);
  const layouts = computeSeasonalFrameLayouts(season, options);
  ctx.save();
  for (const layout of layouts) {
    if (season === "fall") renderFallCorner(ctx, layout, isDark, alphaMul);
    else if (season === "spring") renderSpringCorner(ctx, layout, isDark, alphaMul);
    else renderSummerCorner(ctx, layout, isDark, alphaMul);
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // Finishing safety fallback only: the artwork is already shaped around every contour.
  if (safeZones.length > 0) {
    punchOutSafeZones(ctx, safeZones, FRAME_FEATHER_PX);
  }
}

/* ============================================================================
 * Seasonal Sky Engines
 * ========================================================================== */

const skyProbes = new WeakMap<SeasonalSkyEngine, () => SeasonalSkyProbe>();

export function probeSeasonalSkyEngine(engine: SeasonalSkyEngine): SeasonalSkyProbe | null {
  const fn = skyProbes.get(engine);
  return fn ? fn() : null;
}

/* ----------------------------------------------------------------------------
 * Fall: continuous accumulating leaf layer across the ridge (raking + sweeping)
 * -------------------------------------------------------------------------- */

interface SettledLeaf {
  lx: number;
  lift: number;
  readonly size: number;
  rot: number;
  readonly flatten: number;
  readonly maple: boolean;
  readonly hue: number;
  readonly tone: number;
  nudgeX: number;
  nudgeRot: number;
  vX: number;
  vRot: number;
}

interface DriftPiece {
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

interface FlyingPiece {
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

const FALL_DRIFT_COUNT = 12;
const FALL_MAX_GUSTS = 44;
const FALL_MAX_SETTLED = 280;
const FALL_MAX_HEIGHT = 20;
const DRIFT_SETTLE_SEC = 1.15;

function buildFallPile(len: number, edgePad: number, sh: ShoulderLayout, pile: Float32Array): SettledLeaf[] {
  const rng = mulberry32(991);
  const out: SettledLeaf[] = [];
  if (len <= edgePad * 2 + 40) return out;
  const span = len - edgePad * 2;
  // Continuous overlapping leaf carpet across the full composer edge.
  const carpetCount = Math.max(48, Math.min(130, Math.round(span * 0.2)));
  for (let k = 0; k < carpetCount; k++) {
    const u = (k + 0.15 + rng() * 0.7) / carpetCount;
    const lx = edgePad + 4 + u * (span - 8);
    const h = pile[Math.round(lx)] ?? 0;
    if (h < 1.2) continue;
    const v = rng();
    const size = (4.2 + 2.2 * rng()) * (0.76 + 0.26 * clamp01(h / 12));
    const flatten = 0.42 + 0.38 * rng();
    const rH = rng();
    out.push({
      lx,
      lift: Math.max(1.2, Math.min(h * 0.94, v * h * 0.9)),
      size,
      rot: (rng() - 0.5) * 2.8,
      flatten,
      maple: rng() < 0.58,
      hue: rH < 0.42 ? 0 : rH < 0.76 ? 1 : 2,
      tone: v < 0.35 ? 0 : v < 0.72 ? 1 : 2,
      nudgeX: 0,
      nudgeRot: 0,
      vX: 0,
      vRot: 0,
    });
  }
  // Extra lush volume stacked onto both shoulders.
  const sides = [
    { c: sh.lc + sh.wl * 0.35, w: sh.wl },
    { c: sh.rc - sh.wr * 0.35, w: sh.wr },
  ];
  for (const side of sides) {
    const n = Math.round(70 * sh.scale);
    const peak = Math.max(1, ...Array.from({ length: 9 }, (_, j) => pile[Math.round(side.c + (j - 4) * side.w * 0.3)] ?? 0));
    for (let k = 0; k < n; k++) {
      const g = (rng() * 2 - 1) * 2.4;
      const rAcc = rng();
      const rV = rng();
      const rS = rng();
      const rR = rng();
      const rF = rng();
      const rK = rng();
      const rH = rng();
      const lx = side.c + g * side.w;
      if (lx < edgePad + 5 || lx > len - edgePad - 6) continue;
      const h = pile[Math.round(lx)] ?? 0;
      if (h < 3.0 || rAcc > h / peak) continue;
      const v = rV;
      const size = (4.6 + 2.3 * rS) * (0.76 + 0.24 * clamp01(h / 12));
      const flatten = 0.48 + 0.42 * rF;
      out.push({
        lx,
        lift: Math.max(size * flatten * 0.48, v * h * 0.94),
        size,
        rot: (rR - 0.5) * 2.6,
        flatten,
        maple: rK < 0.58,
        hue: rH < 0.42 ? 0 : rH < 0.76 ? 1 : 2,
        tone: v < 0.36 ? 0 : v < 0.7 ? 1 : 2,
        nudgeX: 0,
        nudgeRot: 0,
        vX: 0,
        vRot: 0,
      });
    }
  }
  out.sort((a, b) => a.lift - b.lift);
  if (out.length > FALL_MAX_SETTLED) {
    out.splice(0, out.length - FALL_MAX_SETTLED);
  }
  return out;
}

function createFallSkyEngine(): SeasonalSkyEngine {
  const rng = mulberry32(307);
  let W = 0;
  let H = 0;
  let ridge: RidgeSpec = { x: 0, y: 0, w: 0 };
  let edgePad = 16;
  let len = 0;
  let cornerDrop = new Float32Array(0);
  let leafCur = new Float32Array(0);
  let leafTarget = new Float32Array(0);
  let shoulders = computeShoulders(0, 16);
  let settled: SettledLeaf[] = [];
  const drift: DriftPiece[] = [];
  const gusts: FlyingPiece[] = [];
  let lastPointerTimeSec: number | null = null;
  let lastGustAt = -10;
  let bodyGrad: CanvasGradient | null = null;
  let bodyGradKey = "";
  let bodyGradCtx: CanvasRenderingContext2D | null = null;

  function baseY(lx: number): number {
    const i = Math.max(0, Math.min(len - 1, Math.round(lx)));
    return ridge.y + (cornerDrop[i] ?? 0);
  }
  function leafAt(lx: number): number {
    const i = Math.round(lx);
    return i >= 0 && i < len ? (leafCur[i] ?? 0) : 0;
  }

  function respawnDrift(d: DriftPiece, initial: boolean): void {
    d.x = ridge.x + edgePad + rng() * Math.max(1, len - edgePad * 2);
    d.y = initial ? 8 + rng() * Math.max(10, ridge.y - 34) : -10 - rng() * 58;
    d.vx = (rng() - 0.5) * 8;
    d.vy = 11 + rng() * 8;
    d.rot = rng() * TAU;
    d.vRot = (rng() - 0.5) * 1.6;
    d.size = 4.4 + rng() * 1.5;
    d.phase = rng() * TAU;
    d.sway = 0.75 + rng() * 0.65;
    d.kind = rng() < 0.6 ? 1 : 0;
    d.tone = Math.floor(rng() * 3);
    d.settle = -1;
  }

  function initDrift(): void {
    drift.length = 0;
    for (let i = 0; i < FALL_DRIFT_COUNT; i++) {
      const d: DriftPiece = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        vRot: 0,
        size: 4.5,
        phase: 0,
        sway: 1,
        kind: 1,
        tone: 0,
        settle: -1,
      };
      respawnDrift(d, true);
      drift.push(d);
    }
  }

  function spawnGust(
    x: number,
    y: number,
    dir: number,
    strength: number,
    maple?: boolean,
    hue?: number,
    size?: number,
  ): void {
    if (gusts.length >= FALL_MAX_GUSTS) return;
    const toneVal = typeof hue === "number" ? hue : Math.floor(rng() * 3);
    gusts.push({
      x,
      y,
      vx: dir * (22 + rng() * 36) * strength,
      vy: -(16 + rng() * 24) * strength,
      rot: rng() * TAU,
      vRot: (rng() - 0.5) * 6.5,
      life: 0,
      max: 1.05 + rng() * 0.65,
      size: typeof size === "number" ? size : 4.2 + rng() * 1.5,
      kind: typeof maple === "boolean" ? (maple ? 1 : 0) : rng() < 0.58 ? 1 : 0,
      tone: toneVal,
      hue: toneVal,
    });
  }

  function depositLandedLeaf(d: DriftPiece, lx: number): void {
    const cx = Math.round(lx);
    const peakGain = 0.58 + rng() * 0.36;
    for (let dx = -14; dx <= 14; dx++) {
      const xi = cx + dx;
      if (xi < edgePad || xi >= len - edgePad) continue;
      const g = Math.exp((-dx * dx) / 56);
      const cap = FALL_MAX_HEIGHT * ridgeTaper(xi, len, edgePad);
      leafCur[xi] = Math.min(cap, (leafCur[xi] ?? 0) + peakGain * g);
    }
    const clampedLx = clampRange(lx, edgePad + 4, len - edgePad - 5);
    const localH = leafAt(clampedLx);
    settled.push({
      lx: clampedLx,
      lift: Math.max(2.0, localH * 0.88),
      size: d.size,
      rot: d.rot,
      flatten: 0.48 + rng() * 0.28,
      maple: d.kind === 1,
      hue: d.tone,
      tone: localH > 9 ? 2 : 1,
      nudgeX: 0,
      nudgeRot: 0,
      vX: 0,
      vRot: 0,
    });
    if (settled.length > FALL_MAX_SETTLED) {
      let removeIdx = 0;
      let minLift = settled[0]?.lift ?? 0;
      for (let i = 1; i < settled.length - 20; i++) {
        const lf = settled[i];
        if (lf && lf.lift < minLift) {
          minLift = lf.lift;
          removeIdx = i;
        }
      }
      settled.splice(removeIdx, 1);
    }
  }

  function randomPileX(): number {
    return edgePad + 10 + rng() * Math.max(1, len - edgePad * 2 - 20);
  }

  const engine: SeasonalSkyEngine = {
    season: "fall",
    resize(w, h, rSpec) {
      W = w;
      H = h;
      ridge = rSpec;
      const rPx = rSpec.cornerRadiusPx ?? 20;
      edgePad = computeEdgePad(rPx);
      const rw = Math.max(2, Math.round(ridge.w));
      if (rw !== len || cornerDrop.length !== rw) {
        len = rw;
        cornerDrop = computeCornerDrop(rw, rPx);
        shoulders = computeShoulders(len, edgePad);
        leafTarget = new Float32Array(len);
        leafCur = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const taper = ridgeTaper(i, len, edgePad);
          const carpet = 4.6 + 0.65 * Math.sin(i * 0.045 + 0.8) + 0.35 * Math.sin(i * 0.14 + 2.3);
          const mound = shoulderHeight(i, shoulders, 7.6, 9.2, 1);
          const t = (carpet + mound) * taper;
          leafTarget[i] = t;
          leafCur[i] = t;
        }
        settled = buildFallPile(len, edgePad, shoulders, leafTarget);
        bodyGrad = null;
      }
      if (drift.length === 0 && W > 0 && H > 0) initDrift();
    },
    resetPointerTracking() {
      lastPointerTimeSec = null;
    },
    handlePointerMove(localX, localY, dx, dy, isDragging, nowSec, dtOverrideSec) {
      if (len <= edgePad * 2) return false;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.25) return false;
      const dtSec = pointerDtSec(nowSec, lastPointerTimeSec, dtOverrideSec);
      lastPointerTimeSec = nowSec;
      const isFast = dist / dtSec >= FAST_SWEEP_SPEED_PX_PER_SEC;
      const dir = dx >= 0 ? 1 : -1;
      let touched = false;

      for (const d of drift) {
        if (d.settle >= 0) continue;
        const dd = Math.hypot(d.x - localX, d.y - localY);
        if (dd < 50) {
          const inf = 1 - dd / 50;
          d.vx += clampRange(dx * (isFast ? 4.2 : 1.8), -95, 95) * inf;
          if (isFast) d.vy = Math.max(-24, d.vy - 14 * inf);
          d.vRot += dir * inf * 2.1;
          touched = true;
        }
      }

      if (localY < ridge.y - 30 || localY > ridge.y + 10) return touched;

      const rx = Math.round(localX - ridge.x);
      if (rx < edgePad || rx >= len - edgePad) return touched;

      const R = isFast ? 30 : 20;
      let moved = 0;
      for (let off = -R; off <= R; off++) {
        const xi = rx + off;
        if (xi < edgePad || xi >= len - edgePad) continue;
        const k = Math.cos((off / R) * (Math.PI / 2));
        const cur = leafCur[xi] ?? 0;
        const take = isFast
          ? cur * Math.min(0.72, 0.56 * k * k)
          : Math.min(Math.max(0, cur - 0.6), cur * (isDragging ? 0.3 : 0.18) * k * k);
        if (take > 0.005) {
          leafCur[xi] = cur - take;
          moved += take;
        }
      }

      if (isFast) {
        let swept = 0;
        for (let i = settled.length - 1; i >= 0; i--) {
          const leaf = settled[i];
          if (!leaf) continue;
          const wy = baseY(leaf.lx) - leaf.lift;
          const dd = Math.hypot(ridge.x + leaf.lx - localX, (wy - localY) * 0.72);
          if (dd >= R + 2) continue;
          settled.splice(i, 1);
          swept++;
          if (swept <= 6) {
            spawnGust(
              ridge.x + leaf.lx,
              wy,
              dir,
              0.9 + rng() * 0.45,
              leaf.maple,
              leaf.hue,
              leaf.size,
            );
          }
          touched = true;
        }
        if (moved > 0.02) {
          touched = true;
          if (swept === 0 && nowSec - lastGustAt > 0.05) {
            lastGustAt = nowSec;
            const lx = localX - ridge.x;
            spawnGust(localX, baseY(lx) - leafAt(lx) * 0.75, dir, 1.0);
          }
        }
      } else {
        // Slow cursor rake: carry leaf mass ahead into a taller pile and slide nearby leaves.
        if (moved > 0.02) {
          touched = true;
          const center = rx + dir * R * 0.85;
          const sigma = 6.5;
          let sumW = 0;
          for (let off = -14; off <= 14; off++) {
            const xi = Math.round(center + off);
            if (xi < edgePad || xi >= len - edgePad) continue;
            sumW += Math.exp((-off * off) / (2 * sigma * sigma));
          }
          if (sumW > 0) {
            for (let off = -14; off <= 14; off++) {
              const xi = Math.round(center + off);
              if (xi < edgePad || xi >= len - edgePad) continue;
              const wgt = Math.exp((-off * off) / (2 * sigma * sigma)) / sumW;
              const cap = FALL_MAX_HEIGHT * ridgeTaper(xi, len, edgePad);
              leafCur[xi] = Math.min(cap, (leafCur[xi] ?? 0) + moved * 0.92 * wgt);
            }
          }
        }
        for (const leaf of settled) {
          const wy = baseY(leaf.lx) - leaf.lift;
          const dd = Math.hypot(ridge.x + leaf.lx - localX, (wy - localY) * 0.7);
          if (dd >= R) continue;
          const inf = 1 - dd / R;
          leaf.lx = clampRange(leaf.lx + clampRange(dx, -10, 10) * 0.35 * inf, edgePad + 4, len - edgePad - 5);
          leaf.lift = Math.min(Math.max(1.2, leafAt(leaf.lx) * 0.96), leaf.lift + 0.35 * inf);
          leaf.vX += clampRange(dx, -36, 36) * 2.8 * inf;
          leaf.vRot += dir * 1.4 * inf;
          touched = true;
        }
      }
      return touched;
    },
    puff(count, retain = 0.7) {
      if (len <= edgePad * 2) return;
      const keep = clamp01(retain);
      for (let i = edgePad; i < len - edgePad; i++) {
        const cur = leafCur[i] ?? 0;
        const tgt = leafTarget[i] ?? 0;
        if (cur > tgt) leafCur[i] = tgt + (cur - tgt) * keep;
      }
      const n = Math.max(1, Math.min(12, count));
      for (let i = 0; i < n; i++) {
        const lx = randomPileX();
        spawnGust(ridge.x + lx, baseY(lx) - leafAt(lx) * 0.8, rng() < 0.5 ? -1 : 1, 0.85);
      }
    },
    clearPuffs() {
      gusts.length = 0;
    },
    hasActivePuffs() {
      return gusts.length > 0;
    },
    reset() {
      gusts.length = 0;
      lastPointerTimeSec = null;
      for (let i = 0; i < len; i++) leafCur[i] = leafTarget[i] ?? 0;
      settled = buildFallPile(len, edgePad, shoulders, leafTarget);
      if (W > 0 && H > 0) initDrift();
    },
    stepAndDraw(ctx, nowSec, dt, isDark) {
      ctx.clearRect(0, 0, W, H);
      if (W <= 0 || H <= 0 || len <= edgePad * 2) return;
      const ink = isDark ? FALL_INK_DARK : FALL_INK_LIGHT;

      if (dt > 0) {
        // Angle-of-repose smoothing so leaf mounds stay soft and natural.
        for (let i = edgePad; i < len - edgePad - 1; i++) {
          const a = leafCur[i] ?? 0;
          const b = leafCur[i + 1] ?? 0;
          const diff = a - b;
          if (Math.abs(diff) > 1.05) {
            const mv = (Math.abs(diff) - 1.05) * 0.18 * (diff > 0 ? 1 : -1);
            leafCur[i] = a - mv;
            leafCur[i + 1] = b + mv;
          }
        }
        // Gradual refill for wiped troughs so falling leaves naturally rebuild the bed.
        for (let i = edgePad; i < len - edgePad; i++) {
          const cur = leafCur[i] ?? 0;
          const tgt = leafTarget[i] ?? 0;
          if (cur < tgt - 0.01) {
            leafCur[i] = Math.min(tgt, cur + 0.28 * dt);
          }
        }
        const k = Math.min(dt, 0.05);
        for (const leaf of settled) {
          const maxLift = Math.max(1.0, leafAt(leaf.lx) * 0.96);
          if (leaf.lift > maxLift) leaf.lift = maxLift;
          if (leaf.vX === 0 && leaf.nudgeX === 0 && leaf.vRot === 0 && leaf.nudgeRot === 0) continue;
          leaf.vX += (-26 * leaf.nudgeX - 7 * leaf.vX) * k;
          leaf.vRot += (-26 * leaf.nudgeRot - 7 * leaf.vRot) * k;
          leaf.nudgeX = clampRange(leaf.nudgeX + leaf.vX * k, -6, 6);
          leaf.nudgeRot = clampRange(leaf.nudgeRot + leaf.vRot * k, -0.75, 0.75);
          if (Math.abs(leaf.nudgeX) < 0.01 && Math.abs(leaf.vX) < 0.02) {
            leaf.nudgeX = 0;
            leaf.vX = 0;
          }
          if (Math.abs(leaf.nudgeRot) < 0.002 && Math.abs(leaf.vRot) < 0.005) {
            leaf.nudgeRot = 0;
            leaf.vRot = 0;
          }
        }
        const drag = Math.exp(-dt * 1.6);
        for (const d of drift) {
          if (d.settle >= 0) {
            d.settle += dt;
            if (d.settle > DRIFT_SETTLE_SEC) respawnDrift(d, false);
            continue;
          }
          d.vx *= drag;
          d.vy = 12 + (d.vy - 12) * drag;
          d.x += (d.vx + Math.sin(nowSec * d.sway + d.phase) * 10) * dt;
          d.y += d.vy * dt;
          d.rot += (d.vRot + Math.sin(nowSec * 1.3 + d.phase) * 0.65) * dt;
          const lx = d.x - ridge.x;
          if (lx >= edgePad && lx < len - edgePad) {
            const landY = baseY(lx) - leafAt(lx) * 0.85 - d.size * 0.3;
            if (d.y >= landY) {
              d.y = landY;
              d.settle = 0;
              depositLandedLeaf(d, lx);
              continue;
            }
          }
          if (d.y > H + 8 || d.x < -16 || d.x > W + 16) respawnDrift(d, false);
        }
        for (let i = gusts.length - 1; i >= 0; i--) {
          const gl = gusts[i];
          if (!gl) continue;
          gl.life += dt;
          if (gl.life >= gl.max) {
            gusts.splice(i, 1);
            continue;
          }
          gl.vy += 32 * dt;
          gl.vx *= Math.exp(-dt * 1.15);
          gl.x += (gl.vx + Math.sin(gl.life * 5) * 7) * dt;
          gl.y += gl.vy * dt;
          gl.rot += gl.vRot * dt;
        }
      }

      // Soft grounded contact shadows scaled by live leaf height so cleared areas stay crisp.
      const shRgb = isDark ? "0,0,0" : "92,44,16";
      const shAL = (isDark ? 0.55 : 0.2) * clamp01(leafAt(shoulders.lc) / 8);
      const shAR = (isDark ? 0.55 : 0.2) * clamp01(leafAt(shoulders.rc) / 8);
      drawGroundShadow(ctx, ridge.x + shoulders.lc + shoulders.wl * 0.3, ridge.y + 1.2, shoulders.wl * 2.3, 3.2, shRgb, shAL);
      drawGroundShadow(ctx, ridge.x + shoulders.rc - shoulders.wr * 0.3, ridge.y + 1.2, shoulders.wr * 2.3, 3.2, shRgb, shAR);

      // Leaf-litter mound body following live accumulating leaf heightfield.
      const key = `${ridge.y}|${isDark ? 1 : 0}`;
      if (!bodyGrad || bodyGradKey !== key || bodyGradCtx !== ctx) {
        const g = ctx.createLinearGradient(0, ridge.y - 16, 0, ridge.y + 1);
        g.addColorStop(0, isDark ? "#7d321c" : "#a84a26");
        g.addColorStop(1, isDark ? "#2e120c" : "#5a2414");
        bodyGrad = g;
        bodyGradKey = key;
        bodyGradCtx = ctx;
      }
      ctx.globalAlpha = 1;
      fillRidgeMound(ctx, ridge, cornerDrop, leafCur, 0.7, edgePad, len, bodyGrad);

      for (const leaf of settled) {
        const localH = leafAt(leaf.lx);
        if (localH < 0.35) continue;
        const vis = clamp01((localH - 0.35) / 1.4);
        drawLeaf(
          ctx,
          ridge.x + leaf.lx + leaf.nudgeX,
          baseY(leaf.lx) - leaf.lift,
          leaf.size,
          leaf.rot + leaf.nudgeRot,
          leaf.flatten,
          leaf.maple,
          fallTone(leaf.hue, leaf.tone),
          ink,
          vis,
          leaf.tone === 2,
        );
      }

      for (const d of drift) {
        const settling = d.settle >= 0;
        const alpha = settling ? clamp01(1 - d.settle / DRIFT_SETTLE_SEC) : clamp01((d.y + 6) / 24);
        const flip = settling ? 0.42 : 0.5 + 0.45 * Math.abs(Math.cos(nowSec * 1.5 * d.sway + d.phase));
        drawLeaf(ctx, d.x, d.y, d.size, d.rot, flip, d.kind === 1, fallTone(d.tone, 1), ink, alpha * 0.96, false);
      }

      for (const gl of gusts) {
        const alpha = clamp01(1 - gl.life / gl.max) * 0.96;
        const flip = 0.45 + 0.5 * Math.abs(Math.cos(gl.life * 6));
        drawLeaf(ctx, gl.x, gl.y, gl.size, gl.rot, flip, gl.kind === 1, fallTone(gl.hue ?? gl.tone, 1), ink, alpha, false);
      }
      ctx.globalAlpha = 1;
    },
  };
  skyProbes.set(engine, () => ({
    ridgeHeights: leafCur.slice(),
    ambientCount: drift.length,
    transientCount: gusts.length,
    anchoredSpans: [],
    settledLeafCount: settled.length,
  }));
  return engine;
}

/* ----------------------------------------------------------------------------
 * Spring: mossy shoulders, wipeable cherry petals, sprouting pastel daisies
 * -------------------------------------------------------------------------- */

interface SettledPetal {
  readonly lx: number;
  readonly lift: number;
  readonly size: number;
  readonly rot: number;
  readonly flatten: number;
  readonly tone: number;
  nudgeX: number;
  vX: number;
  cleared: boolean;
  regrowDelay: number;
}

interface RestingBlossom {
  readonly lx: number;
  readonly lift: number;
  readonly r: number;
  readonly rot: number;
  readonly tone: number;
  cleared: boolean;
  regrowDelay: number;
}

interface SproutFlower {
  readonly lx: number;
  readonly rootLift: number;
  readonly stemH: number;
  readonly lean: number;
  readonly r: number;
  readonly petalCount: number;
  readonly rot: number;
  readonly tone: number;
  readonly phase: number;
  readonly leafSide: number;
  readonly growRate: number;
  growth: number;
  regrowDelay: number;
  sway: number;
  swayV: number;
}

interface TuftBlade {
  readonly dx: number;
  readonly h: number;
  readonly lean: number;
  readonly w: number;
  readonly layer: number;
}

interface GrassTuft {
  readonly lx: number;
  readonly rootLift: number;
  readonly blades: readonly TuftBlade[];
  readonly phase: number;
  sway: number;
  swayV: number;
}

interface BudTwig {
  readonly lx: number;
  readonly rootLift: number;
  readonly h: number;
  readonly lean: number;
}

const SPRING_DRIFT_COUNT = 10;
const SPRING_MAX_BREEZE = 44;

function createSpringSkyEngine(): SeasonalSkyEngine {
  const rng = mulberry32(107);
  let W = 0;
  let H = 0;
  let ridge: RidgeSpec = { x: 0, y: 0, w: 0 };
  let edgePad = 16;
  let len = 0;
  let cornerDrop = new Float32Array(0);
  let moss = new Float32Array(0);
  let pile = new Float32Array(0);
  let shoulders = computeShoulders(0, 16);
  let petals: SettledPetal[] = [];
  let blossoms: RestingBlossom[] = [];
  let flowers: SproutFlower[] = [];
  let tufts: GrassTuft[] = [];
  let twigs: BudTwig[] = [];
  const drift: DriftPiece[] = [];
  const breeze: FlyingPiece[] = [];
  let lastPointerTimeSec: number | null = null;
  let lastBreezeAt = -10;
  let mossGrad: CanvasGradient | null = null;
  let mossGradKey = "";
  let mossGradCtx: CanvasRenderingContext2D | null = null;

  function baseY(lx: number): number {
    const i = Math.max(0, Math.min(len - 1, Math.round(lx)));
    return ridge.y + (cornerDrop[i] ?? 0);
  }
  function at(arr: Float32Array, lx: number): number {
    const i = Math.round(lx);
    return i >= 0 && i < arr.length ? (arr[i] ?? 0) : 0;
  }

  function rebuild(): void {
    shoulders = computeShoulders(len, edgePad);
    moss = new Float32Array(len);
    pile = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const taper = ridgeTaper(i, len, edgePad);
      const m = shoulderHeight(i, shoulders, 4.8, 5.4, taper);
      moss[i] = m;
      pile[i] = m + shoulderHeight(i, shoulders, 6.2, 7.2, taper);
    }
    const r = mulberry32(577);
    petals = [];
    blossoms = [];
    flowers = [];
    tufts = [];
    twigs = [];
    if (len <= edgePad * 2 + 40) return;
    const sides = [
      { c: shoulders.lc + shoulders.wl * 0.3, w: shoulders.wl, out: -1 },
      { c: shoulders.rc - shoulders.wr * 0.3, w: shoulders.wr, out: 1 },
    ];
    const clampLx = (lx: number): number => clampRange(lx, edgePad + 6, len - edgePad - 7);
    for (const side of sides) {
      const n = Math.round(120 * shoulders.scale);
      const peak = Math.max(1, ...Array.from({ length: 9 }, (_, j) => at(pile, side.c + (j - 4) * side.w * 0.3) - at(moss, side.c + (j - 4) * side.w * 0.3)));
      for (let k = 0; k < n; k++) {
        const g = (r() * 2 - 1) * 2.4;
        const rAcc = r();
        const rV = r();
        const rS = r();
        const rR = r();
        const rF = r();
        const rT = r();
        const lx = side.c + g * side.w;
        if (lx < edgePad + 5 || lx > len - edgePad - 6) continue;
        const m = at(moss, lx);
        const p = at(pile, lx) - m;
        if (p < 1.4 || rAcc > (p / peak) * 0.85) continue;
        const v = Math.pow(rV, 0.7);
        petals.push({
          lx,
          lift: m * 0.85 + v * p,
          size: 2.8 + 1.3 * rS,
          rot: rR * TAU,
          flatten: 0.45 + 0.4 * rF,
          tone: Math.floor(rT * 4),
          nudgeX: 0,
          vX: 0,
          cleared: false,
          regrowDelay: 0,
        });
      }
      const blossomCount = shoulders.scale > 0.85 ? 2 : 1;
      for (let b = 0; b < blossomCount; b++) {
        const lx = clampLx(side.c + (b === 0 ? -0.3 : 0.55) * side.w * side.out * -1);
        blossoms.push({
          lx,
          lift: at(pile, lx) - 0.6,
          r: 4.4 + r() * 0.9,
          rot: r() * TAU,
          tone: (b + (side.out > 0 ? 1 : 0)) % 4,
          cleared: false,
          regrowDelay: 0,
        });
      }
      const tuftSpots = [side.c + side.out * side.w * 1.25, side.c - side.out * side.w * 1.75];
      for (let t = 0; t < tuftSpots.length; t++) {
        const lx = clampLx(tuftSpots[t] ?? side.c);
        const bladeCount = 3 + Math.floor(r() * 4);
        const blades: TuftBlade[] = [];
        for (let b = 0; b < bladeCount; b++) {
          const dx = (b - (bladeCount - 1) / 2) * 1.9 + (r() - 0.5) * 0.8;
          blades.push({
            dx,
            h: 5.5 + r() * 6,
            lean: dx * 0.6 + (r() - 0.5) * 3 + side.out * 0.8,
            w: 1.5 + r() * 0.7,
            layer: b % 3,
          });
        }
        tufts.push({ lx, rootLift: at(moss, lx) * 0.6, blades, phase: r() * TAU, sway: 0, swayV: 0 });
      }
      const twigLx = clampLx(side.c - side.out * side.w * 0.95);
      twigs.push({ lx: twigLx, rootLift: at(moss, twigLx) * 0.7, h: 11 + r() * 2.5, lean: side.out * (2.5 + r() * 1.5) });
    }
    // Light sprinkling of fallen cherry blossom petals across the open center edge.
    const centerSpan = len - edgePad * 2;
    const centerPetals = Math.max(12, Math.min(24, Math.round(centerSpan * 0.032)));
    for (let i = 0; i < centerPetals; i++) {
      const f = 0.14 + (0.72 * (i + 0.15 + r() * 0.7)) / centerPetals;
      const lx = edgePad + f * centerSpan;
      if (at(pile, lx) > 2.2) continue;
      petals.push({
        lx,
        lift: 0.9 + r() * 1.1,
        size: 2.8 + r() * 1.0,
        rot: r() * TAU,
        flatten: 0.38 + r() * 0.2,
        tone: Math.floor(r() * 4),
        nudgeX: 0,
        vX: 0,
        cleared: false,
        regrowDelay: 0,
      });
    }
    petals.sort((a, b) => a.lift - b.lift);

    // Sprouting pastel daisy meadow along the full composer top edge.
    const rf = mulberry32(907);
    const flowerCount = Math.max(10, Math.min(18, Math.round(centerSpan / 40)));
    for (let i = 0; i < flowerCount; i++) {
      const u = (i + 0.18 + rf() * 0.64) / flowerCount;
      const lx = clampRange(edgePad + 14 + u * Math.max(10, centerSpan - 28), edgePad + 14, len - edgePad - 14);
      const localMoss = at(moss, lx);
      const initGrowth = i % 5 === 2 ? 0.52 + rf() * 0.34 : 1;
      flowers.push({
        lx,
        rootLift: localMoss * 0.55,
        stemH: 6.5 + rf() * 6.5,
        lean: (rf() - 0.5) * 4.4,
        r: 3.3 + rf() * 1.3,
        petalCount: rf() < 0.5 ? 7 : 8,
        rot: rf() * TAU,
        tone: (i + Math.floor(rf() * 2)) % 5,
        phase: rf() * TAU,
        leafSide: rf() < 0.5 ? -1 : 1,
        growRate: 0.42 + rf() * 0.26,
        growth: initGrowth,
        regrowDelay: 0,
        sway: 0,
        swayV: 0,
      });
    }
  }

  function respawnDrift(d: DriftPiece, initial: boolean): void {
    d.x = ridge.x + edgePad + rng() * Math.max(1, len - edgePad * 2);
    d.y = initial ? 8 + rng() * Math.max(10, ridge.y - 36) : -8 - rng() * 60;
    d.vx = 2 + rng() * 5;
    d.vy = 8 + rng() * 5;
    d.rot = rng() * TAU;
    d.vRot = (rng() - 0.5) * 1.8;
    d.size = 3.0 + rng() * 1.0;
    d.phase = rng() * TAU;
    d.sway = 0.8 + rng() * 0.6;
    d.kind = rng() < 0.22 ? 1 : 0;
    d.tone = Math.floor(rng() * 4);
    d.settle = -1;
  }

  function initDrift(): void {
    drift.length = 0;
    for (let i = 0; i < SPRING_DRIFT_COUNT; i++) {
      const d: DriftPiece = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        vRot: 0,
        size: 3,
        phase: 0,
        sway: 1,
        kind: 0,
        tone: 0,
        settle: -1,
      };
      respawnDrift(d, true);
      drift.push(d);
    }
  }

  function spawnBreeze(
    x: number,
    y: number,
    dir: number,
    strength: number,
    daisyToneIdx?: number,
    petalCount?: number,
  ): void {
    if (breeze.length >= SPRING_MAX_BREEZE) return;
    breeze.push({
      x,
      y,
      vx: dir * (18 + rng() * 28) * strength,
      vy: -(14 + rng() * 22) * strength,
      rot: rng() * TAU,
      vRot: (rng() - 0.5) * 6,
      life: 0,
      max: 1.0 + rng() * 0.65,
      size: typeof daisyToneIdx === "number" ? 2.5 + rng() * 1.0 : 2.9 + rng() * 0.9,
      kind: 0,
      tone: Math.floor(rng() * 4),
      daisyTone: daisyToneIdx,
      petalCount,
    });
  }

  const engine: SeasonalSkyEngine = {
    season: "spring",
    resize(w, h, rSpec) {
      W = w;
      H = h;
      ridge = rSpec;
      const rPx = rSpec.cornerRadiusPx ?? 20;
      edgePad = computeEdgePad(rPx);
      const rw = Math.max(2, Math.round(ridge.w));
      if (rw !== len || cornerDrop.length !== rw) {
        len = rw;
        cornerDrop = computeCornerDrop(rw, rPx);
        rebuild();
        mossGrad = null;
      }
      if (drift.length === 0 && W > 0 && H > 0) initDrift();
    },
    resetPointerTracking() {
      lastPointerTimeSec = null;
    },
    handlePointerMove(localX, localY, dx, dy, isDragging, nowSec, dtOverrideSec) {
      if (len <= edgePad * 2) return false;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.25) return false;
      const dtSec = pointerDtSec(nowSec, lastPointerTimeSec, dtOverrideSec);
      lastPointerTimeSec = nowSec;
      const isFast = dist / dtSec >= FAST_SWEEP_SPEED_PX_PER_SEC;
      const wipe = isFast || isDragging;
      const dir = dx >= 0 ? 1 : -1;
      let touched = false;

      for (const d of drift) {
        if (d.settle >= 0) continue;
        const dd = Math.hypot(d.x - localX, d.y - localY);
        if (dd < 46) {
          const inf = 1 - dd / 46;
          d.vx += clampRange(dx * (isFast ? 3.8 : 1.5), -85, 85) * inf;
          if (isFast) d.vy = Math.max(-20, d.vy - 12 * inf);
          d.vRot += dir * inf * 1.8;
          touched = true;
        }
      }

      if (localY >= ridge.y - 30 && localY <= ridge.y + 10) {
        for (const tuft of tufts) {
          const dd = Math.abs(ridge.x + tuft.lx - localX);
          if (dd >= 26) continue;
          const inf = 1 - dd / 26;
          tuft.swayV += clampRange(dx, -30, 30) * (isFast ? 2.2 : 0.9) * inf;
          touched = true;
        }

        // Sprouting pastel daisies: gentle sway on slow pass, wipe into fluttering pastel petals on sweep/drag.
        for (const fl of flowers) {
          if (fl.growth <= 0.12) continue;
          const headX = ridge.x + fl.lx + fl.lean * fl.growth + fl.sway;
          const headY = baseY(fl.lx) - fl.rootLift - fl.stemH * fl.growth;
          const dd = Math.hypot(headX - localX, (headY - localY) * 0.78);
          if (dd >= 26) continue;
          if (wipe && fl.growth > 0.2) {
            fl.growth = 0;
            fl.regrowDelay = 2.8 + rng() * 3.8;
            fl.sway = 0;
            fl.swayV = 0;
            const burst = 3 + (rng() < 0.45 ? 1 : 0);
            for (let k = 0; k < burst; k++) {
              spawnBreeze(headX, headY, dir, 0.85 + rng() * 0.45, fl.tone, k === 0 && rng() < 0.28 ? fl.petalCount : undefined);
            }
            touched = true;
          } else {
            const inf = 1 - dd / 26;
            fl.swayV += clampRange(dx, -30, 30) * 1.0 * inf;
            touched = true;
          }
        }

        // Resting shoulder cherry blossoms: wipe into fluttering pink petals and regrow.
        if (wipe) {
          for (const bl of blossoms) {
            if (bl.cleared) continue;
            const bx = ridge.x + bl.lx;
            const by = baseY(bl.lx) - bl.lift;
            const dd = Math.hypot(bx - localX, (by - localY) * 0.75);
            if (dd >= 28) continue;
            bl.cleared = true;
            bl.regrowDelay = 4.2 + rng() * 4.5;
            spawnBreeze(bx, by, dir, 0.95);
            spawnBreeze(bx, by, dir, 0.78);
            touched = true;
          }
        }

        const R = wipe ? 28 : 16;
        let petalBurst = 0;
        for (const p of petals) {
          if (p.cleared) continue;
          const wy = baseY(p.lx) - p.lift;
          const dd = Math.hypot(ridge.x + p.lx - localX, (wy - localY) * 0.7);
          if (dd >= R) continue;
          if (wipe) {
            p.cleared = true;
            p.regrowDelay = 4.5 + rng() * 5.0;
            p.nudgeX = 0;
            p.vX = 0;
            if (petalBurst < 3) {
              spawnBreeze(ridge.x + p.lx, wy, dir, 0.85 + rng() * 0.35);
              petalBurst++;
            }
          } else {
            p.vX += clampRange(dx, -40, 40) * 2.2 * (1 - dd / R);
          }
          touched = true;
        }
        if (isFast && touched && nowSec - lastBreezeAt > 0.06) {
          lastBreezeAt = nowSec;
          const lx = localX - ridge.x;
          spawnBreeze(localX, baseY(lx) - at(pile, lx) * 0.8, dir, 0.9);
        }
      }
      return touched;
    },
    puff(count) {
      if (len <= edgePad * 2) return;
      const n = Math.max(1, Math.min(8, count));
      for (let i = 0; i < n; i++) {
        const lx = edgePad + 12 + rng() * Math.max(1, len - edgePad * 2 - 24);
        const daisy = i % 3 === 0 ? Math.floor(rng() * 5) : undefined;
        spawnBreeze(ridge.x + lx, baseY(lx) - at(pile, lx) * 0.8, rng() < 0.5 ? -1 : 1, 0.8, daisy);
      }
    },
    clearPuffs() {
      breeze.length = 0;
    },
    hasActivePuffs() {
      return breeze.length > 0;
    },
    reset() {
      breeze.length = 0;
      lastPointerTimeSec = null;
      for (const p of petals) {
        p.nudgeX = 0;
        p.vX = 0;
        p.cleared = false;
        p.regrowDelay = 0;
      }
      for (const b of blossoms) {
        b.cleared = false;
        b.regrowDelay = 0;
      }
      for (const fl of flowers) {
        fl.growth = 1;
        fl.regrowDelay = 0;
        fl.sway = 0;
        fl.swayV = 0;
      }
      for (const t of tufts) {
        t.sway = 0;
        t.swayV = 0;
      }
      if (W > 0 && H > 0) initDrift();
    },
    stepAndDraw(ctx, nowSec, dt, isDark) {
      ctx.clearRect(0, 0, W, H);
      if (W <= 0 || H <= 0 || len <= edgePad * 2) return;
      const ink = isDark ? SPRING_DARK : SPRING_LIGHT;

      if (dt > 0) {
        const k = Math.min(dt, 0.05);
        for (const t of tufts) {
          t.swayV += (-18 * t.sway - 5 * t.swayV) * k;
          t.sway = clampRange(t.sway + t.swayV * k, -5, 5);
        }
        for (const fl of flowers) {
          if (fl.regrowDelay > 0) {
            fl.regrowDelay = Math.max(0, fl.regrowDelay - dt);
          } else if (fl.growth < 1) {
            fl.growth = Math.min(1, fl.growth + fl.growRate * dt);
          }
          if (fl.sway !== 0 || fl.swayV !== 0) {
            fl.swayV += (-20 * fl.sway - 5.2 * fl.swayV) * k;
            fl.sway = clampRange(fl.sway + fl.swayV * k, -4.5, 4.5);
            if (Math.abs(fl.sway) < 0.01 && Math.abs(fl.swayV) < 0.02) {
              fl.sway = 0;
              fl.swayV = 0;
            }
          }
        }
        for (const bl of blossoms) {
          if (bl.cleared) {
            bl.regrowDelay -= dt;
            if (bl.regrowDelay <= 0) {
              bl.cleared = false;
              bl.regrowDelay = 0;
            }
          }
        }
        for (const p of petals) {
          if (p.cleared) {
            p.regrowDelay -= dt;
            if (p.regrowDelay <= 0) {
              p.cleared = false;
              p.regrowDelay = 0;
            }
            continue;
          }
          if (p.vX === 0 && p.nudgeX === 0) continue;
          p.vX += (-24 * p.nudgeX - 7 * p.vX) * k;
          p.nudgeX = clampRange(p.nudgeX + p.vX * k, -6, 6);
          if (Math.abs(p.nudgeX) < 0.01 && Math.abs(p.vX) < 0.02) {
            p.nudgeX = 0;
            p.vX = 0;
          }
        }
        const drag = Math.exp(-dt * 1.6);
        for (const d of drift) {
          if (d.settle >= 0) {
            d.settle += dt;
            if (d.settle > DRIFT_SETTLE_SEC) respawnDrift(d, false);
            continue;
          }
          d.vx = 3 + (d.vx - 3) * drag;
          d.vy = 9 + (d.vy - 9) * drag;
          d.x += (d.vx + Math.sin(nowSec * d.sway + d.phase) * 9) * dt;
          d.y += d.vy * dt;
          d.rot += (d.vRot + Math.sin(nowSec * 1.1 + d.phase) * 0.55) * dt;
          const lx = d.x - ridge.x;
          if (lx >= edgePad && lx < len - edgePad) {
            const landY = baseY(lx) - at(pile, lx) * 0.85 - d.size * 0.3;
            if (d.y >= landY) {
              d.y = landY;
              d.settle = 0;
              for (const p of petals) {
                if (p.cleared && Math.abs(p.lx - lx) < 26) {
                  p.cleared = false;
                  p.regrowDelay = 0;
                  break;
                }
              }
              for (const fl of flowers) {
                if (fl.regrowDelay > 0 && Math.abs(fl.lx - lx) < 30) {
                  fl.regrowDelay = Math.max(0, fl.regrowDelay - 1.1);
                }
              }
              continue;
            }
          }
          if (d.y > H + 6 || d.x < -16 || d.x > W + 16) respawnDrift(d, false);
        }
        for (let i = breeze.length - 1; i >= 0; i--) {
          const bp = breeze[i];
          if (!bp) continue;
          bp.life += dt;
          if (bp.life >= bp.max) {
            breeze.splice(i, 1);
            continue;
          }
          bp.vy += 22 * dt;
          bp.vx *= Math.exp(-dt * 1.2);
          bp.x += (bp.vx + Math.sin(bp.life * 4.5) * 6) * dt;
          bp.y += bp.vy * dt;
          bp.rot += bp.vRot * dt;
        }
      }

      const ambient = dt > 0 ? 1 : 0;
      drawGroundShadow(ctx, ridge.x + shoulders.lc + shoulders.wl * 0.3, ridge.y + 1.2, shoulders.wl * 2.2, 3, ink.shadowRgb, ink.shadowAlpha);
      drawGroundShadow(ctx, ridge.x + shoulders.rc - shoulders.wr * 0.3, ridge.y + 1.2, shoulders.wr * 2.2, 3, ink.shadowRgb, ink.shadowAlpha);

      const key = `${ridge.y}|${isDark ? 1 : 0}`;
      if (!mossGrad || mossGradKey !== key || mossGradCtx !== ctx) {
        const g = ctx.createLinearGradient(0, ridge.y - 6, 0, ridge.y + 1);
        g.addColorStop(0, ink.mossTop);
        g.addColorStop(1, ink.mossBase);
        mossGrad = g;
        mossGradKey = key;
        mossGradCtx = ctx;
      }
      ctx.globalAlpha = 1;
      fillRidgeMound(ctx, ridge, cornerDrop, moss, 1, edgePad, len, mossGrad);

      const drawTuftLayer = (layer: number): void => {
        for (const t of tufts) {
          const rootY = baseY(t.lx) - t.rootLift;
          const wind = ambient * Math.sin(nowSec * 1.2 + t.phase) * 0.9;
          ctx.globalAlpha = 1;
          for (const b of t.blades) {
            if (b.layer !== layer) continue;
            const sway = (t.sway + wind) * (b.h / 10);
            drawBlade(ctx, ridge.x + t.lx + b.dx, rootY, b.h, b.lean + sway, b.w, ink.grass[layer] ?? ink.grass[1]);
          }
        }
      };
      drawTuftLayer(0);
      drawTuftLayer(1);

      // Slender woody twiglets with unopened buds.
      ctx.lineCap = "round";
      for (const tw of twigs) {
        const x0 = ridge.x + tw.lx;
        const y0 = baseY(tw.lx) - tw.rootLift;
        const tipX = x0 + tw.lean;
        const tipY = y0 - tw.h;
        ctx.globalAlpha = 1;
        ctx.strokeStyle = ink.bark;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(x0 + tw.lean * 0.15, y0 - tw.h * 0.55, tipX, tipY);
        ctx.stroke();
        const midX = x0 + tw.lean * 0.42;
        const midY = y0 - tw.h * 0.6;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(midX, midY);
        ctx.quadraticCurveTo(midX - tw.lean * 0.4, midY - 2, midX - tw.lean * 0.7, midY - 3.6);
        ctx.stroke();
        const ang = Math.atan2(tipY - y0, tipX - x0);
        drawBud(ctx, tipX, tipY, 1.9, ang, ink, 1);
        drawBud(ctx, midX - tw.lean * 0.7, midY - 3.6, 1.5, ang - (tw.lean > 0 ? 0.9 : -0.9), ink, 1);
      }

      // Sprouting pastel daisies along the ridge.
      for (const fl of flowers) {
        if (fl.growth <= 0.04) continue;
        const stemT = clamp01(fl.growth / 0.58);
        const headT = clamp01((fl.growth - 0.38) / 0.62);
        const x0 = ridge.x + fl.lx;
        const y0 = baseY(fl.lx) - fl.rootLift + 0.8;
        const wind = ambient * Math.sin(nowSec * 1.15 + fl.phase) * 0.85;
        const topOffset = (fl.lean + fl.sway + wind) * stemT;
        const tx = x0 + topOffset;
        const ty = y0 - fl.stemH * stemT;
        ctx.globalAlpha = 1;
        ctx.strokeStyle = ink.grass[1];
        ctx.lineWidth = 1.05;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(x0 + topOffset * 0.35, y0 - fl.stemH * stemT * 0.55, tx, ty);
        ctx.stroke();
        if (stemT > 0.35) {
          drawBlade(
            ctx,
            x0 + topOffset * 0.2,
            y0 - fl.stemH * stemT * 0.22,
            3.2 * stemT,
            fl.leafSide * 3.1 * stemT,
            1.35,
            ink.grass[2],
          );
        }
        if (headT > 0.06) {
          const gentleRot = fl.rot + ambient * Math.sin(nowSec * 0.75 + fl.phase) * 0.08;
          drawDaisy(ctx, tx, ty, fl.r, gentleRot, fl.petalCount, daisyTone(isDark, fl.tone), ink, 1, headT);
        }
      }

      for (const p of petals) {
        if (p.cleared) continue;
        drawPetal(ctx, ridge.x + p.lx + p.nudgeX, baseY(p.lx) - p.lift, p.size, p.rot, p.flatten, petalTone(isDark, p.tone), 1);
      }
      for (const b of blossoms) {
        if (b.cleared) continue;
        drawBlossom(ctx, ridge.x + b.lx, baseY(b.lx) - b.lift, b.r, b.rot, petalTone(isDark, b.tone), ink, 1, 0.82);
      }
      drawTuftLayer(2);

      for (const d of drift) {
        const settling = d.settle >= 0;
        const alpha = settling ? clamp01(1 - d.settle / DRIFT_SETTLE_SEC) : clamp01((d.y + 6) / 24);
        const tone = petalTone(isDark, d.tone);
        if (d.kind === 1) {
          drawBlossom(ctx, d.x, d.y, 3.3, d.rot, tone, ink, alpha * 0.95, settling ? 0.5 : 0.8);
        } else {
          const flip = settling ? 0.42 : 0.45 + 0.5 * Math.abs(Math.cos(nowSec * 1.8 * d.sway + d.phase));
          drawPetal(ctx, d.x, d.y, d.size, d.rot, flip, tone, alpha * 0.95);
        }
      }
      for (const bp of breeze) {
        const alpha = clamp01(1 - bp.life / bp.max) * 0.95;
        const flip = 0.45 + 0.5 * Math.abs(Math.cos(bp.life * 6));
        if (typeof bp.daisyTone === "number") {
          const dtone = daisyTone(isDark, bp.daisyTone);
          if (typeof bp.petalCount === "number") {
            drawDaisy(ctx, bp.x, bp.y, bp.size, bp.rot, bp.petalCount, dtone, ink, alpha, 1);
          } else {
            drawDaisyPetal(ctx, bp.x, bp.y, bp.size, bp.rot, flip, dtone, alpha);
          }
        } else {
          drawPetal(ctx, bp.x, bp.y, bp.size, bp.rot, flip, petalTone(isDark, bp.tone), alpha);
        }
      }
      ctx.globalAlpha = 1;
    },
  };
  skyProbes.set(engine, () => ({
    ridgeHeights: pile.slice(),
    ambientCount: drift.length,
    transientCount: breeze.length,
    anchoredSpans: [],
    sproutedFlowerCount: flowers.filter((fl) => fl.growth > 0.25).length,
  }));
  return engine;
}

/* ----------------------------------------------------------------------------
 * Summer: textured sandy beach berm with nestled shells, pebbles & dune grass
 * -------------------------------------------------------------------------- */

interface BeachAnchor {
  readonly lx: number;
  readonly kind: "scallop" | "conch" | "pebble";
  readonly size: number;
  readonly rot: number;
  readonly tone: number;
  readonly sink: number;
}

interface DuneBlade {
  readonly lx: number;
  readonly h: number;
  readonly lean: number;
  readonly w: number;
  readonly phase: number;
  readonly light: boolean;
}

interface SunMote {
  readonly bx: number;
  readonly by: number;
  readonly phase: number;
  readonly r: number;
  x: number;
  y: number;
  ox: number;
  vx: number;
}

interface SandGrain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
}

const SUMMER_MOTE_COUNT = 4;
const SUMMER_MAX_GRAINS = 40;
const SAND_MAX_HEIGHT = 18;

function createSummerSkyEngine(): SeasonalSkyEngine {
  const rng = mulberry32(211);
  let W = 0;
  let H = 0;
  let ridge: RidgeSpec = { x: 0, y: 0, w: 0 };
  let edgePad = 16;
  let len = 0;
  let cornerDrop = new Float32Array(0);
  let sandCur = new Float32Array(0);
  let sandTarget = new Float32Array(0);
  let anchors: BeachAnchor[] = [];
  let blades: DuneBlade[] = [];
  let shoulders = computeShoulders(0, 16);
  const motes: SunMote[] = [];
  const grains: SandGrain[] = [];
  let grassSway = 0;
  let grassSwayV = 0;
  let lastPointerTimeSec: number | null = null;
  let lastSprayAt = -10;
  let sandGrad: CanvasGradient | null = null;
  let sandGradKey = "";
  let sandGradCtx: CanvasRenderingContext2D | null = null;

  function baseY(lx: number): number {
    const i = Math.max(0, Math.min(len - 1, Math.round(lx)));
    return ridge.y + (cornerDrop[i] ?? 0);
  }
  function heightAt(lx: number): number {
    const i = Math.round(lx);
    return i >= 0 && i < len ? (sandCur[i] ?? 0) : 0;
  }

  function rebuild(): void {
    shoulders = computeShoulders(len, edgePad);
    sandCur = new Float32Array(len);
    sandTarget = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const taper = ridgeTaper(i, len, edgePad);
      const baseH = 4.8 + 0.45 * Math.sin(i * 0.047 + 0.6) + 0.25 * Math.sin(i * 0.16 + 2.1);
      const t = (baseH + shoulderHeight(i, shoulders, 8.6, 10.4, 1)) * taper;
      sandTarget[i] = t;
      sandCur[i] = t;
    }
    anchors = [];
    blades = [];
    if (len <= edgePad * 2 + 60) return;
    const s = shoulders.scale;
    const { lc, rc } = shoulders;
    anchors.push(
      { lx: rc - 22 * s, kind: "pebble", size: 3.5 * s, rot: 0.25, tone: 1, sink: 0.3 },
      { lx: rc - 3 * s, kind: "scallop", size: 5.8 * s, rot: -0.12, tone: 0, sink: 0.34 },
      { lx: rc + 15 * s, kind: "pebble", size: 3.0 * s, rot: -0.3, tone: 0, sink: 0.28 },
      { lx: rc + 24 * s, kind: "pebble", size: 2.2 * s, rot: 0.5, tone: 2, sink: 0.25 },
      { lx: lc - 10 * s, kind: "pebble", size: 2.9 * s, rot: 0.4, tone: 1, sink: 0.28 },
      { lx: lc + 7 * s, kind: "conch", size: 4.8 * s, rot: -0.18, tone: 0, sink: 0.3 },
      { lx: lc + 21 * s, kind: "pebble", size: 2.4 * s, rot: -0.2, tone: 2, sink: 0.25 },
    );
    const grassX = lc - 22 * s;
    const bladeDefs: ReadonlyArray<readonly [number, number, number, boolean]> = [
      [-2.4, 10, -2.6, false],
      [0, 12.5, 1.6, true],
      [2.2, 8.5, 3.2, false],
    ];
    for (const [dx, h, lean, light] of bladeDefs) {
      blades.push({ lx: grassX + dx * s, h: h * s, lean: lean * s, w: 1.6, phase: dx * 1.3, light });
    }
  }

  function initMotes(): void {
    motes.length = 0;
    const spots: ReadonlyArray<readonly [number, number]> = [
      [shoulders.lc - 10, 34],
      [shoulders.lc + 34, 56],
      [shoulders.rc - 36, 48],
      [shoulders.rc + 12, 30],
    ];
    for (let i = 0; i < SUMMER_MOTE_COUNT; i++) {
      const spot = spots[i] ?? [len * 0.5, 40];
      const bx = ridge.x + spot[0];
      const by = ridge.y - spot[1];
      motes.push({ bx, by, phase: rng() * TAU, r: 0.65 + rng() * 0.35, x: bx, y: by, ox: 0, vx: 0 });
    }
  }

  function spray(x: number, y: number, count: number, dir: number, speed: number): void {
    for (let i = 0; i < count && grains.length < SUMMER_MAX_GRAINS; i++) {
      grains.push({
        x: x + (rng() - 0.5) * 8,
        y: y - rng() * 1.5,
        vx: dir * speed * (0.4 + rng() * 0.8) + (rng() - 0.5) * 16,
        vy: -(10 + rng() * 22),
        life: 0,
        max: 0.45 + rng() * 0.45,
        r: 0.7 + rng() * 0.6,
      });
    }
  }

  const engine: SeasonalSkyEngine = {
    season: "summer",
    resize(w, h, rSpec) {
      W = w;
      H = h;
      ridge = rSpec;
      const rPx = rSpec.cornerRadiusPx ?? 20;
      edgePad = computeEdgePad(rPx);
      const rw = Math.max(2, Math.round(ridge.w));
      if (rw !== len || cornerDrop.length !== rw) {
        len = rw;
        cornerDrop = computeCornerDrop(rw, rPx);
        rebuild();
        sandGrad = null;
        if (W > 0 && H > 0) initMotes();
      } else if (motes.length === 0 && W > 0 && H > 0) {
        initMotes();
      }
    },
    resetPointerTracking() {
      lastPointerTimeSec = null;
    },
    handlePointerMove(localX, localY, dx, dy, isDragging, nowSec, dtOverrideSec) {
      if (len <= edgePad * 2) return false;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.25) return false;
      const dtSec = pointerDtSec(nowSec, lastPointerTimeSec, dtOverrideSec);
      lastPointerTimeSec = nowSec;
      const isFast = dist / dtSec >= FAST_SWEEP_SPEED_PX_PER_SEC;
      const dir = dx >= 0 ? 1 : -1;
      let touched = false;

      for (const m of motes) {
        const dd = Math.hypot(m.x - localX, m.y - localY);
        if (dd < 40) {
          m.vx += clampRange(dx, -30, 30) * (isFast ? 1.6 : 0.6) * (1 - dd / 40);
          touched = true;
        }
      }
      if (localY < ridge.y - 30 || localY > ridge.y + 10) return touched;

      for (const b of blades) {
        if (Math.abs(ridge.x + b.lx - localX) < 22) {
          grassSwayV += clampRange(dx, -30, 30) * (isFast ? 1.8 : 0.8);
          touched = true;
          break;
        }
      }

      // Full-width sand sculpting: every column including both shoulders can be pushed or wiped cleanly away.
      const rx = Math.round(localX - ridge.x);
      if (rx < edgePad || rx >= len - edgePad) return touched;
      const R = isFast ? 28 : 16;
      let moved = 0;
      for (let off = -R; off <= R; off++) {
        const xi = rx + off;
        if (xi < edgePad || xi >= len - edgePad) continue;
        const k = Math.cos((off / R) * (Math.PI / 2));
        const cur = sandCur[xi] ?? 0;
        const take = isFast
          ? cur * Math.min(0.74, 0.58 * k * k)
          : Math.min(Math.max(0, cur - 0.8), cur * (isDragging ? 0.3 : 0.16) * k * k);
        if (take > 0.005) {
          sandCur[xi] = cur - take;
          moved += take;
        }
      }
      if (moved <= 0.02) return touched;
      touched = true;
      if (!isFast) {
        // Slow push: carry the sand a little ahead into a soft heap (mass-conserving).
        const center = rx + dir * R * 0.85;
        const sigma = 6;
        let sumW = 0;
        for (let off = -12; off <= 12; off++) {
          const xi = Math.round(center + off);
          if (xi < edgePad || xi >= len - edgePad) continue;
          sumW += Math.exp((-off * off) / (2 * sigma * sigma));
        }
        if (sumW > 0) {
          for (let off = -12; off <= 12; off++) {
            const xi = Math.round(center + off);
            if (xi < edgePad || xi >= len - edgePad) continue;
            const wgt = Math.exp((-off * off) / (2 * sigma * sigma)) / sumW;
            const cap = SAND_MAX_HEIGHT * ridgeTaper(xi, len, edgePad);
            sandCur[xi] = Math.min(cap, (sandCur[xi] ?? 0) + moved * 0.9 * wgt);
          }
        }
      }
      if (nowSec - lastSprayAt > 0.04) {
        lastSprayAt = nowSec;
        spray(localX, baseY(rx) - heightAt(rx), isFast ? 5 : 2, dir, isFast ? 46 : 16);
      }
      return touched;
    },
    puff(count, retain) {
      if (len <= edgePad * 2) return;
      const keep = clamp01(retain);
      for (let i = edgePad; i < len - edgePad; i++) {
        const cur = sandCur[i] ?? 0;
        const tgt = sandTarget[i] ?? 0;
        if (cur > tgt) sandCur[i] = tgt + (cur - tgt) * keep;
      }
      const n = Math.max(1, Math.min(14, count));
      for (let i = 0; i < n; i++) {
        const lx = edgePad + 10 + rng() * Math.max(1, len - edgePad * 2 - 20);
        spray(ridge.x + lx, baseY(lx) - heightAt(lx), 1, rng() < 0.5 ? -1 : 1, 20);
      }
    },
    clearPuffs() {
      grains.length = 0;
    },
    hasActivePuffs() {
      return grains.length > 0;
    },
    reset() {
      grains.length = 0;
      lastPointerTimeSec = null;
      grassSway = 0;
      grassSwayV = 0;
      for (let i = 0; i < len; i++) sandCur[i] = sandTarget[i] ?? 0;
      for (const m of motes) {
        m.ox = 0;
        m.vx = 0;
        m.x = m.bx;
        m.y = m.by;
      }
    },
    stepAndDraw(ctx, nowSec, dt, isDark) {
      ctx.clearRect(0, 0, W, H);
      if (W <= 0 || H <= 0 || len <= edgePad * 2) return;
      const pal = isDark ? SAND_DARK : SAND_LIGHT;

      if (dt > 0) {
        // Angle-of-repose relaxation across the entire ridge + gentle wind refill toward the resting berm.
        for (let i = edgePad; i < len - edgePad - 1; i++) {
          const a = sandCur[i] ?? 0;
          const b = sandCur[i + 1] ?? 0;
          const diff = a - b;
          if (Math.abs(diff) > 0.9) {
            const mv = (Math.abs(diff) - 0.9) * 0.22 * (diff > 0 ? 1 : -1);
            sandCur[i] = a - mv;
            sandCur[i + 1] = b + mv;
          }
        }
        const refill = Math.min(1, dt * 0.085);
        for (let i = edgePad; i < len - edgePad; i++) {
          const cur = sandCur[i] ?? 0;
          sandCur[i] = cur + ((sandTarget[i] ?? 0) - cur) * refill;
        }
        const k = Math.min(dt, 0.05);
        grassSwayV += (-16 * grassSway - 4.5 * grassSwayV) * k;
        grassSway = clampRange(grassSway + grassSwayV * k, -5, 5);
        for (const m of motes) {
          m.vx += (-6 * m.ox - 2.5 * m.vx) * k;
          m.ox = clampRange(m.ox + m.vx * k, -24, 24);
          m.x = m.bx + Math.sin(nowSec * 0.31 + m.phase) * 9 + m.ox;
          m.y = m.by + Math.cos(nowSec * 0.27 + m.phase) * 5;
        }
        for (let i = grains.length - 1; i >= 0; i--) {
          const gr = grains[i];
          if (!gr) continue;
          gr.life += dt;
          if (gr.life >= gr.max) {
            grains.splice(i, 1);
            continue;
          }
          gr.vy += 90 * dt;
          gr.vx *= Math.exp(-dt * 2);
          gr.x += gr.vx * dt;
          gr.y += gr.vy * dt;
        }
      }

      // Soft grounded shadows scaled by live sand height so cleared shoulders leave zero dark smudges.
      const shAL = pal.shadowAlpha * clamp01(heightAt(shoulders.lc) / 7);
      const shAR = pal.shadowAlpha * clamp01(heightAt(shoulders.rc) / 7);
      drawGroundShadow(ctx, ridge.x + shoulders.lc, ridge.y + 1.2, shoulders.wl * 2.4, 3.2, pal.shadowRgb, shAL);
      drawGroundShadow(ctx, ridge.x + shoulders.rc, ridge.y + 1.2, shoulders.wr * 2.4, 3.2, pal.shadowRgb, shAR);

      // Sand body: warm cream crest -> golden midtone -> toasted umber base.
      const key = `${ridge.y}|${isDark ? 1 : 0}`;
      if (!sandGrad || sandGradKey !== key || sandGradCtx !== ctx) {
        const g = ctx.createLinearGradient(0, ridge.y - 15, 0, ridge.y + 1);
        g.addColorStop(0, pal.crest);
        g.addColorStop(0.45, pal.mid);
        g.addColorStop(1, pal.base);
        sandGrad = g;
        sandGradKey = key;
        sandGradCtx = ctx;
      }
      ctx.globalAlpha = 1;
      fillRidgeMound(ctx, ridge, cornerDrop, sandCur, 1, edgePad, len, sandGrad);

      // Subtle curved wind-ripple lines following the berm surface.
      const span = len - edgePad * 2;
      ctx.lineCap = "round";
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (const rp of BERM_RIPPLES) {
          const cx = edgePad + rp.u * span;
          const h = heightAt(cx);
          if (h < rp.depth + 2.5) continue;
          let first = true;
          for (let x = cx - rp.half; x <= cx + rp.half; x += 3) {
            const hh = heightAt(x);
            if (hh < rp.depth + 1.5) {
              first = true;
              continue;
            }
            const u = (x - cx) / rp.half;
            const yy = baseY(x) + 0.6 - hh + rp.depth + rp.bend * (1 - u * u) + pass * 0.8;
            if (first) ctx.moveTo(ridge.x + x, yy);
            else ctx.lineTo(ridge.x + x, yy);
            first = false;
          }
        }
        ctx.strokeStyle = pass === 0 ? pal.ripple : pal.rippleHi;
        ctx.lineWidth = pass === 0 ? 0.8 : 0.7;
        ctx.stroke();
      }

      // Deterministic fine sand-grain speckle LUT (batched per tone).
      if (span > 20) {
        for (let tone = 0; tone < 3; tone++) {
          ctx.beginPath();
          let any = false;
          for (const sp of SAND_SPECKS) {
            if (sp.tone !== tone) continue;
            const xi = Math.round(edgePad + sp.u * span);
            const h = sandCur[xi] ?? 0;
            if (h < 2.2) continue;
            const yTop = baseY(xi) + 0.6 - h;
            ctx.rect(ridge.x + xi, yTop + 1 + sp.v * (h - 1.8), sp.size, sp.size);
            any = true;
          }
          if (any) {
            ctx.fillStyle = pal.speck[tone] ?? pal.speck[0];
            ctx.fill();
          }
        }
      }

      // Crisp outline + sunlit crest line along the top contour.
      ctx.beginPath();
      let pen = false;
      for (let i = edgePad; i < len - edgePad; i += 2) {
        const h = sandCur[i] ?? 0;
        const y = baseY(i) + 0.6 - h;
        if (h < 0.4) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(ridge.x + i, y);
        else ctx.moveTo(ridge.x + i, y);
        pen = true;
      }
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      pen = false;
      for (let i = edgePad; i < len - edgePad; i += 2) {
        const h = sandCur[i] ?? 0;
        if (h < 1.2) {
          pen = false;
          continue;
        }
        const y = baseY(i) + 0.6 - h + 0.9;
        if (pen) ctx.lineTo(ridge.x + i, y);
        else ctx.moveTo(ridge.x + i, y);
        pen = true;
      }
      ctx.strokeStyle = pal.crestLine;
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Shells & pebbles nestled INTO the sand; fade smoothly and clamp collars above the composer lip when wiped.
      for (const an of anchors) {
        const h = heightAt(an.lx);
        const vis = clamp01((h - 0.5) / 2.6);
        if (vis <= 0.02) continue;
        const lipY = baseY(an.lx) + 0.6;
        const surf = lipY - h;
        const x = ridge.x + an.lx;
        // `sink` = fraction of the object hidden below the sand collar.
        const lift = an.kind === "scallop" ? 0.62 : an.kind === "conch" ? 0.42 : 0.4;
        const y = surf - an.size * (lift - an.sink * 0.5);
        ctx.globalAlpha = 0.4 * vis;
        ctx.fillStyle = `rgb(${pal.shadowRgb})`;
        ctx.beginPath();
        ctx.ellipse(x + 0.8, surf + 0.2, an.size * 1.25, an.size * 0.4, 0, 0, TAU);
        ctx.fill();
        if (an.kind === "scallop") drawScallop(ctx, x, y, an.size, an.rot, SCALLOP_TONE, vis);
        else if (an.kind === "conch") drawConch(ctx, x, y, an.size, an.rot, CONCH_TONE, vis);
        else drawPebble(ctx, x, y, an.size, an.rot, pebbleTone(an.tone), vis);
        const collarAlpha = clamp01((h - 1.4) / 3.0);
        if (collarAlpha > 0.02) {
          const cw = an.size * 1.45;
          const collarBottom = Math.min(lipY, surf + Math.min(an.size * 1.1, h * 0.85));
          ctx.globalAlpha = collarAlpha;
          ctx.fillStyle = sandGrad;
          ctx.beginPath();
          ctx.moveTo(x - cw, Math.min(lipY, surf + 0.4));
          ctx.quadraticCurveTo(x, surf - an.size * 0.3, x + cw, Math.min(lipY, surf + 0.4));
          ctx.lineTo(x + cw, collarBottom);
          ctx.lineTo(x - cw, collarBottom);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = pal.crestLine;
          ctx.lineWidth = 0.7;
          ctx.globalAlpha = 0.8 * collarAlpha;
          ctx.beginPath();
          ctx.moveTo(x - cw * 0.8, Math.min(lipY, surf + 0.5));
          ctx.quadraticCurveTo(x, surf - an.size * 0.2, x + cw * 0.8, Math.min(lipY, surf + 0.5));
          ctx.stroke();
        }
      }

      // Slender leaning dune-grass blades (scale smoothly with local sand height so cleared banks stay clean).
      const wind = dt > 0 ? Math.sin(nowSec * 1.1) * 1.1 : 0;
      for (const b of blades) {
        const h = heightAt(b.lx);
        const vis = clamp01((h - 0.5) / 2.4);
        if (vis <= 0.02) continue;
        const rootY = baseY(b.lx) + 0.6 - h + Math.min(1.2, h * 0.35);
        const bh = b.h * (0.4 + 0.6 * vis);
        const sway = (grassSway + wind * (dt > 0 ? 1 + 0.3 * Math.sin(nowSec * 0.7 + b.phase) : 0)) * (bh / 12);
        ctx.globalAlpha = vis;
        drawBlade(ctx, ridge.x + b.lx, rootY, bh, b.lean * vis + sway, b.w, b.light ? pal.grass[1] : pal.grass[0]);
      }
      ctx.globalAlpha = 1;

      // 3–4 whisper-tiny warm sun motes near the shoulders (no halos).
      ctx.fillStyle = pal.mote;
      for (const m of motes) {
        const pulse = 0.65 + 0.35 * Math.sin(nowSec * 0.9 + m.phase);
        ctx.globalAlpha = clamp01((isDark ? 0.55 : 0.5) * pulse);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      }

      if (grains.length > 0) {
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = pal.mid;
        ctx.beginPath();
        for (const gr of grains) {
          const sz = gr.r * (1 - (gr.life / gr.max) * 0.6);
          ctx.rect(gr.x - sz * 0.5, gr.y - sz * 0.5, sz, sz);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };
  skyProbes.set(engine, () => ({
    ridgeHeights: sandCur.slice(),
    ambientCount: motes.length,
    transientCount: grains.length,
    anchoredSpans: [],
  }));
  return engine;
}

export function createSeasonalSkyEngine(season: NonWinterSeasonId): SeasonalSkyEngine {
  if (season === "spring") return createSpringSkyEngine();
  if (season === "summer") return createSummerSkyEngine();
  return createFallSkyEngine();
}
