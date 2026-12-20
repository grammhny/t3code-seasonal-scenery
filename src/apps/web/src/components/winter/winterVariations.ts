/**
 * Canvas 2D winter scenes settled into the composer snowdrift. Zero DOM access and zero network calls.
 */

import type { WinterSceneId } from "./sceneCatalog";
import { clamp01, mulberry32, type RidgeSpec, type SnowPalette } from "./winterSceneryEngine";

export interface WinterVariationSpan {
  readonly startX: number;
  readonly endX: number;
}

export interface WinterShedFlake {
  born: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface WinterSparkTap {
  born: number;
  x: number;
  y: number;
}

export const MAX_PROP_TARGETS = 4;
export const MAX_SHED_FLAKES = 24;
const SHED_LIFE_SEC = 1.15;
const SHED_GRAVITY = 70;
const HIT_COOLDOWN_SEC = 0.45;
const SWAY_SETTLE_SEC = 2.6;
const SPARK_TAP_LIFE_SEC = 1.8;

/** Optional tactile state for winter scene props; the host forwards sky pointer moves to it. */
export interface WinterSceneInteraction {
  handlePointerMove(
    scene: WinterSceneId,
    ridge: RidgeSpec,
    localX: number,
    localY: number,
    dx: number,
    dy: number,
    nowSec: number,
  ): boolean;
  reset(): void;
  /** Scene the hit state belongs to; drawing ignores state recorded for another scene. */
  readonly scene: WinterSceneId | null;
  /** Last brush time and signed strength per prop target (see PROP_TARGETS). */
  readonly hitAt: Float64Array;
  readonly hitStrength: Float32Array;
  /** Fixed pool of snow shaken off boughs, in prop-local coordinates. */
  readonly flakes: readonly WinterShedFlake[];
  readonly sparkTap: WinterSparkTap;
}

interface PropTarget {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly shed?: { readonly x: number; readonly y: number; readonly w: number };
}

type PropSceneId = Exclude<WinterSceneId, "classic">;

interface PropPlacement {
  readonly minOffset: number;
  readonly maxOffset: number;
  readonly widthFrac: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
}

const PROP_PLACEMENTS: { readonly [S in PropSceneId]: PropPlacement } = {
  cottage: { minOffset: 58, maxOffset: 92, widthFrac: 0.14, left: 34, right: 34, width: 36 },
  igloo: { minOffset: 62, maxOffset: 98, widthFrac: 0.16, left: 36, right: 36, width: 40 },
  pines: { minOffset: 62, maxOffset: 98, widthFrac: 0.16, left: 38, right: 34, width: 50 },
  pond: { minOffset: 66, maxOffset: 102, widthFrac: 0.17, left: 38, right: 40, width: 58 },
  "holiday-lights": {
    minOffset: 58,
    maxOffset: 92,
    widthFrac: 0.14,
    left: 46,
    right: 34,
    width: 54,
  },
  "new-year": { minOffset: 62, maxOffset: 98, widthFrac: 0.16, left: 44, right: 38, width: 58 },
  "lunar-new-year": {
    minOffset: 62,
    maxOffset: 98,
    widthFrac: 0.16,
    left: 40,
    right: 32,
    width: 44,
  },
  valentines: { minOffset: 62, maxOffset: 98, widthFrac: 0.16, left: 32, right: 32, width: 30 },
};

// Lunar lanterns hang from a quadratic plum branch; shared by drawing and hit-testing.
const PLUM_B0 = { x: 8, y: -19 };
const PLUM_C = { x: -6, y: -31 };
const PLUM_B1 = { x: -23, y: -25.5 };

function plumPoint(t: number): { readonly x: number; readonly y: number } {
  const u = 1 - t;
  return {
    x: u * u * PLUM_B0.x + 2 * u * t * PLUM_C.x + t * t * PLUM_B1.x,
    y: u * u * PLUM_B0.y + 2 * u * t * PLUM_C.y + t * t * PLUM_B1.y,
  };
}

const LUNAR_LANTERNS = [
  { ...plumPoint(0.3), len: 4.6 },
  { ...plumPoint(0.62), len: 6.8 },
  { ...plumPoint(0.9), len: 3.6 },
] as const;

/** Prop-local hit ellipses, relative to the anchor and an approximate base of ridge.y - 5. */
const PROP_TARGETS: { readonly [S in WinterSceneId]?: readonly PropTarget[] } = {
  pines: [
    { x: -7, y: -17, rx: 10, ry: 16, shed: { x: -7, y: -23, w: 13 } },
    { x: -20, y: -11, rx: 7.5, ry: 11, shed: { x: -20, y: -14, w: 9 } },
    { x: 9, y: -13, rx: 8.5, ry: 13, shed: { x: 9, y: -18, w: 10 } },
    { x: 25.6, y: -9, rx: 4.5, ry: 6 },
  ],
  pond: [
    { x: -22, y: -9, rx: 6, ry: 9 },
    { x: 2, y: -3, rx: 23, ry: 6 },
  ],
  "holiday-lights": [
    { x: 0, y: -19, rx: 19, ry: 8 },
    { x: -27, y: -12, rx: 8.5, ry: 14, shed: { x: -27, y: -16, w: 9 } },
  ],
  "new-year": [{ x: -28.6, y: -9, rx: 4.5, ry: 6 }],
  "lunar-new-year": LUNAR_LANTERNS.map((l) => ({ x: l.x, y: l.y + l.len + 3.4, rx: 4.5, ry: 6 })),
  valentines: [{ x: 0, y: -25, rx: 12, ry: 6 }],
};

function propAnchorX(variation: WinterSceneId, ridge: RidgeSpec): number | null {
  if (variation === "classic" || ridge.w < 320) return null;
  const p = PROP_PLACEMENTS[variation];
  return Math.round(ridge.w - Math.max(p.minOffset, Math.min(p.maxOffset, ridge.w * p.widthFrac)));
}

export function createWinterSceneInteraction(): WinterSceneInteraction {
  const rng = mulberry32(17);
  const hitAt = new Float64Array(MAX_PROP_TARGETS).fill(-100);
  const hitStrength = new Float32Array(MAX_PROP_TARGETS);
  const flakes: WinterShedFlake[] = Array.from({ length: MAX_SHED_FLAKES }, () => ({
    born: -100,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 0,
  }));
  const sparkTap: WinterSparkTap = { born: -100, x: 0, y: 0 };
  let scene: WinterSceneId | null = null;
  let nextFlake = 0;

  const reset = (): void => {
    hitAt.fill(-100);
    hitStrength.fill(0);
    for (const f of flakes) f.born = -100;
    sparkTap.born = -100;
    nextFlake = 0;
  };

  return {
    get scene() {
      return scene;
    },
    hitAt,
    hitStrength,
    flakes,
    sparkTap,
    reset,
    handlePointerMove(nextScene, ridge, localX, localY, dx, dy, nowSec) {
      if (nextScene !== scene) {
        reset();
        scene = nextScene;
      }
      const anchorX = propAnchorX(nextScene, ridge);
      if (anchorX === null || (dx === 0 && dy === 0)) return false;
      const relX = localX - (ridge.x + anchorX);
      const relY = localY - (ridge.y - 5);
      const strength = Math.max(0.35, Math.min(1, (Math.abs(dx) + Math.abs(dy)) / 10));
      const dir = dx >= 0 ? 1 : -1;
      let animating = false;
      const targets = PROP_TARGETS[nextScene] ?? [];
      for (let i = 0; i < targets.length && i < MAX_PROP_TARGETS; i++) {
        const t = targets[i];
        if (!t) continue;
        const nx = (relX - t.x) / t.rx;
        const ny = (relY - t.y) / t.ry;
        if (nx * nx + ny * ny > 1) continue;
        const since = nowSec - (hitAt[i] ?? -100);
        animating = true;
        if (since >= 0 && since < HIT_COOLDOWN_SEC) continue;
        hitAt[i] = nowSec;
        hitStrength[i] = dir * strength;
        if (t.shed) {
          const count = 3 + Math.round(strength * 3);
          for (let k = 0; k < count; k++) {
            const f = flakes[nextFlake];
            nextFlake = (nextFlake + 1) % MAX_SHED_FLAKES;
            if (!f) continue;
            f.born = nowSec;
            f.x = t.shed.x + (rng() - 0.5) * t.shed.w;
            f.y = t.shed.y + rng() * 7;
            f.vx = dir * (5 + rng() * 15 * strength);
            f.vy = -3 - rng() * 8;
            f.r = 0.55 + rng() * 0.7;
          }
        }
      }
      if (
        nextScene === "new-year" &&
        relX > -124 &&
        relX < 36 &&
        relY > -96 &&
        relY < -44 &&
        !(nowSec - sparkTap.born >= 0 && nowSec - sparkTap.born < SPARK_TAP_LIFE_SEC)
      ) {
        sparkTap.born = nowSec;
        sparkTap.x = relX;
        sparkTap.y = relY;
        animating = true;
      }
      return animating;
    },
  };
}

export interface WinterVariationLayout {
  readonly reservedSpans: readonly WinterVariationSpan[];
  readonly anchorX: number;
  readonly width: number;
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

export function computeWinterVariationLayout(
  variation: WinterSceneId,
  ridge: RidgeSpec,
): WinterVariationLayout {
  const localX = propAnchorX(variation, ridge);
  if (localX === null || variation === "classic") {
    return { reservedSpans: [], anchorX: 0, width: 0 };
  }
  const p = PROP_PLACEMENTS[variation];
  return {
    reservedSpans: [{ startX: localX - p.left, endX: localX + p.right }],
    anchorX: localX,
    width: p.width,
  };
}

function resolveAnchorY(
  anchorX: number,
  ridge: RidgeSpec,
  heightCur: Float32Array,
  cornerDrop: Float32Array,
): number {
  const len = heightCur.length;
  if (len === 0) return ridge.y;
  const idx = Math.max(0, Math.min(len - 1, Math.round(anchorX)));
  const hC = heightCur[idx] ?? 0;
  const hL = heightCur[Math.max(0, idx - 10)] ?? hC;
  const hR = heightCur[Math.min(len - 1, idx + 10)] ?? hC;
  // Blend nearby samples and cap lift so the base settles behind the drift lip without burying windows/door.
  const effectiveH = Math.min(13, hC * 0.5 + hL * 0.25 + hR * 0.25);
  const drop = cornerDrop[idx] ?? 0;
  return ridge.y + drop - effectiveH + 1.8;
}

function drawWarmWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  glowIntensity: number,
  isDark: boolean,
  palette: SnowPalette,
): void {
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  // Soft warm hearth aura
  const halo = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, Math.max(w, h) * 1.45);
  halo.addColorStop(0, `rgba(255, 207, 112, ${(isDark ? 0.34 : 0.22) * glowIntensity})`);
  halo.addColorStop(0.55, `rgba(245, 158, 11, ${(isDark ? 0.14 : 0.08) * glowIntensity})`);
  halo.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(w, h) * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Warm lit glass
  const glass = ctx.createLinearGradient(x, y, x, y + h);
  glass.addColorStop(0, "#fff5cc");
  glass.addColorStop(0.55, "#ffcf70");
  glass.addColorStop(1, "#f59e0b");
  ctx.fillStyle = glass;
  ctx.beginPath();
  drawRoundedRectPath(ctx, x, y, w, h, 0.9);
  ctx.fill();

  // Timber frame & mullion crossbars
  const frameColor = isDark ? "#231914" : "#3d261a";
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(cx, y + 0.3);
  ctx.lineTo(cx, y + h - 0.3);
  ctx.moveTo(x + 0.3, cy);
  ctx.lineTo(x + w - 0.3, cy);
  ctx.stroke();

  // Subtle snow-dusted sill
  ctx.fillStyle = palette.snowmanHi;
  ctx.beginPath();
  drawRoundedRectPath(ctx, x - 0.8, y + h - 0.3, w + 1.6, 1.35, 0.65);
  ctx.fill();
}

function drawCottage(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
): void {
  const flicker = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(nowSec * 2.1 + 0.7);

  ctx.save();
  ctx.translate(cx, baseY);

  // 1. Gentle chimney smoke wisps rising behind roof peak
  const chimneyTopX = 8.4;
  const chimneyTopY = -27.2;
  const smokeRgb = isDark ? "226, 238, 252" : "104, 132, 164";
  const wispCount = 3;
  for (let i = 0; i < wispCount; i++) {
    const phase = reducedMotion ? (i + 0.35) / wispCount : (nowSec * 0.17 + i / wispCount) % 1;
    const rise = phase * 18;
    const sway = Math.sin(phase * Math.PI * 1.9 + i * 1.2) * (1.8 + phase * 2.8) + phase * 3.8;
    const radiusX = 1.6 + phase * 3.4;
    const radiusY = 1.2 + phase * 2.1;
    const alpha = Math.sin(phase * Math.PI) * (isDark ? 0.34 : 0.28);
    if (alpha > 0.01) {
      ctx.fillStyle = `rgba(${smokeRgb}, ${clamp01(alpha)})`;
      ctx.beginPath();
      ctx.ellipse(
        chimneyTopX + sway,
        chimneyTopY - 1.2 - rise,
        radiusX,
        radiusY,
        -0.2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  // 2. Soft grounding shadow + cradling snowbank collar behind/under cottage
  ctx.fillStyle = palette.snowmanShadow;
  ctx.beginPath();
  ctx.ellipse(0, 1.4, 21.5, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  const collar = ctx.createLinearGradient(0, -3.5, 0, 3.2);
  collar.addColorStop(0, palette.driftTopRgba);
  collar.addColorStop(1, palette.driftBottomRgba);
  ctx.fillStyle = collar;
  ctx.beginPath();
  ctx.ellipse(0, 1.0, 21.2, 3.8, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  // 3. Stone/brick chimney on right slope
  const chimGrad = ctx.createLinearGradient(6.2, -27, 10.6, -27);
  chimGrad.addColorStop(0, isDark ? "#5d4c46" : "#7a6158");
  chimGrad.addColorStop(1, isDark ? "#3c312d" : "#56433c");
  ctx.fillStyle = chimGrad;
  ctx.beginPath();
  drawRoundedRectPath(ctx, 6.4, -27, 4.1, 10.5, 0.7);
  ctx.fill();
  ctx.strokeStyle = isDark ? "rgba(255,235,215,0.16)" : "rgba(38,24,18,0.4)";
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Tiny snow cap on chimney rim
  ctx.fillStyle = palette.snowmanHi;
  ctx.beginPath();
  drawRoundedRectPath(ctx, 5.7, -27.8, 5.5, 1.9, 0.9);
  ctx.fill();

  // 4. Timber cottage main body + gable triangle
  const wallGrad = ctx.createLinearGradient(0, -24, 0, 0);
  if (isDark) {
    wallGrad.addColorStop(0, "#4c382d");
    wallGrad.addColorStop(0.55, "#3a2a22");
    wallGrad.addColorStop(1, "#2a1e18");
  } else {
    wallGrad.addColorStop(0, "#835c47");
    wallGrad.addColorStop(0.55, "#6b4938");
    wallGrad.addColorStop(1, "#523628");
  }
  ctx.fillStyle = wallGrad;
  ctx.beginPath();
  ctx.moveTo(-14, 0.8);
  ctx.lineTo(-14, -14.2);
  ctx.lineTo(0, -24.8);
  ctx.lineTo(14, -14.2);
  ctx.lineTo(14, 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isDark ? "rgba(255,230,204,0.16)" : "rgba(38,22,14,0.42)";
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Subtle horizontal timber plank lines
  ctx.strokeStyle = isDark ? "rgba(18,10,6,0.34)" : "rgba(44,24,14,0.22)";
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(-13.4, -11.5);
  ctx.lineTo(13.4, -11.5);
  ctx.moveTo(-13.4, -7.2);
  ctx.lineTo(13.4, -7.2);
  ctx.moveTo(-13.4, -3.2);
  ctx.lineTo(13.4, -3.2);
  ctx.stroke();

  // 5. Recessed cozy timber door in center
  ctx.fillStyle = isDark ? "#241711" : "#40271b";
  ctx.beginPath();
  drawRoundedRectPath(ctx, -2.5, -9.8, 5, 10.2, 1.6);
  ctx.fill();
  ctx.strokeStyle = isDark ? "rgba(255,214,158,0.24)" : "rgba(32,18,12,0.48)";
  ctx.lineWidth = 0.65;
  ctx.stroke();
  // Tiny warm brass handle
  ctx.fillStyle = "#ffcf70";
  ctx.beginPath();
  ctx.arc(1.2, -5.2, 0.55, 0, Math.PI * 2);
  ctx.fill();

  // 6. Warm glowing paned windows (left, right, and attic porthole)
  drawWarmWindow(ctx, -11.4, -11.4, 6.5, 5.6, flicker, isDark, palette);
  drawWarmWindow(ctx, 4.9, -11.4, 6.5, 5.6, flicker, isDark, palette);

  // Small attic gable window
  const atticGlow = ctx.createRadialGradient(0, -18.2, 0.3, 0, -18.2, 4.6);
  atticGlow.addColorStop(0, `rgba(255, 214, 128, ${(isDark ? 0.3 : 0.18) * flicker})`);
  atticGlow.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = atticGlow;
  ctx.beginPath();
  ctx.arc(0, -18.2, 4.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffcf70";
  ctx.beginPath();
  ctx.arc(0, -18.2, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isDark ? "#231914" : "#3d261a";
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 7. Steep snow-laden gable roof with subtle overhanging eaves
  // Timber fascia underneath the snow blanket
  ctx.strokeStyle = isDark ? "#2e2018" : "#4a3022";
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-17.8, -12.6);
  ctx.lineTo(0, -25.8);
  ctx.lineTo(17.8, -12.6);
  ctx.stroke();

  // Thick sculpted snow blanket across the gable
  const roofSnow = ctx.createLinearGradient(0, -28.5, 0, -12.5);
  roofSnow.addColorStop(0, palette.snowmanHi);
  roofSnow.addColorStop(0.65, palette.snowmanMid);
  roofSnow.addColorStop(1, palette.snowmanLo);
  ctx.fillStyle = roofSnow;
  ctx.beginPath();
  ctx.moveTo(-18.4, -13.2);
  ctx.quadraticCurveTo(-18.8, -15.3, -16.4, -16.4);
  ctx.lineTo(-1.8, -27.2);
  ctx.quadraticCurveTo(0, -28.6, 1.8, -27.2);
  ctx.lineTo(16.4, -16.4);
  ctx.quadraticCurveTo(18.8, -15.3, 18.4, -13.2);
  ctx.quadraticCurveTo(17.2, -11.9, 15.2, -13.3);
  ctx.lineTo(0, -24.4);
  ctx.lineTo(-15.2, -13.3);
  ctx.quadraticCurveTo(-17.2, -11.9, -18.4, -13.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = palette.snowmanStroke;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // 8. Soft warm bounce glow cast onto the snow directly below the windows
  const bounce = ctx.createRadialGradient(0, -0.5, 1.5, 0, 0.5, 19);
  bounce.addColorStop(0, `rgba(255, 207, 112, ${(isDark ? 0.28 : 0.16) * flicker})`);
  bounce.addColorStop(0.55, `rgba(245, 158, 11, ${(isDark ? 0.11 : 0.06) * flicker})`);
  bounce.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.ellipse(0, 0.6, 19, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawIgloo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
): void {
  const pulse = reducedMotion ? 1 : 0.95 + 0.05 * Math.sin(nowSec * 1.8 + 1.3);

  ctx.save();
  ctx.translate(cx, baseY);

  // 1. Ambient snow ground shadow & soft snow apron blending into the drift
  ctx.fillStyle = palette.snowmanShadow;
  ctx.beginPath();
  ctx.ellipse(0.5, 1.4, 22.5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const apron = ctx.createLinearGradient(0, -3, 0, 3);
  apron.addColorStop(0, palette.driftTopRgba);
  apron.addColorStop(1, palette.driftBottomRgba);
  ctx.fillStyle = apron;
  ctx.beginPath();
  ctx.ellipse(0.5, 1.1, 22.2, 3.6, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  // 2. Main carved snow-block dome (centered slightly left to balance entrance tunnel)
  const domeCx = -2.4;
  const domeRx = 16.6;
  const domeRy = 18.8;

  const domeGrad = ctx.createRadialGradient(
    domeCx - 5.5,
    -domeRy * 0.62,
    2,
    domeCx + 1.5,
    -domeRy * 0.25,
    domeRx * 1.25,
  );
  domeGrad.addColorStop(0, palette.snowmanHi);
  domeGrad.addColorStop(0.58, palette.snowmanMid);
  domeGrad.addColorStop(1, palette.snowmanLo);

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(domeCx, 0.8, domeRx, domeRy, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fillStyle = domeGrad;
  ctx.fill();

  // Clip block seams cleanly inside the dome contour
  ctx.clip();

  const seamShadow = isDark ? "rgba(126, 166, 212, 0.34)" : "rgba(38, 86, 148, 0.36)";
  const seamHi = isDark ? "rgba(255, 255, 255, 0.36)" : "rgba(240, 249, 255, 0.65)";

  // 3 gently curved horizontal ice-block course seams
  const courseYs = [-5.2, -10.4, -14.8];
  for (let c = 0; c < courseYs.length; c++) {
    const cy = courseYs[c] ?? -5;
    const archSag = 1.4 - c * 0.22;

    ctx.strokeStyle = seamShadow;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(domeCx - domeRx, cy);
    ctx.quadraticCurveTo(domeCx, cy + archSag, domeCx + domeRx, cy);
    ctx.stroke();

    ctx.strokeStyle = seamHi;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(domeCx - domeRx, cy + 0.85);
    ctx.quadraticCurveTo(domeCx, cy + archSag + 0.85, domeCx + domeRx, cy + 0.85);
    ctx.stroke();
  }

  // Staggered vertical block joints per course
  const bands: ReadonlyArray<{
    readonly y0: number;
    readonly y1: number;
    readonly xs: readonly number[];
  }> = [
    { y0: -5.0, y1: 1.0, xs: [-11.5, -4.0, 3.8, 10.6] },
    { y0: -10.2, y1: -4.8, xs: [-14.2, -7.8, -0.4, 6.8, 12.6] },
    { y0: -14.6, y1: -10.0, xs: [-10.2, -3.5, 3.4, 9.6] },
    { y0: -18.8, y1: -14.4, xs: [-6.0, 0.8] },
  ];

  ctx.strokeStyle = seamShadow;
  ctx.lineWidth = 0.75;
  for (const band of bands) {
    for (const bx of band.xs) {
      const tilt = ((bx - domeCx) / domeRx) * 1.6;
      ctx.beginPath();
      ctx.moveTo(domeCx + bx, band.y0);
      ctx.lineTo(domeCx + bx + tilt, band.y1);
      ctx.stroke();
    }
  }

  // Subtle arctic rim highlight on upper-left dome face
  ctx.strokeStyle = isDark ? "rgba(255,255,255,0.42)" : "rgba(248,252,255,0.72)";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(domeCx, 0.8, domeRx - 1.1, domeRy - 1.1, 0, Math.PI * 1.08, Math.PI * 1.48);
  ctx.stroke();

  ctx.restore();

  // Outer dome contour stroke
  ctx.strokeStyle = palette.snowmanStroke;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(domeCx, 0.8, domeRx, domeRy, 0, Math.PI, 0);
  ctx.stroke();

  // 3. Low arched entrance tunnel extending to the right-front
  const tunnelGrad = ctx.createLinearGradient(5, -10.5, 19.5, 1);
  tunnelGrad.addColorStop(0, palette.snowmanHi);
  tunnelGrad.addColorStop(0.55, palette.snowmanMid);
  tunnelGrad.addColorStop(1, palette.snowmanLo);

  ctx.fillStyle = tunnelGrad;
  ctx.beginPath();
  ctx.moveTo(4.2, 0.8);
  ctx.lineTo(4.2, -7.4);
  ctx.quadraticCurveTo(6.2, -11.4, 12.6, -11.0);
  ctx.quadraticCurveTo(18.6, -10.4, 19.6, -5.2);
  ctx.lineTo(19.6, 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = palette.snowmanStroke;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Subtle tunnel block seam lines
  ctx.strokeStyle = isDark ? "rgba(126, 166, 212, 0.34)" : "rgba(38, 86, 148, 0.36)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(8.8, -10.9);
  ctx.quadraticCurveTo(10.0, -7.2, 9.6, 0.6);
  ctx.moveTo(4.8, -5.4);
  ctx.lineTo(11.4, -5.4);
  ctx.stroke();

  // 4. Arched dark tunnel opening with warm interior lantern glow
  const doorCx = 14.4;
  ctx.fillStyle = isDark ? "#131c2c" : "#1d314d";
  ctx.beginPath();
  ctx.moveTo(doorCx - 3.6, 0.8);
  ctx.lineTo(doorCx - 3.6, -4.4);
  ctx.arc(doorCx, -4.4, 3.6, Math.PI, 0);
  ctx.lineTo(doorCx + 3.6, 0.8);
  ctx.closePath();
  ctx.fill();

  // Warm lantern glow peeking out from inside the tunnel
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(doorCx - 3.3, 0.8);
  ctx.lineTo(doorCx - 3.3, -4.4);
  ctx.arc(doorCx, -4.4, 3.3, Math.PI, 0);
  ctx.lineTo(doorCx + 3.3, 0.8);
  ctx.closePath();
  ctx.clip();

  const lantern = ctx.createRadialGradient(doorCx - 0.6, -2.8, 0.3, doorCx - 0.4, -2.4, 5.4);
  lantern.addColorStop(0, `rgba(255, 240, 186, ${0.95 * pulse})`);
  lantern.addColorStop(0.42, `rgba(255, 198, 92, ${0.68 * pulse})`);
  lantern.addColorStop(0.82, `rgba(245, 148, 22, ${0.26 * pulse})`);
  lantern.addColorStop(1, "rgba(245, 148, 22, 0)");
  ctx.fillStyle = lantern;
  ctx.fillRect(doorCx - 4, -9, 8, 10.5);
  ctx.restore();

  // Delicate warm light spill onto snow threshold outside entrance
  const spill = ctx.createRadialGradient(doorCx + 1.2, 0.5, 0.4, doorCx + 1.5, 0.8, 9.5);
  spill.addColorStop(0, `rgba(255, 207, 112, ${(isDark ? 0.28 : 0.16) * pulse})`);
  spill.addColorStop(0.6, `rgba(245, 158, 11, ${(isDark ? 0.1 : 0.05) * pulse})`);
  spill.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = spill;
  ctx.beginPath();
  ctx.ellipse(doorCx + 1.5, 0.8, 9.5, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Damped brush response for one prop target: signed, decays to 0 within SWAY_SETTLE_SEC. */
function brushSway(
  touch: WinterSceneInteraction | undefined,
  index: number,
  nowSec: number,
  freq = 8,
  decay = 2.4,
): number {
  if (!touch) return 0;
  const e = nowSec - (touch.hitAt[index] ?? -100);
  if (e < 0 || e > SWAY_SETTLE_SEC) return 0;
  return (touch.hitStrength[index] ?? 0) * Math.exp(-e * decay) * Math.sin(e * freq);
}

function brushAge(
  touch: WinterSceneInteraction | undefined,
  index: number,
  nowSec: number,
): number {
  if (!touch) return -1;
  const e = nowSec - (touch.hitAt[index] ?? -100);
  return e >= 0 && e <= SWAY_SETTLE_SEC ? e : -1;
}

function drawGroundBed(
  ctx: CanvasRenderingContext2D,
  x: number,
  rx: number,
  palette: SnowPalette,
): void {
  ctx.fillStyle = palette.snowmanShadow;
  ctx.beginPath();
  ctx.ellipse(x, 1.4, rx + 0.3, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  const collar = ctx.createLinearGradient(0, -3.5, 0, 3.2);
  collar.addColorStop(0, palette.driftTopRgba);
  collar.addColorStop(1, palette.driftBottomRgba);
  ctx.fillStyle = collar;
  ctx.beginPath();
  ctx.ellipse(x, 1.0, rx, 3.6, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
}

function fillSoftHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rgb: string,
  alpha: number,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb}, ${clamp01(alpha)})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawShedFlakes(
  ctx: CanvasRenderingContext2D,
  touch: WinterSceneInteraction | undefined,
  nowSec: number,
  palette: SnowPalette,
): void {
  if (!touch) return;
  for (const f of touch.flakes) {
    const age = nowSec - f.born;
    if (age < 0 || age >= SHED_LIFE_SEC) continue;
    const y = f.y + f.vy * age + 0.5 * SHED_GRAVITY * age * age;
    if (y > 1) continue;
    const alpha = (1 - age / SHED_LIFE_SEC) * 0.95 * palette.puffAlphaScale;
    ctx.fillStyle = `rgba(${palette.puffRgb}, ${clamp01(alpha)})`;
    ctx.beginPath();
    ctx.arc(f.x + f.vx * age, y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

const ORNAMENT_COLORS = ["#e23b3b", "#f5b82e", "#3b82f6", "#e5e7eb"] as const;

function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  inner: number,
): void {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 === 0 ? r : inner;
    if (k === 0) ctx.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    else ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath();
}

function drawConifer(
  ctx: CanvasRenderingContext2D,
  x: number,
  h: number,
  w: number,
  sway: number,
  isDark: boolean,
  palette: SnowPalette,
  decorated: boolean,
): void {
  const trunkH = 3.4;
  ctx.fillStyle = isDark ? "#5a3c2c" : "#5c3b28";
  ctx.beginPath();
  drawRoundedRectPath(ctx, x - 1.3, -trunkH - 0.8, 2.6, trunkH + 1.4, 0.5);
  ctx.fill();

  const n = h > 24 ? 4 : 3;
  const step = (h - trunkH) / (n + 0.6);
  const foliage = ctx.createLinearGradient(x - w * 0.5, -h, x + w * 0.5, -trunkH);
  foliage.addColorStop(0, isDark ? "#4a9271" : "#4f9070");
  foliage.addColorStop(0.55, isDark ? "#2d6a51" : "#2f6a4f");
  foliage.addColorStop(1, isDark ? "#1b4a39" : "#1d4a37");
  const snow = ctx.createLinearGradient(0, -h - 1, 0, -trunkH);
  snow.addColorStop(0, palette.snowmanHi);
  snow.addColorStop(1, palette.snowmanMid);
  const outline = isDark ? "rgba(6,22,15,0.75)" : "rgba(12,40,28,0.6)";

  for (let i = 0; i < n; i++) {
    const yBot = -trunkH - i * step;
    const yTop = yBot - step * 1.6;
    const half = w * 0.5 * (1 - i / (n + 0.4));
    const bx = x + sway * (i / n);
    const ax = x + sway * ((i + 1.6) / n);

    ctx.beginPath();
    ctx.moveTo(ax, yTop);
    ctx.quadraticCurveTo(bx + half * 0.38, yBot - step * 0.55, bx + half, yBot);
    for (let k = 1; k <= 3; k++) {
      const ex = bx + half - (2 * half * k) / 3;
      ctx.quadraticCurveTo(ex + half / 3, yBot + 1.5, ex, yBot);
    }
    ctx.quadraticCurveTo(bx - half * 0.38, yBot - step * 0.55, ax, yTop);
    ctx.closePath();
    ctx.fillStyle = foliage;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 0.55;
    ctx.stroke();

    // Snow mantle draped over the upper half of each tier, with a lumpy lower edge.
    const f = i === n - 1 ? 0.4 : 0.5;
    const sy = yTop + (yBot - yTop) * f;
    const lx = ax + (bx - half - ax) * f - 0.5;
    const rx = ax + (bx + half - ax) * f + 0.5;
    ctx.beginPath();
    ctx.moveTo(ax, yTop - 0.7);
    ctx.quadraticCurveTo(ax + (rx - ax) * 0.55 + 0.5, yTop + (sy - yTop) * 0.35, rx, sy);
    ctx.quadraticCurveTo(rx * 0.75 + lx * 0.25, sy + 1.9, (rx + lx) * 0.5, sy + 0.5);
    ctx.quadraticCurveTo(rx * 0.25 + lx * 0.75, sy + 1.7, lx, sy);
    ctx.quadraticCurveTo(ax + (lx - ax) * 0.55 - 0.5, yTop + (sy - yTop) * 0.35, ax, yTop - 0.7);
    ctx.closePath();
    ctx.fillStyle = snow;
    ctx.fill();
    ctx.strokeStyle = palette.snowmanStroke;
    ctx.lineWidth = 0.4;
    ctx.stroke();

    if (decorated) {
      for (let k = 0; k < 2; k++) {
        const ox = bx + (k === 0 ? -0.42 : 0.38) * half;
        const oy = yBot - 1.1 - (k === 0 ? 0 : 0.6);
        ctx.fillStyle = ORNAMENT_COLORS[(i * 2 + k) % ORNAMENT_COLORS.length] ?? "#e23b3b";
        ctx.beginPath();
        ctx.arc(ox, oy, 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.beginPath();
        ctx.arc(ox - 0.3, oy - 0.3, 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (decorated) {
    const sx = x + sway * ((n - 1 + 1.6) / n);
    drawStar(ctx, sx, -h - 0.4, 2.4, 1.0);
    ctx.fillStyle = "#fcd34d";
    ctx.fill();
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
}

function drawPostLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  postH: number,
  armDir: number,
  swing: number,
  flicker: number,
  isDark: boolean,
  palette: SnowPalette,
): void {
  const wood = isDark ? "#6a4a36" : "#5a3a26";
  ctx.fillStyle = wood;
  ctx.beginPath();
  drawRoundedRectPath(ctx, x - 0.85, -postH, 1.7, postH + 0.8, 0.4);
  ctx.fill();
  ctx.strokeStyle = wood;
  ctx.lineWidth = 0.9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, -postH + 1.6);
  ctx.lineTo(x + armDir * 4.2, -postH + 1.6);
  ctx.stroke();
  ctx.fillStyle = palette.snowmanHi;
  ctx.beginPath();
  ctx.ellipse(x, -postH - 0.1, 1.4, 0.7, 0, 0, Math.PI * 2);
  ctx.fill();

  const metal = isDark ? "#2b303a" : "#262a31";
  ctx.save();
  ctx.translate(x + armDir * 3.6, -postH + 1.6);
  ctx.rotate(swing);
  ctx.strokeStyle = metal;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 1.3);
  ctx.stroke();

  fillSoftHalo(ctx, 0, 4.1, 6, "255, 200, 110", (isDark ? 0.34 : 0.2) * flicker);

  const glass = ctx.createLinearGradient(0, 2.2, 0, 6);
  glass.addColorStop(0, "#fff3c4");
  glass.addColorStop(0.55, "#ffc35c");
  glass.addColorStop(1, "#f59e0b");
  ctx.fillStyle = glass;
  ctx.fillRect(-1.5, 2.2, 3, 3.8);
  ctx.strokeStyle = metal;
  ctx.lineWidth = 0.45;
  ctx.strokeRect(-1.5, 2.2, 3, 3.8);

  ctx.fillStyle = metal;
  ctx.beginPath();
  ctx.moveTo(-2, 2.3);
  ctx.lineTo(2, 2.3);
  ctx.lineTo(1.1, 1.2);
  ctx.lineTo(-1.1, 1.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-1.8, 5.9, 3.6, 0.8);
  ctx.fillStyle = palette.snowmanHi;
  ctx.beginPath();
  ctx.ellipse(0, 1.25, 1.5, 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Back-to-front order; indices match the pines PROP_TARGETS.
const GROVE = [
  { x: -7, h: 31, w: 22 },
  { x: -20, h: 20, w: 15 },
  { x: 9, h: 24, w: 17 },
] as const;

function drawPines(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
  touch: WinterSceneInteraction | undefined,
): void {
  const idle = (phase: number): number =>
    reducedMotion ? 0 : 0.22 * Math.sin(nowSec * 0.8 + phase);
  const flicker = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(nowSec * 2.3);
  ctx.save();
  ctx.translate(cx, baseY);
  drawGroundBed(ctx, -1, 27, palette);
  for (let i = 0; i < GROVE.length; i++) {
    const tree = GROVE[i];
    if (!tree) continue;
    const sway = idle(i * 1.2) + brushSway(touch, i, nowSec) * 2.3;
    drawConifer(ctx, tree.x, tree.h, tree.w, sway, isDark, palette, false);
  }
  drawPostLantern(
    ctx,
    22,
    15,
    1,
    (reducedMotion ? 0 : 0.05 * Math.sin(nowSec * 0.9)) +
      brushSway(touch, 3, nowSec, 6, 1.8) * 0.45,
    flicker,
    isDark,
    palette,
  );
  drawShedFlakes(ctx, touch, nowSec, palette);
  ctx.restore();
}

function drawPond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
  touch: WinterSceneInteraction | undefined,
): void {
  ctx.save();
  ctx.translate(cx, baseY);
  drawGroundBed(ctx, 3, 31, palette);

  // Bench behind the pond's right shore, skates resting on the seat.
  const wood = isDark ? "#7a543b" : "#6b4630";
  const woodDark = isDark ? "#4e3424" : "#47301f";
  ctx.fillStyle = woodDark;
  ctx.fillRect(23.2, -5.4, 0.9, 5.2);
  ctx.fillRect(31.0, -5.4, 0.9, 5.2);
  ctx.fillRect(23.4, -11.4, 0.8, 6.2);
  ctx.fillRect(31.2, -11.4, 0.8, 6.2);
  ctx.fillStyle = wood;
  ctx.beginPath();
  drawRoundedRectPath(ctx, 21.8, -11.6, 11.6, 1.4, 0.5);
  drawRoundedRectPath(ctx, 21.8, -9.0, 11.6, 1.2, 0.5);
  drawRoundedRectPath(ctx, 21.4, -6.2, 12.4, 1.5, 0.5);
  ctx.fill();
  ctx.fillStyle = palette.snowmanHi;
  ctx.beginPath();
  drawRoundedRectPath(ctx, 21.6, -12.5, 12, 1.2, 0.6);
  drawRoundedRectPath(ctx, 29.2, -7.1, 4.4, 1.1, 0.55);
  ctx.fill();
  const boot = isDark ? "#f3ede4" : "#fffaf2";
  for (const bx of [22.4, 25.8]) {
    ctx.fillStyle = boot;
    ctx.beginPath();
    ctx.moveTo(bx, -6.4);
    ctx.lineTo(bx, -10.0);
    ctx.lineTo(bx + 1.7, -10.0);
    ctx.lineTo(bx + 1.8, -8.0);
    ctx.quadraticCurveTo(bx + 3.2, -7.9, bx + 3.2, -6.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isDark ? "rgba(40,30,24,0.55)" : "rgba(60,44,32,0.7)";
    ctx.lineWidth = 0.35;
    ctx.stroke();
    ctx.strokeStyle = isDark ? "#c9d4df" : "#5d6b7a";
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(bx - 0.2, -6.0);
    ctx.lineTo(bx + 3.2, -6.0);
    ctx.quadraticCurveTo(bx + 3.9, -6.0, bx + 3.7, -6.7);
    ctx.stroke();
  }

  // Frozen pond: snow rim, ice body, skate scratches, and an occasional glint.
  const pcx = 1;
  const pcy = -6.2;
  ctx.fillStyle = palette.snowmanMid;
  ctx.beginPath();
  ctx.ellipse(pcx, pcy + 0.6, 24, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.snowmanStroke;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  const ice = ctx.createLinearGradient(0, pcy - 3.6, 0, pcy + 3.6);
  ice.addColorStop(0, isDark ? "#5d86b2" : "#7eaad6");
  ice.addColorStop(0.5, isDark ? "#8fb8de" : "#b2d3f0");
  ice.addColorStop(1, isDark ? "#b9d7f1" : "#e0eefb");
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(pcx, pcy, 22, 3.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = ice;
  ctx.fill();
  ctx.clip();

  ctx.strokeStyle = isDark ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.8)";
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(-14, pcy + 1.2);
  ctx.quadraticCurveTo(-2, pcy - 2.6, 12, pcy + 0.4);
  ctx.moveTo(-9, pcy + 2.4);
  ctx.quadraticCurveTo(3, pcy - 1.0, 16, pcy + 1.4);
  ctx.stroke();

  const tapAge = brushAge(touch, 1, nowSec);
  const cycle = (nowSec + 3.1) % 8.5;
  const glintP = tapAge >= 0 && tapAge < 1.3 ? tapAge / 1.3 : cycle < 1.3 ? cycle / 1.3 : -1;
  if (!reducedMotion && glintP >= 0) {
    const gx = pcx - 26 + 52 * glintP;
    const a = Math.sin(Math.PI * glintP);
    ctx.fillStyle = `rgba(255,255,255,${0.6 * a})`;
    ctx.beginPath();
    ctx.moveTo(gx - 0.4, pcy - 5);
    ctx.lineTo(gx + 1.8, pcy - 5);
    ctx.lineTo(gx - 0.6, pcy + 5);
    ctx.lineTo(gx - 2.8, pcy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.32 * a})`;
    ctx.beginPath();
    ctx.moveTo(gx + 2.8, pcy - 5);
    ctx.lineTo(gx + 3.7, pcy - 5);
    ctx.lineTo(gx + 1.3, pcy + 5);
    ctx.lineTo(gx + 0.4, pcy + 5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = isDark ? "rgba(12,30,56,0.35)" : "rgba(30,70,120,0.35)";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(pcx, pcy + 0.5, 22, 3.6, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.restore();

  // Reeds and cattails on the left shore.
  const reedSway =
    (reducedMotion ? 0 : 0.5 * Math.sin(nowSec * 0.9)) + brushSway(touch, 0, nowSec, 7, 2) * 3;
  const stems = [
    { x: -24.5, h: 13, lean: -1.2, head: true },
    { x: -22.6, h: 16, lean: 0.4, head: true },
    { x: -20.8, h: 11, lean: 1.6, head: false },
    { x: -19.2, h: 14, lean: 2.2, head: true },
  ] as const;
  ctx.strokeStyle = isDark ? "#8a7a4e" : "#6b5a33";
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  for (const s of stems) {
    ctx.moveTo(s.x, -1.6);
    ctx.quadraticCurveTo(s.x + s.lean * 0.3, -1.6 - s.h * 0.6, s.x + s.lean + reedSway, -1.6 - s.h);
  }
  ctx.moveTo(-23.5, -1.6);
  ctx.quadraticCurveTo(-26.5, -5, -28, -8.5 + reedSway * 0.3);
  ctx.moveTo(-20, -1.6);
  ctx.quadraticCurveTo(-17.5, -4.5, -16.2 + reedSway * 0.4, -7.5);
  ctx.stroke();
  for (const s of stems) {
    if (!s.head) continue;
    const hx = s.x + s.lean * 0.92 + reedSway * 0.92;
    const hy = -1.6 - s.h * 0.9;
    ctx.fillStyle = isDark ? "#8b5a3a" : "#6e4128";
    ctx.beginPath();
    ctx.ellipse(hx, hy, 0.95, 2.1, (s.lean + reedSway) * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.snowmanHi;
    ctx.beginPath();
    ctx.ellipse(hx, hy - 1.8, 0.9, 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const BULB_RGB = ["239,68,68", "250,204,21", "34,197,94", "59,130,246"] as const;
const EAVE_ANCHORS = 6;

function drawHolidayLights(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
  touch: WinterSceneInteraction | undefined,
): void {
  ctx.save();
  ctx.translate(cx, baseY);
  drawGroundBed(ctx, -27, 9, palette);
  const firSway =
    (reducedMotion ? 0 : 0.15 * Math.sin(nowSec * 0.8)) + brushSway(touch, 1, nowSec) * 1.8;
  drawConifer(ctx, -27, 25, 17, firSway, isDark, palette, true);
  ctx.restore();

  drawCottage(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette);

  ctx.save();
  ctx.translate(cx, baseY);

  // Wreath on the door.
  ctx.strokeStyle = isDark ? "#3a8f5c" : "#2a6e45";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, -6.7, 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#e23b3b";
  ctx.beginPath();
  for (const a of [0.6, 2.2, 3.7, 5.0]) {
    const bx = Math.cos(a) * 1.5;
    const by = -6.7 + Math.sin(a) * 1.5;
    ctx.moveTo(bx + 0.38, by);
    ctx.arc(bx, by, 0.38, 0, Math.PI * 2);
  }
  ctx.moveTo(0, -5.2);
  ctx.lineTo(-1.1, -5.8);
  ctx.lineTo(-1.1, -4.6);
  ctx.closePath();
  ctx.moveTo(0, -5.2);
  ctx.lineTo(1.1, -5.8);
  ctx.lineTo(1.1, -4.6);
  ctx.closePath();
  ctx.fill();

  // Bulb strings sag along both eaves, hanging just under the snow blanket.
  const chaseAge = brushAge(touch, 0, nowSec);
  const segments = EAVE_ANCHORS - 1;
  ctx.strokeStyle = isDark ? "#1c2a22" : "#22302a";
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < segments; k++) {
      const t0 = k / segments;
      const t1 = (k + 1) / segments;
      const x0 = side * (15.6 - 14.6 * t0);
      const y0 = -12.4 - 10.8 * t0;
      const x1 = side * (15.6 - 14.6 * t1);
      const y1 = -12.4 - 10.8 * t1;
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 1.3, x1, y1);
    }
  }
  ctx.stroke();

  let bulbIndex = 0;
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < segments; k++) {
      const tm = (k + 0.5) / segments;
      const mx = side * (15.6 - 14.6 * tm);
      const by = -12.4 - 10.8 * tm + 0.65 + 1.0;
      const order = side < 0 ? k : segments * 2 - 1 - k;
      const rgb = BULB_RGB[bulbIndex % BULB_RGB.length] ?? "239,68,68";
      bulbIndex++;
      let b = reducedMotion
        ? 0.85
        : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(nowSec * 1.05 + order * 2.39));
      if (chaseAge >= 0 && chaseAge < 1.8) {
        const head = (chaseAge / 1.2) * (segments * 2 + 3) - 1.5;
        b = Math.min(1, b + Math.max(0, 1 - Math.abs(order - head) / 1.5) * 0.5);
      }
      ctx.fillStyle = `rgba(${rgb}, ${(isDark ? 0.3 : 0.2) * b})`;
      ctx.beginPath();
      ctx.arc(mx, by, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgb(${rgb})`;
      ctx.beginPath();
      ctx.ellipse(mx, by, 0.85, 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(0,0,0,${(1 - b) * 0.4})`;
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * b})`;
      ctx.beginPath();
      ctx.arc(mx - 0.25, by - 0.35, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isDark ? "#1c2a22" : "#22302a";
      ctx.fillRect(mx - 0.45, by - 1.6, 0.9, 0.55);
    }
  }

  drawShedFlakes(ctx, touch, nowSec, palette);
  ctx.restore();
}

function drawSnowLuminaria(
  ctx: CanvasRenderingContext2D,
  x: number,
  flicker: number,
  isDark: boolean,
  palette: SnowPalette,
): void {
  fillSoftHalo(ctx, x, -5.4, 7.5, "255, 196, 100", (isDark ? 0.32 : 0.18) * flicker);
  const balls = [
    [-3.2, -3.1, 1.7],
    [0, -3.1, 1.7],
    [3.2, -3.1, 1.7],
    [-1.6, -5.8, 1.6],
    [1.6, -5.8, 1.6],
    [0, -8.4, 1.5],
  ] as const;
  for (const [bx, by, r] of balls) {
    const g = ctx.createRadialGradient(x + bx - 0.5, by - 0.6, 0.2, x + bx, by, r);
    g.addColorStop(0, palette.snowmanHi);
    g.addColorStop(1, palette.snowmanLo);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x + bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = `rgba(255, 207, 112, ${0.9 * flicker})`;
  ctx.beginPath();
  ctx.arc(x - 1.6, -4.2, 0.6, 0, Math.PI * 2);
  ctx.moveTo(x + 2.2, -4.2);
  ctx.arc(x + 1.6, -4.2, 0.6, 0, Math.PI * 2);
  ctx.moveTo(x + 0.55, -6.9);
  ctx.arc(x, -6.9, 0.55, 0, Math.PI * 2);
  ctx.fill();
}

const SPARK_RGB_DARK = ["253,224,138", "226,232,240", "251,182,206"] as const;
const SPARK_RGB_LIGHT = ["202,138,4", "71,85,105", "219,39,119"] as const;

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function drawSparkleBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  p: number,
  rgb: string,
  size: number,
): void {
  if (p < 0 || p >= 1) return;
  const grow = 1 - (1 - p) ** 3;
  const r = size * (0.35 + 0.65 * grow);
  const alpha = p < 0.15 ? p / 0.15 : (1 - (p - 0.15) / 0.85) ** 1.6;
  ctx.strokeStyle = `rgba(${rgb}, ${0.85 * alpha})`;
  ctx.lineWidth = 0.75;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + 0.2;
    const outer = r * (k % 2 === 0 ? 1 : 0.72);
    ctx.moveTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45);
    ctx.lineTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer);
  }
  ctx.stroke();
  ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
  ctx.beginPath();
  for (let k = 0; k < 8; k += 2) {
    const a = (k * Math.PI) / 4 + 0.2;
    const tx = x + Math.cos(a) * r * 1.12;
    const ty = y + Math.sin(a) * r * 1.12;
    ctx.moveTo(tx + 0.55, ty);
    ctx.arc(tx, ty, 0.55, 0, Math.PI * 2);
  }
  ctx.fill();
  drawStar(ctx, x, y, 1.6 * (1 - p * 0.6), 0.5);
  ctx.fill();
}

function drawNewYear(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
  touch: WinterSceneInteraction | undefined,
): void {
  const flicker = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(nowSec * 2.2 + 0.4);
  ctx.save();
  ctx.translate(cx, baseY);
  drawGroundBed(ctx, -26, 6, palette);
  ctx.restore();
  drawIgloo(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette);

  ctx.save();
  ctx.translate(cx, baseY);
  drawPostLantern(
    ctx,
    -25,
    15,
    -1,
    (reducedMotion ? 0 : 0.05 * Math.sin(nowSec * 0.85)) +
      brushSway(touch, 0, nowSec, 6, 1.8) * 0.45,
    flicker,
    isDark,
    palette,
  );
  drawSnowLuminaria(ctx, 26.5, flicker, isDark, palette);

  const colors = isDark ? SPARK_RGB_DARK : SPARK_RGB_LIGHT;
  if (reducedMotion) {
    drawSparkleBurst(ctx, -62, -74, 0.4, colors[0], 8);
    drawSparkleBurst(ctx, -18, -86, 0.4, colors[2], 6);
  } else {
    for (let k = 0; k < 3; k++) {
      const period = 7 + k * 1.7;
      const tt = nowSec + k * 2.3;
      const age = tt % period;
      if (age >= 1.8) continue;
      const cycle = Math.floor(tt / period);
      const bx = -110 + 110 * hash01(cycle * 3 + k);
      const by = -92 + 40 * hash01(cycle * 7 + k + 0.5);
      const rgb = colors[(cycle + k) % colors.length] ?? colors[0];
      drawSparkleBurst(ctx, bx, by, age / 1.8, rgb, 6 + 3 * hash01(cycle + k * 11));
    }
    if (touch) {
      const age = nowSec - touch.sparkTap.born;
      if (age >= 0 && age < SPARK_TAP_LIFE_SEC) {
        drawSparkleBurst(
          ctx,
          touch.sparkTap.x,
          touch.sparkTap.y,
          age / SPARK_TAP_LIFE_SEC,
          colors[0],
          7,
        );
      }
    }
  }
  ctx.restore();
}

function drawPaperLantern(
  ctx: CanvasRenderingContext2D,
  len: number,
  isDark: boolean,
  palette: SnowPalette,
): void {
  ctx.strokeStyle = isDark ? "#c08a2e" : "#8a5a1c";
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, len);
  ctx.stroke();
  ctx.translate(0, len);

  fillSoftHalo(ctx, 0, 3.4, 6, "255, 120, 80", isDark ? 0.26 : 0.14);

  const body = ctx.createRadialGradient(-0.7, 2.8, 0.3, 0, 3.4, 3.3);
  body.addColorStop(0, "#ffa070");
  body.addColorStop(0.5, "#e23a2e");
  body.addColorStop(1, "#a3161d");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 3.4, 3.1, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(110,10,14,0.55)";
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.ellipse(0, 3.4, 1.5, 2.55, 0, 0, Math.PI * 2);
  ctx.moveTo(0, 0.9);
  ctx.lineTo(0, 5.9);
  ctx.stroke();

  ctx.fillStyle = "#e0a526";
  ctx.fillRect(-1.4, 0.1, 2.8, 0.9);
  ctx.fillRect(-1.2, 5.8, 2.4, 0.8);
  ctx.strokeStyle = "#f0b429";
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  for (const o of [-0.55, 0, 0.55]) {
    ctx.moveTo(o * 0.6, 6.6);
    ctx.lineTo(o * 1.3, 9.4);
  }
  ctx.stroke();
  ctx.fillStyle = palette.snowmanHi;
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.7, 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
}

const PLUM_BLOSSOMS = [
  ...[0.1, 0.2, 0.44, 0.53, 0.74, 0.83, 0.97].map((t) => {
    const p = plumPoint(t);
    return { x: p.x, y: p.y - 0.6 };
  }),
  { x: 12.4, y: -25.2 },
  { x: 14.8, y: -30.6 },
  { x: -13.2, y: -32 },
  { x: -11.8, y: -29.6 },
] as const;

function drawLunarNewYear(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
  touch: WinterSceneInteraction | undefined,
): void {
  ctx.save();
  ctx.translate(cx, baseY);
  drawGroundBed(ctx, 4, 22, palette);

  const bark = ctx.createLinearGradient(6, 0, 15, 0);
  bark.addColorStop(0, isDark ? "#7a5440" : "#5e3e2c");
  bark.addColorStop(1, isDark ? "#4a3226" : "#3b261a");
  ctx.fillStyle = bark;
  ctx.beginPath();
  ctx.moveTo(9.4, 0.6);
  ctx.quadraticCurveTo(7.2, -9, 6.8, -19.2);
  ctx.lineTo(9.6, -19.6);
  ctx.quadraticCurveTo(11.6, -10, 14.6, 0.6);
  ctx.closePath();
  ctx.fill();

  const branchColor = isDark ? "#6a4836" : "#4e3324";
  ctx.strokeStyle = branchColor;
  ctx.lineCap = "round";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(PLUM_B0.x, PLUM_B0.y);
  ctx.quadraticCurveTo(PLUM_C.x, PLUM_C.y, PLUM_B1.x, PLUM_B1.y);
  ctx.moveTo(8.6, -19);
  ctx.quadraticCurveTo(13, -24, 15, -31);
  ctx.moveTo(-10.5, -27.2);
  ctx.lineTo(-13.5, -32.4);
  ctx.stroke();
  const mid = plumPoint(0.5);
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(PLUM_B0.x, PLUM_B0.y);
  ctx.quadraticCurveTo((PLUM_B0.x + PLUM_C.x) / 2, (PLUM_B0.y + PLUM_C.y) / 2, mid.x, mid.y);
  ctx.stroke();

  ctx.strokeStyle = palette.snowmanHi;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(PLUM_B0.x - 1, PLUM_B0.y - 1.4);
  ctx.quadraticCurveTo(PLUM_C.x, PLUM_C.y - 1.1, PLUM_B1.x + 0.6, PLUM_B1.y - 0.8);
  ctx.moveTo(9.6, -21);
  ctx.quadraticCurveTo(12.5, -24.5, 14.2, -30);
  ctx.stroke();

  const blossoms = PLUM_BLOSSOMS;
  ctx.fillStyle = isDark ? "#f7a1b5" : "#e0517a";
  ctx.beginPath();
  for (const b of blossoms) {
    for (let k = 0; k < 5; k++) {
      const a = (k * Math.PI * 2) / 5 - Math.PI / 2;
      const px = b.x + Math.cos(a) * 0.85;
      const py = b.y + Math.sin(a) * 0.85;
      ctx.moveTo(px + 0.7, py);
      ctx.arc(px, py, 0.7, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.fillStyle = "#fcd34d";
  ctx.beginPath();
  for (const b of blossoms) {
    ctx.moveTo(b.x + 0.4, b.y);
    ctx.arc(b.x, b.y, 0.4, 0, Math.PI * 2);
  }
  ctx.fill();

  for (let i = 0; i < LUNAR_LANTERNS.length; i++) {
    const l = LUNAR_LANTERNS[i];
    if (!l) continue;
    const sway =
      (reducedMotion ? 0 : 0.07 * Math.sin(nowSec * 0.7 + i * 1.9)) +
      brushSway(touch, i, nowSec, 5, 1.6) * 0.38;
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(sway);
    drawPaperLantern(ctx, l.len, isDark, palette);
    ctx.restore();
  }
  ctx.restore();
}

function heartPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  top: number,
  w: number,
  h: number,
): void {
  const hw = w / 2;
  ctx.moveTo(cx, top + h * 0.28);
  ctx.bezierCurveTo(cx, top, cx - hw, top - h * 0.02, cx - hw, top + h * 0.3);
  ctx.bezierCurveTo(cx - hw, top + h * 0.58, cx - hw * 0.3, top + h * 0.75, cx, top + h);
  ctx.bezierCurveTo(cx + hw * 0.3, top + h * 0.75, cx + hw, top + h * 0.58, cx + hw, top + h * 0.3);
  ctx.bezierCurveTo(cx + hw, top - h * 0.02, cx, top, cx, top + h * 0.28);
  ctx.closePath();
}

function drawCardinal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  hop: number,
): void {
  ctx.save();
  ctx.translate(x, y - hop);
  ctx.scale(facing, 1);
  ctx.fillStyle = "#9f1d2c";
  ctx.beginPath();
  ctx.moveTo(-1.6, -1.8);
  ctx.lineTo(-4.3, -3.0);
  ctx.lineTo(-3.9, -1.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d7263d";
  ctx.beginPath();
  ctx.ellipse(0, -2.0, 2.3, 1.7, -0.15, 0, Math.PI * 2);
  ctx.moveTo(2.75, -3.6);
  ctx.arc(1.5, -3.6, 1.25, 0, Math.PI * 2);
  ctx.moveTo(0.9, -4.5);
  ctx.lineTo(0.5, -6.0);
  ctx.lineTo(1.9, -4.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#a51f30";
  ctx.beginPath();
  ctx.ellipse(-0.5, -2.1, 1.4, 0.85, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1b1b1f";
  ctx.beginPath();
  ctx.arc(2.0, -3.4, 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f59e0b";
  ctx.beginPath();
  ctx.moveTo(2.4, -3.7);
  ctx.lineTo(3.6, -3.3);
  ctx.lineTo(2.4, -2.9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawValentines(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
  touch: WinterSceneInteraction | undefined,
): void {
  ctx.save();
  ctx.translate(cx, baseY);
  drawGroundBed(ctx, 0, 15, palette);

  const plinth = ctx.createLinearGradient(0, -6.4, 0, 0.5);
  plinth.addColorStop(0, palette.snowmanHi);
  plinth.addColorStop(1, palette.snowmanLo);
  ctx.fillStyle = plinth;
  ctx.beginPath();
  drawRoundedRectPath(ctx, -11, -6.4, 22, 6.9, 1.6);
  ctx.fill();
  ctx.strokeStyle = palette.snowmanStroke;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  const top = -22.6;
  const heart = ctx.createRadialGradient(-5, -19, 1.5, 0, -14, 14);
  heart.addColorStop(0, palette.snowmanHi);
  heart.addColorStop(0.6, palette.snowmanMid);
  heart.addColorStop(1, palette.snowmanLo);
  ctx.save();
  ctx.beginPath();
  heartPath(ctx, 0, top, 20, 17);
  ctx.fillStyle = heart;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = isDark ? "rgba(126,166,212,0.4)" : "rgba(38,86,148,0.36)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  heartPath(ctx, 0, top + 3.1, 13, 11);
  ctx.stroke();
  ctx.strokeStyle = isDark ? "rgba(255,255,255,0.45)" : "rgba(248,252,255,0.75)";
  ctx.beginPath();
  heartPath(ctx, 0.5, top + 3.8, 13, 11);
  ctx.stroke();
  ctx.fillStyle = isDark ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.moveTo(-9, -16);
  ctx.lineTo(-6.5, -22);
  ctx.lineTo(-5.2, -22);
  ctx.lineTo(-7.7, -16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = palette.snowmanStroke;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  heartPath(ctx, 0, top, 20, 17);
  ctx.stroke();

  // Ribbon band and bow on the plinth.
  ctx.fillStyle = "#d22f45";
  ctx.fillRect(-11, -4.2, 22, 1.3);
  ctx.beginPath();
  ctx.ellipse(-1.6, -3.7, 1.7, 1.0, -0.35, 0, Math.PI * 2);
  ctx.ellipse(1.6, -3.7, 1.7, 1.0, 0.35, 0, Math.PI * 2);
  ctx.moveTo(-0.4, -3.4);
  ctx.lineTo(-1.8, -0.8);
  ctx.lineTo(-0.9, -0.9);
  ctx.lineTo(0, -3.2);
  ctx.moveTo(0.4, -3.4);
  ctx.lineTo(1.9, -1.0);
  ctx.lineTo(1.0, -0.9);
  ctx.lineTo(0, -3.2);
  ctx.fill();
  ctx.fillStyle = "#a81f33";
  ctx.beginPath();
  ctx.arc(0, -3.6, 0.65, 0, Math.PI * 2);
  ctx.fill();

  const e = brushAge(touch, 0, nowSec);
  const hop = (delay: number): number => {
    const t = e - delay;
    return t >= 0 && t < 1.4 ? Math.abs(Math.sin(t * 9)) * 2.2 * Math.exp(-t * 2.5) : 0;
  };
  drawCardinal(ctx, -5, top + 1.9, 1, hop(0));
  drawCardinal(ctx, 5, top + 1.9, -1, hop(0.15));

  if (!reducedMotion) {
    for (let k = 0; k < 2; k++) {
      const age = (nowSec + k * 4.5) % 9;
      if (age >= 3.6) continue;
      const p = age / 3.6;
      const side = k === 0 ? -1 : 1;
      const hx = side * (2 + 2 * p) + Math.sin(p * Math.PI * 2 + k) * 1.6;
      const hy = top - 6 - p * 16;
      const size = 2.6 * (0.7 + 0.3 * Math.min(1, p * 4));
      ctx.fillStyle = `rgba(${isDark ? "244,114,150" : "225,29,72"}, ${0.85 * Math.sin(Math.PI * p)})`;
      ctx.beginPath();
      heartPath(ctx, hx, hy, size, size * 0.9);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawWinterVariation(
  ctx: CanvasRenderingContext2D,
  variation: WinterSceneId,
  ridge: RidgeSpec,
  heightCur: Float32Array,
  cornerDrop: Float32Array,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
  interaction?: WinterSceneInteraction,
): void {
  const anchorX = propAnchorX(variation, ridge);
  if (anchorX === null || heightCur.length === 0) return;

  const cx = ridge.x + anchorX;
  const baseY = resolveAnchorY(anchorX, ridge, heightCur, cornerDrop);
  const touch = !reducedMotion && interaction?.scene === variation ? interaction : undefined;

  switch (variation) {
    case "cottage":
      drawCottage(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette);
      return;
    case "igloo":
      drawIgloo(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette);
      return;
    case "pines":
      drawPines(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette, touch);
      return;
    case "pond":
      drawPond(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette, touch);
      return;
    case "holiday-lights":
      drawHolidayLights(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette, touch);
      return;
    case "new-year":
      drawNewYear(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette, touch);
      return;
    case "lunar-new-year":
      drawLunarNewYear(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette, touch);
      return;
    case "valentines":
      drawValentines(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette, touch);
      return;
    case "classic":
      return;
  }
}
