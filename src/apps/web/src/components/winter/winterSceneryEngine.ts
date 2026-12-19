/**
 * Pure Canvas 2D winter engine for composer-safe frost, interactive snow, and settled snowmen.
 * Zero DOM mounting, zero window globals, and zero network access.
 */

import {
  type SafeZoneRect,
  hashSafeZones,
  isAreaClearOfSafeZones,
  minSafeZoneDistance,
  pointInsideAnySafeZone,
  punchOutSafeZones,
  safeZoneFalloffFactor,
  safeZoneFlowField,
  segmentClipAgainstSafeZones,
  transformSafeZonesToCorner,
} from "./safeZoneGeometry";

export type { SafeZoneRect } from "./safeZoneGeometry";

export interface FrostPalette {
  readonly hazeRgb: string;
  readonly hazeAlpha0: number;
  readonly hazeAlpha1: number;
  readonly speckRgb: string;
  readonly speckAlphaScale: number;
  readonly fernRgb: string;
  readonly fernAlphaScale: number;
  readonly rimRgb: string;
  readonly rimAlpha: number;
  readonly crackGlowRgba: string;
  readonly crackCoreRgb: string;
  readonly crackShadowRgba: string;
  readonly glintRgb: string;
  readonly rimeTopRgba: string;
  readonly rimeMidRgba: string;
}

export interface SnowPalette {
  readonly flakeRgb: string;
  readonly flakeAlphaScale: number;
  readonly puffRgb: string;
  readonly puffAlphaScale: number;
  readonly driftTopRgba: string;
  readonly driftMidRgba: string;
  readonly driftBottomRgba: string;
  readonly driftStrokeRgba: string;
  readonly snowmanHi: string;
  readonly snowmanMid: string;
  readonly snowmanLo: string;
  readonly snowmanStroke: string;
  readonly snowmanShadow: string;
  readonly twigColor: string;
  readonly hatColor: string;
  readonly coalColor: string;
}

export interface CrackSegment {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly w0: number;
  readonly w1: number;
  readonly t: number;
  readonly tNext: number;
  readonly depth: number;
  readonly taper0?: number | undefined;
  readonly taper1?: number | undefined;
}

export interface StarGlint {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rot: number;
  readonly alpha: number;
}

export interface CornerCracks {
  readonly segments: readonly CrackSegment[];
  readonly glints: readonly StarGlint[];
}

export interface FrostSpeck {
  readonly x: number;
  readonly y: number;
  readonly d: number;
  readonly baseAlpha: number;
  readonly size: number;
}

export interface FrostFernAnchor {
  readonly seed: number;
  readonly x: number;
  readonly y: number;
  readonly a: number;
  readonly len: number;
  readonly near: number;
  readonly baseAlpha: number;
}

export interface CornerGeometry {
  readonly specks: readonly FrostSpeck[];
  readonly ferns: readonly FrostFernAnchor[];
  readonly cracks: CornerCracks;
}

export interface Snowman {
  readonly id: number;
  localX: number;
  x: number;
  readonly groundHeight: number;
  readonly hat: "tophat" | "beanie";
  readonly scarfColor: string;
  readonly lean: number;
  readonly scale: number;
  readonly bornAt: number;
  waveTimer: number;
  readonly phase: number;
  readonly blinkPeriod: number;
}

export interface SnowmanSnapshot {
  readonly id: number;
  readonly localX: number;
  readonly x: number;
  readonly groundHeight: number;
  readonly hat: "tophat" | "beanie";
  readonly scarfColor: string;
  readonly lean: number;
  readonly scale: number;
  readonly bornAt: number;
  readonly waveTimer: number;
  readonly phase: number;
  readonly blinkPeriod: number;
}

export interface RidgeSpec {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly cornerRadiusPx?: number | undefined;
}

export interface EasedTextZone {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: number;
  readonly strength: number;
  readonly kind?: "line" | "caret" | undefined;
}

export interface TextRetreatEnvelopeSample {
  readonly y: number;
  readonly left: number;
  readonly right: number;
}

export interface TextRetreatEnvelope {
  readonly yTop: number;
  readonly yBot: number;
  readonly minX: number;
  readonly maxX: number;
  readonly strength: number;
  readonly clearStrength: number;
  readonly kind: "line" | "caret";
  readonly samples: readonly TextRetreatEnvelopeSample[];
}

export interface TextRetreatField {
  setTargets(
    typedLines: readonly SafeZoneRect[],
    caretZone: SafeZoneRect | null,
    opts?: { readonly snap?: boolean | undefined },
  ): void;
  step(dtSec: number): boolean;
  isAnimating(): boolean;
  getActiveZones(): readonly EasedTextZone[];
  getSignature(): string;
  reset(): void;
}

export interface CardFrostOptions {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly grow: number;
  readonly topRightRadius?: number | undefined;
  readonly bottomLeftRadius?: number | undefined;
  readonly topLeftRadius?: number | undefined;
  readonly bottomRightRadius?: number | undefined;
  readonly palette?: FrostPalette | undefined;
  readonly pileHeights?: Float32Array | null | undefined;
  readonly safeZones?: readonly SafeZoneRect[] | undefined;
  readonly textRetreatZones?: readonly EasedTextZone[] | undefined;
}

export interface ContextFractionOptions {
  readonly compacted?: boolean | undefined;
  readonly snap?: boolean | undefined;
}

export interface ReservedSpan {
  readonly startX: number;
  readonly endX: number;
}

export type SnowGestureKind = "idle" | "push" | "transition" | "clear";

export type BeforeFrontDriftCallback = (
  ctx: CanvasRenderingContext2D,
  ridge: RidgeSpec,
  heightCur: Float32Array,
  cornerDrop: Float32Array,
  nowSec: number,
  palette: SnowPalette,
) => void;

export interface SnowEngine {
  setOnPileChanged(fn: ((pileHeights: Float32Array) => void) | null): void;
  setReservedSpans(spans: readonly ReservedSpan[]): void;
  resetPointerTracking(): void;
  getPileHeights(): Float32Array;
  getSnowmanCount(): number;
  getSnowmen(): readonly SnowmanSnapshot[];
  getTopplingCount?(): number;
  resize(w: number, h: number, rSpec: RidgeSpec): void;
  setContextFraction(next: number, opts?: ContextFractionOptions | undefined): void;
  handlePointerMove(
    localX: number,
    localY: number,
    dx: number,
    dy: number,
    isDragging: boolean,
    nowSec: number,
    dtOverrideSec?: number | undefined,
  ): boolean;
  pileAndBuildSnowman(ratioX?: number): Snowman | null;
  resetSnow(): void;
  puff(count: number, retain: number): void;
  clearPuffs(): void;
  hasActivePuffs(): boolean;
  stepAndDraw(
    ctx: CanvasRenderingContext2D,
    nowSec: number,
    dt: number,
    palette: SnowPalette,
    onBeforeFrontDrift?: BeforeFrontDriftCallback | undefined,
  ): void;
}

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  sw: number;
  ph: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
}

interface TopplingPiece {
  kind: "ball" | "hat" | "scarf";
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  r: number;
  life: number;
  max: number;
  hatKind: "tophat" | "beanie";
  color: string;
}

export const MAX_FROST_RADIUS = 175 * (1 + 0.36);
export const MAX_PILE_HEIGHT = 28;
export const MAX_SNOWMEN = 4;
export const SNOWMAN_MIN_SPACING = 56;
export const SNOWMAN_PEAK_HEIGHT = 15.5;
export const SNOWMAN_MIN_VOLUME = 150;

export const SNOW_PUSH_MIN_SPEED = 6;
export const SNOW_PUSH_MAX_SPEED = 165;
export const SNOW_CLEAR_START_SPEED = 215;
export const SNOW_CLEAR_FULL_SPEED = 320;
export const SNOWMAN_KNOCK_SPEED = 235;
export const BASE_SNOWFALL_REFILL_PX_PER_SEC = 0.55;

export const FROST_DARK: FrostPalette = {
  hazeRgb: "196,224,255",
  hazeAlpha0: 0.2,
  hazeAlpha1: 0.08,
  speckRgb: "230,242,255",
  speckAlphaScale: 1.3,
  fernRgb: "226,240,255",
  fernAlphaScale: 1.35,
  rimRgb: "235,246,255",
  rimAlpha: 0.65,
  crackGlowRgba: "rgba(145,212,255,0.34)",
  crackCoreRgb: "238,248,255",
  crackShadowRgba: "rgba(6,16,32,0.45)",
  glintRgb: "245,252,255",
  rimeTopRgba: "rgba(186,222,255,0.16)",
  rimeMidRgba: "rgba(145,204,255,0.05)",
};

export const FROST_LIGHT: FrostPalette = {
  hazeRgb: "64,126,196",
  hazeAlpha0: 0.24,
  hazeAlpha1: 0.1,
  speckRgb: "44,104,174",
  speckAlphaScale: 1.3,
  fernRgb: "34,92,164",
  fernAlphaScale: 1.45,
  rimRgb: "52,116,190",
  rimAlpha: 0.72,
  crackGlowRgba: "rgba(52,126,208,0.34)",
  crackCoreRgb: "28,88,166",
  crackShadowRgba: "rgba(255,255,255,0.85)",
  glintRgb: "235,246,255",
  rimeTopRgba: "rgba(64,132,206,0.24)",
  rimeMidRgba: "rgba(72,136,208,0.06)",
};

export const SNOW_DARK: SnowPalette = {
  flakeRgb: "255,255,255",
  flakeAlphaScale: 1,
  puffRgb: "255,255,255",
  puffAlphaScale: 0.88,
  driftTopRgba: "rgba(255,255,255,0.98)",
  driftMidRgba: "rgba(232,243,255,0.97)",
  driftBottomRgba: "rgba(192,218,246,0.95)",
  driftStrokeRgba: "rgba(220,238,255,0.22)",
  snowmanHi: "#ffffff",
  snowmanMid: "#e6f1fc",
  snowmanLo: "#b9d4f0",
  snowmanStroke: "rgba(180,214,248,0.38)",
  snowmanShadow: "rgba(20,45,80,0.30)",
  twigColor: "#6f4e37",
  hatColor: "#1f232c",
  coalColor: "#14171f",
};

export const SNOW_LIGHT: SnowPalette = {
  flakeRgb: "54,112,184",
  flakeAlphaScale: 1.0,
  puffRgb: "46,104,178",
  puffAlphaScale: 0.92,
  driftTopRgba: "rgba(174,210,244,0.99)",
  driftMidRgba: "rgba(130,178,228,0.98)",
  driftBottomRgba: "rgba(84,138,200,0.96)",
  driftStrokeRgba: "rgba(38,94,162,0.72)",
  snowmanHi: "#d8ebfc",
  snowmanMid: "#a5ccf0",
  snowmanLo: "#6ea4dc",
  snowmanStroke: "rgba(36,88,154,0.72)",
  snowmanShadow: "rgba(26,70,126,0.34)",
  twigColor: "#5c3a21",
  hatColor: "#1a202c",
  coalColor: "#111622",
};

export const SCARF_COLORS: readonly string[] = ["#d94848", "#2aa8a8", "#d9932c", "#9b5de5"];

const DEFAULT_SCARF_COLOR = "#d94848";

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function classifySnowGestureSpeed(speedPxPerSec: number): SnowGestureKind {
  const s = Math.max(0, speedPxPerSec);
  if (s < SNOW_PUSH_MIN_SPEED) return "idle";
  if (s < SNOW_PUSH_MAX_SPEED) return "push";
  if (s < SNOW_CLEAR_START_SPEED) return "transition";
  return "clear";
}

export function frostGrowForLen(len: number): number {
  // Recedes gently while typing, keeping a crisp 42% icy cracked rim visible.
  return 1 - Math.min(1, Math.max(0, len) / 36) * 0.58;
}

export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return function nextRandom(): number {
    a = (a + 1831565813) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

const speckCache = new Map<string, readonly FrostSpeck[]>();
const fernCache = new Map<string, readonly FrostFernAnchor[]>();
const crackCache = new Map<string, CornerCracks>();

function lruGet<V>(map: Map<string, V>, key: string): V | undefined {
  const value = map.get(key);
  if (value !== undefined) {
    map.delete(key);
    map.set(key, value);
  }
  return value;
}

function lruSet<V>(map: Map<string, V>, key: string, value: V, maxEntries = 24): void {
  if (map.size >= maxEntries) {
    const first = map.keys().next().value;
    if (first !== undefined) map.delete(first);
  }
  map.set(key, value);
}

const CRACK_DEFLECT_MARGIN = 38;
const CRACK_TAPER_FEATHER = 22;

export const DEFAULT_TEXT_RETREAT_RX = 36;
export const DEFAULT_TEXT_RETREAT_RY = 11;

/**
 * Smooths an outward-positive per-row side profile without ever moving inward
 * past any line (`result[i] >= values[i]`). Pass `right` directly for the right
 * side and `-left` (then negate) for the left side.
 */
function smoothOuterSideProfile(
  values: readonly number[],
  yCenters: readonly number[],
  strengths: readonly number[],
): number[] {
  const n = values.length;
  if (n <= 1) return values.slice();

  // Pass 1: bridge interior valleys up to 2 rows wide using linearly interpolated chords.
  const out = values.slice();
  for (let i = 0; i < n; i++) {
    const vi = values[i] ?? 0;
    const yi = yCenters[i] ?? 0;
    for (let da = 1; da <= 2; da++) {
      const a = i - da;
      if (a < 0) continue;
      const va = values[a] ?? 0;
      const ya = yCenters[a] ?? 0;
      const sa = strengths[a] ?? 1;
      for (let db = 1; db <= 2; db++) {
        const b = i + db;
        if (b >= n) continue;
        const vb = values[b] ?? 0;
        const yb = yCenters[b] ?? 0;
        const sb = strengths[b] ?? 1;
        const t = (yi - ya) / Math.max(1, yb - ya);
        const bridge = va + (vb - va) * t;
        const dBridge = bridge - vi;
        if (dBridge > 0) {
          const dStep = Math.max(dBridge, va - vi, vb - vi);
          const aff = 1 - smoothstep(48, 104, dStep);
          const wStr = Math.min(sa, sb);
          const cand = vi + dBridge * aff * 0.85 * wStr;
          if (cand > (out[i] ?? vi)) out[i] = cand;
        }
      }
    }
  }

  // Pass 2: gentle one-sided neighbor pull for open ends and staircases.
  const next = out.slice();
  for (let i = 0; i < n; i++) {
    const oi = out[i] ?? 0;
    for (let dj = -1; dj <= 1; dj += 2) {
      const j = i + dj;
      if (j < 0 || j >= n) continue;
      const oj = out[j] ?? 0;
      const delta = oj - oi;
      if (delta > 0) {
        const aff = 1 - smoothstep(38, 84, delta);
        const sj = strengths[j] ?? 1;
        const cand = oi + delta * aff * 0.35 * sj;
        if (cand > (next[i] ?? oi)) next[i] = cand;
      }
    }
  }
  return next;
}

interface EnvelopeRow {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bot: number;
  readonly h: number;
  readonly cy: number;
  readonly strength: number;
}

function buildSingleLevelEnvelope(
  rows: readonly EnvelopeRow[],
  strength: number,
  clearStrength: number,
  kind: "line" | "caret",
): TextRetreatEnvelope {
  const n = rows.length;
  const first = rows[0]!;
  const last = rows[n - 1]!;
  const yTop = first.top;
  const yBot = last.bot;
  const yCenters = rows.map((row) => row.cy);
  const rowStrengths = rows.map((row) => row.strength);

  const envRight =
    n === 1
      ? [first.right]
      : smoothOuterSideProfile(
          rows.map((row) => row.right),
          yCenters,
          rowStrengths,
        );
  const envLeft =
    n === 1
      ? [first.left]
      : smoothOuterSideProfile(
          rows.map((row) => -row.left),
          yCenters,
          rowStrengths,
        ).map((v) => -v);

  const evalSideOutward = (y: number, envOut: readonly number[]): number => {
    let val = -Infinity;
    for (let i = 0; i < n; i++) {
      const row = rows[i]!;
      const eCur = envOut[i] ?? 0;
      if (y >= row.top && y <= row.bot && eCur > val) {
        val = eCur;
      }
    }
    for (let i = 0; i < n - 1; i++) {
      const cur = rows[i]!;
      const nxt = rows[i + 1]!;
      const eCur = envOut[i] ?? 0;
      const eNext = envOut[i + 1] ?? 0;
      const gap = Math.max(0, nxt.top - cur.bot);

      if (eCur >= eNext) {
        // Bridge the vertical gap so ice never wedges between consecutive lines.
        if (y >= cur.bot && y <= nxt.top) {
          const tGap = gap > 0 ? clamp01((y - cur.bot) / gap) : 0;
          const diff = eCur - eNext;
          const smallBlend = 1 - smoothstep(42, 92, diff);
          const slopeSpan = Math.min(14, Math.max(gap + 4, 0.55 * nxt.h));
          const dy = y - cur.bot;
          const xSmall = eNext + diff * (1 - smoothstep(0, slopeSpan, dy));
          const filletR = Math.min(8, 0.4 * nxt.h, diff * 0.5);
          const xFillet =
            dy < filletR
              ? eNext +
                filletR -
                Math.sqrt(Math.max(0, filletR * filletR - (filletR - dy) * (filletR - dy)))
              : eNext;
          const bridgeFloor = Math.max(eNext, eCur * (1 - tGap) + eNext * tGap);
          const v = Math.max(bridgeFloor, xFillet + (xSmall - xFillet) * smallBlend);
          if (v > val) val = v;
        } else if (y > cur.bot && y <= nxt.bot) {
          const diff = eCur - eNext;
          if (diff > 0.01) {
            const dy = y - cur.bot;
            const smallBlend = 1 - smoothstep(42, 92, diff);
            const slopeSpan = Math.min(14, Math.max(gap + 4, 0.55 * nxt.h));
            const xSmall = eNext + diff * (1 - smoothstep(0, slopeSpan, dy));
            const filletR = Math.min(8, 0.4 * nxt.h, diff * 0.5);
            const xFillet =
              dy < filletR
                ? eNext +
                  filletR -
                  Math.sqrt(Math.max(0, filletR * filletR - (filletR - dy) * (filletR - dy)))
                : eNext;
            const v = xFillet + (xSmall - xFillet) * smallBlend;
            if (v > val) val = v;
          }
        }
      } else {
        // Stepping outward going down: bridge gap and mirror upward taper onto the upper row.
        if (y >= cur.bot && y <= nxt.top) {
          const diff = eNext - eCur;
          const dyUp = nxt.top - y;
          const smallBlend = 1 - smoothstep(42, 92, diff);
          const slopeSpan = Math.min(14, Math.max(gap + 4, 0.55 * cur.h));
          const xSmall = eCur + diff * (1 - smoothstep(0, slopeSpan, dyUp));
          const filletR = Math.min(8, 0.4 * cur.h, diff * 0.5);
          const xFillet =
            dyUp < filletR
              ? eCur +
                filletR -
                Math.sqrt(Math.max(0, filletR * filletR - (filletR - dyUp) * (filletR - dyUp)))
              : eCur;
          const tGap = gap > 0 ? clamp01((nxt.top - y) / gap) : 0;
          const bridgeFloor = Math.max(eCur, eNext * (1 - tGap) + eCur * tGap);
          const v = Math.max(bridgeFloor, xFillet + (xSmall - xFillet) * smallBlend);
          if (v > val) val = v;
        } else if (y >= cur.top && y < nxt.top) {
          const diff = eNext - eCur;
          if (diff > 0.01) {
            const dyUp = nxt.top - y;
            const smallBlend = 1 - smoothstep(42, 92, diff);
            const slopeSpan = Math.min(14, Math.max(gap + 4, 0.55 * cur.h));
            const xSmall = eCur + diff * (1 - smoothstep(0, slopeSpan, dyUp));
            const filletR = Math.min(8, 0.4 * cur.h, diff * 0.5);
            const xFillet =
              dyUp < filletR
                ? eCur +
                  filletR -
                  Math.sqrt(Math.max(0, filletR * filletR - (filletR - dyUp) * (filletR - dyUp)))
                : eCur;
            const v = xFillet + (xSmall - xFillet) * smallBlend;
            if (v > val) val = v;
          }
        }
      }
    }
    if (!Number.isFinite(val)) {
      return y <= yTop ? (envOut[0] ?? 0) : (envOut[n - 1] ?? 0);
    }
    return val;
  };

  const negEnvLeft = envLeft.map((v) => -v);
  const rawYs: number[] = [];
  for (let y = yTop; y < yBot; y += 2) {
    rawYs.push(y);
  }
  rawYs.push(yBot);
  for (const row of rows) {
    rawYs.push(row.top, row.bot);
  }
  rawYs.sort((a, b) => a - b);

  const ys: number[] = [];
  for (const y of rawYs) {
    const prev = ys[ys.length - 1];
    if (prev === undefined || y - prev > 0.25) {
      ys.push(y);
    }
  }
  if ((ys[ys.length - 1] ?? yTop) < yBot - 0.01) {
    ys.push(yBot);
  }

  const rCapTop = Math.min(
    6,
    0.35 * first.h,
    0.35 * Math.max(0, (envRight[0] ?? first.right) - (envLeft[0] ?? first.left)),
    kind === "caret" ? 3 : 6,
  );
  const rCapBot = Math.min(
    6,
    0.35 * last.h,
    0.35 * Math.max(0, (envRight[n - 1] ?? last.right) - (envLeft[n - 1] ?? last.left)),
    kind === "caret" ? 3 : 6,
  );

  let minX = Infinity;
  let maxX = -Infinity;
  const samples: TextRetreatEnvelopeSample[] = ys.map((y) => {
    let left = -evalSideOutward(y, negEnvLeft);
    let right = evalSideOutward(y, envRight);

    // Gentle rounding strictly on the outer top/bottom cap edges (never interior rows).
    const dyTop = y - yTop;
    if (rCapTop > 0.5 && dyTop < rCapTop) {
      const dx =
        rCapTop - Math.sqrt(Math.max(0, rCapTop * rCapTop - (rCapTop - dyTop) * (rCapTop - dyTop)));
      const maxInset = Math.max(0, (right - left) * 0.45);
      const inset = Math.min(dx, maxInset);
      left += inset;
      right -= inset;
    }
    const dyBot = yBot - y;
    if (rCapBot > 0.5 && dyBot < rCapBot) {
      const dx =
        rCapBot - Math.sqrt(Math.max(0, rCapBot * rCapBot - (rCapBot - dyBot) * (rCapBot - dyBot)));
      const maxInset = Math.max(0, (right - left) * 0.45);
      const inset = Math.min(dx, maxInset);
      left += inset;
      right -= inset;
    }

    if (left < minX) minX = left;
    if (right > maxX) maxX = right;
    return { y, left, right };
  });

  if (!Number.isFinite(minX)) minX = first.left;
  if (!Number.isFinite(maxX)) maxX = first.right;

  return {
    yTop,
    yBot,
    minX,
    maxX,
    strength,
    clearStrength,
    kind,
    samples,
  };
}

export function sampleTextEnvelopeAtY(
  env: TextRetreatEnvelope,
  y: number,
): { readonly left: number; readonly right: number } {
  const samples = env.samples;
  const count = samples.length;
  if (count === 0) return { left: env.minX, right: env.maxX };
  if (count === 1 || y <= (samples[0]?.y ?? env.yTop)) {
    const s0 = samples[0]!;
    return { left: s0.left, right: s0.right };
  }
  const last = samples[count - 1]!;
  if (y >= last.y) {
    return { left: last.left, right: last.right };
  }
  let lo = 0;
  let hi = count - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if ((samples[mid]?.y ?? 0) <= y) lo = mid;
    else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  const span = b.y - a.y;
  const t = span > 1e-6 ? clamp01((y - a.y) / span) : 0;
  return {
    left: a.left + (b.left - a.left) * t,
    right: a.right + (b.right - a.right) * t,
  };
}

/**
 * Groups contiguous multi-line text rects into smooth outer side envelopes (left and
 * right smoothed independently) with super-level decomposition so fading/wrapped rows
 * transition continuously with zero seam snaps.
 */
export function buildTextRetreatEnvelopes(
  zones: readonly EasedTextZone[] | undefined,
): TextRetreatEnvelope[] {
  if (!zones || zones.length === 0) return [];
  const lineZones: EasedTextZone[] = [];
  const caretZones: EasedTextZone[] = [];
  for (const z of zones) {
    if (z.strength <= 0.004 || z.w <= 0.5 || z.h <= 0.5) continue;
    if (z.kind === "caret") caretZones.push(z);
    else lineZones.push(z);
  }

  const envelopes: TextRetreatEnvelope[] = [];
  if (lineZones.length > 0) {
    const sorted = [...lineZones].sort((a, b) => a.y - b.y || a.x - b.x);
    const blocks: EasedTextZone[][] = [];
    for (const z of sorted) {
      const curBlock = blocks[blocks.length - 1];
      if (!curBlock) {
        blocks.push([z]);
        continue;
      }
      const prev = curBlock[curBlock.length - 1]!;
      const avgH = 0.5 * (prev.h + z.h);
      const gap = z.y - (prev.y + prev.h);
      if (gap > Math.max(14, 0.72 * avgH)) {
        blocks.push([z]);
      } else {
        curBlock.push(z);
      }
    }

    for (const block of blocks) {
      const entries = block.map((z) => ({
        zone: z,
        q: Math.max(0.02, Math.min(1, Math.round(z.strength * 50) / 50)),
      }));
      const uniqueQs = Array.from(new Set(entries.map((e) => e.q))).sort((a, b) => a - b);

      if (uniqueQs.length === 1) {
        const s = block.reduce((acc, z) => Math.max(acc, z.strength), 0);
        const rows: EnvelopeRow[] = block.map((z) => ({
          left: z.x,
          right: z.x + z.w,
          top: z.y,
          bot: z.y + z.h,
          h: z.h,
          cy: z.y + z.h * 0.5,
          strength: s > 1e-4 ? clamp01(z.strength / s) : 1,
        }));
        envelopes.push(buildSingleLevelEnvelope(rows, s, s, "line"));
      } else {
        let prevS = 0;
        for (const levelQ of uniqueQs) {
          const sub = entries.filter((e) => e.q >= levelQ);
          if (sub.length === 0) continue;
          const levelS = levelQ;
          const clearStrength = clamp01((levelS - prevS) / Math.max(1e-4, 1 - prevS));
          prevS = levelS;
          const rows: EnvelopeRow[] = sub.map((e) => ({
            left: e.zone.x,
            right: e.zone.x + e.zone.w,
            top: e.zone.y,
            bot: e.zone.y + e.zone.h,
            h: e.zone.h,
            cy: e.zone.y + e.zone.h * 0.5,
            strength: 1,
          }));
          envelopes.push(buildSingleLevelEnvelope(rows, levelS, clearStrength, "line"));
        }
      }
    }
  }

  for (const c of caretZones) {
    const cx = c.x + c.w * 0.5;
    const cy = c.y + c.h * 0.5;
    let covered = false;
    for (const env of envelopes) {
      if (env.kind !== "line" || env.strength < c.strength - 0.01) continue;
      if (cy >= env.yTop - 1 && cy <= env.yBot + 1) {
        const span = sampleTextEnvelopeAtY(env, cy);
        if (cx >= span.left - 2 && cx <= span.right + 2) {
          covered = true;
          break;
        }
      }
    }
    if (!covered) {
      envelopes.push(
        buildSingleLevelEnvelope(
          [
            {
              left: c.x,
              right: c.x + c.w,
              top: c.y,
              bot: c.y + c.h,
              h: c.h,
              cy,
              strength: 1,
            },
          ],
          c.strength,
          c.strength,
          "caret",
        ),
      );
    }
  }

  return envelopes;
}

function transformTextEnvelopesToCorner(
  envelopes: readonly TextRetreatEnvelope[] | undefined,
  tx: number,
  ty: number,
  sx: number,
  sy: number,
  maxRadius: number,
  margin = 48,
): TextRetreatEnvelope[] {
  if (!envelopes || envelopes.length === 0) return [];
  const invSx = sx >= 0 ? 1 : -1;
  const invSy = sy >= 0 ? 1 : -1;
  const bound = maxRadius + margin;
  const out: TextRetreatEnvelope[] = [];
  for (const env of envelopes) {
    if (env.strength <= 0.004) continue;
    const x0 = (env.minX - tx) * invSx;
    const x1 = (env.maxX - tx) * invSx;
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const y0 = (env.yTop - ty) * invSy;
    const y1 = (env.yBot - ty) * invSy;
    const yTop = Math.min(y0, y1);
    const yBot = Math.max(y0, y1);
    if (maxX < -margin || minX > bound || yBot < -margin || yTop > bound) continue;
    const transformed = env.samples.map((s) => {
      const sl = (s.left - tx) * invSx;
      const sr = (s.right - tx) * invSx;
      return {
        y: (s.y - ty) * invSy,
        left: Math.min(sl, sr),
        right: Math.max(sl, sr),
      };
    });
    if (invSy < 0) transformed.reverse();
    out.push({
      yTop,
      yBot,
      minX,
      maxX,
      strength: env.strength,
      clearStrength: env.clearStrength,
      kind: env.kind,
      samples: transformed,
    });
  }
  return out;
}

export function textRetreatVisibilityForEnvelopes(
  px: number,
  py: number,
  envelopes: readonly TextRetreatEnvelope[] | undefined,
  rx = DEFAULT_TEXT_RETREAT_RX,
  ry = DEFAULT_TEXT_RETREAT_RY,
): number {
  if (!envelopes || envelopes.length === 0) return 1;
  let minVis = 1;
  for (const env of envelopes) {
    if (env.strength <= 0.004) continue;
    if (px < env.minX - rx || px > env.maxX + rx || py < env.yTop - ry || py > env.yBot + ry) {
      continue;
    }
    let minEff = Infinity;
    if (py >= env.yTop && py <= env.yBot) {
      const span = sampleTextEnvelopeAtY(env, py);
      if (px >= span.left && px <= span.right) {
        minEff = 0;
      } else {
        const dx = Math.max(span.left - px, 0, px - span.right);
        minEff = Math.abs(dx) / rx;
      }
    } else {
      const cy =
        clamp01((py - env.yTop) / Math.max(1e-6, env.yBot - env.yTop)) * (env.yBot - env.yTop) +
        env.yTop;
      const span = sampleTextEnvelopeAtY(env, cy);
      const dx = Math.max(span.left - px, 0, px - span.right);
      const dy = Math.max(env.yTop - py, 0, py - env.yBot);
      minEff = Math.hypot(dx / rx, dy / ry);
    }
    if (minEff > 0) {
      for (const s of env.samples) {
        const dyAbs = Math.abs(s.y - py);
        if (dyAbs > ry) continue;
        const dx = Math.max(s.left - px, 0, px - s.right);
        const eff = Math.hypot(dx / rx, dyAbs / ry);
        if (eff < minEff) minEff = eff;
      }
    }
    const clearFactor = smoothstep(0.14, 1.0, minEff);
    const zoneVis = 1 - env.strength * (1 - clearFactor);
    if (zoneVis < minVis) minVis = zoneVis;
    if (minVis <= 0) return 0;
  }
  return minVis;
}

/**
 * Smooth anisotropic visibility multiplier around active eased text/caret envelopes.
 * Tight vertical falloff (ry = 11) keeps cracks near Attach unchanged when typing on
 * line 1, while wider horizontal falloff (rx = 36) lets tendrils near line ends retreat
 * and fade gradually over several characters.
 */
export function textRetreatVisibility(
  px: number,
  py: number,
  zones: readonly EasedTextZone[] | undefined,
  rx = DEFAULT_TEXT_RETREAT_RX,
  ry = DEFAULT_TEXT_RETREAT_RY,
): number {
  if (!zones || zones.length === 0) return 1;
  return textRetreatVisibilityForEnvelopes(px, py, buildTextRetreatEnvelopes(zones), rx, ry);
}

interface EasedZoneEntry {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  strength: number;
  tx: number;
  ty: number;
  tw: number;
  th: number;
  tr: number;
  ts: number;
  kind: "line" | "caret";
}

/**
 * Tracks per-line typed text rects and the active caret with silky asymmetric easing:
 * fast local retreat as typed characters approach frost, slower gradual return after
 * deleting/backspacing. Zero idle CPU once settled.
 */
export function createTextRetreatField(): TextRetreatField {
  const entries = new Map<string, EasedZoneEntry>();
  const kExpand = 14;
  const kRetreat = 10;
  const kReturn = 2.6;

  function applyTarget(
    key: string,
    rect: SafeZoneRect,
    kind: "line" | "caret",
    snap = false,
  ): void {
    const existing = entries.get(key);
    if (existing) {
      existing.tx = rect.x;
      existing.ty = rect.y;
      existing.tw = rect.w;
      existing.th = rect.h;
      existing.tr = rect.r;
      existing.ts = 1;
      existing.kind = kind;
      if (snap) {
        existing.x = rect.x;
        existing.y = rect.y;
        existing.w = rect.w;
        existing.h = rect.h;
        existing.r = rect.r;
        existing.strength = 1;
      }
    } else {
      entries.set(key, {
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        r: rect.r,
        strength: snap ? 1 : 0,
        tx: rect.x,
        ty: rect.y,
        tw: rect.w,
        th: rect.h,
        tr: rect.r,
        ts: 1,
        kind,
      });
    }
  }

  function isEntryAnimating(e: EasedZoneEntry): boolean {
    return (
      Math.abs(e.tx - e.x) > 0.15 ||
      Math.abs(e.ty - e.y) > 0.15 ||
      Math.abs(e.tw - e.w) > 0.15 ||
      Math.abs(e.th - e.h) > 0.15 ||
      Math.abs(e.ts - e.strength) > 0.004
    );
  }

  return {
    setTargets(typedLines, caretZone, opts) {
      const snap = Boolean(opts?.snap);
      const seen = new Set<string>();
      for (let i = 0; i < typedLines.length; i++) {
        const line = typedLines[i];
        if (!line) continue;
        const key = `line-${i}`;
        seen.add(key);
        applyTarget(key, line, "line", snap);
      }
      if (caretZone) {
        seen.add("caret");
        applyTarget("caret", caretZone, "caret", snap);
      }
      for (const [key, entry] of entries) {
        if (!seen.has(key)) {
          if (snap) {
            entries.delete(key);
          } else {
            entry.ts = 0;
          }
        }
      }
    },
    step(dtSec) {
      if (entries.size === 0) return false;
      const dt = Math.max(0, Math.min(0.05, dtSec));
      const fExpand = 1 - Math.exp(-kExpand * dt);
      const fRetreat = 1 - Math.exp(-kRetreat * dt);
      const fReturn = 1 - Math.exp(-kReturn * dt);
      let animating = false;

      for (const [key, e] of entries) {
        const fPos = e.ts > 0 ? fExpand : fReturn;
        e.x += (e.tx - e.x) * fPos;
        e.y += (e.ty - e.y) * fPos;
        e.w += (e.tw - e.w) * (e.tw >= e.w ? fExpand : fReturn);
        e.h += (e.th - e.h) * (e.th >= e.h ? fExpand : fReturn);
        e.r += (e.tr - e.r) * fPos;
        e.strength += (e.ts - e.strength) * (e.ts >= e.strength ? fRetreat : fReturn);

        if (e.ts === 0 && e.strength < 0.004) {
          entries.delete(key);
          continue;
        }
        if (Math.abs(e.tx - e.x) <= 0.15) e.x = e.tx;
        if (Math.abs(e.ty - e.y) <= 0.15) e.y = e.ty;
        if (Math.abs(e.tw - e.w) <= 0.15) e.w = e.tw;
        if (Math.abs(e.th - e.h) <= 0.15) e.h = e.th;
        if (Math.abs(e.tr - e.r) <= 0.15) e.r = e.tr;
        if (Math.abs(e.ts - e.strength) <= 0.004) e.strength = e.ts;

        if (isEntryAnimating(e)) {
          animating = true;
        }
      }
      return animating;
    },
    isAnimating() {
      for (const e of entries.values()) {
        if (isEntryAnimating(e)) return true;
      }
      return false;
    },
    getActiveZones() {
      if (entries.size === 0) return [];
      const out: EasedTextZone[] = [];
      for (const e of entries.values()) {
        if (e.strength <= 0.004 || e.w <= 0.5 || e.h <= 0.5) continue;
        out.push({
          x: e.x,
          y: e.y,
          w: e.w,
          h: e.h,
          r: e.r,
          strength: e.strength,
          kind: e.kind,
        });
      }
      return out;
    },
    getSignature() {
      if (entries.size === 0) return "";
      const parts: string[] = [];
      for (const [key, e] of entries) {
        if (e.strength <= 0.004 && e.ts === 0) continue;
        parts.push(
          `${key}:${Math.round(e.x)},${Math.round(e.y)},${Math.round(e.w)},${Math.round(e.h)},${Math.round(e.strength * 100)}`,
        );
      }
      parts.sort();
      return parts.join(";");
    },
    reset() {
      entries.clear();
    },
  };
}

function traceMinkowskiEnvelopePath(
  ctx: CanvasRenderingContext2D,
  env: TextRetreatEnvelope,
  d: number,
): void {
  const samples = env.samples;
  if (samples.length === 0) return;

  if (d <= 0.01) {
    const s0 = samples[0]!;
    ctx.moveTo(s0.right, s0.y);
    for (let i = 1; i < samples.length; i++) {
      const s = samples[i]!;
      ctx.lineTo(s.right, s.y);
    }
    for (let i = samples.length - 1; i >= 0; i--) {
      const s = samples[i]!;
      ctx.lineTo(s.left, s.y);
    }
    ctx.closePath();
    return;
  }

  const yStart = env.yTop - d;
  const yEnd = env.yBot + d;
  const rawYs: number[] = [yStart, env.yTop, env.yBot, yEnd];
  const capMargin = d + 6;
  let y = yStart;
  while (y < yEnd) {
    rawYs.push(y);
    y += y - env.yTop < capMargin || env.yBot - y < capMargin ? 1 : 2;
  }
  rawYs.sort((a, b) => a - b);

  const ys: number[] = [];
  for (const cy of rawYs) {
    if (cy < yStart - 0.01 || cy > yEnd + 0.01) continue;
    const prev = ys[ys.length - 1];
    if (prev === undefined || cy - prev > 0.25) {
      ys.push(cy);
    }
  }
  if ((ys[ys.length - 1] ?? yStart) < yEnd - 0.01) ys.push(yEnd);

  const d2 = d * d;
  const lefts: number[] = [];
  const rights: number[] = [];
  for (const cy of ys) {
    const clampedY = cy <= env.yTop ? env.yTop : cy >= env.yBot ? env.yBot : cy;
    const baseSpan = sampleTextEnvelopeAtY(env, clampedY);
    const dyBase = cy - clampedY;
    const baseRad = dyBase * dyBase < d2 ? Math.sqrt(d2 - dyBase * dyBase) : 0;
    let minL = baseSpan.left - baseRad;
    let maxR = baseSpan.right + baseRad;
    for (const s of samples) {
      const dy = cy - s.y;
      const dy2 = dy * dy;
      if (dy2 > d2) continue;
      const reach = Math.sqrt(d2 - dy2);
      const cl = s.left - reach;
      const cr = s.right + reach;
      if (cl < minL) minL = cl;
      if (cr > maxR) maxR = cr;
    }
    lefts.push(minL);
    rights.push(maxR);
  }

  ctx.moveTo(rights[0] ?? env.maxX, ys[0] ?? yStart);
  for (let i = 1; i < ys.length; i++) {
    ctx.lineTo(rights[i] ?? env.maxX, ys[i] ?? yEnd);
  }
  for (let i = ys.length - 1; i >= 0; i--) {
    ctx.lineTo(lefts[i] ?? env.minX, ys[i] ?? yStart);
  }
  ctx.closePath();
}

function softClearEasedTextEnvelopes(
  ctx: CanvasRenderingContext2D,
  envelopes: readonly TextRetreatEnvelope[],
  featherPx = 10,
): void {
  const active = envelopes.filter((env) => env.clearStrength > 0.01 && env.samples.length > 0);
  if (active.length === 0) return;
  const steps = 8;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000000";

  for (const env of active) {
    let prevT = 1;
    for (let k = steps - 1; k >= 1; k--) {
      const d = (featherPx * k) / steps;
      const targetT = 1 - env.clearStrength * (1 - smoothstep(0, featherPx, d));
      const conditionalAlpha = prevT > 1e-4 ? Math.max(0, Math.min(1, 1 - targetT / prevT)) : 0;
      prevT = targetT;
      if (conditionalAlpha <= 0.002) continue;
      ctx.globalAlpha = conditionalAlpha;
      ctx.beginPath();
      traceMinkowskiEnvelopePath(ctx, env, d);
      ctx.fill();
    }
    const innerTargetT = 1 - env.clearStrength;
    const innerAlpha =
      prevT > 1e-4 ? Math.max(0, Math.min(1, 1 - innerTargetT / prevT)) : env.clearStrength;
    if (innerAlpha > 0.002) {
      ctx.globalAlpha = innerAlpha;
      ctx.beginPath();
      traceMinkowskiEnvelopePath(ctx, env, 0);
      ctx.fill();
    }
  }
  ctx.restore();
}

function blendAngleTowardVector(angle: number, dirX: number, dirY: number, blend: number): number {
  const targetAngle = Math.atan2(dirY, dirX);
  let delta = targetAngle - angle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return angle + delta * blend;
}

export function buildCrackBranch(
  rng: () => number,
  x0: number,
  y0: number,
  angle: number,
  totalLen: number,
  depth: number,
  widthStart: number,
  safeZones?: readonly SafeZoneRect[] | undefined,
  branchSeed = 0,
): CornerCracks {
  const segments: CrackSegment[] = [];
  const glints: StarGlint[] = [];
  const hasZones = safeZones !== undefined && safeZones.length > 0;
  if (hasZones && pointInsideAnySafeZone(x0, y0, safeZones, 0)) {
    return { segments, glints };
  }

  const segCount = Math.max(3, Math.round(totalLen / (depth === 0 ? 11 : 8)));
  const baseStep = totalLen / segCount;
  let cx = x0;
  let cy = y0;
  let a = angle;
  let spawnedAvoidanceSplit = false;

  for (let i = 0; i < segCount; i++) {
    const t = i / segCount;
    const tNext = (i + 1) / segCount;
    const kink = (rng() - 0.5) * (depth === 0 ? 0.52 : 0.44);
    // Enforce crisp crystalline angle deviation so cracks feel fractured, not wiggly.
    const sign = kink >= 0 ? 1 : -1;
    a += depth === 0 ? sign * Math.max(0.14, Math.abs(kink)) * (i === 0 ? 0.45 : 1) : kink;
    // Gently steer primary cracks along the frame zone rather than straight into center text.
    if (depth === 0 && cx > 65 * (x0 > 0 ? 1 : 0.5) && cy > 48) {
      a += a < Math.PI / 4 ? -0.18 : 0.18;
    }

    let step = baseStep * (0.72 + rng() * 0.56);
    let nx = cx + Math.cos(a) * step;
    let ny = cy + Math.sin(a) * step;
    let tipMinDist = Infinity;

    if (hasZones) {
      const flowHere = safeZoneFlowField(
        cx,
        cy,
        Math.cos(a),
        Math.sin(a),
        safeZones,
        CRACK_DEFLECT_MARGIN,
      );
      if (flowHere.minDist < 30) {
        step *= 0.58;
      }
      if (flowHere.strength > 0) {
        const blend = flowHere.minDist < 8 ? 0.88 : 0.48 + 0.36 * flowHere.strength;
        a = blendAngleTowardVector(a, flowHere.dirX, flowHere.dirY, blend);

        // Control-avoidance branching: when a primary crack hits a rounded button head-on,
        // fork a secondary curving crack around the opposite tangent while the main stem bends.
        if (
          depth === 0 &&
          !spawnedAvoidanceSplit &&
          flowHere.headOn > 0.45 &&
          flowHere.minDist >= 10 &&
          flowHere.minDist <= 34
        ) {
          spawnedAvoidanceSplit = true;
          const oppLen = Math.max(12, totalLen * (1 - t) * 0.62);
          // Build opposite tangent from nearest contour normal.
          const t1x = -flowHere.nearestNormalY;
          const t1y = flowHere.nearestNormalX;
          const chosenX = Math.cos(a);
          const chosenY = Math.sin(a);
          const dotChosen = t1x * chosenX + t1y * chosenY;
          const oppX = (dotChosen >= 0 ? -t1x : t1x) + flowHere.nearestNormalX * 0.25;
          const oppY = (dotChosen >= 0 ? -t1y : t1y) + flowHere.nearestNormalY * 0.25;
          const oppAngle = Math.atan2(oppY, oppX);
          const oppSeed = (branchSeed ^ 0x51a7c3) + i * 131;
          const oppBranch = buildCrackBranch(
            mulberry32(oppSeed),
            cx,
            cy,
            oppAngle,
            oppLen,
            depth + 1,
            Math.max(0.45, widthStart * (1 - t * 0.55) * 0.82),
            safeZones,
            oppSeed,
          );
          segments.push(...oppBranch.segments);
          glints.push(...oppBranch.glints);
        }
      }

      nx = cx + Math.cos(a) * step;
      ny = cy + Math.sin(a) * step;

      // Second lookahead deflection using the candidate tip keeps cracks bending cleanly around corners.
      const flowTip = safeZoneFlowField(
        nx,
        ny,
        Math.cos(a),
        Math.sin(a),
        safeZones,
        CRACK_DEFLECT_MARGIN,
      );
      tipMinDist = flowTip.minDist;
      if (flowTip.strength > 0) {
        const blendTip = flowTip.minDist < 8 ? 0.92 : 0.42 + 0.42 * flowTip.strength;
        a = blendAngleTowardVector(a, flowTip.dirX, flowTip.dirY, blendTip);
        nx = cx + Math.cos(a) * step;
        ny = cy + Math.sin(a) * step;
        tipMinDist = minSafeZoneDistance(nx, ny, safeZones).dist;
      }
    }

    let taper0 = hasZones ? safeZoneFalloffFactor(cx, cy, safeZones, CRACK_TAPER_FEATHER) : 1;
    let taper1 = hasZones ? safeZoneFalloffFactor(nx, ny, safeZones, CRACK_TAPER_FEATHER) : 1;
    let w0 = Math.max(0.24, widthStart * (1 - t * 0.72)) * (0.22 + 0.78 * taper0);
    let w1 = Math.max(0.22, widthStart * (1 - tNext * 0.72)) * (0.22 + 0.78 * taper1);

    let stopAfter = false;
    if (hasZones) {
      const endPt = segmentClipAgainstSafeZones(cx, cy, nx, ny, safeZones);
      if (!endPt) break;
      const wasClipped = Math.hypot(endPt.x - nx, endPt.y - ny) > 0.01;
      if (wasClipped) {
        nx = endPt.x;
        ny = endPt.y;
        stopAfter = true;
      }
      if (Math.hypot(nx - cx, ny - cy) < 0.35) break;
      if (stopAfter || tipMinDist <= 3 || taper1 < 0.04) {
        w1 = 0.2;
        taper1 = 0;
        stopAfter = true;
      }
    }

    segments.push({ x0: cx, y0: cy, x1: nx, y1: ny, w0, w1, t, tNext, depth, taper0, taper1 });

    if (stopAfter) break;

    const canSplit =
      (depth === 0 && i >= 0 && i < segCount - 1 && rng() < 0.72) ||
      (depth === 1 && i < segCount - 1 && totalLen > 18 && rng() < 0.42);
    if (canSplit) {
      const bSide = rng() < 0.5 ? 1 : -1;
      const bAngle = a + bSide * (0.52 + rng() * 0.36);
      const bLen =
        totalLen * (depth === 0 ? 0.34 + rng() * 0.24 : 0.42 + rng() * 0.2) * (1 - t * 0.48);
      if (bLen >= 7) {
        const childSeed = (branchSeed ^ 0x2c9e1d) + i * 257;
        const child = buildCrackBranch(
          mulberry32(childSeed),
          nx,
          ny,
          bAngle,
          bLen,
          depth + 1,
          w1 * 0.85,
          safeZones,
          childSeed,
        );
        segments.push(...child.segments);
        glints.push(...child.glints);
        if (depth === 0 && rng() < 0.65) {
          const size = 2.4 + rng() * 2.1;
          const rot = rng() * 0.5;
          const fall = hasZones ? safeZoneFalloffFactor(nx, ny, safeZones, 24) : 1;
          const alpha = (0.72 + rng() * 0.25) * fall;
          if (!hasZones || isAreaClearOfSafeZones(nx, ny, size + 4, safeZones, 0)) {
            if (alpha > 0.04) {
              glints.push({
                x: nx,
                y: ny,
                size,
                rot,
                alpha,
              });
            }
          }
        }
      }
    }
    cx = nx;
    cy = ny;
  }
  return { segments, glints };
}

export function buildCornerCracks(
  seed: number,
  scale: number,
  radius: number,
  safeZones?: readonly SafeZoneRect[] | undefined,
): CornerCracks {
  const primaryCount = scale >= 0.9 ? 7 : scale >= 0.65 ? 5 : 4;
  const allSegs: CrackSegment[] = [];
  const allGlints: StarGlint[] = [];
  const hasZones = safeZones !== undefined && safeZones.length > 0;

  for (let i = 0; i < primaryCount; i++) {
    const branchSeed = (seed * 73 + 17 + i * 9973) | 0;
    const branchRng = mulberry32(branchSeed);
    let sx = 0;
    let sy = 0;
    let ang = Math.PI / 4;
    if (i === 0 || i === 1) {
      // Originate right on the rounded corner arc for dramatic glass fracture feel.
      const k = Math.PI + ((i + 0.35 + branchRng() * 0.3) / 2) * (Math.PI / 2);
      sx = Math.max(0.5, radius + Math.cos(k) * radius);
      sy = Math.max(0.5, radius + Math.sin(k) * radius);
      ang = Math.PI / 4 + (branchRng() - 0.5) * 0.55;
    } else if (i % 2 === 0) {
      // Along top edge shooting diagonally inward.
      sx = radius + 6 + branchRng() * 98 * scale;
      sy = 0.5;
      ang = Math.PI / 2 + (branchRng() - 0.32) * 0.92;
    } else {
      // Along vertical edge shooting horizontally/diagonally inward.
      sx = 0.5;
      sy = radius + 4 + branchRng() * 62 * scale;
      ang = (branchRng() - 0.32) * 0.92;
    }
    const len = (42 + branchRng() * 63) * scale;
    const wStart = scale >= 0.9 ? 1.35 : scale >= 0.65 ? 1.1 : 0.9;
    if (hasZones && pointInsideAnySafeZone(sx, sy, safeZones, 0)) continue;
    const branch = buildCrackBranch(branchRng, sx, sy, ang, len, 0, wStart, safeZones, branchSeed);
    allSegs.push(...branch.segments);
    allGlints.push(...branch.glints);
  }
  const glints = hasZones
    ? allGlints.filter((g) => isAreaClearOfSafeZones(g.x, g.y, g.size + 4, safeZones, 0))
    : allGlints;
  return { segments: allSegs, glints };
}

export function buildCornerGeometry(
  seed: number,
  scale: number,
  radius: number,
  safeZones?: readonly SafeZoneRect[] | undefined,
): CornerGeometry {
  const baseKey = `${seed}:${scale.toFixed(3)}`;
  let specks = lruGet(speckCache, baseKey);
  if (!specks) {
    const rMax = 175 * scale;
    const rng = mulberry32(seed);
    const count = Math.round(1300 * Math.min(1.25, scale));
    const list: FrostSpeck[] = [];
    for (let i = 0; i < count; i++) {
      const d = Math.pow(rng(), 1.65) * rMax;
      const ang = rng() * (Math.PI / 2);
      const alphaBase = rng();
      const big = rng() < 0.09;
      list.push({
        x: Math.cos(ang) * d,
        y: Math.sin(ang) * d,
        d,
        baseAlpha: 0.06 + alphaBase * 0.32,
        size: big ? 1.5 : 0.85,
      });
    }
    specks = list;
    lruSet(speckCache, baseKey, specks, 48);
  }

  const detailKey = `${baseKey}:${radius.toFixed(1)}`;
  let ferns = lruGet(fernCache, detailKey);
  if (!ferns) {
    const rng = mulberry32(seed + 99);
    const anchors: Array<{ x: number; y: number; a: number; d: number }> = [];
    for (let x = radius - 2; x < 150 * scale; x += 9 + rng() * 7) {
      anchors.push({ x, y: 0, a: Math.PI / 2 + (rng() - 0.5) * 0.9, d: x });
    }
    for (let y = radius - 2; y < 84 * scale + 12; y += 9 + rng() * 7) {
      anchors.push({ x: 0, y, a: (rng() - 0.5) * 0.9, d: y * 1.7 });
    }
    for (let i = 0; i < 2; i++) {
      const k = Math.PI + ((i + 0.5) / 2) * (Math.PI / 2);
      anchors.push({
        x: radius + Math.cos(k) * radius,
        y: radius + Math.sin(k) * radius,
        a: k + Math.PI + (rng() - 0.5) * 0.4,
        d: 30 * scale,
      });
    }
    ferns = anchors.map((anc, idx) => {
      const near = 1 - clamp01(anc.d / (150 * scale));
      const len = (5 + 24 * Math.pow(near, 1.3)) * Math.pow(scale, 0.5) * (0.6 + rng() * 0.7);
      return {
        seed: seed * 13 + idx * 101,
        x: anc.x,
        y: anc.y,
        a: anc.a,
        len,
        near,
        baseAlpha: 0.11 + 0.32 * near,
      };
    });
    lruSet(fernCache, detailKey, ferns, 48);
  }

  const zoneHash = safeZones && safeZones.length > 0 ? hashSafeZones(safeZones) : "0";
  const crackKey = `${detailKey}:${zoneHash}`;
  let cracks = lruGet(crackCache, crackKey);
  if (!cracks) {
    cracks = buildCornerCracks(seed, scale, radius, safeZones);
    lruSet(crackCache, crackKey, cracks, 48);
  }
  return { specks, ferns, cracks };
}

export function drawFrostFern(
  ctx: CanvasRenderingContext2D,
  seed: number,
  x0: number,
  y0: number,
  angle: number,
  len: number,
  depth: number,
  alpha: number,
  progress: number,
  safeZones?: readonly SafeZoneRect[] | undefined,
  textRetreatZones?: readonly EasedTextZone[] | undefined,
  precomputedEnvelopes?: readonly TextRetreatEnvelope[] | undefined,
): void {
  if (progress <= 0 || len < 2.5) return;
  const hasZones = safeZones !== undefined && safeZones.length > 0;
  const textEnvelopes =
    precomputedEnvelopes ??
    (textRetreatZones && textRetreatZones.length > 0
      ? buildTextRetreatEnvelopes(textRetreatZones)
      : undefined);
  const hasTextRetreat = textEnvelopes !== undefined && textEnvelopes.length > 0;
  const startFall = hasZones ? safeZoneFalloffFactor(x0, y0, safeZones, 20) : 1;
  if (startFall < 0.05) return;

  const rng = mulberry32(seed);
  const segs = Math.max(3, Math.round(len / 4.5));
  const step = len / segs;
  let cx = x0;
  let cy = y0;
  let a = angle;
  for (let i = 1; i <= segs; i++) {
    a += (rng() - 0.5) * 0.16;
    const t = i / segs;
    const tPrev = (i - 1) / segs;
    const r1 = rng();
    const r2 = rng();
    if (hasZones) {
      const flow = safeZoneFlowField(cx, cy, Math.cos(a), Math.sin(a), safeZones, 24);
      if (flow.strength > 0) {
        a = blendAngleTowardVector(
          a,
          flow.dirX,
          flow.dirY,
          flow.minDist < 6 ? 0.72 : 0.45 * flow.strength,
        );
      }
    }
    const nx = cx + Math.cos(a) * step;
    const ny = cy + Math.sin(a) * step;
    const segFall = hasZones
      ? safeZoneFalloffFactor((cx + nx) * 0.5, (cy + ny) * 0.5, safeZones, 20)
      : 1;
    if (segFall < 0.05) break;
    const textVis = hasTextRetreat
      ? textRetreatVisibilityForEnvelopes((cx + nx) * 0.5, (cy + ny) * 0.5, textEnvelopes, 34, 11)
      : 1;
    if (tPrev < progress && textVis > 0.02) {
      const u = clamp01((progress - tPrev) * segs);
      ctx.globalAlpha = clamp01(alpha * (1 - t * 0.7) * segFall * textVis);
      ctx.lineWidth = Math.max(
        0.32,
        (1.05 - depth * 0.28) * (1 - t * 0.45) * (0.35 + 0.65 * segFall) * (0.3 + 0.7 * textVis),
      );
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + (nx - cx) * u, cy + (ny - cy) * u);
      ctx.stroke();
      if (
        (depth < 1 || (depth < 2 && len > 13)) &&
        i < segs &&
        u >= 1 &&
        segFall > 0.18 &&
        textVis > 0.12
      ) {
        const bLen = len * 0.36 * (1 - t * 0.8) * (0.7 + r1 * 0.6);
        const bProg = clamp01(((progress - t) / (1 - t + 0.001)) * 1.15);
        const nextSeed = (seed * 31 + i * 7) % 2147483000;
        drawFrostFern(
          ctx,
          nextSeed + 1,
          nx,
          ny,
          a + 0.95,
          bLen,
          depth + 1,
          alpha * 0.8,
          bProg,
          safeZones,
          undefined,
          textEnvelopes,
        );
        drawFrostFern(
          ctx,
          nextSeed + 2,
          nx,
          ny,
          a - 0.95,
          bLen * (0.6 + r2 * 0.6),
          depth + 1,
          alpha * 0.8,
          bProg,
          safeZones,
          undefined,
          textEnvelopes,
        );
      }
    }
    cx = nx;
    cy = ny;
  }
}

export function drawStarGlint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  colorRgb: string,
  alpha: number,
): void {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = clamp01(alpha);
  ctx.strokeStyle = `rgb(${colorRgb})`;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.lineTo(size, 0);
  ctx.moveTo(0, -size);
  ctx.lineTo(0, size);
  ctx.stroke();
  ctx.fillStyle = `rgb(${colorRgb})`;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.65, size * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawIceCracks(
  ctx: CanvasRenderingContext2D,
  cracks: CornerCracks,
  grow: number,
  palette: FrostPalette,
  textRetreatZones?: readonly EasedTextZone[] | undefined,
  precomputedEnvelopes?: readonly TextRetreatEnvelope[] | undefined,
): void {
  if (!cracks.segments.length || grow < 0.08) return;
  const progress = clamp01((grow - 0.08) / 0.86);
  if (progress <= 0) return;
  const textEnvelopes =
    precomputedEnvelopes ??
    (textRetreatZones && textRetreatZones.length > 0
      ? buildTextRetreatEnvelopes(textRetreatZones)
      : undefined);
  const hasTextRetreat = textEnvelopes !== undefined && textEnvelopes.length > 0;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "miter";

  const segTaper = (s: CrackSegment): number => {
    const t0 = s.taper0 ?? 1;
    const t1 = s.taper1 ?? 1;
    const blended = 0.5 * Math.min(t0, t1) + 0.25 * (t0 + t1);
    return Math.pow(clamp01(blended), 1.25);
  };

  const computeSegSpan = (
    s: CrackSegment,
    baseU: number,
  ): { x0: number; y0: number; x1: number; y1: number; vis: number } | null => {
    if (!hasTextRetreat) {
      return {
        x0: s.x0,
        y0: s.y0,
        x1: s.x0 + (s.x1 - s.x0) * baseU,
        y1: s.y0 + (s.y1 - s.y0) * baseU,
        vis: 1,
      };
    }
    const vis0 = textRetreatVisibilityForEnvelopes(s.x0, s.y0, textEnvelopes);
    const vis1 = textRetreatVisibilityForEnvelopes(s.x1, s.y1, textEnvelopes);
    if (Math.max(vis0, vis1) <= 0.01) return null;
    const minVis = Math.min(vis0, vis1);
    const avgVis = 0.5 * (vis0 + vis1);
    const vis = Math.pow(clamp01(0.55 * avgVis + 0.45 * minVis), 1.15);
    if (vis <= 0.01) return null;

    let startU = 0;
    let endU = baseU;
    if (vis1 < vis0) {
      endU = Math.min(endU, smoothstep(0.02, 0.88, vis1));
    } else if (vis0 < vis1) {
      startU = 1 - smoothstep(0.02, 0.88, vis0);
    }
    if (endU - startU <= 0.005) return null;
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    return {
      x0: s.x0 + dx * startU,
      y0: s.y0 + dy * startU,
      x1: s.x0 + dx * endU,
      y1: s.y0 + dy * endU,
      vis,
    };
  };

  // Pass 1: translucent ice-blue halo glow
  ctx.strokeStyle = palette.crackGlowRgba;
  for (const s of cracks.segments) {
    if (s.t >= progress) continue;
    const taper = segTaper(s);
    if (taper <= 0.01) continue;
    const u = clamp01((progress - s.t) / (s.tNext - s.t + 0.0001));
    const span = computeSegSpan(s, u);
    if (!span) continue;
    const fade = (1 - s.t * 0.65) * (s.depth === 0 ? 1 : s.depth === 1 ? 0.78 : 0.56);
    ctx.globalAlpha = clamp01(fade * grow * 0.92 * taper * span.vis);
    ctx.lineWidth = Math.max(0.4, (s.w0 + 1.8 * taper) * (0.25 + 0.75 * span.vis));
    ctx.beginPath();
    ctx.moveTo(span.x0, span.y0);
    ctx.lineTo(span.x1, span.y1);
    ctx.stroke();
  }

  // Pass 2: offset refraction shadow/edge for etched 3D glass depth
  ctx.strokeStyle = palette.crackShadowRgba;
  for (const s of cracks.segments) {
    if (s.t >= progress || s.depth > 1) continue;
    const taper = segTaper(s);
    if (taper <= 0.01) continue;
    const u = clamp01((progress - s.t) / (s.tNext - s.t + 0.0001));
    const span = computeSegSpan(s, u);
    if (!span) continue;
    const fade = (1 - s.t * 0.62) * (s.depth === 0 ? 0.9 : 0.6);
    ctx.globalAlpha = clamp01(fade * grow * taper * span.vis);
    ctx.lineWidth = Math.max(0.32, s.w0 * 0.95 * (0.25 + 0.75 * span.vis));
    ctx.beginPath();
    ctx.moveTo(span.x0 + 0.8, span.y0 + 0.8);
    ctx.lineTo(span.x1 + 0.8, span.y1 + 0.8);
    ctx.stroke();
  }

  // Pass 3: razor-sharp bright fracture core
  ctx.strokeStyle = `rgb(${palette.crackCoreRgb})`;
  for (const s of cracks.segments) {
    if (s.t >= progress) continue;
    const taper = segTaper(s);
    if (taper <= 0.01) continue;
    const u = clamp01((progress - s.t) / (s.tNext - s.t + 0.0001));
    const span = computeSegSpan(s, u);
    if (!span) continue;
    const fade = (1 - s.t * 0.58) * (s.depth === 0 ? 0.94 : s.depth === 1 ? 0.72 : 0.52);
    ctx.globalAlpha = clamp01(fade * grow * taper * span.vis);
    ctx.lineWidth = Math.max(0.24, (s.w0 + s.w1) * 0.5 * (0.25 + 0.75 * span.vis));
    ctx.beginPath();
    ctx.moveTo(span.x0, span.y0);
    ctx.lineTo(span.x1, span.y1);
    ctx.stroke();
  }

  // Crystalline 4-point star glints at select primary junctions
  for (const g of cracks.glints) {
    const gVis = hasTextRetreat ? textRetreatVisibilityForEnvelopes(g.x, g.y, textEnvelopes) : 1;
    if (gVis <= 0.02) continue;
    drawStarGlint(
      ctx,
      g.x,
      g.y,
      g.size * (0.65 + 0.35 * grow) * (0.4 + 0.6 * gVis),
      g.rot,
      palette.glintRgb,
      g.alpha * grow * clamp01(progress * 1.4 - 0.15) * gVis,
    );
  }
  ctx.restore();
}

export function drawCornerFrost(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  sx: number,
  sy: number,
  scale: number,
  seed: number,
  grow: number,
  cornerRadius: number,
  palette: FrostPalette,
  safeZones?: readonly SafeZoneRect[] | undefined,
  textRetreatZones?: readonly EasedTextZone[] | undefined,
  precomputedEnvelopes?: readonly TextRetreatEnvelope[] | undefined,
): void {
  const r = 175 * scale * (0.28 + 0.72 * grow);
  if (r <= 1) return;
  const rad = Math.max(1, Math.min(cornerRadius, r));
  const localZones =
    safeZones && safeZones.length > 0
      ? transformSafeZonesToCorner(safeZones, tx, ty, sx, sy, r, 42)
      : undefined;
  const baseTextEnvelopes =
    precomputedEnvelopes ??
    (textRetreatZones && textRetreatZones.length > 0
      ? buildTextRetreatEnvelopes(textRetreatZones)
      : undefined);
  const localTextEnvelopes =
    baseTextEnvelopes && baseTextEnvelopes.length > 0
      ? transformTextEnvelopesToCorner(baseTextEnvelopes, tx, ty, sx, sy, r, 48)
      : undefined;
  const hasZones = localZones !== undefined && localZones.length > 0;
  const hasTextZones = localTextEnvelopes !== undefined && localTextEnvelopes.length > 0;
  const geom = buildCornerGeometry(seed, scale, rad, localZones);
  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(sx, sy);

  // Contour-molded edge-hugging frost clouds whose radii shrink organically before safe zones
  // (eliminating uniform corner haze squares punched with holes).
  if (!hasZones) {
    const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    haze.addColorStop(0, `rgba(${palette.hazeRgb},${palette.hazeAlpha0 * grow})`);
    haze.addColorStop(0.45, `rgba(${palette.hazeRgb},${palette.hazeAlpha1 * grow})`);
    haze.addColorStop(1, `rgba(${palette.hazeRgb},0)`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, r, r);
  } else {
    const clouds: readonly {
      readonly ax: number;
      readonly ay: number;
      readonly tr: number;
      readonly w: number;
    }[] = [
      { ax: rad * 0.25, ay: rad * 0.25, tr: r * 0.92, w: 0.95 },
      { ax: r * 0.28, ay: 4, tr: r * 0.62, w: 0.7 },
      { ax: r * 0.56, ay: 4, tr: r * 0.44, w: 0.52 },
      { ax: 4, ay: r * 0.26, tr: r * 0.56, w: 0.65 },
      { ax: 4, ay: r * 0.52, tr: r * 0.4, w: 0.46 },
      { ax: r * 0.22, ay: r * 0.22, tr: r * 0.68, w: 0.62 },
    ];
    for (const c of clouds) {
      const avail = minSafeZoneDistance(c.ax, c.ay, localZones).dist;
      const cr = Math.min(c.tr, Math.max(0, avail - 2));
      if (cr < 6) continue;
      const a0 = palette.hazeAlpha0 * grow * c.w * 0.78;
      const a1 = palette.hazeAlpha1 * grow * c.w * 0.72;
      const g = ctx.createRadialGradient(c.ax, c.ay, 0, c.ax, c.ay, cr);
      g.addColorStop(0, `rgba(${palette.hazeRgb},${a0})`);
      g.addColorStop(0.5, `rgba(${palette.hazeRgb},${a1})`);
      g.addColorStop(1, `rgba(${palette.hazeRgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.ax, c.ay, cr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const speckMax = 0.38 * palette.speckAlphaScale * grow;
  if (speckMax > 0.002) {
    const buckets: FrostSpeck[][] = Array.from({ length: 8 }, () => []);
    for (let si = 0; si < geom.specks.length; si++) {
      const s = geom.specks[si];
      if (!s || s.d > r) continue;
      let fall = 1;
      if (hasZones) {
        fall = safeZoneFalloffFactor(s.x, s.y, localZones, 26);
        if (fall <= 0.04) continue;
        // Deterministic spatial density thinning so crystals dissolve naturally around controls.
        const keepHash = ((si * 2654435761) >>> 0) / 4294967296;
        if (keepHash > fall * fall + 0.12) continue;
      }
      if (hasTextZones) {
        const textVis = textRetreatVisibilityForEnvelopes(s.x, s.y, localTextEnvelopes, 34, 11);
        fall *= textVis;
        if (fall <= 0.04) continue;
      }
      const b = Math.min(
        7,
        Math.floor(
          (((1 - s.d / r) * s.baseAlpha * palette.speckAlphaScale * grow * fall) / speckMax) * 8,
        ),
      );
      buckets[b]?.push(s);
    }
    ctx.fillStyle = `rgb(${palette.speckRgb})`;
    for (let b = 0; b < 8; b++) {
      const list = buckets[b];
      if (!list || list.length === 0) continue;
      ctx.globalAlpha = clamp01(((b + 0.5) / 8) * speckMax);
      for (const s of list) ctx.fillRect(s.x, s.y, s.size, s.size);
    }
  }

  ctx.strokeStyle = `rgb(${palette.fernRgb})`;
  for (const f of geom.ferns) {
    if (hasZones && pointInsideAnySafeZone(f.x, f.y, localZones, 2)) continue;
    drawFrostFern(
      ctx,
      f.seed,
      f.x,
      f.y,
      f.a,
      f.len,
      0,
      f.baseAlpha * palette.fernAlphaScale,
      clamp01(grow * 1.7 - (1 - f.near) * 0.7),
      localZones,
      undefined,
      localTextEnvelopes,
    );
  }

  // Layered glass-fracture ice cracks (stable topology, smoothly faded/retreated near typed text)
  drawIceCracks(ctx, geom.cracks, grow, palette, undefined, localTextEnvelopes);

  ctx.globalAlpha = 1;
  const rim = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.94);
  rim.addColorStop(0, `rgba(${palette.rimRgb},${palette.rimAlpha * grow})`);
  rim.addColorStop(1, `rgba(${palette.rimRgb},0)`);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(r, 0.6);
  ctx.lineTo(rad, 0.6);
  ctx.arc(rad, rad, Math.max(0.5, rad - 0.6), -Math.PI / 2, Math.PI, true);
  ctx.lineTo(0.6, r);
  ctx.stroke();
  ctx.restore();
}

export function drawTopInnerRime(
  ctx: CanvasRenderingContext2D,
  width: number,
  topRadius: number,
  grow: number,
  palette: FrostPalette,
  pileHeights: Float32Array | null | undefined,
  safeZones?: readonly SafeZoneRect[] | undefined,
  textRetreatZones?: readonly EasedTextZone[] | undefined,
  precomputedEnvelopes?: readonly TextRetreatEnvelope[] | undefined,
): void {
  if (width <= 40 || grow < 0.08) return;
  const hasZones = safeZones !== undefined && safeZones.length > 0;
  const textEnvelopes =
    precomputedEnvelopes ??
    (textRetreatZones && textRetreatZones.length > 0
      ? buildTextRetreatEnvelopes(textRetreatZones)
      : undefined);
  const hasTextZones = textEnvelopes !== undefined && textEnvelopes.length > 0;
  const rimeH = 11 + 7 * grow;
  ctx.save();
  const grad = ctx.createLinearGradient(0, 0, 0, rimeH);
  grad.addColorStop(0, palette.rimeTopRgba);
  grad.addColorStop(0.55, palette.rimeMidRgba);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = clamp01(0.6 + 0.4 * grow);
  ctx.fillStyle = grad;
  const xStart = topRadius * 0.4;
  const xEnd = Math.max(xStart, width - topRadius * 0.4);
  if (!hasZones) {
    ctx.fillRect(xStart, 0, Math.max(0, xEnd - xStart), rimeH);
  } else {
    // Contoured top inner rime whose vertical depth flows smoothly around structural controls.
    const step = 8;
    const xs: number[] = [];
    const hs: number[] = [];
    for (let x = xStart; x < xEnd; x += step) {
      xs.push(x);
      const avail = minSafeZoneDistance(x, 0, safeZones).dist;
      hs.push(Math.min(rimeH, Math.max(2, avail - 3)));
    }
    xs.push(xEnd);
    hs.push(Math.min(rimeH, Math.max(2, minSafeZoneDistance(xEnd, 0, safeZones).dist - 3)));
    ctx.beginPath();
    ctx.moveTo(xStart, 0);
    ctx.lineTo(xEnd, 0);
    for (let i = xs.length - 1; i >= 0; i--) {
      ctx.lineTo(xs[i] ?? xStart, hs[i] ?? 2);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Sparse crystalline micro-icicle teeth hanging just inside the top rim beneath the snowdrift.
  const rng = mulberry32(313);
  const startX = Math.max(18, topRadius + 8);
  const endX = width - Math.max(18, topRadius + 8);
  const toothCount = Math.min(28, Math.max(6, Math.round((endX - startX) / 26)));

  for (let i = 0; i < toothCount; i++) {
    const tx = startX + ((i + 0.2 + rng() * 0.6) / toothCount) * (endX - startX);
    let pileBoost = 0;
    if (pileHeights && pileHeights.length > 0) {
      const idx = Math.max(
        0,
        Math.min(pileHeights.length - 1, Math.round((tx / width) * (pileHeights.length - 1))),
      );
      pileBoost = clamp01(((pileHeights[idx] ?? 0) - 7) / 14);
    }
    let len = (3 + rng() * 6) * (0.65 + 0.35 * grow) + pileBoost * 6.5;
    const halfW = 1.6 + rng() * 2.2 + pileBoost * 1.4;
    const tipOffset = (rng() - 0.5) * 0.8;
    if (hasZones) {
      const avail = minSafeZoneDistance(tx, 0, safeZones).dist;
      if (avail < 7) continue;
      len = Math.min(len, avail - 5);
      if (len < 2) continue;
    }
    const textVis = hasTextZones
      ? textRetreatVisibilityForEnvelopes(tx, len * 0.5, textEnvelopes, 34, 11)
      : 1;
    if (textVis <= 0.02) continue;
    const icGrad = ctx.createLinearGradient(tx, 0, tx, len);
    icGrad.addColorStop(
      0,
      `rgba(${palette.crackCoreRgb},${(0.46 * grow + pileBoost * 0.22) * textVis})`,
    );
    icGrad.addColorStop(1, `rgba(${palette.crackCoreRgb},0)`);
    ctx.globalAlpha = 1;
    ctx.fillStyle = icGrad;
    ctx.beginPath();
    ctx.moveTo(tx - halfW, 0);
    ctx.lineTo(tx + halfW, 0);
    ctx.lineTo(tx + tipOffset, len);
    ctx.closePath();
    ctx.fill();
  }

  // 2 to 4 delicate hairline top-edge ice cracks hanging down beneath the snowdrift.
  const crackRng = mulberry32(887);
  const extraCracks = Math.min(4, Math.max(2, Math.floor((endX - startX) / 180)));
  for (let c = 0; c < extraCracks; c++) {
    const cx = startX + ((c + 0.25 + crackRng() * 0.5) / extraCracks) * (endX - startX);
    let pileBoost = 0;
    if (pileHeights && pileHeights.length > 0) {
      const idx = Math.max(
        0,
        Math.min(pileHeights.length - 1, Math.round((cx / width) * (pileHeights.length - 1))),
      );
      pileBoost = clamp01(((pileHeights[idx] ?? 0) - 8) / 14);
    }
    let crackLen = 14 + crackRng() * 14 + pileBoost * 10;
    const crackAng = Math.PI / 2 + (crackRng() - 0.5) * 0.6;
    if (hasZones) {
      const avail = minSafeZoneDistance(cx, 0.5, safeZones).dist;
      if (avail < 7) continue;
      crackLen = Math.min(crackLen, avail - 3);
      if (crackLen < 5) continue;
    }
    const branchSeed = 887 + c * 9973;
    const branch = buildCrackBranch(
      mulberry32(branchSeed),
      cx,
      0.5,
      crackAng,
      crackLen,
      0,
      0.82,
      safeZones,
      branchSeed,
    );
    drawIceCracks(ctx, branch, grow * (0.62 + pileBoost * 0.35), palette, undefined, textEnvelopes);
  }
  ctx.restore();
}

export function drawCardFrost({
  ctx,
  width,
  height,
  grow,
  topRightRadius = 20,
  bottomLeftRadius = 20,
  topLeftRadius = 20,
  bottomRightRadius = 20,
  palette = FROST_DARK,
  pileHeights = null,
  safeZones,
  textRetreatZones,
}: CardFrostOptions): void {
  ctx.clearRect(0, 0, width, height);
  if (grow < 0.01 || width <= 0 || height <= 0) return;
  const scale = Math.min(1, (width * 0.92) / MAX_FROST_RADIUS);
  if (scale <= 0) return;

  const textEnvelopes =
    textRetreatZones && textRetreatZones.length > 0
      ? buildTextRetreatEnvelopes(textRetreatZones)
      : undefined;

  // 4-corner asymmetric framing: hero frost top-right, balanced cracks across all four corners.
  drawCornerFrost(
    ctx,
    width,
    0,
    -1,
    1,
    scale * 1.24,
    7,
    grow,
    topRightRadius,
    palette,
    safeZones,
    undefined,
    textEnvelopes,
  );
  drawCornerFrost(
    ctx,
    0,
    height,
    1,
    -1,
    scale * 0.74,
    23,
    grow,
    bottomLeftRadius,
    palette,
    safeZones,
    undefined,
    textEnvelopes,
  );
  drawCornerFrost(
    ctx,
    0,
    0,
    1,
    1,
    scale * 0.6,
    41,
    grow,
    topLeftRadius,
    palette,
    safeZones,
    undefined,
    textEnvelopes,
  );
  drawCornerFrost(
    ctx,
    width,
    height,
    -1,
    -1,
    scale * 0.46,
    59,
    grow,
    bottomRightRadius,
    palette,
    safeZones,
    undefined,
    textEnvelopes,
  );
  drawTopInnerRime(
    ctx,
    width,
    Math.max(topLeftRadius, topRightRadius),
    grow,
    palette,
    pileHeights,
    safeZones,
    undefined,
    textEnvelopes,
  );

  // Finishing continuous C1/C2 smoothstep safety fallback guarantees zero alpha strictly inside
  // structural controls, badges, and attachments with no hard cliff.
  if (safeZones && safeZones.length > 0) {
    punchOutSafeZones(ctx, safeZones, 10);
  }
  // Smooth Minkowski-dilated C1 feather over grouped multi-line text/caret envelopes so
  // consecutive lines share a continuous outer scoop with zero inter-line frost wedges.
  if (textEnvelopes && textEnvelopes.length > 0) {
    softClearEasedTextEnvelopes(ctx, textEnvelopes, 10);
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

interface GrainFleck {
  readonly u: number;
  readonly v: number;
  readonly size: number;
  readonly alpha: number;
  readonly bright: boolean;
}

const DRIFT_GRAIN_LUT: readonly GrainFleck[] = (() => {
  const rng = mulberry32(907);
  const out: GrainFleck[] = [];
  for (let i = 0; i < 160; i++) {
    out.push({
      u: rng(),
      v: rng(),
      size: 0.75 + rng() * 1.1,
      alpha: 0.08 + rng() * 0.16,
      bright: rng() < 0.55,
    });
  }
  return out;
})();

const SNOWBALL_GRAIN_LUT: readonly GrainFleck[] = (() => {
  const rng = mulberry32(1429);
  const out: GrainFleck[] = [];
  for (let i = 0; i < 14; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * 0.78;
    out.push({
      u: Math.cos(ang) * dist,
      v: Math.sin(ang) * dist,
      size: 0.55 + rng() * 0.55,
      alpha: 0.08 + rng() * 0.14,
      bright: rng() < 0.5,
    });
  }
  return out;
})();

function drawSnowballShaded(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  palette: SnowPalette,
): void {
  const g = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.36, r * 0.08, cx, cy, r * 1.04);
  g.addColorStop(0, palette.snowmanHi);
  g.addColorStop(0.58, palette.snowmanMid);
  g.addColorStop(1, palette.snowmanLo);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Subtle packed-snow grain flecks so snowmen blend naturally with the drift.
  for (const gf of SNOWBALL_GRAIN_LUT) {
    ctx.globalAlpha = gf.alpha;
    ctx.fillStyle = gf.bright ? palette.snowmanHi : palette.snowmanLo;
    ctx.fillRect(cx + gf.u * r, cy + gf.v * r, gf.size, gf.size);
  }
  ctx.globalAlpha = 1;

  // Soft skylight top rim instead of a detached cartoon sticker outline.
  ctx.strokeStyle = palette.snowmanHi;
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(0.5, r - 0.3), -Math.PI * 0.9, -Math.PI * 0.15);
  ctx.stroke();

  ctx.strokeStyle = palette.snowmanStroke;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.05, Math.PI * 0.95);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function drawSnowman(
  ctx: CanvasRenderingContext2D,
  sm: Snowman,
  baseY: number,
  nowSec: number,
  palette: SnowPalette,
): void {
  const age = Math.max(0, nowSec - sm.bornAt);
  const popT = clamp01(age / 0.48);
  const popScale = age < 0.48 ? easeOutBack(popT) : 1;
  if (popScale <= 0.02) return;

  const sc = sm.scale * popScale;
  const waveAmt =
    sm.waveTimer > 0
      ? Math.sin(nowSec * 18) * 0.42 * clamp01(sm.waveTimer / 0.35)
      : Math.sin(nowSec * 1.4 + sm.phase) * 0.04;
  const scarfWave = Math.sin(nowSec * 3.1 + sm.phase) * 1.6;
  const isBlinking = nowSec % sm.blinkPeriod > sm.blinkPeriod - 0.14;

  ctx.save();
  // Sink lower snowball ~28% into the cradling mound using final scale so the base never bobs during pop-in.
  ctx.translate(sm.x, baseY + 5.2 * sm.scale);
  ctx.rotate(sm.lean);
  ctx.scale(sc, sc);

  // Soft contact shadow nestled right inside the snow cradle.
  ctx.fillStyle = palette.snowmanShadow;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.ellipse(0, -1.8, 11.4, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  const yBase = -7;
  const yTorso = -18.5;
  const yHead = -28;

  // Twig stick arms behind/beside torso (wave on hover)
  ctx.save();
  ctx.strokeStyle = palette.twigColor;
  ctx.lineCap = "round";
  // Left arm
  ctx.save();
  ctx.translate(-5.8, yTorso - 1.5);
  ctx.rotate(-0.52 - waveAmt);
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-9.5, -4);
  ctx.moveTo(-6.2, -2.6);
  ctx.lineTo(-8.2, -6.4);
  ctx.moveTo(-6.2, -2.6);
  ctx.lineTo(-9.8, -1.6);
  ctx.stroke();
  ctx.restore();
  // Right arm
  ctx.save();
  ctx.translate(5.8, yTorso - 1.5);
  ctx.rotate(0.52 + waveAmt * 1.2);
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(9.5, -4.5);
  ctx.moveTo(6.2, -2.9);
  ctx.lineTo(8.3, -6.8);
  ctx.moveTo(6.2, -2.9);
  ctx.lineTo(10, -2.1);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // 3 snowballs matching drift palette with subtle packed-snow grain
  drawSnowballShaded(ctx, 0, yBase, 9.5, palette);
  drawSnowballShaded(ctx, 0, yTorso, 7, palette);
  drawSnowballShaded(ctx, 0, yHead, 5.2, palette);

  // Coal buttons
  ctx.fillStyle = palette.coalColor;
  ctx.beginPath();
  ctx.arc(0, yTorso - 1.5, 1.05, 0, Math.PI * 2);
  ctx.arc(0, yTorso + 2.4, 1.05, 0, Math.PI * 2);
  ctx.fill();

  // Cozy wrapped scarf with fluttering tail
  ctx.save();
  ctx.fillStyle = sm.scarfColor;
  ctx.beginPath();
  drawRoundedRectPath(ctx, -5.6, yHead + 3.2, 11.2, 3.1, 1.5);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(2.2, yHead + 5.2);
  ctx.quadraticCurveTo(4.8 + scarfWave * 0.6, yHead + 8.5, 4.4 + scarfWave, yHead + 13);
  ctx.lineTo(1.7 + scarfWave * 0.85, yHead + 13.4);
  ctx.quadraticCurveTo(1.8 + scarfWave * 0.4, yHead + 8.8, 0.2, yHead + 5.4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-4, yHead + 4.4);
  ctx.lineTo(4, yHead + 4.4);
  ctx.stroke();
  ctx.restore();

  // Eyes (blink occasionally)
  ctx.fillStyle = palette.coalColor;
  if (isBlinking) {
    ctx.strokeStyle = palette.coalColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-2.7, yHead - 1.1);
    ctx.lineTo(-1, yHead - 1.1);
    ctx.moveTo(1, yHead - 1.1);
    ctx.lineTo(2.7, yHead - 1.1);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-1.8, yHead - 1.2, 0.9, 0, Math.PI * 2);
    ctx.arc(1.8, yHead - 1.2, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Orange carrot nose
  ctx.fillStyle = "#f97316";
  ctx.beginPath();
  ctx.moveTo(0, yHead - 0.1);
  ctx.lineTo(5.6, yHead + 0.9);
  ctx.lineTo(0, yHead + 1.5);
  ctx.closePath();
  ctx.fill();

  // Hat: classic dark top hat or knit beanie with pom-pom
  if (sm.hat === "tophat") {
    ctx.fillStyle = palette.hatColor;
    ctx.beginPath();
    drawRoundedRectPath(ctx, -6.8, yHead - 5.2, 13.6, 2, 1);
    ctx.fill();
    ctx.beginPath();
    drawRoundedRectPath(ctx, -4.2, yHead - 12.2, 8.4, 7.6, 1.2);
    ctx.fill();
    ctx.fillStyle = sm.scarfColor;
    ctx.fillRect(-4.2, yHead - 6.8, 8.4, 1.7);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(-3.4, yHead - 11.4, 1.6, 4.2);
  } else {
    ctx.fillStyle = sm.scarfColor;
    ctx.beginPath();
    ctx.arc(0, yHead - 3.6, 5.2, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.snowmanHi;
    ctx.beginPath();
    drawRoundedRectPath(ctx, -5.6, yHead - 5.1, 11.2, 2.3, 1.1);
    ctx.fill();
    ctx.strokeStyle = palette.snowmanStroke;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.snowmanHi;
    ctx.beginPath();
    ctx.arc(0, yHead - 9.4, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.snowmanStroke;
    ctx.globalAlpha = 0.35;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawSnowmanFrontCollar(
  ctx: CanvasRenderingContext2D,
  sm: Snowman,
  baseY: number,
  grad: CanvasGradient,
  palette: SnowPalette,
  nowSec: number,
): void {
  const age = Math.max(0, nowSec - sm.bornAt);
  const popT = clamp01(age / 0.48);
  const popScale = age < 0.48 ? easeOutBack(popT) : 1;
  if (popScale <= 0.02) return;
  const sc = sm.scale * popScale;

  ctx.save();
  ctx.translate(sm.x, baseY + 5.2 * sm.scale);
  ctx.scale(sc, sc);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-14.5, 2.2);
  ctx.quadraticCurveTo(-7, -7.2, 0, -6.2);
  ctx.quadraticCurveTo(7.5, -7.5, 14.5, 2.2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = palette.snowmanHi;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-11.5, -0.5);
  ctx.quadraticCurveTo(-5, -6.8, 0, -6.0);
  ctx.quadraticCurveTo(5.5, -7.0, 11.5, -0.5);
  ctx.stroke();
  ctx.restore();
}

function drawTopplingPiece(
  ctx: CanvasRenderingContext2D,
  p: TopplingPiece,
  palette: SnowPalette,
): void {
  const fade = clamp01(1 - p.life / p.max);
  if (fade <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  if (p.kind === "ball") {
    drawSnowballShaded(ctx, 0, 0, p.r, palette);
  } else if (p.kind === "hat") {
    if (p.hatKind === "tophat") {
      ctx.fillStyle = palette.hatColor;
      ctx.beginPath();
      drawRoundedRectPath(ctx, -6.8, -1, 13.6, 2, 1);
      ctx.fill();
      ctx.beginPath();
      drawRoundedRectPath(ctx, -4.2, -8, 8.4, 7.6, 1.2);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.fillRect(-4.2, -2.6, 8.4, 1.7);
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 1.5, 5.2, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = palette.snowmanHi;
      ctx.beginPath();
      drawRoundedRectPath(ctx, -5.6, 0, 11.2, 2.3, 1.1);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -4.3, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    drawRoundedRectPath(ctx, -6.5, -1.6, 13, 3.2, 1.4);
    ctx.fill();
  }
  ctx.restore();
}

export function createSnowEngine(): SnowEngine {
  const rng = mulberry32(5);
  const flakes: Flake[] = [];
  const puffs: Puff[] = [];
  const snowmen: Snowman[] = [];
  const toppling: TopplingPiece[] = [];
  let reservedSpans: readonly ReservedSpan[] = [];
  let W = 0;
  let H = 0;
  let ridge: RidgeSpec = { x: 0, y: 0, w: 0 };
  let frac = 0;
  let cornerR = 26;
  let edgePad = 16;
  let heightCur = new Float32Array(0);
  let heightTarget = new Float32Array(0);
  let cornerDrop = new Float32Array(0);
  let pathDirty = true;
  let driftPath: Path2D | null = null;
  let grad: CanvasGradient | null = null;
  let gradCtx: CanvasRenderingContext2D | null = null;
  let gradPalette: SnowPalette | null = null;
  let gradY = -1;
  let lastPlowAt = -100;
  let lastSlowPushAt = -100;
  let lastSprayAt = 0;
  let lastTimeSec = 0;
  let lastPointerTimeSec = -1;
  let prevLocalX: number | null = null;
  let prevLocalY: number | null = null;
  let emaVx = 0;
  let emaVy = 0;
  let emaSpeed = 0;
  let snowmanCounter = 0;
  let onPileChanged: ((pileHeights: Float32Array) => void) | null = null;

  function overlapsReservedSpan(localX: number, padding = 20): boolean {
    for (const span of reservedSpans) {
      if (localX + padding >= span.startX && localX - padding <= span.endX) {
        return true;
      }
    }
    return false;
  }

  function cornerTaper(idx: number, len: number): number {
    return clamp01((Math.min(idx, len - 1 - idx) - edgePad) / 22);
  }

  function rebuildTarget(len: number): void {
    const amp = 3.2 + 8.8 * Math.pow(clamp01(frac), 1.8);
    for (let i = 0; i < len; i++) {
      const taper = cornerTaper(i, len);
      const wave =
        0.72 +
        0.16 * Math.sin(i * 0.045 + 1) +
        0.08 * Math.sin(i * 0.13 + 4) +
        0.04 * Math.sin(i * 0.31);
      heightTarget[i] = Math.max(0.3, amp * wave) * taper;
    }
  }

  function resetFlake(f: Flake, fromTop: boolean): Flake {
    f.x = rng() * W;
    f.y = fromTop ? -4 : rng() * Math.max(1, ridge.y);
    f.vx = 0;
    f.vy = 13 + rng() * 16;
    f.r = 0.6 + rng() * 1.1;
    f.a = 0.35 + rng() * 0.52;
    f.sw = 0.6 + rng() * 1.2;
    f.ph = rng() * 6.28;
    return f;
  }

  function emitPuffAt(
    x: number,
    y: number,
    count: number,
    speedX = 46,
    speedY = 30,
    biasX = 0,
  ): void {
    for (let i = 0; i < count; i++) {
      puffs.push({
        x,
        y,
        vx: biasX + (rng() - 0.5) * speedX,
        vy: -(8 + rng() * speedY),
        life: 0,
        max: 0.55 + rng() * 0.65,
        r: 0.7 + rng() * 1.0,
      });
    }
  }

  function emitPuff(
    count: number,
    retainRatio: number,
    hardScale = false,
    preservePiles = false,
  ): void {
    const len = heightCur.length;
    if (len <= 24) return;
    for (let i = 0; i < len; i++) {
      const cur = heightCur[i] ?? 0;
      if (hardScale) {
        heightCur[i] = cur * retainRatio;
      } else {
        const tgt = heightTarget[i] ?? 0;
        if (!preservePiles && cur > tgt) {
          heightCur[i] = tgt + (cur - tgt) * retainRatio;
        }
      }
    }
    if (!preservePiles) pathDirty = true;
    for (let i = 0; i < count; i++) {
      const idx = 12 + Math.floor(rng() * (len - 24));
      puffs.push({
        x: ridge.x + idx,
        y: ridge.y + (cornerDrop[idx] ?? 0) - (heightCur[idx] ?? 0) - 1,
        vx: (rng() - 0.5) * 46,
        vy: -(8 + rng() * 30),
        life: 0,
        max: 0.7 + rng() * 0.6,
        r: 0.7 + rng() * 0.9,
      });
    }
  }

  function getSnowmanBaseY(sm: Snowman): number {
    const len = heightCur.length;
    if (len === 0) return ridge.y;
    const idx = Math.max(0, Math.min(len - 1, Math.round(sm.localX)));
    return ridge.y + (cornerDrop[idx] ?? 0) - sm.groundHeight;
  }

  function spawnSnowman(localX: number, nowSec: number): Snowman | null {
    const len = heightCur.length;
    if (len <= edgePad * 2 || snowmen.length >= MAX_SNOWMEN) return null;
    const cx = Math.max(edgePad + 20, Math.min(len - edgePad - 20, Math.round(localX)));
    if (overlapsReservedSpan(cx, 18)) return null;
    if (snowmen.some((sm) => Math.abs(sm.localX - cx) < SNOWMAN_MIN_SPACING)) return null;

    // Absorb peak excess snow into a rounded, fixed-height cradling mound beneath the snowman.
    const groundHeight = 9.5 * cornerTaper(cx, len);
    for (let dx = -18; dx <= 18; dx++) {
      const xi = cx + dx;
      if (xi >= edgePad && xi < len - edgePad) {
        const mound = groundHeight * Math.exp((-dx * dx) / 160);
        const cur = heightCur[xi] ?? 0;
        const tgt = heightTarget[xi] ?? 0;
        const capped = Math.min(cur, Math.max(tgt, mound));
        heightCur[xi] = Math.max(capped, mound);
      }
    }
    pathDirty = true;

    const idx = snowmanCounter++;
    const sm: Snowman = {
      id: idx,
      localX: cx,
      x: ridge.x + cx,
      groundHeight,
      hat: idx % 2 === 0 ? "tophat" : "beanie",
      scarfColor: SCARF_COLORS[idx % SCARF_COLORS.length] ?? DEFAULT_SCARF_COLOR,
      lean: 0,
      scale: 0.92 + rng() * 0.16,
      bornAt: nowSec,
      waveTimer: 0.9,
      phase: rng() * Math.PI * 2,
      blinkPeriod: 3.4 + rng() * 2.2,
    };
    snowmen.push(sm);
    const baseY = getSnowmanBaseY(sm);
    emitPuffAt(ridge.x + cx, baseY - 12, 14, 72, 42, 0);
    if (onPileChanged) onPileChanged(heightCur);
    return sm;
  }

  function maybeFormSnowman(nowSec: number): void {
    const len = heightCur.length;
    if (len <= edgePad * 2 + 40 || snowmen.length >= MAX_SNOWMEN) return;
    // Form snowmen strictly after deliberate slow pushing pauses, never after fast clearing sweeps.
    const sincePush = nowSec - lastSlowPushAt;
    if (sincePush < 0.32 || sincePush >= 3.0) return;

    let bestX = -1;
    let bestH = 0;
    for (let i = edgePad + 20; i < len - edgePad - 20; i++) {
      const h = heightCur[i] ?? 0;
      if (h < SNOWMAN_PEAK_HEIGHT || h <= bestH) continue;
      if (overlapsReservedSpan(i, 18)) continue;
      let isPeak = true;
      for (let dx = -10; dx <= 10; dx++) {
        if ((heightCur[i + dx] ?? 0) > h + 0.05) {
          isPeak = false;
          break;
        }
      }
      if (!isPeak) continue;
      let vol = 0;
      for (let dx = -12; dx <= 12; dx++) vol += heightCur[i + dx] ?? 0;
      if (vol < SNOWMAN_MIN_VOLUME) continue;
      if (snowmen.some((sm) => Math.abs(sm.localX - i) < SNOWMAN_MIN_SPACING)) continue;
      bestH = h;
      bestX = i;
    }
    if (bestX >= 0) {
      spawnSnowman(bestX, nowSec);
    }
  }

  function toppleSnowmanAt(idx: number, vx: number, vy: number, nowSec: number): void {
    const sm = snowmen[idx];
    if (!sm) return;
    snowmen.splice(idx, 1);
    const len = heightCur.length;
    if (len === 0) return;
    const cx = Math.max(edgePad, Math.min(len - edgePad - 1, Math.round(sm.localX)));
    const baseY = getSnowmanBaseY(sm);
    const dir = vx >= 0 ? 1 : -1;
    const speed = Math.hypot(vx, vy);
    const launchVx = dir * Math.max(70, Math.min(240, speed * 0.42));
    const launchVy = Math.max(-135, Math.min(-45, vy * 0.25 - 65));
    const sc = sm.scale;

    // Directional powder puffs launched along the flick vector.
    emitPuffAt(
      ridge.x + cx,
      baseY - 14,
      18,
      64,
      38,
      dir * Math.min(110, Math.max(38, speed * 0.22)),
    );

    // Tumbling debris: 3 snowballs + hat + scarf ribbon spinning with gravity over ~0.6s.
    const anchorY = baseY + 5.2 * sc;
    toppling.push(
      {
        kind: "ball",
        x: sm.x,
        y: anchorY - 7 * sc,
        vx: launchVx * 0.72 + (rng() - 0.5) * 28,
        vy: launchVy * 0.62,
        rot: 0,
        vRot: dir * (4.5 + rng() * 2.5),
        r: 9.5 * sc,
        life: 0,
        max: 0.58 + rng() * 0.1,
        hatKind: sm.hat,
        color: sm.scarfColor,
      },
      {
        kind: "ball",
        x: sm.x,
        y: anchorY - 18.5 * sc,
        vx: launchVx * 0.96 + (rng() - 0.5) * 34,
        vy: launchVy * 0.85,
        rot: 0,
        vRot: dir * (6.2 + rng() * 3.0),
        r: 7 * sc,
        life: 0,
        max: 0.62 + rng() * 0.1,
        hatKind: sm.hat,
        color: sm.scarfColor,
      },
      {
        kind: "ball",
        x: sm.x,
        y: anchorY - 28 * sc,
        vx: launchVx * 1.18 + (rng() - 0.5) * 40,
        vy: launchVy * 1.05,
        rot: 0,
        vRot: dir * (7.8 + rng() * 3.4),
        r: 5.2 * sc,
        life: 0,
        max: 0.64 + rng() * 0.1,
        hatKind: sm.hat,
        color: sm.scarfColor,
      },
      {
        kind: "hat",
        x: sm.x,
        y: anchorY - 34 * sc,
        vx: launchVx * 1.32 + (rng() - 0.5) * 44,
        vy: launchVy * 1.35,
        rot: 0,
        vRot: dir * (9.5 + rng() * 4.5),
        r: 6 * sc,
        life: 0,
        max: 0.66 + rng() * 0.12,
        hatKind: sm.hat,
        color: sm.scarfColor,
      },
      {
        kind: "scarf",
        x: sm.x,
        y: anchorY - 23 * sc,
        vx: launchVx * 1.08 + (rng() - 0.5) * 38,
        vy: launchVy * 0.98,
        rot: 0,
        vRot: dir * (8.4 + rng() * 3.8),
        r: 6.5 * sc,
        life: 0,
        max: 0.6 + rng() * 0.12,
        hatKind: sm.hat,
        color: sm.scarfColor,
      },
    );

    // Redistribute the snowman's snow mass directionally downstream along the drift.
    const downCenter = Math.max(edgePad + 10, Math.min(len - edgePad - 10, cx + dir * 20));
    for (let dx = -16; dx <= 16; dx++) {
      const xi = Math.round(downCenter + dx);
      if (xi >= edgePad && xi < len - edgePad) {
        const cap = MAX_PILE_HEIGHT * cornerTaper(xi, len);
        const add = 4.6 * Math.exp((-dx * dx) / 88);
        heightCur[xi] = Math.min(cap, (heightCur[xi] ?? 0) + add);
      }
    }
    pathDirty = true;
    lastPlowAt = nowSec;
    if (onPileChanged) onPileChanged(heightCur);
  }

  function traceDriftPolygon(target: Path2D | CanvasRenderingContext2D, len: number): void {
    target.moveTo(ridge.x + edgePad, ridge.y + (cornerDrop[edgePad] ?? 0) + 0.6);
    for (let i = edgePad; i < len - edgePad; i++) {
      target.lineTo(ridge.x + i, ridge.y + (cornerDrop[i] ?? 0) - (heightCur[i] ?? 0));
    }
    for (let i = len - edgePad - 1; i >= edgePad; i--) {
      target.lineTo(ridge.x + i, ridge.y + (cornerDrop[i] ?? 0) + 0.6);
    }
    target.closePath();
  }

  return {
    setOnPileChanged(fn) {
      onPileChanged = fn;
    },
    setReservedSpans(spans) {
      reservedSpans = spans;
    },
    resetPointerTracking() {
      lastPointerTimeSec = -1;
      prevLocalX = null;
      prevLocalY = null;
      emaVx = 0;
      emaVy = 0;
      emaSpeed = 0;
    },
    getPileHeights() {
      return heightCur;
    },
    getSnowmanCount() {
      return snowmen.length;
    },
    getSnowmen() {
      return snowmen.map((sm) => ({ ...sm }));
    },
    getTopplingCount() {
      return toppling.length;
    },
    resize(w, h, rSpec) {
      W = w;
      H = h;
      ridge = rSpec;
      const rPx = rSpec.cornerRadiusPx ?? 26;
      const rChanged = rPx !== cornerR;
      cornerR = rPx;
      edgePad = Math.min(16, Math.max(8, Math.round(cornerR * 0.62)));
      const rw = Math.max(2, Math.round(ridge.w));
      if (rw !== heightCur.length || rChanged) {
        const oldLen = heightCur.length;
        const oldCur = heightCur;
        heightCur = new Float32Array(rw);
        heightTarget = new Float32Array(rw);
        cornerDrop = new Float32Array(rw);
        rebuildTarget(rw);
        for (let i = 0; i < rw; i++) {
          const taper = cornerTaper(i, rw);
          if (oldLen > 2 && !rChanged) {
            const oi = Math.min(oldLen - 1, Math.round((i / Math.max(1, rw - 1)) * (oldLen - 1)));
            heightCur[i] = Math.min(
              MAX_PILE_HEIGHT * taper,
              Math.max(0.3 * taper, oldCur[oi] ?? 0),
            );
          } else {
            heightCur[i] = heightTarget[i] ?? 0;
          }
          const dEdge = Math.min(i, rw - 1 - i);
          if (dEdge >= cornerR) {
            cornerDrop[i] = 0;
          } else {
            const dx = cornerR - dEdge;
            cornerDrop[i] = cornerR - Math.sqrt(Math.max(0, cornerR * cornerR - dx * dx));
          }
        }
        for (const sm of snowmen) {
          if (oldLen > 2) {
            sm.localX = Math.max(
              edgePad + 16,
              Math.min(rw - edgePad - 16, Math.round((sm.localX / oldLen) * rw)),
            );
          }
          sm.x = ridge.x + sm.localX;
        }
      }
      pathDirty = true;
      if (flakes.length === 0 && W > 0 && H > 0) {
        for (let i = 0; i < 48; i++) {
          flakes.push(resetFlake({ x: 0, y: 0, vx: 0, vy: 0, r: 0, a: 0, sw: 0, ph: 0 }, false));
        }
      }
    },
    setContextFraction(next, opts) {
      const clamped = clamp01(next);
      const prev = frac;
      const burst = Boolean(opts?.compacted) || prev - clamped >= 0.15;
      frac = clamped;
      const len = heightCur.length;
      if (len > 0) {
        rebuildTarget(len);
        if (opts?.snap) {
          if (snowmen.length === 0 && lastPlowAt < 0) {
            for (let i = 0; i < len; i++) {
              heightCur[i] = heightTarget[i] ?? 0;
            }
          }
          pathDirty = true;
        } else if (burst) {
          emitPuff(28, 0.25, true, false);
        }
      }
    },
    handlePointerMove(localX, localY, dx, dy, isDragging, nowSec, dtOverrideSec) {
      const len = heightCur.length;
      if (len <= edgePad * 2) return false;
      let touched = false;

      // Time-normalized pointer velocity with gap reset so separate taps never synthesize fast swipes.
      const hadPrevSample =
        lastPointerTimeSec >= 0 &&
        (dtOverrideSec !== undefined || nowSec - lastPointerTimeSec <= 0.18);
      if (!hadPrevSample) {
        prevLocalX = null;
        prevLocalY = null;
        emaVx = 0;
        emaVy = 0;
        emaSpeed = 0;
      }
      const rawDt =
        dtOverrideSec !== undefined
          ? dtOverrideSec
          : hadPrevSample
            ? nowSec - lastPointerTimeSec
            : 1 / 60;
      const dt = Math.max(0.004, Math.min(0.12, rawDt));
      const instVx = dx / dt;
      const instVy = dy / dt;
      if (!hadPrevSample) {
        emaVx = instVx;
        emaVy = instVy;
      } else {
        const alpha = 1 - Math.exp(-dt / 0.045);
        emaVx += (instVx - emaVx) * alpha;
        emaVy += (instVy - emaVy) * alpha;
      }
      emaSpeed = Math.hypot(emaVx, emaVy);

      const startX = prevLocalX ?? localX - dx;
      const startY = prevLocalY ?? localY - dy;
      prevLocalX = localX;
      prevLocalY = localY;
      lastPointerTimeSec = nowSec;

      // 1. Airborne flake swirl when moving through the snowfall sky
      if (localY >= -10 && localY <= ridge.y + 8) {
        if (emaSpeed > SNOW_PUSH_MIN_SPEED) {
          const swirlVx = Math.max(-150, Math.min(150, emaVx * 0.25));
          const swirlVy = Math.max(-24, Math.min(24, emaVy * 0.08));
          for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            if (!f) continue;
            const d = Math.hypot(f.x - localX, f.y - localY);
            if (d < 48) {
              const inf = (1 - d / 48) * 0.42;
              f.vx += swirlVx * inf;
              f.vy = Math.max(4, Math.min(60, f.vy + swirlVy * inf));
            }
          }
        }
      }

      if (emaSpeed < SNOW_PUSH_MIN_SPEED) {
        return false;
      }

      // Path interpolation every ~6px so fast sweeps never tunnel through snow or snowmen.
      const segDist = Math.hypot(localX - startX, localY - startY);
      const substeps = Math.max(1, Math.min(48, Math.ceil(segDist / 6)));

      // 2. Snowman hover wave & directional fast-flick toppling (segment-vs-hitbox)
      let toppledThisMove = false;
      for (let i = snowmen.length - 1; i >= 0; i--) {
        const sm = snowmen[i];
        if (!sm) continue;
        const smBaseY = getSnowmanBaseY(sm);
        const hitCenterY = smBaseY - 16 * sm.scale;
        let waved = false;
        let knocked = false;
        for (let s = 1; s <= substeps; s++) {
          const t = s / substeps;
          const sx = startX + (localX - startX) * t;
          const sy = startY + (localY - startY) * t;
          const distX = Math.abs(sx - sm.x);
          const distY = Math.abs(sy - hitCenterY);
          if (distX < 28 && distY < 28) {
            waved = true;
          }
          if (emaSpeed >= SNOWMAN_KNOCK_SPEED && distX < 15 * sm.scale && distY < 20 * sm.scale) {
            knocked = true;
            break;
          }
        }
        if (waved) sm.waveTimer = 0.85;
        if (knocked) {
          toppleSnowmanAt(i, emaVx, emaVy, nowSec);
          toppledThisMove = true;
          touched = true;
        }
      }

      // 3. Speed-based snowdrift interaction:
      //    Slow pass -> mass-conserving plowing (deposit <= taken, strictly forward)
      //    Fast sweep -> clears right down through base layer (0px), zero forward buildup
      //    When a flick just knocked over a snowman, preserve its freshly redistributed snow mound.
      const pushW = 1 - smoothstep(145, 225, emaSpeed);
      const clearW = toppledThisMove ? 0 : smoothstep(175, 285, emaSpeed);
      const dir = emaVx !== 0 ? (emaVx >= 0 ? 1 : -1) : dx >= 0 ? 1 : -1;
      const pushR = 20;
      const clearR = 20;
      let anyDriftChanged = false;
      let sprayX = localX;
      let sprayY = ridge.y;

      for (let s = 1; s <= substeps; s++) {
        const t = s / substeps;
        const sx = startX + (localX - startX) * t;
        const sy = startY + (localY - startY) * t;
        const rx = Math.round(sx - ridge.x);
        if (rx < edgePad || rx >= len - edgePad) continue;

        const surfY = ridge.y + (cornerDrop[rx] ?? 0) - (heightCur[rx] ?? 0);
        const inBand = sy >= surfY - 22 && sy <= ridge.y + 12;
        if (!inBand) continue;

        if (clearW > 0.01) {
          // Medium/fast sweep: clear snow right down through base layer (0px), zero buildup.
          const clearStrength = clamp01(
            (isDragging ? 0.92 : 0.78) * (0.45 + 0.55 * clearW) * clearW,
          );
          let removed = 0;
          for (let off = -clearR; off <= clearR; off++) {
            const xi = rx + off;
            if (xi < edgePad || xi >= len - edgePad) continue;
            const k = Math.cos((off / clearR) * (Math.PI / 2));
            if (k <= 0) continue;
            const cur = heightCur[xi] ?? 0;
            if (cur <= 0) continue;
            const nextH = cur * (1 - clearStrength * k * k);
            const finalH = nextH < 0.08 ? 0 : nextH;
            if (finalH < cur) {
              removed += cur - finalH;
              heightCur[xi] = finalH;
            }
          }
          if (removed > 0.02) {
            anyDriftChanged = true;
            touched = true;
            sprayX = ridge.x + rx;
            sprayY = Math.min(ridge.y, surfY) - 1;
            lastPlowAt = nowSec;
          }
        }

        if (pushW > 0.01) {
          // Slow push: mass-conserving plowing (depositTotal = taken * 0.96, strictly <= taken).
          const stepDist = segDist / substeps;
          const speedScale = clamp01(Math.max(stepDist / 6, emaSpeed / 95));
          const pushStrength = clamp01((isDragging ? 0.44 : 0.3) * speedScale * pushW);
          let taken = 0;
          for (let off = -pushR; off <= pushR; off++) {
            const xi = rx + off;
            if (xi < edgePad || xi >= len - edgePad) continue;
            const k = Math.cos((off / pushR) * (Math.PI / 2));
            if (k <= 0) continue;
            const cur = heightCur[xi] ?? 0;
            const scoop = Math.min(cur, cur * pushStrength * k * k);
            if (scoop > 0) {
              heightCur[xi] = cur - scoop;
              taken += scoop;
            }
          }
          if (taken > 0.02) {
            const depCenter = Math.max(edgePad + 12, Math.min(len - edgePad - 12, rx + dir * 18));
            const depositTotal = taken * 0.96;
            const sigma = 10.5;
            let wSum = 0;
            const weights = new Float32Array(25);
            for (let off = -12; off <= 12; off++) {
              const xi = Math.round(depCenter + off);
              if (xi < edgePad || xi >= len - edgePad) continue;
              const w = Math.exp((-off * off) / (2 * sigma * sigma));
              weights[off + 12] = w;
              wSum += w;
            }
            if (wSum > 0) {
              for (let off = -12; off <= 12; off++) {
                const xi = Math.round(depCenter + off);
                if (xi < edgePad || xi >= len - edgePad) continue;
                const w = weights[off + 12] ?? 0;
                if (w <= 0) continue;
                const cap = MAX_PILE_HEIGHT * cornerTaper(xi, len);
                const add = depositTotal * (w / wSum);
                heightCur[xi] = Math.min(cap, (heightCur[xi] ?? 0) + add);
              }
            }
            anyDriftChanged = true;
            touched = true;
            sprayX = ridge.x + depCenter;
            const depIdx = Math.round(depCenter);
            sprayY = ridge.y + (cornerDrop[depIdx] ?? 0) - (heightCur[depIdx] ?? 0) - 1;
            lastPlowAt = nowSec;
            if (pushW >= 0.45) {
              lastSlowPushAt = nowSec;
            }
          }
        }
      }

      if (anyDriftChanged) {
        pathDirty = true;
        if (nowSec - lastSprayAt > 0.028) {
          lastSprayAt = nowSec;
          const isFastClear = clearW >= 0.35;
          const sprayCount = isFastClear
            ? Math.min(8, Math.max(4, Math.round(emaSpeed / 90)))
            : Math.min(4, Math.max(1, Math.round(emaSpeed / 45)));
          const biasX = isFastClear ? Math.max(-140, Math.min(140, emaVx * 0.24)) : dir * 18;
          emitPuffAt(
            sprayX,
            sprayY,
            sprayCount,
            isFastClear ? 48 : 26,
            isFastClear ? 34 : 18,
            biasX,
          );
        }
        if (onPileChanged) onPileChanged(heightCur);
      }
      return touched;
    },
    pileAndBuildSnowman(ratioX = 0.5) {
      const len = heightCur.length;
      if (len <= edgePad * 2 + 40) return null;
      const isClear = (cand: number): boolean =>
        !overlapsReservedSpan(cand, 18) &&
        !snowmen.some((sm) => Math.abs(sm.localX - cand) < SNOWMAN_MIN_SPACING);

      let cx = Math.round(edgePad + 24 + (len - edgePad * 2 - 48) * clamp01(ratioX));
      if (!isClear(cx)) {
        const candidates = [0.22, 0.78, 0.42, 0.62, 0.14, 0.86, 0.32, 0.68];
        let found = -1;
        for (const c of candidates) {
          const tx = Math.round(edgePad + 24 + (len - edgePad * 2 - 48) * c);
          if (isClear(tx)) {
            found = tx;
            break;
          }
        }
        if (found < 0) return null;
        cx = found;
      }
      for (let dx = -22; dx <= 22; dx++) {
        const xi = cx + dx;
        if (xi >= edgePad && xi < len - edgePad) {
          heightCur[xi] = Math.min(
            MAX_PILE_HEIGHT * cornerTaper(xi, len),
            Math.max(heightCur[xi] ?? 0, 19 * Math.exp((-dx * dx) / 160)),
          );
        }
      }
      pathDirty = true;
      const nowSec = lastTimeSec > 0 ? lastTimeSec : performance.now() / 1000;
      return spawnSnowman(cx, nowSec);
    },
    resetSnow() {
      snowmen.length = 0;
      toppling.length = 0;
      puffs.length = 0;
      const len = heightCur.length;
      rebuildTarget(len);
      for (let i = 0; i < len; i++) {
        heightCur[i] = heightTarget[i] ?? 0;
      }
      pathDirty = true;
      lastPlowAt = -100;
      lastSlowPushAt = -100;
      lastPointerTimeSec = -1;
      prevLocalX = null;
      prevLocalY = null;
      emaVx = 0;
      emaVy = 0;
      emaSpeed = 0;
      if (onPileChanged) onPileChanged(heightCur);
    },
    puff(count, retain) {
      emitPuff(count, retain, false, true);
    },
    clearPuffs() {
      puffs.length = 0;
    },
    hasActivePuffs() {
      return puffs.length > 0 || toppling.length > 0;
    },
    stepAndDraw(ctx, nowSec, dt, palette, onBeforeFrontDrift) {
      lastTimeSec = nowSec;
      const len = heightCur.length;
      ctx.clearRect(0, 0, W, H);
      if (W <= 0 || H <= 0 || len <= edgePad * 2) return;

      const activeFlakes = Math.min(
        flakes.length,
        Math.round(24 + 24 * Math.pow(clamp01(frac), 1.4)),
      );

      if (dt > 0) {
        // 1. Natural angle-of-repose relaxation (maxSlope = 1.25)
        let changed = false;
        const maxSlope = 1.25;
        for (let pass = 0; pass < 2; pass++) {
          for (let i = edgePad; i < len - edgePad - 1; i++) {
            const left = heightCur[i] ?? 0;
            const right = heightCur[i + 1] ?? 0;
            const diff = left - right;
            if (diff > maxSlope) {
              const move = (diff - maxSlope) * 0.25;
              heightCur[i] = left - move;
              heightCur[i + 1] = right + move;
              changed = true;
            } else if (diff < -maxSlope) {
              const move = (-diff - maxSlope) * 0.25;
              heightCur[i] = left + move;
              heightCur[i + 1] = right - move;
              changed = true;
            }
          }
        }

        // 2. Gradual snowfall-coupled refill of troughs & cleared base layers (NO instant snap-back).
        //    Excess piles above heightTarget + 2.4 settle gently only after 45s idle.
        const idleLong = nowSec - Math.max(lastPlowAt, lastSlowPushAt) > 45;
        const settleK = Math.min(1, dt * 0.015);
        const refillBase = activeFlakes > 0 ? BASE_SNOWFALL_REFILL_PX_PER_SEC * dt : 0;
        for (let i = edgePad; i < len - edgePad; i++) {
          const cur = heightCur[i] ?? 0;
          const tgt = heightTarget[i] ?? 0;
          if (refillBase > 0 && cur < tgt - 0.01) {
            const spatial = 0.8 + 0.4 * (0.5 + 0.5 * Math.sin(i * 0.09 + nowSec * 0.35));
            const nextH = Math.min(tgt, cur + refillBase * spatial);
            if (nextH > cur) {
              heightCur[i] = nextH;
              changed = true;
            }
          } else if (idleLong && cur > tgt + 2.4) {
            let moundFloor = tgt + 2.4;
            for (const sm of snowmen) {
              const dx = i - sm.localX;
              if (Math.abs(dx) <= 18) {
                const floor = sm.groundHeight * Math.exp((-dx * dx) / 160);
                if (floor > moundFloor) moundFloor = floor;
              }
            }
            if (cur > moundFloor) {
              heightCur[i] = cur + (moundFloor - cur) * settleK;
              changed = true;
            }
          }
        }
        if (changed) pathDirty = true;

        // 3. Check if a slowly pushed pile is ready to form a snowman.
        maybeFormSnowman(nowSec);

        // 4. Falling snowflakes + cursor swirl damping; prioritize landing refill on deficits.
        const drag = Math.exp(-dt * 2.8);
        ctx.fillStyle = `rgb(${palette.flakeRgb})`;
        for (let i = 0; i < activeFlakes; i++) {
          const f = flakes[i];
          if (!f) continue;
          const prevY = f.y;
          f.vx *= drag;
          f.y += f.vy * dt;
          f.x += (Math.sin(nowSec * f.sw + f.ph) * 7 + f.vx) * dt;
          const lx = Math.round(f.x - ridge.x);
          if (lx > 8 && lx < len - 8) {
            const surfY = ridge.y + (cornerDrop[lx] ?? 0) - (heightCur[lx] ?? 0);
            if (prevY < surfY && f.y >= surfY) {
              let bumped = false;
              for (let dx = -5; dx <= 5; dx++) {
                const xi = lx + dx;
                if (xi >= edgePad && xi < len - edgePad) {
                  const cur = heightCur[xi] ?? 0;
                  const tgt = heightTarget[xi] ?? 0;
                  const deficit = cur < tgt;
                  let cap = MAX_PILE_HEIGHT * cornerTaper(xi, len);
                  for (const sm of snowmen) {
                    if (Math.abs(xi - sm.localX) <= 14) {
                      cap = Math.min(cap, Math.max(cur, sm.groundHeight + 0.8));
                    }
                  }
                  const gain = (deficit ? 0.52 : 0.14) * f.r * Math.exp((-dx * dx) / 8);
                  const nextH = deficit
                    ? Math.min(Math.max(cur, Math.min(tgt, cap)), cur + gain)
                    : Math.min(cap, cur + gain);
                  if (nextH > cur) {
                    heightCur[xi] = nextH;
                    bumped = true;
                  }
                }
              }
              if (bumped) pathDirty = true;
              resetFlake(f, true);
              continue;
            }
          }
          if (f.y > H + 4 || f.x < -12 || f.x > W + 12) resetFlake(f, true);
          const alpha =
            f.a *
            palette.flakeAlphaScale *
            clamp01(f.y / 22) *
            (f.y > ridge.y + 4 ? clamp01(1 - (f.y - (ridge.y + 4)) / 18) : 1);
          if (alpha > 0.01) {
            ctx.globalAlpha = clamp01(alpha);
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        // Static flakes in reduced-motion / snapshot frames so the winter sky stays rich.
        ctx.fillStyle = `rgb(${palette.flakeRgb})`;
        for (let i = 0; i < activeFlakes; i++) {
          const f = flakes[i];
          if (!f) continue;
          const alpha =
            f.a *
            palette.flakeAlphaScale *
            clamp01(f.y / 22) *
            (f.y > ridge.y + 4 ? clamp01(1 - (f.y - (ridge.y + 4)) / 18) : 1);
          if (alpha > 0.01) {
            ctx.globalAlpha = clamp01(alpha);
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Optional Phase 2 scenery hook (cottage/igloo nestled behind the front drift lip).
      if (onBeforeFrontDrift) {
        ctx.globalAlpha = 1;
        onBeforeFrontDrift(ctx, ridge, heightCur, cornerDrop, nowSec, palette);
      }

      // Standing snowmen nestled behind the front lip of the snowdrift at locked ground height.
      for (const sm of snowmen) {
        if (dt > 0 && sm.waveTimer > 0) sm.waveTimer = Math.max(0, sm.waveTimer - dt);
        drawSnowman(ctx, sm, getSnowmanBaseY(sm), nowSec, palette);
      }

      // Snowdrift gradient
      ctx.globalAlpha = 1;
      if (!grad || gradCtx !== ctx || gradPalette !== palette || gradY !== ridge.y) {
        const g = ctx.createLinearGradient(0, ridge.y - 30, 0, ridge.y + 3);
        g.addColorStop(0, palette.driftTopRgba);
        g.addColorStop(0.55, palette.driftMidRgba);
        g.addColorStop(1, palette.driftBottomRgba);
        grad = g;
        gradCtx = ctx;
        gradPalette = palette;
        gradY = ridge.y;
      }

      // Main snowdrift polygon + deterministic packed-snow grain + sunlit top rim
      const drawGrainAndRim = (): void => {
        ctx.save();
        // Subtle sunlit top rim line along the crest
        ctx.beginPath();
        ctx.moveTo(
          ridge.x + edgePad,
          ridge.y + (cornerDrop[edgePad] ?? 0) - (heightCur[edgePad] ?? 0),
        );
        for (let i = edgePad + 2; i < len - edgePad; i += 2) {
          ctx.lineTo(ridge.x + i, ridge.y + (cornerDrop[i] ?? 0) - (heightCur[i] ?? 0) + 0.4);
        }
        ctx.strokeStyle = palette.snowmanHi;
        ctx.globalAlpha = 0.44;
        ctx.lineWidth = 1.05;
        ctx.stroke();

        // Low-CPU deterministic packed-snow grain flecks inside the drift body
        const spanW = len - edgePad * 2;
        if (spanW > 20) {
          for (const gf of DRIFT_GRAIN_LUT) {
            const xi = Math.min(
              len - edgePad - 1,
              Math.max(edgePad, Math.round(edgePad + gf.u * spanW)),
            );
            const h = heightCur[xi] ?? 0;
            if (h < 2.2) continue;
            const yTop = ridge.y + (cornerDrop[xi] ?? 0) - h;
            const gy = yTop + 1.2 + gf.v * Math.max(0.5, h - 1.6);
            ctx.globalAlpha = gf.alpha;
            ctx.fillStyle = gf.bright ? palette.snowmanHi : palette.snowmanLo;
            ctx.fillRect(ridge.x + xi, gy, gf.size, gf.size);
          }
        }
        ctx.restore();
      };

      if (typeof Path2D !== "undefined") {
        if (pathDirty || !driftPath) {
          const path = new Path2D();
          traceDriftPolygon(path, len);
          driftPath = path;
          pathDirty = false;
        }
        ctx.fillStyle = grad;
        ctx.fill(driftPath);
        if (palette.driftStrokeRgba) {
          ctx.strokeStyle = palette.driftStrokeRgba;
          ctx.lineWidth = 1.15;
          ctx.stroke(driftPath);
        }
      } else {
        ctx.beginPath();
        traceDriftPolygon(ctx, len);
        ctx.fillStyle = grad;
        ctx.fill();
        if (palette.driftStrokeRgba) {
          ctx.strokeStyle = palette.driftStrokeRgba;
          ctx.lineWidth = 1.15;
          ctx.stroke();
        }
        pathDirty = false;
      }
      drawGrainAndRim();

      // Front snow collar/cradle over each snowman's lower ~25% at the same locked ground height.
      for (const sm of snowmen) {
        drawSnowmanFrontCollar(ctx, sm, getSnowmanBaseY(sm), grad, palette, nowSec);
      }

      // Tumbling snowman debris (gravity + spin + fade over ~0.6s)
      if (toppling.length > 0) {
        for (let i = toppling.length - 1; i >= 0; i--) {
          const tp = toppling[i];
          if (!tp) continue;
          if (dt > 0) {
            tp.life += dt;
            if (tp.life >= tp.max) {
              toppling.splice(i, 1);
              continue;
            }
            tp.vy += 320 * dt;
            tp.x += tp.vx * dt;
            tp.y += tp.vy * dt;
            tp.rot += tp.vRot * dt;
          }
          drawTopplingPiece(ctx, tp, palette);
        }
      }

      // Powder puffs drawn in front for crisp spray effect
      if (dt > 0 && puffs.length > 0) {
        ctx.fillStyle = `rgb(${palette.puffRgb})`;
        for (let i = puffs.length - 1; i >= 0; i--) {
          const p = puffs[i];
          if (!p) continue;
          p.life += dt;
          if (p.life > p.max) {
            puffs.splice(i, 1);
          } else {
            p.vy += 70 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            ctx.globalAlpha = clamp01(palette.puffAlphaScale * (1 - p.life / p.max));
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}
