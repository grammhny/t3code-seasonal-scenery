/**
 * Fall scenery: leaf-pile corner tucks, the interactive leaf-carpet sky engine and the
 * illustrated fall scene props (orchard, woodland, halloween, harvest).
 */

import { isSceneForSeason, type FallSceneId } from "./sceneCatalog";
import {
  type SeasonalSkyEngine,
  TAU,
  FAST_SWEEP_SPEED_PX_PER_SEC,
  LEAF_BOUND,
  clampRange,
  sampleArray,
  smooth01,
  computeCornerDrop,
  computeEdgePad,
  ridgeTaper,
  pointerDtSec,
  type ShoulderLayout,
  computeShoulders,
  shoulderHeight,
  FALL_INK_DARK,
  FALL_INK_LIGHT,
  fallTone,
  type LeafInk,
  drawLeafShadow,
  drawLeaf,
  drawGroundShadow,
  fillRidgeMound,
  type CornerLayout,
  type PlacedPebble,
  nudgeIntoCardCorner,
  fitClearRadius,
  findTuckStart,
  skyProbes,
  type DriftPiece,
  type FlyingPiece,
  DRIFT_SETTLE_SEC,
} from "./seasonalShared";
import { clamp01, mulberry32, type RidgeSpec } from "./winterSceneryEngine";

export function resolveFallScene(sceneId: string | undefined): FallSceneId {
  return isSceneForSeason("fall", sceneId) ? sceneId : "leaves";
}

interface FruitTone {
  readonly fill: string;
  readonly shade: string;
  readonly hi: string;
}

const APPLE_RED: FruitTone = { fill: "#c7353b", shade: "#7d1a22", hi: "#f6907e" };
const APPLE_GREEN: FruitTone = { fill: "#93b53c", shade: "#557a22", hi: "#dcef96" };
const APPLE_GOLD: FruitTone = { fill: "#e0a93a", shade: "#a06a1c", hi: "#fde09a" };
const PUMPKIN_ORANGE: FruitTone = { fill: "#e0761f", shade: "#a8480f", hi: "#f8a650" };
const PUMPKIN_CREAM: FruitTone = { fill: "#eee2c4", shade: "#c2ad84", hi: "#fffaf0" };
const GOURD_GOLD: FruitTone = { fill: "#e8b93c", shade: "#a87a1c", hi: "#fbe39a" };

function rimInk(isDark: boolean): string {
  return isDark ? "rgba(22,8,2,0.82)" : "rgba(70,30,10,0.6)";
}

function contactShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  isDark: boolean,
): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = isDark ? "rgba(0,0,0,0.42)" : "rgba(90,44,16,0.2)";
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

/** Round apple centred at (x, y); the stem and leaf orbit with `spin` as it rolls. */
function drawApple(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  spin: number,
  tone: FruitTone,
  isDark: boolean,
  withLeaf: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.72);
  ctx.bezierCurveTo(r * 0.55, -r * 1.08, r * 1.12, -r * 0.6, r * 1.0, r * 0.05);
  ctx.bezierCurveTo(r * 0.92, r * 0.78, r * 0.42, r * 1.02, 0, r * 0.9);
  ctx.bezierCurveTo(-r * 0.42, r * 1.02, -r * 0.92, r * 0.78, -r * 1.0, r * 0.05);
  ctx.bezierCurveTo(-r * 1.12, -r * 0.6, -r * 0.55, -r * 1.08, 0, -r * 0.72);
  ctx.closePath();
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = tone.shade;
  ctx.beginPath();
  ctx.ellipse(r * 0.42, r * 0.5, r * 0.95, r * 0.78, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = tone.hi;
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.3, r * 0.22, r * 0.34, -0.5, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rimInk(isDark);
  ctx.lineWidth = Math.max(0.5, r * 0.13);
  ctx.stroke();
  ctx.rotate(spin);
  ctx.lineCap = "round";
  ctx.strokeStyle = isDark ? "#4a2c16" : "#5c3a1e";
  ctx.lineWidth = Math.max(0.6, r * 0.16);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.62);
  ctx.quadraticCurveTo(r * 0.05, -r * 0.95, r * 0.24, -r * 1.15);
  ctx.stroke();
  if (withLeaf) {
    ctx.fillStyle = isDark ? "#5f8a34" : "#6a9a38";
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.92);
    ctx.quadraticCurveTo(r * 0.5, -r * 1.3, r * 0.86, -r * 1.02);
    ctx.quadraticCurveTo(r * 0.5, -r * 0.78, r * 0.12, -r * 0.92);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Ribbed pumpkin resting on `ground`; `face` (0..1 candle light) carves a friendly face. */
function drawPumpkin(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  r: number,
  tone: FruitTone,
  isDark: boolean,
  face: number | null,
  faceStyle: 0 | 1,
): void {
  const rx = r * 1.18;
  const ry = r * 0.9;
  const cy = ground - ry;
  const rim = rimInk(isDark);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const lobes: ReadonlyArray<readonly [number, number, number]> = [
    [-0.55, 0.48, 0.35],
    [0.55, 0.48, 0.35],
    [-0.27, 0.52, 0.12],
    [0.27, 0.52, 0.12],
    [0, 0.46, 0],
  ];
  for (const [off, w, dark] of lobes) {
    ctx.beginPath();
    ctx.ellipse(x + off * rx, cy, rx * w, ry, 0, 0, TAU);
    ctx.fillStyle = tone.fill;
    ctx.globalAlpha = 1;
    ctx.fill();
    if (dark > 0) {
      ctx.globalAlpha = dark;
      ctx.fillStyle = tone.shade;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(0.5, r * 0.07);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = tone.hi;
  ctx.beginPath();
  ctx.ellipse(x - rx * 0.12, cy - ry * 0.5, r * 0.16, r * 0.3, -0.25, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Curved stem with a small curling tendril.
  ctx.fillStyle = isDark ? "#6b7a2e" : "#5b6a26";
  ctx.beginPath();
  ctx.moveTo(x - r * 0.16, cy - ry * 0.86);
  ctx.quadraticCurveTo(x - r * 0.1, cy - ry - r * 0.32, x + r * 0.2, cy - ry - r * 0.42);
  ctx.lineTo(x + r * 0.26, cy - ry - r * 0.26);
  ctx.quadraticCurveTo(x + r * 0.08, cy - ry - r * 0.12, x + r * 0.14, cy - ry * 0.86);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isDark ? "#3c4618" : "#3a4416";
  ctx.lineWidth = Math.max(0.4, r * 0.06);
  ctx.stroke();
  ctx.strokeStyle = isDark ? "#7f9a3a" : "#6a8a2e";
  ctx.lineWidth = Math.max(0.4, r * 0.06);
  ctx.beginPath();
  ctx.moveTo(x + r * 0.1, cy - ry * 0.95);
  ctx.quadraticCurveTo(x + r * 0.55, cy - ry - r * 0.15, x + r * 0.5, cy - ry * 0.7);
  ctx.quadraticCurveTo(x + r * 0.42, cy - ry * 0.55, x + r * 0.34, cy - ry * 0.7);
  ctx.stroke();

  if (face !== null) {
    ctx.beginPath();
    if (faceStyle === 0) {
      // Rounded triangle eyes and a wide grin with one square tooth.
      ctx.moveTo(x - r * 0.62, cy - r * 0.08);
      ctx.quadraticCurveTo(x - r * 0.45, cy - r * 0.5, x - r * 0.38, cy - r * 0.46);
      ctx.quadraticCurveTo(x - r * 0.26, cy - r * 0.3, x - r * 0.18, cy - r * 0.06);
      ctx.closePath();
      ctx.moveTo(x + r * 0.62, cy - r * 0.08);
      ctx.quadraticCurveTo(x + r * 0.45, cy - r * 0.5, x + r * 0.38, cy - r * 0.46);
      ctx.quadraticCurveTo(x + r * 0.26, cy - r * 0.3, x + r * 0.18, cy - r * 0.06);
      ctx.closePath();
      ctx.moveTo(x - r * 0.7, cy + r * 0.14);
      ctx.quadraticCurveTo(x, cy + r * 0.32, x + r * 0.7, cy + r * 0.14);
      ctx.quadraticCurveTo(x + r * 0.5, cy + r * 0.62, x + r * 0.14, cy + r * 0.62);
      ctx.lineTo(x + r * 0.14, cy + r * 0.46);
      ctx.lineTo(x - r * 0.08, cy + r * 0.46);
      ctx.lineTo(x - r * 0.08, cy + r * 0.64);
      ctx.quadraticCurveTo(x - r * 0.52, cy + r * 0.62, x - r * 0.7, cy + r * 0.14);
      ctx.closePath();
    } else {
      // Round surprised-happy eyes and a little "o" mouth.
      ctx.ellipse(x - r * 0.36, cy - r * 0.16, r * 0.16, r * 0.2, 0, 0, TAU);
      ctx.moveTo(x + r * 0.52, cy - r * 0.16);
      ctx.ellipse(x + r * 0.36, cy - r * 0.16, r * 0.16, r * 0.2, 0, 0, TAU);
      ctx.moveTo(x + r * 0.18, cy + r * 0.34);
      ctx.ellipse(x, cy + r * 0.34, r * 0.18, r * 0.16, 0, 0, TAU);
    }
    ctx.fillStyle = isDark ? "#3a1606" : "#5a2208";
    ctx.fill();
    const light = clamp01(face);
    if (light > 0.02) {
      const g = ctx.createRadialGradient(x, cy + r * 0.1, 0, x, cy + r * 0.1, r * 1.05);
      g.addColorStop(0, `rgba(255,244,180,${0.98 * light})`);
      g.addColorStop(0.55, `rgba(255,190,70,${0.92 * light})`);
      g.addColorStop(1, `rgba(236,120,24,${0.85 * light})`);
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.strokeStyle = tone.shade;
    ctx.lineWidth = Math.max(0.45, r * 0.06);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAcorn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  rot: number,
  isDark: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.ellipse(0, s * 0.22, s * 0.6, s * 0.76, 0, 0, TAU);
  ctx.fillStyle = isDark ? "#b4743a" : "#c07e3e";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = isDark ? "#6e4120" : "#7e4a22";
  ctx.beginPath();
  ctx.ellipse(s * 0.32, s * 0.4, s * 0.55, s * 0.8, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = "#f1c48a";
  ctx.beginPath();
  ctx.ellipse(-s * 0.22, s * 0.16, s * 0.12, s * 0.28, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rimInk(isDark);
  ctx.lineWidth = Math.max(0.45, s * 0.12);
  ctx.beginPath();
  ctx.ellipse(0, s * 0.22, s * 0.6, s * 0.76, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.32, s * 0.78, s * 0.4, 0, 0, TAU);
  ctx.fillStyle = isDark ? "#6a4628" : "#7a5430";
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = isDark ? "#4a2f18" : "#57391e";
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    const px = i * s * 0.28;
    ctx.moveTo(px + s * 0.08, -s * 0.34);
    ctx.arc(px, -s * 0.34, s * 0.08, 0, TAU);
  }
  ctx.fill();
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(0.5, s * 0.16);
  ctx.strokeStyle = isDark ? "#4a2f18" : "#57391e";
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.68);
  ctx.quadraticCurveTo(s * 0.06, -s * 0.94, s * 0.24, -s * 1.02);
  ctx.stroke();
  ctx.restore();
}

const ACCENT_KIND: Readonly<Record<FallSceneId, number>> = {
  leaves: -1,
  orchard: 0,
  woodland: 1,
  halloween: 2,
  harvest: 3,
};

export function layoutFallCorner(layout: CornerLayout, sceneId?: string): void {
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

  // Fall never uses pebbles, so the scene accent rides in that list (reported as "pebble").
  const accent = ACCENT_KIND[resolveFallScene(sceneId)];
  if (!spec.hero || accent < 0) return;
  const r0 = 7.5 * sizeK;
  for (let s = spec.rad * 1.1; s < spec.armA * 0.6; s += 3) {
    const th = sampleArray(profile.top, s, profile.step);
    if (th < r0 * 1.7) continue;
    const pt = nudgeIntoCardCorner(s, Math.max(r0 * 1.2, th * 0.5), r0 * 1.3, spec.rad);
    const r = fitClearRadius(pt.x, pt.y, r0, r0 * 0.7, spec);
    if (r <= 0) continue;
    layout.pebbles.push({ x: pt.x, y: pt.y, r: r / 1.3, rot: 0, tone: accent });
    return;
  }
}

/** Draws inside a radius of `pb.r * 1.3` (the reported PEBBLE_BOUND), in mirrored corner space. */
function drawCornerAccent(
  ctx: CanvasRenderingContext2D,
  pb: PlacedPebble,
  isDark: boolean,
  alphaMul: number,
): void {
  const r = pb.r * 1.3;
  ctx.save();
  ctx.globalAlpha = alphaMul;
  ctx.translate(pb.x, pb.y);
  if (pb.tone === 0) drawApple(ctx, 0, r * 0.08, r * 0.78, 0.25, APPLE_RED, isDark, true);
  else if (pb.tone === 1) drawAcorn(ctx, 0, r * 0.1, r * 0.82, 0.35, isDark);
  else {
    const pr = r * 0.66;
    drawPumpkin(ctx, 0, pr * 0.9, pr, PUMPKIN_ORANGE, isDark, pb.tone === 2 ? 0 : null, 1);
  }
  ctx.restore();
}

export function renderFallCorner(
  ctx: CanvasRenderingContext2D,
  layout: CornerLayout,
  isDark: boolean,
  alphaMul: number,
  _sceneId?: string,
): void {
  const { spec } = layout;
  const ink = isDark ? FALL_INK_DARK : FALL_INK_LIGHT;
  ctx.save();
  ctx.translate(spec.tx, spec.ty);
  ctx.scale(spec.sx, spec.sy);
  // Each leaf casts its own soft contact shadow onto the glass (no flat pile-shaped wash).
  for (const leaf of layout.leaves) {
    drawLeafShadow(
      ctx,
      leaf.x,
      leaf.y,
      leaf.size,
      leaf.rot,
      leaf.flatten,
      leaf.maple,
      ink.shadow,
      alphaMul,
    );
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
  for (const pb of layout.pebbles) {
    ctx.save();
    ctx.translate(pb.x, pb.y);
    // Undo the corner mirror so accents stand upright with their stems on top.
    ctx.scale(spec.sx, spec.sy);
    ctx.translate(-pb.x, -pb.y);
    drawCornerAccent(ctx, pb, isDark, alphaMul);
    ctx.restore();
  }
  ctx.restore();
}

type PropScene = Exclude<FallSceneId, "leaves">;

/** Half-width of the ridge span a prop reserves so the leaf carpet stays low around it. */
const PROP_HALF = 30;
const PROP_MIN_RIDGE = 320;

interface RollingApple {
  readonly rest: number;
  readonly min: number;
  readonly max: number;
  readonly r: number;
  readonly tone: FruitTone;
  off: number;
  v: number;
  spin: number;
}

interface PropState {
  readonly apples: RollingApple[];
  hedgehogOut: number;
  hedgehogHide: number;
  gutter: number;
  sheafSway: number;
  sheafV: number;
}

function makePropState(): PropState {
  return {
    apples: [
      { rest: -21, min: -26.5, max: -19.5, r: 3.8, tone: APPLE_GREEN, off: 0, v: 0, spin: 0.4 },
      { rest: 20.5, min: 19.5, max: 26.5, r: 4.1, tone: APPLE_RED, off: 0, v: 0, spin: -0.3 },
    ],
    hedgehogOut: 1,
    hedgehogHide: 0,
    gutter: 0,
    sheafSway: 0,
    sheafV: 0,
  };
}

function resetPropState(p: PropState): void {
  for (const a of p.apples) {
    a.off = 0;
    a.v = 0;
  }
  p.hedgehogOut = 1;
  p.hedgehogHide = 0;
  p.gutter = 0;
  p.sheafSway = 0;
  p.sheafV = 0;
}

function propAnchorX(sh: ShoulderLayout): number {
  // Just inboard of the right shoulder so its leaf heap leans against the prop.
  return Math.round(sh.rc - sh.wr * 0.9 - 34);
}

function drawOrchard(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ground: number,
  p: PropState,
  isDark: boolean,
): void {
  contactShadow(ctx, ax, ground + 0.6, 28, 2.8, isDark);
  const wood = isDark
    ? { face: "#8a5a34", dark: "#4e321b", light: "#b07a48", line: "rgba(28,14,4,0.78)" }
    : { face: "#b5793f", dark: "#7c4e26", light: "#d9a066", line: "rgba(70,38,14,0.68)" };
  const w = 30;
  const h = 13;
  const left = ax - w / 2;
  const top = ground - h;
  ctx.fillStyle = wood.dark;
  ctx.beginPath();
  ctx.rect(left + 1, top - 2.2, w - 2, 3);
  ctx.fill();
  const heap: ReadonlyArray<readonly [number, number, number, FruitTone, boolean]> = [
    [-9, -1.4, 4.4, APPLE_RED, false],
    [-0.6, -2.6, 4.6, APPLE_GOLD, false],
    [8.4, -1.2, 4.4, APPLE_RED, true],
    [-4.8, -7.6, 4.3, APPLE_RED, true],
    [4.2, -7.2, 4.2, APPLE_GREEN, false],
    [-5.4, 2.2, 4.6, APPLE_GREEN, false],
    [4.4, 2.4, 4.6, APPLE_RED, false],
  ];
  for (const [dx, dy, r, tone, leaf] of heap) {
    drawApple(ctx, ax + dx, top + dy, r, 0.15 * dx * 0.1, tone, isDark, leaf);
  }
  // Front face: two slats, corner posts, grain and nails.
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = wood.line;
  for (const [y0, y1] of [
    [top, top + 6],
    [top + 7.2, ground],
  ] as const) {
    ctx.fillStyle = wood.face;
    ctx.beginPath();
    ctx.rect(left, y0, w, y1 - y0);
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = wood.light;
    ctx.beginPath();
    ctx.rect(left, y0, w, 1.2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.rect(left, y0, w, y1 - y0);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = wood.dark;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(left + 5, top + 3.2);
  ctx.quadraticCurveTo(ax, top + 2.4, left + w - 6, top + 3.4);
  ctx.moveTo(left + 6, top + 10.4);
  ctx.quadraticCurveTo(ax + 2, top + 11.2, left + w - 5, top + 10);
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (const px of [left, left + w - 3]) {
    ctx.fillStyle = wood.light;
    ctx.beginPath();
    ctx.rect(px, top - 1, 3, h + 1);
    ctx.fill();
    ctx.strokeStyle = wood.line;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = wood.line;
    ctx.beginPath();
    ctx.arc(px + 1.5, top + 2.6, 0.45, 0, TAU);
    ctx.arc(px + 1.5, top + 10, 0.45, 0, TAU);
    ctx.fill();
  }
  for (const a of p.apples) {
    const x = ax + a.rest + a.off;
    drawApple(ctx, x, ground - a.r * 0.9, a.r, a.spin, a.tone, isDark, false);
  }
}

function drawMushroom(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  h: number,
  capR: number,
  red: boolean,
  lean: number,
  isDark: boolean,
): void {
  const rim = rimInk(isDark);
  const topX = x + lean;
  const topY = ground - h;
  ctx.fillStyle = isDark ? "#e9dfcc" : "#f4ecdc";
  ctx.beginPath();
  ctx.moveTo(x - capR * 0.36, ground);
  ctx.quadraticCurveTo(x - capR * 0.2, ground - h * 0.5, topX - capR * 0.22, topY);
  ctx.lineTo(topX + capR * 0.22, topY);
  ctx.quadraticCurveTo(x + capR * 0.24, ground - h * 0.5, x + capR * 0.38, ground);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = "#b8a684";
  ctx.beginPath();
  ctx.rect(x + capR * 0.04, topY + 1, capR * 0.22, h - 1.2);
  ctx.fill();
  ctx.globalAlpha = 1;
  const ry = capR * 0.72;
  ctx.beginPath();
  ctx.ellipse(topX, topY + 0.6, capR, ry, lean * 0.04, Math.PI, 0);
  ctx.quadraticCurveTo(topX, topY + ry * 0.36, topX - capR, topY + 0.6);
  ctx.closePath();
  ctx.fillStyle = red ? (isDark ? "#c23a2e" : "#d0402f") : isDark ? "#8a5530" : "#9a6236";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = red ? "#7a1a14" : "#5a3418";
  ctx.beginPath();
  ctx.ellipse(topX + capR * 0.5, topY + ry * 0.1, capR * 0.8, ry, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = red ? "#f2826e" : "#c48a58";
  ctx.beginPath();
  ctx.ellipse(topX - capR * 0.4, topY - ry * 0.55, capR * 0.3, ry * 0.2, -0.3, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rim;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  if (red) {
    ctx.fillStyle = "#fbf5ea";
    ctx.beginPath();
    const dots: ReadonlyArray<readonly [number, number, number]> = [
      [-0.5, -0.32, 0.15],
      [0.1, -0.6, 0.13],
      [0.55, -0.25, 0.12],
      [-0.05, -0.16, 0.1],
    ];
    for (const [u, v, s] of dots) {
      const dx = topX + u * capR;
      const dy = topY + v * ry * 1.2;
      ctx.moveTo(dx + s * capR, dy);
      ctx.arc(dx, dy, s * capR, 0, TAU);
    }
    ctx.fill();
  }
}

function drawStump(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  isDark: boolean,
): void {
  const c = isDark
    ? {
        bark: "#5e4330",
        dark: "#33231a",
        light: "#86624a",
        ring: "#c9a27a",
        ringD: "#94704c",
        moss: "#6f8f3a",
        mossL: "#9bb85a",
      }
    : {
        bark: "#7a573d",
        dark: "#4e3626",
        light: "#a5805f",
        ring: "#e3c194",
        ringD: "#b08a5e",
        moss: "#6c9137",
        mossL: "#a3c45c",
      };
  const rim = rimInk(isDark);
  const hw = 8.5;
  const top = ground - 15;
  ctx.beginPath();
  ctx.moveTo(x - hw - 3.6, ground);
  ctx.quadraticCurveTo(x - hw, ground - 1.2, x - hw, ground - 4.5);
  ctx.lineTo(x - hw, top);
  ctx.ellipse(x, top, hw, 2.8, 0, Math.PI, 0, true);
  ctx.lineTo(x + hw, ground - 4.5);
  ctx.quadraticCurveTo(x + hw, ground - 1.2, x + hw + 4, ground);
  ctx.closePath();
  ctx.fillStyle = c.bark;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = c.dark;
  ctx.beginPath();
  ctx.rect(x + hw * 0.25, top - 4, hw * 2, 22);
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = c.light;
  ctx.beginPath();
  ctx.rect(x - hw + 1.2, top, 2, 15);
  ctx.fill();
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (const gx of [-4.4, -0.6, 3.4, 6.2]) {
    ctx.moveTo(x + gx, top + 2.4);
    ctx.quadraticCurveTo(x + gx + 0.9, ground - 7, x + gx - 0.4, ground - 0.5);
  }
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rim;
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, top, hw, 2.8, 0, 0, TAU);
  ctx.fillStyle = c.ring;
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = c.ringD;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.ellipse(x + 0.4, top, hw * 0.62, 1.7, 0, 0, TAU);
  ctx.moveTo(x + 0.4 + hw * 0.3, top);
  ctx.ellipse(x + 0.4, top, hw * 0.3, 0.8, 0, 0, TAU);
  ctx.stroke();
  // Moss cushion spilling over the rim.
  ctx.fillStyle = c.moss;
  ctx.beginPath();
  ctx.ellipse(x - 4.6, top + 0.2, 3.6, 1.4, -0.1, 0, TAU);
  ctx.moveTo(x - hw + 2.2, top + 1);
  ctx.ellipse(x - hw + 0.8, top + 2.6, 1.1, 2.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = c.mossL;
  ctx.beginPath();
  for (const [mx, my] of [
    [-6.2, -0.3],
    [-4, -0.8],
    [-2.2, 0.1],
    [-7.4, 2.2],
  ] as const) {
    ctx.moveTo(x + mx + 0.7, top + my);
    ctx.arc(x + mx, top + my, 0.7, 0, TAU);
  }
  ctx.fill();
}

function drawHedgehog(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  out: number,
  isDark: boolean,
): void {
  const o = clamp01(out);
  const sink = (1 - o) * 2.4;
  const cy = ground - 0.4 + sink;
  const rx = 8.6 - (1 - o) * 1.2;
  const ry = 7.2 - (1 - o) * 0.8;
  ctx.save();
  ctx.lineJoin = "round";
  if (o > 0.02) {
    ctx.globalAlpha = o;
    const sx = x - rx * 0.62 - o * 1.6;
    ctx.fillStyle = isDark ? "#e2bf92" : "#d8b48a";
    ctx.beginPath();
    ctx.moveTo(sx + 3.4, cy - 6.2);
    ctx.quadraticCurveTo(sx - 2.6, cy - 5.6, sx - 4.8, cy - 2.8);
    ctx.quadraticCurveTo(sx - 1.6, cy - 0.6, sx + 3.6, cy - 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rimInk(isDark);
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = "#1c120c";
    ctx.beginPath();
    ctx.arc(sx - 4.7, cy - 3, 0.95, 0, TAU);
    ctx.moveTo(sx + 0.65, cy - 4.4);
    ctx.arc(sx, cy - 4.4, 0.65, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(sx - 0.2, cy - 4.65, 0.22, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = o * 0.5;
    ctx.fillStyle = "#e98a7a";
    ctx.beginPath();
    ctx.ellipse(sx + 0.8, cy - 2.4, 0.9, 0.5, 0, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Spiny dome: zig-zag outline from the snout side over the back.
  ctx.beginPath();
  const n = 15;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const rr = i % 2 === 0 ? 1 : 0.8;
    const px = x + Math.cos(a) * rx * rr;
    const py = cy + Math.sin(a) * ry * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = isDark ? "#8a6648" : "#7a5638";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = isDark ? "#4a3324" : "#40291b";
  ctx.beginPath();
  ctx.ellipse(x + rx * 0.4, cy, rx * 0.8, ry * 0.7, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rimInk(isDark);
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.strokeStyle = isDark ? "rgba(232,206,168,0.85)" : "rgba(242,220,186,0.95)";
  ctx.lineWidth = 0.55;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 1; i < 7; i++) {
    const a = Math.PI + (i / 7) * Math.PI;
    const px = x + Math.cos(a) * rx * 0.62;
    const py = cy + Math.sin(a) * ry * 0.62;
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a + 0.3) * 1.8, py + Math.sin(a + 0.3) * 1.8);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWoodland(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ground: number,
  p: PropState,
  isDark: boolean,
): void {
  contactShadow(ctx, ax, ground + 0.6, 29, 2.8, isDark);
  drawStump(ctx, ax + 10, ground, isDark);
  drawMushroom(ctx, ax + 20.5, ground, 4.2, 3, false, 0.4, isDark);
  drawHedgehog(ctx, ax - 18, ground, p.hedgehogOut, isDark);
  drawMushroom(ctx, ax - 5.5, ground, 9.5, 6, true, -0.6, isDark);
  drawMushroom(ctx, ax + 0.6, ground, 5.6, 3.8, true, 0.5, isDark);
  drawAcorn(ctx, ax - 9, ground - 2.6, 3, 0.5, isDark);
  drawAcorn(ctx, ax + 26, ground - 2.4, 2.8, -0.6, isDark);
}

function drawCandleFlame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  light: number,
): void {
  ctx.globalAlpha = clamp01(0.4 + 0.6 * light);
  ctx.fillStyle = "#fff1b8";
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.quadraticCurveTo(x + h * 0.42, y - h * 0.3, x, y);
  ctx.quadraticCurveTo(x - h * 0.42, y - h * 0.3, x, y - h);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawBat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  flap: number,
  isDark: boolean,
): void {
  const up = flap * 2.6;
  ctx.fillStyle = isDark ? "#6a5c7c" : "#2c2433";
  ctx.beginPath();
  ctx.moveTo(x, y - 0.6);
  ctx.quadraticCurveTo(x - 2.4, y - 1.4 - up, x - 5.4, y - 1 - up * 1.2);
  ctx.quadraticCurveTo(x - 4.4, y + 0.2, x - 3.4, y + 0.4);
  ctx.quadraticCurveTo(x - 2.2, y - 0.2, x - 1.4, y + 1);
  ctx.lineTo(x, y + 1.6);
  ctx.lineTo(x + 1.4, y + 1);
  ctx.quadraticCurveTo(x + 2.2, y - 0.2, x + 3.4, y + 0.4);
  ctx.quadraticCurveTo(x + 4.4, y + 0.2, x + 5.4, y - 1 - up * 1.2);
  ctx.quadraticCurveTo(x + 2.4, y - 1.4 - up, x, y - 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 0.9, y - 0.6);
  ctx.lineTo(x - 0.6, y - 1.9);
  ctx.lineTo(x - 0.1, y - 0.8);
  ctx.lineTo(x + 0.1, y - 0.8);
  ctx.lineTo(x + 0.6, y - 1.9);
  ctx.lineTo(x + 0.9, y - 0.6);
  ctx.closePath();
  ctx.fill();
}

const BAT_PERIOD_SEC = 17;
const BAT_FLIGHT_SEC = 2.8;

function candleLight(t: number): number {
  return (
    0.84 +
    0.08 * Math.sin(t * 7.3) +
    0.05 * Math.sin(t * 12.9 + 1.1) +
    0.03 * Math.sin(t * 23.1 + 0.4)
  );
}

function drawHalloween(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ground: number,
  p: PropState,
  nowSec: number,
  animate: boolean,
  isDark: boolean,
): void {
  contactShadow(ctx, ax - 1, ground + 0.6, 28, 2.8, isDark);
  const dim = 1 - 0.55 * p.gutter;
  const l1 = (animate ? candleLight(nowSec) : 0.92) * dim;
  const l2 = (animate ? candleLight(nowSec + 3.7) : 0.92) * dim;
  drawPumpkin(ctx, ax - 20, ground, 4.6, PUMPKIN_ORANGE, isDark, null, 0);
  drawPumpkin(ctx, ax - 2, ground, 10, PUMPKIN_ORANGE, isDark, l1, 0);
  drawPumpkin(ctx, ax + 17.5, ground, 6.4, PUMPKIN_ORANGE, isDark, l2, 1);
  drawCandleFlame(ctx, ax - 2.4, ground - 10.6, 2.2 * (0.8 + 0.25 * l1), l1);
  ctx.globalAlpha = 1;
  if (animate) {
    const phase = (nowSec % BAT_PERIOD_SEC) / BAT_FLIGHT_SEC;
    if (phase < 1) {
      const bx = ax + 34 - phase * 86;
      const by = ground - 34 - Math.sin(phase * Math.PI) * 26 + Math.sin(phase * 19) * 2.2;
      drawBat(ctx, bx, by, Math.sin(nowSec * 22), isDark);
    }
  }
}

interface StrawStroke {
  readonly u: number;
  readonly v: number;
  readonly len: number;
  readonly tilt: number;
  readonly light: boolean;
}

const STRAW_STROKES: readonly StrawStroke[] = (() => {
  const rng = mulberry32(5183);
  const out: StrawStroke[] = [];
  for (let i = 0; i < 34; i++) {
    out.push({
      u: rng(),
      v: rng(),
      len: 2.4 + rng() * 3,
      tilt: (rng() - 0.5) * 0.8,
      light: rng() < 0.45,
    });
  }
  return out;
})();

function drawHayBale(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  isDark: boolean,
): void {
  const c = isDark
    ? { fill: "#c9a04c", dark: "#8a6a2a", light: "#ecd08a", twine: "#8a3e24" }
    : { fill: "#dcb45c", dark: "#a67f34", light: "#f6e2a2", twine: "#9a4628" };
  const w = 32;
  const h = 15;
  const left = x - w / 2;
  const top = ground - h;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 3.2);
  ctx.fillStyle = c.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = c.dark;
  ctx.beginPath();
  ctx.rect(left, ground - 4.5, w, 5);
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = c.light;
  ctx.beginPath();
  ctx.rect(left, top, w, 2.6);
  ctx.fill();
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 0.5;
  ctx.lineCap = "round";
  for (const pass of [false, true]) {
    ctx.strokeStyle = pass ? c.light : c.dark;
    ctx.beginPath();
    for (const s of STRAW_STROKES) {
      if (s.light !== pass) continue;
      const sx = left + 1.5 + s.u * (w - 3);
      const sy = top + 2 + s.v * (h - 3.5);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + s.len, sy + s.tilt);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rimInk(isDark);
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 3.2);
  ctx.stroke();
  ctx.strokeStyle = c.twine;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (const tx of [left + 8, left + w - 8]) {
    ctx.moveTo(tx, top + 0.3);
    ctx.quadraticCurveTo(tx + 0.6, top + h * 0.5, tx, ground - 0.3);
  }
  ctx.stroke();
  ctx.strokeStyle = c.light;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  for (const [sx, sy, ex, ey] of [
    [left + 3, top + 0.5, left + 1, top - 2.2],
    [left + 13, top + 0.4, left + 12, top - 2.4],
    [left + w - 4, top + 0.6, left + w - 1.5, top - 1.8],
  ] as const) {
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
  }
  ctx.stroke();
}

function drawCornSheaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  sway: number,
  isDark: boolean,
): void {
  const stalkA = isDark ? "#b8954c" : "#c9a45a";
  const stalkB = isDark ? "#8f7036" : "#a88638";
  const tieY = ground - 9;
  ctx.save();
  ctx.lineCap = "round";
  // Splayed feet below the tie.
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 7; i++) {
    const u = i / 6 - 0.5;
    ctx.strokeStyle = i % 2 === 0 ? stalkA : stalkB;
    ctx.beginPath();
    ctx.moveTo(x + u * 2.4, tieY);
    ctx.lineTo(x + u * 9, ground);
    ctx.stroke();
  }
  ctx.translate(x, tieY);
  ctx.rotate(sway);
  const heights = [17, 21, 23, 20, 22, 18, 15];
  for (let i = 0; i < heights.length; i++) {
    const u = i / (heights.length - 1) - 0.5;
    const hgt = heights[i] ?? 18;
    ctx.strokeStyle = i % 2 === 0 ? stalkA : stalkB;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(u * 2.4, 0);
    ctx.quadraticCurveTo(u * 4, -hgt * 0.5, u * 11, -hgt);
    ctx.stroke();
  }
  // Drooping dry leaves.
  ctx.fillStyle = isDark ? "#a8884a" : "#bf9e58";
  for (const [dir, len] of [
    [-1, 11],
    [1, 12],
    [-1, 8],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(0, -6 - len * 0.2);
    ctx.quadraticCurveTo(dir * len * 0.6, -len * 1.1, dir * len, -len * 0.45);
    ctx.quadraticCurveTo(dir * len * 0.55, -len * 0.75, 0, -4 - len * 0.12);
    ctx.closePath();
    ctx.fill();
  }
  // Two husked ears tucked in the bundle.
  for (const [ex, ey, rot] of [
    [-2.6, -9, -0.25],
    [2.6, -8, 0.3],
  ] as const) {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(rot);
    ctx.fillStyle = "#e3a536";
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.6, 3.8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#b5531f";
    ctx.beginPath();
    for (let k = -2; k <= 2; k++) {
      ctx.moveTo(0.85, k * 1.3);
      ctx.arc(0.4, k * 1.3, 0.45, 0, TAU);
    }
    ctx.fill();
    ctx.strokeStyle = rimInk(isDark);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.6, 3.8, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  ctx.strokeStyle = isDark ? "#8a3e24" : "#9a4628";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - 2.6, tieY + 0.3);
  ctx.quadraticCurveTo(x, tieY + 1.2, x + 2.6, tieY + 0.3);
  ctx.stroke();
}

function drawStripedGourd(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  isDark: boolean,
): void {
  ctx.save();
  ctx.translate(x, ground);
  ctx.rotate(0.5);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.quadraticCurveTo(2.2, -7.6, 2.2, -5);
  ctx.quadraticCurveTo(4.4, -3.6, 3.8, -1.2);
  ctx.quadraticCurveTo(3, 0.6, 0, 0.4);
  ctx.quadraticCurveTo(-3, 0.6, -3.8, -1.2);
  ctx.quadraticCurveTo(-4.4, -3.6, -2.2, -5);
  ctx.quadraticCurveTo(-2.2, -7.6, 0, -8);
  ctx.closePath();
  ctx.fillStyle = GOURD_GOLD.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = isDark ? "#4e7a2c" : "#5a8a32";
  ctx.beginPath();
  ctx.rect(-4.5, -9, 9, 4.4);
  ctx.fill();
  ctx.strokeStyle = isDark ? "#4e7a2c" : "#5a8a32";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-1.6, -5);
  ctx.quadraticCurveTo(-2.2, -2, -1.4, 0.6);
  ctx.moveTo(1.6, -5);
  ctx.quadraticCurveTo(2.2, -2, 1.4, 0.6);
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = GOURD_GOLD.shade;
  ctx.beginPath();
  ctx.ellipse(2, -1, 3, 2.4, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rimInk(isDark);
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
}

function drawHarvest(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ground: number,
  p: PropState,
  isDark: boolean,
): void {
  contactShadow(ctx, ax + 2, ground + 0.6, 29, 2.8, isDark);
  drawCornSheaf(ctx, ax - 16, ground, p.sheafSway, isDark);
  drawHayBale(ctx, ax + 5, ground, isDark);
  drawPumpkin(ctx, ax + 9, ground - 14.4, 6.6, PUMPKIN_ORANGE, isDark, null, 0);
  drawPumpkin(ctx, ax - 6, ground, 4.6, PUMPKIN_CREAM, isDark, null, 0);
  drawStripedGourd(ctx, ax + 25, ground, isDark);
}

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

const FALL_DRIFT_COUNT = 12;
const FALL_MAX_GUSTS = 44;
const FALL_MAX_SETTLED = 280;
const FALL_MAX_HEIGHT = 20;
/** Gathered heaps and freshly landed leaves relax back toward the resting carpet over ~30s. */
const FALL_HEAP_RELAX_SEC = 30;
const GATHER_RADIUS = 44;
/** Leaf-litter height kept under a scene prop so it reads as sitting on the carpet. */
const PROP_LITTER = 2.4;

function buildFallPile(
  len: number,
  edgePad: number,
  sh: ShoulderLayout,
  pile: Float32Array,
): SettledLeaf[] {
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
    const peak = Math.max(
      1,
      ...Array.from(
        { length: 9 },
        (_, j) => pile[Math.round(side.c + (j - 4) * side.w * 0.3)] ?? 0,
      ),
    );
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

/** Test/verification view of the fall scene state. */
export interface FallSceneProbe {
  readonly scene: FallSceneId;
  /** Ridge-local prop centre, or null when the scene has no prop (or the ridge is too narrow). */
  readonly propAnchorX: number | null;
  readonly appleOffsets: readonly number[];
  readonly hedgehogOut: number;
  readonly candleGutter: number;
  readonly sheafSway: number;
}

const fallSceneProbes = new WeakMap<SeasonalSkyEngine, () => FallSceneProbe>();

export function probeFallScene(engine: SeasonalSkyEngine): FallSceneProbe | null {
  const fn = fallSceneProbes.get(engine);
  return fn ? fn() : null;
}

export function createFallSkyEngine(): SeasonalSkyEngine {
  const rng = mulberry32(307);
  let W = 0;
  let H = 0;
  let ridge: RidgeSpec = { x: 0, y: 0, w: 0 };
  let edgePad = 16;
  let len = 0;
  let cornerDrop = new Float32Array(0);
  let leafCur = new Float32Array(0);
  let leafBase = new Float32Array(0);
  let leafTarget = new Float32Array(0);
  let leafCap = new Float32Array(0);
  let shoulders = computeShoulders(0, 16);
  let settled: SettledLeaf[] = [];
  const drift: DriftPiece[] = [];
  const gusts: FlyingPiece[] = [];
  let lastPointerTimeSec: number | null = null;
  let lastGustAt = -10;
  let bodyGrad: CanvasGradient | null = null;
  let bodyGradKey = "";
  let bodyGradCtx: CanvasRenderingContext2D | null = null;
  let scene: FallSceneId = "leaves";
  let propX: number | null = null;
  const props = makePropState();

  function baseY(lx: number): number {
    const i = Math.max(0, Math.min(len - 1, Math.round(lx)));
    return ridge.y + (cornerDrop[i] ?? 0);
  }
  function leafAt(lx: number): number {
    const i = Math.round(lx);
    return i >= 0 && i < len ? (leafCur[i] ?? 0) : 0;
  }
  function capAt(xi: number): number {
    return leafCap[xi] ?? 0;
  }

  /** Recomputes the prop anchor, resting carpet and height caps for the active scene. */
  function applySceneLayout(): void {
    propX = scene !== "leaves" && len >= PROP_MIN_RIDGE ? propAnchorX(shoulders) : null;
    for (let i = 0; i < len; i++) {
      const taper = ridgeTaper(i, len, edgePad);
      const base = leafBase[i] ?? 0;
      const m = propX === null ? 0 : 1 - smooth01((Math.abs(i - propX) - (PROP_HALF - 6)) / 10);
      leafTarget[i] = base * (1 - m) + Math.min(base, PROP_LITTER) * m;
      leafCap[i] = FALL_MAX_HEIGHT * taper * (1 - m) + (PROP_LITTER + 1) * m;
      if ((leafCur[i] ?? 0) > (leafCap[i] ?? 0)) leafCur[i] = leafCap[i] ?? 0;
    }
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
      vx: dir * (30 + rng() * 50) * strength,
      vy: -(26 + rng() * 34) * strength,
      rot: rng() * TAU,
      vRot: (rng() - 0.5) * 7,
      life: 0,
      max: 3.4 + rng() * 0.8,
      size: typeof size === "number" ? size : 4.2 + rng() * 1.5,
      kind: typeof maple === "boolean" ? (maple ? 1 : 0) : rng() < 0.58 ? 1 : 0,
      tone: toneVal,
      hue: toneVal,
    });
  }

  function depositLeaf(
    lx: number,
    gain: number,
    size: number,
    rot: number,
    maple: boolean,
    hue: number,
  ): void {
    const cx = Math.round(lx);
    for (let dx = -14; dx <= 14; dx++) {
      const xi = cx + dx;
      if (xi < edgePad || xi >= len - edgePad) continue;
      const g = Math.exp((-dx * dx) / 56);
      leafCur[xi] = Math.min(capAt(xi), (leafCur[xi] ?? 0) + gain * g);
    }
    const clampedLx = clampRange(lx, edgePad + 4, len - edgePad - 5);
    const localH = leafAt(clampedLx);
    settled.push({
      lx: clampedLx,
      lift: Math.max(2.0, localH * 0.88),
      size,
      rot,
      flatten: 0.48 + rng() * 0.28,
      maple,
      hue,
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

  /** Brisk sweeps disturb the scene prop: apples roll, the hedgehog tucks, candles gutter. */
  function disturbProp(localX: number, localY: number, dx: number, speed: number): boolean {
    if (propX === null) return false;
    const ax = ridge.x + propX;
    if (localY < ridge.y - 46 || localY > ridge.y + 10) return false;
    const reach = Math.abs(localX - ax);
    if (reach > PROP_HALF + 18) return false;
    const dir = dx >= 0 ? 1 : -1;
    if (scene === "orchard") {
      let hit = false;
      for (const a of props.apples) {
        const d = Math.abs(localX - (ax + a.rest + a.off));
        if (d > 16) continue;
        a.v += dir * clampRange(speed * 0.06, 14, 42) * (1 - d / 16);
        hit = true;
      }
      return hit;
    }
    if (scene === "woodland") {
      props.hedgehogHide = 3.4;
      return true;
    }
    if (scene === "halloween") {
      props.gutter = 1;
      return true;
    }
    props.sheafV += dir * 2.4 * (1 - reach / (PROP_HALF + 18));
    return true;
  }

  function stepProps(dt: number): void {
    if (propX === null) return;
    const k = Math.min(dt, 0.05);
    for (const a of props.apples) {
      if (a.v === 0) continue;
      a.v *= Math.exp(-dt * 2.8);
      a.off += a.v * dt;
      a.spin += (a.v * dt) / a.r;
      const x = a.rest + a.off;
      if (x < a.min || x > a.max) {
        a.off = clampRange(x, a.min, a.max) - a.rest;
        a.v *= -0.35;
      }
      if (Math.abs(a.v) < 0.25) a.v = 0;
    }
    if (props.hedgehogHide > 0) {
      props.hedgehogHide = Math.max(0, props.hedgehogHide - dt);
      props.hedgehogOut = Math.max(0, props.hedgehogOut - dt * 6);
    } else if (props.hedgehogOut < 1) {
      props.hedgehogOut = Math.min(1, props.hedgehogOut + dt * 0.8);
    }
    props.gutter = Math.max(0, props.gutter - dt * 0.9);
    props.sheafV += (-30 * props.sheafSway - 3.2 * props.sheafV) * k;
    props.sheafSway = clampRange(props.sheafSway + props.sheafV * k, -0.24, 0.24);
    if (Math.abs(props.sheafSway) < 0.001 && Math.abs(props.sheafV) < 0.002) {
      props.sheafSway = 0;
      props.sheafV = 0;
    }
  }

  function drawSettled(ctx: CanvasRenderingContext2D, ink: LeafInk, behindProp: boolean): void {
    if (behindProp && propX === null) return;
    const core = PROP_HALF - 3;
    for (const leaf of settled) {
      const underProp = propX !== null && Math.abs(leaf.lx - propX) < core;
      if (underProp !== behindProp) continue;
      const localH = leafAt(leaf.lx);
      if (localH < 0.35) continue;
      const maxLift = Math.max(1.0, localH * 0.96);
      if (leaf.lift > maxLift) leaf.lift = maxLift;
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
  }

  function drawProp(
    ctx: CanvasRenderingContext2D,
    nowSec: number,
    dt: number,
    isDark: boolean,
  ): void {
    if (propX === null) return;
    const ax = ridge.x + propX;
    const ground = ridge.y + (cornerDrop[propX] ?? 0) - 1.4;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.lineJoin = "round";
    const s: PropScene | "leaves" = scene;
    if (s === "orchard") drawOrchard(ctx, ax, ground, props, isDark);
    else if (s === "woodland") drawWoodland(ctx, ax, ground, props, isDark);
    else if (s === "halloween") drawHalloween(ctx, ax, ground, props, nowSec, dt > 0, isDark);
    else if (s === "harvest") drawHarvest(ctx, ax, ground, props, isDark);
    ctx.restore();
  }

  const engine: SeasonalSkyEngine = {
    season: "fall",
    setScene(sceneId) {
      const next = resolveFallScene(sceneId);
      if (next === scene) return;
      scene = next;
      resetPropState(props);
      applySceneLayout();
    },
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
        leafBase = new Float32Array(len);
        leafTarget = new Float32Array(len);
        leafCap = new Float32Array(len);
        leafCur = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const taper = ridgeTaper(i, len, edgePad);
          const carpet = 4.6 + 0.65 * Math.sin(i * 0.045 + 0.8) + 0.35 * Math.sin(i * 0.14 + 2.3);
          const mound = shoulderHeight(i, shoulders, 7.6, 9.2, 1);
          leafBase[i] = (carpet + mound) * taper;
        }
        applySceneLayout();
        leafCur.set(leafTarget);
        settled = buildFallPile(len, edgePad, shoulders, leafBase);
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
      const speed = dist / dtSec;
      const isFast = speed >= FAST_SWEEP_SPEED_PX_PER_SEC;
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

      if (isFast && disturbProp(localX, localY, dx, speed)) touched = true;

      if (localY < ridge.y - 40 || localY > ridge.y + 10) return touched;

      const rx = Math.round(localX - ridge.x);
      if (rx < edgePad || rx >= len - edgePad) return touched;

      if (isFast) {
        const R = 30;
        let moved = 0;
        for (let off = -R; off <= R; off++) {
          const xi = rx + off;
          if (xi < edgePad || xi >= len - edgePad) continue;
          const k = Math.cos((off / R) * (Math.PI / 2));
          const cur = leafCur[xi] ?? 0;
          const take = cur * Math.min(0.72, 0.56 * k * k);
          if (take > 0.005) {
            leafCur[xi] = cur - take;
            moved += take;
          }
        }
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
        return touched;
      }

      // Slow hover gathers: leaf mass from a ring around the cursor flows into a soft
      // heap beneath it at a time-based rate, so a heap builds over a second or two.
      const rate = Math.min(0.4, dtSec * (isDragging ? 2.4 : 1.6));
      const G = GATHER_RADIUS;
      const center = rx + dir * 2;
      let moved = 0;
      for (let off = -G; off <= G; off++) {
        const xi = rx + off;
        if (xi < edgePad || xi >= len - edgePad) continue;
        const d = Math.abs(off);
        const w = smooth01((d - 3) / 10) * (1 - smooth01((d - 30) / 12));
        if (w <= 0) continue;
        const cur = leafCur[xi] ?? 0;
        const take = Math.max(0, cur - 0.8) * rate * w;
        if (take > 0.002) {
          leafCur[xi] = cur - take;
          moved += take;
        }
      }
      if (moved > 0.01) {
        touched = true;
        const sigma2 = 2 * 5.5 * 5.5;
        let sumW = 0;
        for (let off = -14; off <= 14; off++) {
          const xi = center + off;
          if (xi < edgePad || xi >= len - edgePad) continue;
          sumW += Math.exp((-off * off) / sigma2);
        }
        if (sumW > 0) {
          for (let off = -14; off <= 14; off++) {
            const xi = center + off;
            if (xi < edgePad || xi >= len - edgePad) continue;
            const wgt = Math.exp((-off * off) / sigma2) / sumW;
            leafCur[xi] = Math.min(capAt(xi), (leafCur[xi] ?? 0) + moved * 0.96 * wgt);
          }
        }
      }
      for (const leaf of settled) {
        const off = center - leaf.lx;
        const d = Math.abs(off);
        if (d >= G) continue;
        const w = 1 - d / G;
        leaf.lx = clampRange(leaf.lx + off * rate * 0.8 * w, edgePad + 4, len - edgePad - 5);
        const want = leafAt(leaf.lx) * 0.86;
        if (want > leaf.lift) leaf.lift += (want - leaf.lift) * Math.min(1, rate * 1.6 * w);
        leaf.vX += clampRange(dx, -20, 20) * 1.2 * w;
        leaf.vRot += dir * 0.6 * w;
        touched = true;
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
      resetPropState(props);
      leafCur.set(leafTarget);
      settled = buildFallPile(len, edgePad, shoulders, leafBase);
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
            leafCur[i] = Math.min(capAt(i), a - mv);
            leafCur[i + 1] = Math.min(capAt(i + 1), b + mv);
          }
        }
        // Troughs refill gently; heaps above the resting carpet slowly relax back down.
        const relax = Math.exp(-dt / FALL_HEAP_RELAX_SEC);
        for (let i = edgePad; i < len - edgePad; i++) {
          const cur = leafCur[i] ?? 0;
          const tgt = leafTarget[i] ?? 0;
          if (cur < tgt - 0.01) leafCur[i] = Math.min(tgt, cur + 0.28 * dt);
          else if (cur > tgt + 0.01) leafCur[i] = tgt + (cur - tgt) * relax;
        }
        const k = Math.min(dt, 0.05);
        for (const leaf of settled) {
          if (leaf.vX === 0 && leaf.nudgeX === 0 && leaf.vRot === 0 && leaf.nudgeRot === 0)
            continue;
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
              depositLeaf(lx, 0.58 + rng() * 0.36, d.size, d.rot, d.kind === 1, d.tone);
              continue;
            }
          }
          if (d.y > H + 8 || d.x < -16 || d.x > W + 16) respawnDrift(d, false);
        }
        // Scattered leaves tumble up, flutter, then drift back down onto the carpet.
        const gDrag = Math.exp(-dt * 1.4);
        for (let i = gusts.length - 1; i >= 0; i--) {
          const gl = gusts[i];
          if (!gl) continue;
          gl.life += dt;
          if (gl.life >= gl.max) {
            gusts.splice(i, 1);
            continue;
          }
          gl.vx *= gDrag;
          gl.vy += 46 * dt;
          if (gl.vy > 20) gl.vy = 20 + (gl.vy - 20) * Math.exp(-dt * 5);
          gl.x += (gl.vx + Math.sin(gl.life * 4.4 + gl.size * 3) * 9) * dt;
          gl.y += gl.vy * dt;
          gl.rot += gl.vRot * dt;
          gl.vRot *= Math.exp(-dt * 0.6);
          if (gl.life > 0.35 && gl.vy > 0) {
            const lx = gl.x - ridge.x;
            if (lx >= edgePad && lx < len - edgePad) {
              const landY = baseY(lx) - leafAt(lx) * 0.85 - gl.size * 0.3;
              if (gl.y >= landY) {
                depositLeaf(lx, 0.4, gl.size, gl.rot, gl.kind === 1, gl.hue ?? gl.tone);
                gusts.splice(i, 1);
              }
            }
          }
        }
        stepProps(dt);
      }

      // Soft grounded contact shadows scaled by live leaf height so cleared areas stay crisp.
      const shRgb = isDark ? "0,0,0" : "92,44,16";
      const shAL = (isDark ? 0.55 : 0.2) * clamp01(leafAt(shoulders.lc) / 8);
      const shAR = (isDark ? 0.55 : 0.2) * clamp01(leafAt(shoulders.rc) / 8);
      drawGroundShadow(
        ctx,
        ridge.x + shoulders.lc + shoulders.wl * 0.3,
        ridge.y + 1.2,
        shoulders.wl * 2.3,
        3.2,
        shRgb,
        shAL,
      );
      drawGroundShadow(
        ctx,
        ridge.x + shoulders.rc - shoulders.wr * 0.3,
        ridge.y + 1.2,
        shoulders.wr * 2.3,
        3.2,
        shRgb,
        shAR,
      );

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

      // Leaves under a prop draw behind it so the litter frames its base instead of burying it.
      for (let pass = 0; pass < 2; pass++) {
        if (pass === 1) drawProp(ctx, nowSec, dt, isDark);
        drawSettled(ctx, ink, pass === 0);
      }

      for (const d of drift) {
        const settling = d.settle >= 0;
        const alpha = settling ? clamp01(1 - d.settle / DRIFT_SETTLE_SEC) : clamp01((d.y + 6) / 24);
        const flip = settling
          ? 0.42
          : 0.5 + 0.45 * Math.abs(Math.cos(nowSec * 1.5 * d.sway + d.phase));
        drawLeaf(
          ctx,
          d.x,
          d.y,
          d.size,
          d.rot,
          flip,
          d.kind === 1,
          fallTone(d.tone, 1),
          ink,
          alpha * 0.96,
          false,
        );
      }

      for (const gl of gusts) {
        const alpha = clamp01((gl.max - gl.life) / 0.5) * 0.96;
        const flip = 0.45 + 0.5 * Math.abs(Math.cos(gl.life * 6));
        drawLeaf(
          ctx,
          gl.x,
          gl.y,
          gl.size,
          gl.rot,
          flip,
          gl.kind === 1,
          fallTone(gl.hue ?? gl.tone, 1),
          ink,
          alpha,
          false,
        );
      }
      ctx.globalAlpha = 1;
    },
  };
  skyProbes.set(engine, () => ({
    ridgeHeights: leafCur.slice(),
    ambientCount: drift.length,
    transientCount: gusts.length,
    anchoredSpans: propX === null ? [] : [{ startX: propX - PROP_HALF, endX: propX + PROP_HALF }],
    settledLeafCount: settled.length,
  }));
  fallSceneProbes.set(engine, () => ({
    scene,
    propAnchorX: propX,
    appleOffsets: props.apples.map((a) => a.off),
    hedgehogOut: props.hedgehogOut,
    candleGutter: props.gutter,
    sheafSway: props.sheafSway,
  }));
  return engine;
}
