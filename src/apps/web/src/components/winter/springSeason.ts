/**
 * Spring scenery: blossom-sprig corner tucks and the interactive petal/daisy sky engine.
 */

import { isAreaClearOfSafeZones, safeZoneFlowField } from "./safeZoneGeometry";
import {
  type SeasonalSkyEngine,
  TAU,
  FAST_SWEEP_SPEED_PX_PER_SEC,
  FRAME_OBJECT_MARGIN,
  FLOW_INFLUENCE_PX,
  PETAL_BOUND,
  clampRange,
  sampleArray,
  computeCornerDrop,
  computeEdgePad,
  ridgeTaper,
  pointerDtSec,
  computeShoulders,
  shoulderHeight,
  petalTone,
  daisyTone,
  SPRING_DARK,
  SPRING_LIGHT,
  drawPetal,
  drawBlossom,
  drawDaisy,
  drawDaisyPetal,
  drawBlade,
  drawBud,
  drawSprigLeaf,
  drawGroundShadow,
  fillRidgeMound,
  type CornerSpec,
  type SprigPoint,
  type CornerLayout,
  fitsCardCorner,
  fitClearRadius,
  findTuckStart,
  skyProbes,
  type DriftPiece,
  type FlyingPiece,
  DRIFT_SETTLE_SEC,
  tracePetal,
  type PetalTone,
  type SpringInk,
} from "./seasonalShared";
import { isSceneForSeason, type SpringSceneId } from "./sceneCatalog";
import { clamp01, mulberry32, type RidgeSpec } from "./winterSceneryEngine";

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

export function layoutSpringCorner(layout: CornerLayout, _sceneId?: string): void {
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
          layout.blossoms.push({
            x: cx,
            y: cy,
            r,
            rot: p.a + fr * 3,
            tone: (b + Math.round(fr * 10)) % 4,
          });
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
              !isAreaClearOfSafeZones(
                px,
                py,
                w * 0.5 * (1 - u) + 0.4,
                spec.zones,
                FRAME_OBJECT_MARGIN,
              )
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

/** Holiday corners keep the same safe layout and only re-tint their blossoms. */
function cornerBlossomTone(isDark: boolean, tone: number, sceneId: string | undefined): PetalTone {
  if (sceneId === "easter") return daisyTone(isDark, 1 + (Math.abs(tone) % 4));
  if (sceneId === "st-patricks") return daisyTone(isDark, 0);
  return petalTone(isDark, tone);
}

export function renderSpringCorner(
  ctx: CanvasRenderingContext2D,
  layout: CornerLayout,
  isDark: boolean,
  alphaMul: number,
  sceneId?: string,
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
    drawBlossom(
      ctx,
      bl.x,
      bl.y,
      bl.r,
      bl.rot,
      cornerBlossomTone(isDark, bl.tone, sceneId),
      ink,
      alphaMul,
    );
  }
  ctx.restore();
}

// Scene props draw in prop-local space: x = 0 at the anchor, y = 0 on the ground, up negative.

type PropSceneId = Exclude<SpringSceneId, "blossom">;

const PROP_HALF_SPAN = 36;
const PROP_MIN_RIDGE_W = 320;
const PROP_FADE_PER_SEC = 3.4;
const PROP_SPRING_COUNT = 10;
const MAX_RIPPLES = 6;
const MAX_RAINDROPS = 3;

function hasProp(scene: SpringSceneId): scene is PropSceneId {
  return scene !== "blossom";
}

export function springPropAnchorLx(ridgeW: number): number {
  return Math.round(ridgeW - Math.max(62, Math.min(98, ridgeW * 0.16)));
}

interface PropInk {
  readonly outline: string;
  readonly wood: string;
  readonly woodDark: string;
  readonly woodHi: string;
  readonly soil: string;
  readonly metal: string;
  readonly metalDark: string;
  readonly metalHi: string;
  readonly water: string;
  readonly waterDeep: string;
  readonly waterHi: string;
  readonly drop: string;
  readonly wetGround: string;
  readonly canopyA: string;
  readonly canopyB: string;
  readonly clover: string;
  readonly cloverLucky: string;
  readonly cloverDark: string;
  readonly cloverMark: string;
  readonly brass: string;
  readonly brassDark: string;
  readonly brassHi: string;
  readonly iron: string;
  readonly ironHi: string;
  readonly gold: string;
  readonly goldDark: string;
  readonly goldHi: string;
  readonly fur: string;
  readonly furShade: string;
  readonly furLight: string;
  readonly furInner: string;
  readonly eye: string;
  readonly snailBody: string;
  readonly snailShell: string;
  readonly snailShellDark: string;
}

const PROP_DARK: PropInk = {
  outline: "rgba(18,10,6,0.72)",
  wood: "#a4724a",
  woodDark: "#6e4528",
  woodHi: "#d29d68",
  soil: "#4c3424",
  metal: "#8fb1bf",
  metalDark: "#557886",
  metalHi: "#dcecf3",
  water: "#5f8db3",
  waterDeep: "#3d6386",
  waterHi: "#c2def2",
  drop: "#b4d6ef",
  wetGround: "#2d4424",
  canopyA: "#f2c14e",
  canopyB: "#f6e7b8",
  clover: "#5fa24c",
  cloverLucky: "#7cc466",
  cloverDark: "#2f5f2a",
  cloverMark: "#d7f0c8",
  brass: "#a9b0b8",
  brassDark: "#4e545c",
  brassHi: "#eef1f4",
  iron: "#3a3d44",
  ironHi: "#8a909c",
  gold: "#f0c03e",
  goldDark: "#8f6512",
  goldHi: "#fff0b0",
  fur: "#d8c2a8",
  furShade: "#a88c70",
  furLight: "#f4e9dc",
  furInner: "#f2b3c0",
  eye: "#2a1a14",
  snailBody: "#c9b8a2",
  snailShell: "#c98a56",
  snailShellDark: "#7a4a26",
};

const PROP_LIGHT: PropInk = {
  outline: "rgba(60,36,20,0.66)",
  wood: "#9c6a42",
  woodDark: "#6a4226",
  woodHi: "#c8915c",
  soil: "#5a3e2a",
  metal: "#7fa2b2",
  metalDark: "#4c6e7c",
  metalHi: "#e6f2f7",
  water: "#6c9cc4",
  waterDeep: "#44709a",
  waterHi: "#e2f1fb",
  drop: "#5b8fbd",
  wetGround: "#4b6b3a",
  canopyA: "#eeb02c",
  canopyB: "#fbefcc",
  clover: "#4f9440",
  cloverLucky: "#69b354",
  cloverDark: "#2c5626",
  cloverMark: "#e4f5d8",
  brass: "#9aa2ab",
  brassDark: "#454a52",
  brassHi: "#f2f4f6",
  iron: "#34373e",
  ironHi: "#8c929e",
  gold: "#eab52e",
  goldDark: "#85600f",
  goldHi: "#fff2b8",
  fur: "#ccb092",
  furShade: "#9a7b5e",
  furLight: "#f6ede2",
  furInner: "#eea3b3",
  eye: "#24160f",
  snailBody: "#bba98f",
  snailShell: "#bf7c46",
  snailShellDark: "#6c3f1e",
};

interface CupTone {
  readonly fill: string;
  readonly deep: string;
  readonly hi: string;
}

const TULIP_TONES: readonly CupTone[] = [
  { fill: "#e5484d", deep: "#a82a33", hi: "#f7a0a0" },
  { fill: "#f5c84c", deep: "#c4901c", hi: "#fff0b0" },
  { fill: "#f397b6", deep: "#c9567e", hi: "#ffd4e2" },
  { fill: "#a98ae0", deep: "#6f52b0", hi: "#dccff7" },
  { fill: "#f28b45", deep: "#bf5a1c", hi: "#ffc79c" },
];

interface EggTone {
  readonly fill: string;
  readonly band: string;
  readonly dot: string;
}

const EGG_TONES: readonly EggTone[] = [
  { fill: "#a8e2c8", band: "#f7b2c8", dot: "#ffffff" },
  { fill: "#cdb6f4", band: "#fbe7a1", dot: "#8f6fd0" },
  { fill: "#f7b6c9", band: "#ffffff", dot: "#d9668a" },
  { fill: "#fbe39a", band: "#9fd0ef", dot: "#e58f3c" },
];

interface TulipSpec {
  readonly dx: number;
  readonly h: number;
  readonly lean: number;
  readonly tone: number;
  readonly leaf: number;
}

const TULIPS: readonly TulipSpec[] = [
  { dx: -5.5, h: 11.5, lean: -1.8, tone: 0, leaf: -1 },
  { dx: -0.5, h: 15.5, lean: -0.5, tone: 1, leaf: 1 },
  { dx: 4.5, h: 12.5, lean: 0.5, tone: 2, leaf: -1 },
  { dx: 9.5, h: 16, lean: 0.9, tone: 3, leaf: 1 },
  { dx: 14.5, h: 11, lean: 2, tone: 4, leaf: 1 },
];
const PLANTER_X0 = -10;
const PLANTER_X1 = 20;
const PLANTER_TOP = 10;

interface CloverSpec {
  readonly dx: number;
  readonly h: number;
  readonly s: number;
  readonly rot: number;
  readonly lean: number;
  readonly lucky: boolean;
}

const CLOVERS: readonly CloverSpec[] = [
  { dx: -9.5, h: 6, s: 2.9, rot: 0.3, lean: -1.6, lucky: false },
  { dx: 5.5, h: 7.5, s: 3, rot: 1.1, lean: 1, lucky: false },
  { dx: -3.5, h: 15, s: 3.9, rot: 0.78, lean: -0.8, lucky: true },
  { dx: 11, h: 4.5, s: 2.7, rot: 2.2, lean: 1.6, lucky: false },
  { dx: 0.5, h: 5, s: 2.8, rot: 0.2, lean: 0.4, lucky: false },
  { dx: 7.5, h: 13, s: 3.6, rot: 0.3, lean: 1.4, lucky: true },
  { dx: -13, h: 3.2, s: 2.5, rot: 2.6, lean: -1.4, lucky: false },
];

interface EggSpec {
  readonly dx: number;
  readonly rx: number;
  readonly ry: number;
  readonly tilt: number;
  readonly tone: number;
  readonly pattern: number;
}

const EGGS: readonly EggSpec[] = [
  { dx: -13, rx: 3.6, ry: 4.7, tilt: -0.34, tone: 0, pattern: 0 },
  { dx: -5, rx: 4.2, ry: 5.5, tilt: 0.08, tone: 1, pattern: 1 },
  { dx: 3.2, rx: 3.8, ry: 5, tilt: -0.12, tone: 2, pattern: 2 },
  { dx: 10, rx: 3.4, ry: 4.4, tilt: 0.36, tone: 3, pattern: 0 },
];
const BUNNY_DX = 15.5;

interface NestBlade {
  readonly dx: number;
  readonly h: number;
  readonly lean: number;
  readonly w: number;
  readonly layer: number;
}

const NEST_BACK: readonly NestBlade[] = (() => {
  const r = mulberry32(2203);
  return Array.from({ length: 12 }, (_, i) => ({
    dx: -18 + i * 3.2 + (r() - 0.5) * 1.4,
    h: 5 + r() * 5,
    lean: (r() - 0.5) * 4,
    w: 1.5 + r() * 0.6,
    layer: i % 2,
  }));
})();
const NEST_FRONT: readonly NestBlade[] = (() => {
  const r = mulberry32(2207);
  return Array.from({ length: 11 }, (_, i) => ({
    dx: -18 + i * 3.5 + (r() - 0.5) * 1.2,
    h: 1.8 + r() * 1.9,
    lean: (r() - 0.5) * 3.4,
    w: 1.3 + r() * 0.5,
    layer: 2,
  }));
})();

/** Damped spring pair: `s` lateral sway (px), `b` vertical bob / wobble. */
interface PropSpring {
  s: number;
  v: number;
  b: number;
  bv: number;
}

interface Ripple {
  x: number;
  age: number;
  max: number;
  size: number;
}

interface Raindrop {
  x: number;
  y: number;
  delay: number;
  active: boolean;
}

interface PropState {
  readonly springs: PropSpring[];
  readonly ripples: Ripple[];
  readonly drops: Raindrop[];
  duck: number;
  duckHold: number;
  earKick: number;
  lastRippleAt: number;
}

function createPropState(): PropState {
  return {
    springs: Array.from({ length: PROP_SPRING_COUNT }, () => ({ s: 0, v: 0, b: 0, bv: 0 })),
    ripples: Array.from({ length: MAX_RIPPLES }, () => ({ x: 0, age: 1, max: 1, size: 6 })),
    drops: Array.from({ length: MAX_RAINDROPS }, (_, i) => ({
      x: 0,
      y: 0,
      delay: 0.4 + i * 0.7,
      active: false,
    })),
    duck: 0,
    duckHold: 0,
    earKick: 0,
    lastRippleAt: -10,
  };
}

function resetPropState(st: PropState): void {
  for (const sp of st.springs) {
    sp.s = 0;
    sp.v = 0;
    sp.b = 0;
    sp.bv = 0;
  }
  for (const r of st.ripples) r.age = r.max;
  st.drops.forEach((d, i) => {
    d.active = false;
    d.delay = 0.4 + i * 0.7;
  });
  st.duck = 0;
  st.duckHold = 0;
  st.earKick = 0;
  st.lastRippleAt = -10;
}

function spawnRipple(st: PropState, x: number, size: number): void {
  let slot = st.ripples[0];
  for (const r of st.ripples) {
    if (r.age >= r.max) {
      slot = r;
      break;
    }
    if (slot && r.age > slot.age) slot = r;
  }
  if (!slot) return;
  slot.x = x;
  slot.age = 0;
  slot.max = 1.1 + size * 0.06;
  slot.size = size;
}

const PUDDLE_DX = 5;
const PUDDLE_RX = 16;
const UMBRELLA_DX = -14;

function stepPropState(st: PropState, scene: PropSceneId, dt: number, rand: () => number): void {
  const k = Math.min(dt, 0.05);
  for (const sp of st.springs) {
    if (sp.s === 0 && sp.v === 0 && sp.b === 0 && sp.bv === 0) continue;
    sp.v += (-26 * sp.s - 4.2 * sp.v) * k;
    sp.s = clampRange(sp.s + sp.v * k, -5, 5);
    sp.bv += (-34 * sp.b - 5.5 * sp.bv) * k;
    sp.b = clampRange(sp.b + sp.bv * k, -2.5, 3);
    if (Math.abs(sp.s) + Math.abs(sp.v) + Math.abs(sp.b) + Math.abs(sp.bv) < 0.02) {
      sp.s = 0;
      sp.v = 0;
      sp.b = 0;
      sp.bv = 0;
    }
  }
  if (scene === "showers") {
    for (const r of st.ripples) if (r.age < r.max) r.age += dt;
    for (const d of st.drops) {
      if (!d.active) {
        d.delay -= dt;
        if (d.delay <= 0) {
          d.active = true;
          d.x = PUDDLE_DX + (rand() - 0.5) * PUDDLE_RX * 1.2;
          d.y = -48 - rand() * 10;
        }
        continue;
      }
      d.y += 150 * dt;
      if (d.y >= -1) {
        d.active = false;
        d.delay = 0.5 + rand() * 1.6;
        spawnRipple(st, d.x, 5 + rand() * 3);
      }
    }
  } else if (scene === "easter") {
    st.duckHold = Math.max(0, st.duckHold - dt);
    st.duck = st.duckHold > 0 ? Math.min(1, st.duck + 9 * dt) : Math.max(0, st.duck - 1.4 * dt);
    st.earKick *= Math.exp(-dt * 5);
  }
}

function strokeOutline(ctx: CanvasRenderingContext2D, ink: PropInk, a: number, w = 0.7): void {
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.outline;
  ctx.lineWidth = w;
  ctx.stroke();
}

function drawTulipHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tilt: number,
  tone: CupTone,
  ink: PropInk,
  a: number,
): void {
  const w = 2.7;
  const h = 5.8;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.beginPath();
  ctx.moveTo(-w * 0.95, -h * 0.92);
  ctx.quadraticCurveTo(-w * 1.15, -h * 0.12, 0, 0);
  ctx.quadraticCurveTo(w * 1.15, -h * 0.12, w * 0.95, -h * 0.92);
  ctx.lineTo(w * 0.42, -h * 0.6);
  ctx.lineTo(0, -h * 1.04);
  ctx.lineTo(-w * 0.42, -h * 0.6);
  ctx.closePath();
  ctx.globalAlpha = a;
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.55;
  ctx.fillStyle = tone.deep;
  ctx.beginPath();
  ctx.ellipse(w * 0.75, -h * 0.3, w * 0.7, h * 0.8, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.7;
  ctx.fillStyle = tone.hi;
  ctx.beginPath();
  ctx.ellipse(-w * 0.45, -h * 0.55, w * 0.22, h * 0.3, -0.2, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Inner petal seam.
  ctx.globalAlpha = a * 0.6;
  ctx.strokeStyle = tone.deep;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.15);
  ctx.lineTo(0, -h * 0.95);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-w * 0.95, -h * 0.92);
  ctx.quadraticCurveTo(-w * 1.15, -h * 0.12, 0, 0);
  ctx.quadraticCurveTo(w * 1.15, -h * 0.12, w * 0.95, -h * 0.92);
  ctx.lineTo(w * 0.42, -h * 0.6);
  ctx.lineTo(0, -h * 1.04);
  ctx.lineTo(-w * 0.42, -h * 0.6);
  ctx.closePath();
  strokeOutline(ctx, ink, a, 0.55);
  ctx.restore();
}

function drawWateringCan(ctx: CanvasRenderingContext2D, x: number, ink: PropInk, a: number): void {
  ctx.save();
  ctx.translate(x, 0);
  ctx.lineCap = "round";
  // Spout and sprinkler rose.
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.metalDark;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-4.2, -2.6);
  ctx.lineTo(-9.6, -9);
  ctx.stroke();
  ctx.strokeStyle = ink.metal;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.save();
  ctx.translate(-10.2, -9.7);
  ctx.rotate(-0.85);
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.9, 1.1, 0, 0, TAU);
  ctx.fillStyle = ink.metalDark;
  ctx.fill();
  strokeOutline(ctx, ink, a, 0.45);
  ctx.restore();
  // Handle loop over the top.
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.metalDark;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-3, -8);
  ctx.quadraticCurveTo(0, -12.6, 3.6, -6.6);
  ctx.stroke();
  // Body.
  ctx.beginPath();
  ctx.moveTo(-4.6, 0);
  ctx.lineTo(-5, -7.6);
  ctx.quadraticCurveTo(-0.6, -9, 4, -7.6);
  ctx.lineTo(3.6, 0);
  ctx.closePath();
  ctx.fillStyle = ink.metal;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.55;
  ctx.fillStyle = ink.metalDark;
  ctx.fillRect(1.2, -9, 3.2, 9.2);
  ctx.globalAlpha = a * 0.75;
  ctx.fillStyle = ink.metalHi;
  ctx.fillRect(-3.6, -8.4, 1.1, 8);
  ctx.restore();
  ctx.globalAlpha = a * 0.7;
  ctx.strokeStyle = ink.metalDark;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-4.85, -5.4);
  ctx.quadraticCurveTo(-0.5, -6, 3.85, -5.4);
  ctx.moveTo(-4.7, -1.6);
  ctx.quadraticCurveTo(-0.5, -2.1, 3.7, -1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4.6, 0);
  ctx.lineTo(-5, -7.6);
  ctx.quadraticCurveTo(-0.6, -9, 4, -7.6);
  ctx.lineTo(3.6, 0);
  ctx.closePath();
  strokeOutline(ctx, ink, a, 0.6);
  ctx.restore();
}

function drawTulipScene(
  ctx: CanvasRenderingContext2D,
  st: PropState,
  ink: PropInk,
  sInk: SpringInk,
  nowSec: number,
  ambient: number,
  a: number,
): void {
  const x0 = PLANTER_X0;
  const x1 = PLANTER_X1;
  const top = -PLANTER_TOP;
  drawWateringCan(ctx, -17, ink, a);
  // Mounded soil peeking over the rim.
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.soil;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.6, top);
  ctx.quadraticCurveTo((x0 + x1) * 0.5, top - 2.6, x1 - 0.6, top);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < TULIPS.length; i++) {
    const t = TULIPS[i];
    const sp = st.springs[i];
    if (!t || !sp) continue;
    const wind = ambient * Math.sin(nowSec * 1.3 + i * 1.7) * 0.45;
    const hx = t.dx + t.lean + sp.s + wind;
    const hy = top - t.h + sp.b;
    drawBlade(
      ctx,
      t.dx,
      top + 0.5,
      7 + t.h * 0.15,
      t.leaf * 3.2,
      2.3,
      sInk.grass[i % 2] ?? sInk.grass[1],
    );
    ctx.globalAlpha = a;
    ctx.strokeStyle = sInk.grass[0];
    ctx.lineWidth = 1.05;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(t.dx, top + 0.5);
    ctx.quadraticCurveTo(t.dx + t.lean * 0.2, top - t.h * 0.55, hx, hy);
    ctx.stroke();
    const tone = TULIP_TONES[t.tone % TULIP_TONES.length] ?? TULIP_TONES[0];
    if (tone) drawTulipHead(ctx, hx, hy + 0.4, (t.lean + sp.s) * 0.07, tone, ink, a);
  }
  // Planter box in front of the stems.
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.moveTo(x0, top + 1);
  ctx.lineTo(x1, top + 1);
  ctx.lineTo(x1 - 1, 0);
  ctx.lineTo(x0 + 1, 0);
  ctx.closePath();
  ctx.fillStyle = ink.wood;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.45;
  ctx.fillStyle = ink.woodDark;
  ctx.fillRect(x1 - 8, top, 8, PLANTER_TOP + 1);
  ctx.globalAlpha = a * 0.8;
  ctx.strokeStyle = ink.woodDark;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x0, top + 4.2);
  ctx.lineTo(x1, top + 4.2);
  ctx.moveTo(x0, top + 7.2);
  ctx.lineTo(x1, top + 7.2);
  ctx.moveTo(x0 + 2.4, top + 1);
  ctx.lineTo(x0 + 2.6, 0);
  ctx.moveTo(x1 - 2.4, top + 1);
  ctx.lineTo(x1 - 2.6, 0);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(x0, top + 1);
  ctx.lineTo(x1, top + 1);
  ctx.lineTo(x1 - 1, 0);
  ctx.lineTo(x0 + 1, 0);
  ctx.closePath();
  strokeOutline(ctx, ink, a, 0.65);
  // Top rim board.
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.rect(x0 - 1, top - 0.6, x1 - x0 + 2, 2);
  ctx.fillStyle = ink.woodHi;
  ctx.fill();
  strokeOutline(ctx, ink, a, 0.55);
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.woodDark;
  ctx.beginPath();
  for (const nx of [x0 + 1.2, x1 - 1.2]) {
    ctx.moveTo(nx + 0.4, top + 2.6);
    ctx.arc(nx, top + 2.6, 0.4, 0, TAU);
    ctx.moveTo(nx + 0.4, top + 8.2);
    ctx.arc(nx, top + 8.2, 0.4, 0, TAU);
  }
  ctx.fill();
}

function tracePuddle(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.ellipse(PUDDLE_DX, -0.9, PUDDLE_RX, 3.3, 0, 0, TAU);
}

function drawRippleRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  t: number,
  size: number,
  ink: PropInk,
  a: number,
): void {
  const rx = 0.8 + size * t;
  const fade = clamp01(1 - t);
  ctx.globalAlpha = a * 0.9 * fade;
  ctx.strokeStyle = ink.waterHi;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(x, -0.9, rx, rx * 0.3, 0, 0, TAU);
  ctx.stroke();
  if (t > 0.25) {
    const rx2 = 0.8 + size * (t - 0.25);
    ctx.globalAlpha = a * 0.6 * fade;
    ctx.beginPath();
    ctx.ellipse(x, -0.9, rx2, rx2 * 0.3, 0, 0, TAU);
    ctx.stroke();
  }
}

function drawUmbrella(
  ctx: CanvasRenderingContext2D,
  sp: PropSpring,
  ink: PropInk,
  a: number,
): void {
  ctx.save();
  ctx.translate(UMBRELLA_DX - 3 + sp.s * 0.5, -19.5);
  ctx.rotate(-0.24 + sp.s * 0.045);
  ctx.lineCap = "round";
  // Shaft with a hooked handle resting on the ground.
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.woodDark;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.lineTo(0, 16.6);
  ctx.arc(1.9, 16.6, 1.9, Math.PI, 0, true);
  ctx.stroke();
  const canopy = (): void => {
    ctx.beginPath();
    ctx.moveTo(-11.5, 0);
    ctx.quadraticCurveTo(-11, -10.4, 0, -11);
    ctx.quadraticCurveTo(11, -10.4, 11.5, 0);
    for (let k = 0; k < 4; k++) {
      const xa = 11.5 - k * 5.75;
      const xb = xa - 5.75;
      ctx.quadraticCurveTo((xa + xb) * 0.5, -2.6, xb, 0);
    }
    ctx.closePath();
  };
  canopy();
  ctx.fillStyle = ink.canopyA;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = ink.canopyB;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(-5.75, 0.5);
  ctx.lineTo(0, 0.5);
  ctx.closePath();
  ctx.moveTo(0, -11);
  ctx.lineTo(5.75, 0.5);
  ctx.lineTo(11.6, 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = a * 0.22;
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.ellipse(8, -2, 7, 9, 0.4, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.4;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-9.2, -2.5);
  ctx.quadraticCurveTo(-8.4, -8.2, -2.6, -9.4);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = a * 0.45;
  ctx.strokeStyle = ink.outline;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  for (const bx of [-5.75, 0, 5.75]) {
    ctx.moveTo(0, -11);
    ctx.lineTo(bx, 0);
  }
  ctx.stroke();
  canopy();
  strokeOutline(ctx, ink, a, 0.6);
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.woodDark;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(0, -13.4);
  ctx.stroke();
  ctx.restore();
}

function drawSnailOnLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  ink: PropInk,
  sInk: SpringInk,
  nowSec: number,
  ambient: number,
  a: number,
): void {
  drawSprigLeaf(ctx, x - 5, -0.6, 11, -0.08, sInk, a);
  ctx.save();
  ctx.translate(x, -1.4);
  const look = ambient * Math.sin(nowSec * 1.1) * 0.35;
  ctx.globalAlpha = a;
  ctx.lineCap = "round";
  ctx.strokeStyle = ink.snailBody;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(4.4, -1.6);
  ctx.lineTo(5.6 + look, -4.6);
  ctx.moveTo(3.6, -1.6);
  ctx.lineTo(3.8 + look, -4.4);
  ctx.stroke();
  ctx.fillStyle = ink.eye;
  ctx.beginPath();
  ctx.arc(5.6 + look, -4.6, 0.5, 0, TAU);
  ctx.arc(3.8 + look, -4.4, 0.45, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-4.4, 0.4);
  ctx.quadraticCurveTo(0, 0.9, 4.2, 0.3);
  ctx.quadraticCurveTo(5.6, -0.6, 4.6, -1.9);
  ctx.quadraticCurveTo(3.4, -2.4, 2.6, -1);
  ctx.lineTo(-3.6, -0.6);
  ctx.closePath();
  ctx.fillStyle = ink.snailBody;
  ctx.fill();
  strokeOutline(ctx, ink, a, 0.45);
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.arc(-0.6, -3.4, 3, 0, TAU);
  ctx.fillStyle = ink.snailShell;
  ctx.fill();
  strokeOutline(ctx, ink, a, 0.55);
  ctx.globalAlpha = a * 0.9;
  ctx.strokeStyle = ink.snailShellDark;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  for (let t = 0; t <= 18; t++) {
    const ang = t * 0.5;
    const rr = 2.4 * (1 - t / 20);
    const px = -0.6 + Math.cos(ang) * rr;
    const py = -3.4 + Math.sin(ang) * rr;
    if (t === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.globalAlpha = a * 0.6;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(-1.8, -5, 0.55, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawShowersScene(
  ctx: CanvasRenderingContext2D,
  st: PropState,
  ink: PropInk,
  sInk: SpringInk,
  nowSec: number,
  ambient: number,
  a: number,
): void {
  ctx.globalAlpha = a * 0.75;
  ctx.fillStyle = ink.wetGround;
  ctx.beginPath();
  ctx.ellipse(PUDDLE_DX, -0.5, PUDDLE_RX + 2.6, 4.2, 0, 0, TAU);
  ctx.fill();
  tracePuddle(ctx);
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.water;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.55;
  ctx.fillStyle = ink.waterDeep;
  ctx.beginPath();
  ctx.ellipse(PUDDLE_DX + 2, 1.2, PUDDLE_RX - 1, 2, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.45;
  ctx.fillStyle = ink.waterHi;
  ctx.beginPath();
  ctx.ellipse(PUDDLE_DX - 5, -2.4, 7, 0.9, 0, 0, TAU);
  ctx.fill();
  // Umbrella canopy reflection.
  ctx.globalAlpha = a * 0.35;
  ctx.fillStyle = ink.canopyA;
  ctx.beginPath();
  ctx.ellipse(PUDDLE_DX - 11, -0.2, 5, 1.1, 0, 0, TAU);
  ctx.fill();
  if (ambient > 0) {
    for (const r of st.ripples) {
      if (r.age < r.max) drawRippleRing(ctx, r.x, r.age / r.max, r.size, ink, a);
    }
  } else {
    drawRippleRing(ctx, PUDDLE_DX + 4, 0.45, 7, ink, a);
    drawRippleRing(ctx, PUDDLE_DX - 6, 0.2, 5.5, ink, a);
  }
  ctx.restore();
  tracePuddle(ctx);
  ctx.globalAlpha = a * 0.5;
  ctx.strokeStyle = ink.outline;
  ctx.lineWidth = 0.55;
  ctx.stroke();

  const sp = st.springs[0];
  if (sp) drawUmbrella(ctx, sp, ink, a);
  drawSnailOnLeaf(ctx, PUDDLE_DX + PUDDLE_RX + 2.5, ink, sInk, nowSec, ambient, a);

  ctx.lineCap = "round";
  ctx.strokeStyle = ink.drop;
  ctx.lineWidth = 0.9;
  if (ambient > 0) {
    for (const d of st.drops) {
      if (!d.active) continue;
      ctx.globalAlpha = a * 0.85 * clamp01((d.y + 58) / 14);
      ctx.beginPath();
      ctx.moveTo(d.x - 0.4, d.y - 3.6);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }
  } else {
    ctx.globalAlpha = a * 0.85;
    ctx.beginPath();
    ctx.moveTo(PUDDLE_DX + 0.6, -21.6);
    ctx.lineTo(PUDDLE_DX + 1, -18);
    ctx.moveTo(PUDDLE_DX + 9.6, -12.6);
    ctx.lineTo(PUDDLE_DX + 10, -9);
    ctx.stroke();
  }
}

function drawClover(
  ctx: CanvasRenderingContext2D,
  c: CloverSpec,
  sp: PropSpring,
  ink: PropInk,
  nowSec: number,
  ambient: number,
  a: number,
): void {
  const wind = ambient * Math.sin(nowSec * 1.2 + c.dx) * 0.35;
  const hx = c.dx + c.lean + sp.s + wind;
  const hy = -c.h + sp.b * 0.6;
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.cloverDark;
  ctx.lineWidth = 0.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(c.dx, 0);
  ctx.quadraticCurveTo(c.dx + c.lean * 0.2, hy * 0.55, hx, hy);
  ctx.stroke();
  const n = c.lucky ? 4 : 3;
  const s = c.s;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.scale(1, 0.74);
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.rotate(c.rot + sp.s * 0.05 + (i * TAU) / n);
    ctx.translate(0, -0.95 * s);
    ctx.beginPath();
    tracePetal(ctx, s);
    ctx.globalAlpha = a;
    ctx.fillStyle = c.lucky ? ink.cloverLucky : ink.clover;
    ctx.fill();
    ctx.globalAlpha = a * 0.6;
    ctx.strokeStyle = ink.cloverMark;
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(-s * 0.38, -s * 0.2);
    ctx.quadraticCurveTo(0, s * 0.3, s * 0.38, -s * 0.2);
    ctx.stroke();
    ctx.globalAlpha = a * 0.5;
    ctx.strokeStyle = ink.cloverDark;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.lineTo(0, -s * 0.45);
    ctx.stroke();
    ctx.beginPath();
    tracePetal(ctx, s);
    strokeOutline(ctx, ink, a * 0.7, 0.45);
    ctx.restore();
  }
  ctx.restore();
}

function drawHorseshoe(ctx: CanvasRenderingContext2D, x: number, ink: PropInk, a: number): void {
  ctx.save();
  // Upright, open end up (the lucky way), leaning on the clover patch.
  ctx.translate(x, -5.2);
  ctx.rotate(0.22);
  ctx.lineCap = "butt";
  const r = 4.2;
  const arc = (): void => {
    ctx.beginPath();
    ctx.moveTo(-r * 1.02, -r * 0.95);
    ctx.lineTo(-r, 0);
    ctx.arc(0, 0, r, Math.PI, 0, true);
    ctx.lineTo(r * 1.02, -r * 0.95);
  };
  ctx.globalAlpha = a;
  arc();
  ctx.strokeStyle = ink.brassDark;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  arc();
  ctx.strokeStyle = ink.brass;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.globalAlpha = a * 0.85;
  ctx.strokeStyle = ink.brassHi;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(-r - 0.5, -r * 0.8);
  ctx.lineTo(-r - 0.5, 0);
  ctx.arc(0, 0, r + 0.5, Math.PI, Math.PI * 0.62, true);
  ctx.stroke();
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.brassDark;
  ctx.beginPath();
  const holes: ReadonlyArray<readonly [number, number]> = [
    [-r, -2.6],
    [-r * 0.82, 2.2],
    [0, r],
    [r * 0.82, 2.2],
    [r, -2.6],
  ];
  for (const [hx, hy] of holes) {
    ctx.moveTo(hx + 0.36, hy);
    ctx.arc(hx, hy, 0.36, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

function drawCoinPot(ctx: CanvasRenderingContext2D, x: number, ink: PropInk, a: number): void {
  ctx.save();
  ctx.translate(x, 0);
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.iron;
  ctx.beginPath();
  ctx.moveTo(-4.4, -0.8);
  ctx.lineTo(-4.9, 0.4);
  ctx.lineTo(-3.4, 0.4);
  ctx.moveTo(4.4, -0.8);
  ctx.lineTo(4.9, 0.4);
  ctx.lineTo(3.4, 0.4);
  ctx.fill();
  // Gold heap behind the front rim.
  ctx.fillStyle = ink.gold;
  ctx.beginPath();
  ctx.ellipse(0, -8.6, 5.3, 2, 0, Math.PI, 0);
  ctx.fill();
  const coins: ReadonlyArray<readonly [number, number]> = [
    [-2.8, -9.5],
    [2.9, -9.4],
    [0.2, -10.6],
    [-0.9, -9.2],
  ];
  for (const [cx, cy] of coins) {
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 1.7, 1.25, 0, 0, TAU);
    ctx.fillStyle = ink.gold;
    ctx.fill();
    ctx.strokeStyle = ink.goldDark;
    ctx.lineWidth = 0.45;
    ctx.stroke();
    ctx.globalAlpha = a * 0.85;
    ctx.fillStyle = ink.goldHi;
    ctx.beginPath();
    ctx.arc(cx - 0.6, cy - 0.35, 0.38, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.moveTo(-6.2, -8.4);
  ctx.quadraticCurveTo(-7.4, -1.6, -2.4, -0.6);
  ctx.lineTo(2.4, -0.6);
  ctx.quadraticCurveTo(7.4, -1.6, 6.2, -8.4);
  ctx.closePath();
  ctx.fillStyle = ink.iron;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.5;
  ctx.fillStyle = ink.ironHi;
  ctx.beginPath();
  ctx.ellipse(-3.4, -5.6, 1.1, 2.4, 0.2, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-6.2, -8.4);
  ctx.quadraticCurveTo(-7.4, -1.6, -2.4, -0.6);
  ctx.lineTo(2.4, -0.6);
  ctx.quadraticCurveTo(7.4, -1.6, 6.2, -8.4);
  ctx.closePath();
  strokeOutline(ctx, ink, a, 0.55);
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.ellipse(0, -8.5, 6.6, 1.3, 0, 0, Math.PI);
  ctx.strokeStyle = ink.ironHi;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // One stray coin leaning in the grass.
  ctx.beginPath();
  ctx.ellipse(8.2, -1.6, 1.3, 1.7, 0.25, 0, TAU);
  ctx.fillStyle = ink.gold;
  ctx.fill();
  ctx.strokeStyle = ink.goldDark;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  ctx.restore();
}

function drawCloverScene(
  ctx: CanvasRenderingContext2D,
  st: PropState,
  ink: PropInk,
  sInk: SpringInk,
  nowSec: number,
  ambient: number,
  a: number,
): void {
  ctx.globalAlpha = a;
  ctx.fillStyle = sInk.grass[0];
  ctx.beginPath();
  ctx.ellipse(1, -0.2, 17, 2.8, 0, Math.PI, 0);
  ctx.fill();
  drawCoinPot(ctx, -22, ink, a);
  for (let i = 0; i < CLOVERS.length; i++) {
    const c = CLOVERS[i];
    const sp = st.springs[i];
    if (c && sp) drawClover(ctx, c, sp, ink, nowSec, ambient, a);
  }
  drawHorseshoe(ctx, 19, ink, a);
}

function traceEgg(ctx: CanvasRenderingContext2D, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.bezierCurveTo(rx * 0.78, -ry, rx * 1.12, ry * 0.42, 0, ry);
  ctx.bezierCurveTo(-rx * 1.12, ry * 0.42, -rx * 0.78, -ry, 0, -ry);
  ctx.closePath();
}

function drawEgg(
  ctx: CanvasRenderingContext2D,
  e: EggSpec,
  wobble: number,
  ink: PropInk,
  a: number,
): void {
  const tone = EGG_TONES[e.tone % EGG_TONES.length] ?? EGG_TONES[0];
  if (!tone) return;
  ctx.save();
  ctx.translate(e.dx, 0.4);
  ctx.rotate(e.tilt + wobble);
  ctx.translate(0, -e.ry);
  traceEgg(ctx, e.rx, e.ry);
  ctx.globalAlpha = a;
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (e.pattern === 0) {
    ctx.strokeStyle = tone.band;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) {
      const px = -e.rx + (k * e.rx * 2) / 6;
      const py = (k % 2 === 0 ? -0.6 : 0.8) - e.ry * 0.05;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (e.pattern === 1) {
    ctx.fillStyle = tone.band;
    ctx.fillRect(-e.rx, -e.ry * 0.38, e.rx * 2, 1.2);
    ctx.fillRect(-e.rx, e.ry * 0.22, e.rx * 2, 1.2);
    ctx.fillStyle = tone.dot;
    ctx.beginPath();
    for (const dx of [-1.6, 0, 1.6]) {
      ctx.moveTo(dx + 0.45, -e.ry * 0.05);
      ctx.arc(dx, -e.ry * 0.05, 0.45, 0, TAU);
    }
    ctx.fill();
  } else {
    ctx.fillStyle = tone.dot;
    ctx.beginPath();
    const dots: ReadonlyArray<readonly [number, number]> = [
      [-1.2, -2.2],
      [1.3, -1],
      [-1.6, 0.6],
      [0.6, 1.8],
      [-0.2, -0.4],
      [1.8, 0.9],
    ];
    for (const [dx, dy] of dots) {
      ctx.moveTo(dx + 0.5, dy);
      ctx.arc(dx, dy, 0.5, 0, TAU);
    }
    ctx.fill();
  }
  ctx.globalAlpha = a * 0.16;
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.ellipse(e.rx * 0.55, e.ry * 0.3, e.rx * 0.9, e.ry, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.6;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(-e.rx * 0.38, -e.ry * 0.42, e.rx * 0.22, e.ry * 0.28, -0.3, 0, TAU);
  ctx.fill();
  ctx.restore();
  traceEgg(ctx, e.rx, e.ry);
  strokeOutline(ctx, ink, a, 0.55);
  ctx.restore();
}

function drawBunny(
  ctx: CanvasRenderingContext2D,
  st: PropState,
  ink: PropInk,
  nowSec: number,
  ambient: number,
  a: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(BUNNY_DX - 14, -40, 28, 38.6);
  ctx.clip();
  const headY = -11 + st.duck * 17.5;
  ctx.translate(BUNNY_DX, headY);
  const twitch = ambient * Math.max(0, Math.sin(nowSec * 0.9) - 0.94) * 4 + st.earKick;
  const ears: ReadonlyArray<readonly [number, number]> = [
    [-1.6, -0.2 - twitch * 0.1],
    [2, 0.24 + twitch * 0.06],
  ];
  for (const [ex, rot] of ears) {
    ctx.save();
    ctx.translate(ex, -3.4);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, -5, 1.75, 5.4, 0, 0, TAU);
    ctx.globalAlpha = a;
    ctx.fillStyle = ink.fur;
    ctx.fill();
    strokeOutline(ctx, ink, a * 0.8, 0.5);
    ctx.globalAlpha = a;
    ctx.fillStyle = ink.furInner;
    ctx.beginPath();
    ctx.ellipse(0.1, -4.8, 0.75, 4, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, 5.4, 4.6, 0, 0, TAU);
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.fur;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.55;
  ctx.fillStyle = ink.furShade;
  ctx.beginPath();
  ctx.ellipse(3.2, 2.2, 4, 3.4, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.9;
  ctx.fillStyle = ink.furLight;
  ctx.beginPath();
  ctx.ellipse(-3, 1.6, 2.6, 2, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, 0, 5.4, 4.6, 0, 0, TAU);
  strokeOutline(ctx, ink, a * 0.85, 0.55);
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.eye;
  ctx.beginPath();
  ctx.arc(-1.6, -1.1, 0.95, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(-1.9, -1.45, 0.32, 0, TAU);
  ctx.fill();
  ctx.fillStyle = ink.furInner;
  ctx.beginPath();
  ctx.ellipse(-4.6, 0.7, 0.85, 0.6, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.5;
  ctx.strokeStyle = ink.outline;
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(-4.2, 1.4);
  ctx.lineTo(-7.4, 1);
  ctx.moveTo(-4.2, 1.7);
  ctx.lineTo(-7.2, 2.3);
  ctx.stroke();
  ctx.restore();
}

function drawEasterScene(
  ctx: CanvasRenderingContext2D,
  st: PropState,
  ink: PropInk,
  sInk: SpringInk,
  nowSec: number,
  ambient: number,
  a: number,
): void {
  ctx.globalAlpha = a;
  ctx.fillStyle = sInk.grass[0];
  ctx.beginPath();
  ctx.ellipse(0, -0.2, 19, 3, 0, Math.PI, 0);
  ctx.fill();
  for (const b of NEST_BACK) {
    drawBlade(ctx, b.dx, 0, b.h, b.lean, b.w, sInk.grass[b.layer] ?? sInk.grass[0]);
  }
  drawBunny(ctx, st, ink, nowSec, ambient, a);
  for (let i = 0; i < EGGS.length; i++) {
    const e = EGGS[i];
    const sp = st.springs[i];
    if (e && sp) drawEgg(ctx, e, sp.s * 0.07, ink, a);
  }
  ctx.globalAlpha = a;
  for (const b of NEST_FRONT) {
    const wind = ambient * Math.sin(nowSec * 1.4 + b.dx) * 0.4;
    drawBlade(ctx, b.dx, 0.6, b.h, b.lean + wind, b.w, sInk.grass[2]);
  }
}

function drawSpringProp(
  ctx: CanvasRenderingContext2D,
  scene: PropSceneId,
  st: PropState,
  x: number,
  y: number,
  isDark: boolean,
  nowSec: number,
  ambient: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  const ink = isDark ? PROP_DARK : PROP_LIGHT;
  const sInk = isDark ? SPRING_DARK : SPRING_LIGHT;
  drawGroundShadow(ctx, x + 1, y + 0.8, 26, 3.2, sInk.shadowRgb, sInk.shadowAlpha * alpha);
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = "round";
  if (scene === "tulips") drawTulipScene(ctx, st, ink, sInk, nowSec, ambient, alpha);
  else if (scene === "showers") drawShowersScene(ctx, st, ink, sInk, nowSec, ambient, alpha);
  else if (scene === "st-patricks") drawCloverScene(ctx, st, ink, sInk, nowSec, ambient, alpha);
  else drawEasterScene(ctx, st, ink, sInk, nowSec, ambient, alpha);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Prop-local head positions of the brushable items of a scene (index = spring slot). */
function forEachBrushable(
  scene: PropSceneId,
  st: PropState,
  fn: (slot: number, x: number, y: number, radius: number) => void,
): void {
  if (scene === "tulips") {
    TULIPS.forEach((t, i) => {
      fn(i, t.dx + t.lean + (st.springs[i]?.s ?? 0), -PLANTER_TOP - t.h - 3, 9);
    });
  } else if (scene === "showers") {
    fn(0, UMBRELLA_DX - 3 + (st.springs[0]?.s ?? 0), -24, 14);
  } else if (scene === "st-patricks") {
    CLOVERS.forEach((c, i) => {
      fn(i, c.dx + c.lean, -c.h, 8);
    });
  } else {
    EGGS.forEach((e, i) => {
      fn(i, e.dx, -e.ry, 9);
    });
  }
}

export interface SpringSceneProbe {
  readonly scene: SpringSceneId;
  readonly propScene: SpringSceneId;
  readonly propAlpha: number;
  readonly propAnchorLx: number | null;
  /** Ridge-local x of every visible low (gatherable) settled petal. */
  readonly openPetalXs: readonly number[];
  readonly clearedPetalCount: number;
  readonly activeRipples: number;
  readonly activeDrops: number;
  readonly bunnyDuck: number;
  readonly maxPropSway: number;
}

const springProbes = new WeakMap<SeasonalSkyEngine, () => SpringSceneProbe>();

export function probeSpringScene(engine: SeasonalSkyEngine): SpringSceneProbe | null {
  const fn = springProbes.get(engine);
  return fn ? fn() : null;
}

interface SettledPetal {
  readonly lx: number;
  readonly lift: number;
  readonly size: number;
  readonly rot: number;
  readonly flatten: number;
  readonly tone: number;
  nudgeX: number;
  vX: number;
  /** Persistent slide toward a slow cursor (petals gather into a little drift). */
  gx: number;
  /** 0..1 heaping of a gathered petal, adds a little lift. */
  heap: number;
  cleared: boolean;
  regrowDelay: number;
}

/** Petals resting this low sit on open ground and can be gathered; taller pile petals only nudge. */
const GATHER_MAX_LIFT = 4;
const GATHER_MAX_SHIFT = 72;

/** Stable 0..1 per-petal slot so gathered petals fan out and stack instead of overlapping. */
function gatherSlot(p: SettledPetal): number {
  return (p.rot * 7.3) % 1;
}
function heapLift(p: SettledPetal): number {
  return p.heap * (0.6 + 1.8 * gatherSlot(p));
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

export function createSpringSkyEngine(): SeasonalSkyEngine {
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
  let scene: SpringSceneId = "blossom";
  let propScene: SpringSceneId = "blossom";
  let propAlpha = 0;
  let anchorLx = -1;
  const prop = createPropState();

  /** Visibility of meadow items under the prop's reserved span (they cross-fade with the prop). */
  function spanFade(lx: number): number {
    if (anchorLx < 0 || !hasProp(propScene)) return 1;
    return Math.abs(lx - anchorLx) < PROP_HALF_SPAN ? 1 - propAlpha : 1;
  }
  function propGroundY(): number {
    return baseY(anchorLx) - at(moss, anchorLx) * 0.55;
  }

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
    anchorLx = len >= PROP_MIN_RIDGE_W ? springPropAnchorLx(len) : -1;
    if (len <= edgePad * 2 + 40) return;
    const sides = [
      { c: shoulders.lc + shoulders.wl * 0.3, w: shoulders.wl, out: -1 },
      { c: shoulders.rc - shoulders.wr * 0.3, w: shoulders.wr, out: 1 },
    ];
    const clampLx = (lx: number): number => clampRange(lx, edgePad + 6, len - edgePad - 7);
    for (const side of sides) {
      const n = Math.round(120 * shoulders.scale);
      const peak = Math.max(
        1,
        ...Array.from(
          { length: 9 },
          (_, j) =>
            at(pile, side.c + (j - 4) * side.w * 0.3) - at(moss, side.c + (j - 4) * side.w * 0.3),
        ),
      );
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
          gx: 0,
          heap: 0,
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
        tufts.push({
          lx,
          rootLift: at(moss, lx) * 0.6,
          blades,
          phase: r() * TAU,
          sway: 0,
          swayV: 0,
        });
      }
      const twigLx = clampLx(side.c - side.out * side.w * 0.95);
      twigs.push({
        lx: twigLx,
        rootLift: at(moss, twigLx) * 0.7,
        h: 11 + r() * 2.5,
        lean: side.out * (2.5 + r() * 1.5),
      });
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
        gx: 0,
        heap: 0,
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
      const lx = clampRange(
        edgePad + 14 + u * Math.max(10, centerSpan - 28),
        edgePad + 14,
        len - edgePad - 14,
      );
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
    setScene(sceneId) {
      const next: SpringSceneId = isSceneForSeason("spring", sceneId) ? sceneId : "blossom";
      if (next === scene) return;
      scene = next;
      // Before the first frame there is nothing to cross-fade from.
      if (W <= 0) {
        resetPropState(prop);
        propScene = scene;
        propAlpha = hasProp(scene) ? 1 : 0;
      }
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

      if (hasProp(propScene) && propAlpha > 0.5 && anchorLx >= 0) {
        const px = localX - ridge.x - anchorLx;
        const py = localY - propGroundY();
        if (Math.abs(px) < PROP_HALF_SPAN + 6 && py > -46 && py < 10) {
          const push = clampRange(dx, -30, 30) * (isFast ? 1.7 : 1);
          forEachBrushable(propScene, prop, (slot, ix, iy, radius) => {
            const sp = prop.springs[slot];
            if (!sp) return;
            const dd = Math.hypot(px - ix, (py - iy) * 0.8);
            if (dd >= radius) return;
            const inf = 1 - dd / radius;
            sp.v += push * inf;
            sp.bv += Math.min(30, Math.abs(dx) + Math.abs(dy)) * 0.9 * inf;
            touched = true;
          });
          if (propScene === "showers" && Math.abs(px - PUDDLE_DX) < PUDDLE_RX && py > -12) {
            if (nowSec - prop.lastRippleAt > (isFast ? 0.05 : 0.16)) {
              prop.lastRippleAt = nowSec;
              const rx = clampRange(px, PUDDLE_DX - PUDDLE_RX * 0.6, PUDDLE_DX + PUDDLE_RX * 0.6);
              spawnRipple(prop, rx, isFast ? 8 : 5);
              touched = true;
            }
          } else if (propScene === "easter") {
            if (isFast) prop.duckHold = 2.6;
            else prop.earKick = Math.min(1.5, prop.earKick + 0.5);
            touched = true;
          }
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
          if (fl.growth <= 0.12 || spanFade(fl.lx) < 0.5) continue;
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
              spawnBreeze(
                headX,
                headY,
                dir,
                0.85 + rng() * 0.45,
                fl.tone,
                k === 0 && rng() < 0.28 ? fl.petalCount : undefined,
              );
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
            if (bl.cleared || spanFade(bl.lx) < 0.5) continue;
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

        const R = wipe ? 28 : 40;
        const cursorLx = localX - ridge.x;
        let petalBurst = 0;
        for (const p of petals) {
          if (p.cleared) continue;
          const low = p.lift < GATHER_MAX_LIFT;
          if (!low && spanFade(p.lx) < 0.5) continue;
          const plx = p.lx + p.gx;
          const wy = baseY(plx) - p.lift - heapLift(p);
          const dd = Math.hypot(ridge.x + plx - localX, (wy - localY) * 0.7);
          if (dd >= R || (!wipe && !low && dd >= 16)) continue;
          const inf = 1 - dd / R;
          if (wipe) {
            p.cleared = true;
            p.regrowDelay = 4.5 + rng() * 5.0;
            p.nudgeX = 0;
            p.vX = 0;
            p.gx = 0;
            p.heap = 0;
            if (petalBurst < 3) {
              spawnBreeze(ridge.x + plx, wy, dir, 0.85 + rng() * 0.35);
              petalBurst++;
            }
          } else if (low) {
            // A slow pass sweeps open-ground petals along like a broom; they pile up where it stops.
            if (dir * (plx - cursorLx) < -6) continue;
            const pull = (cursorLx + dir * (2 + gatherSlot(p) * 6) - plx) * 0.22 * Math.sqrt(inf);
            const nx = clampRange(plx + pull, edgePad + 4, len - edgePad - 4);
            p.gx = clampRange(nx - p.lx, -GATHER_MAX_SHIFT, GATHER_MAX_SHIFT);
            p.heap = Math.min(1, p.heap + 0.08 * inf);
            p.vX += clampRange(dx, -40, 40) * 0.8 * inf;
          } else {
            p.vX += clampRange(dx, -40, 40) * 2.2 * inf;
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
      resetPropState(prop);
      for (const p of petals) {
        p.nudgeX = 0;
        p.vX = 0;
        p.gx = 0;
        p.heap = 0;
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
        if (propScene !== scene) {
          propAlpha = Math.max(0, propAlpha - dt * PROP_FADE_PER_SEC);
          if (propAlpha <= 0 || !hasProp(propScene)) {
            propScene = scene;
            propAlpha = 0;
            resetPropState(prop);
          }
        } else {
          propAlpha = hasProp(propScene) ? Math.min(1, propAlpha + dt * PROP_FADE_PER_SEC) : 0;
        }
        if (hasProp(propScene)) stepPropState(prop, propScene, dt, rng);
      } else if (propScene !== scene || (hasProp(scene) && propAlpha < 1)) {
        if (propScene !== scene) resetPropState(prop);
        propScene = scene;
        propAlpha = hasProp(scene) ? 1 : 0;
      }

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
          if (p.gx !== 0 || p.heap !== 0) {
            // Gathered drifts relax back over ~10s (a breeze slowly resettling them).
            const relax = Math.exp(-dt * 0.1);
            p.gx = Math.abs(p.gx) < 0.05 ? 0 : p.gx * relax;
            p.heap = p.heap < 0.01 ? 0 : p.heap * relax;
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
      drawGroundShadow(
        ctx,
        ridge.x + shoulders.lc + shoulders.wl * 0.3,
        ridge.y + 1.2,
        shoulders.wl * 2.2,
        3,
        ink.shadowRgb,
        ink.shadowAlpha,
      );
      drawGroundShadow(
        ctx,
        ridge.x + shoulders.rc - shoulders.wr * 0.3,
        ridge.y + 1.2,
        shoulders.wr * 2.2,
        3,
        ink.shadowRgb,
        ink.shadowAlpha,
      );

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
          const fade = spanFade(t.lx);
          if (fade <= 0.01) continue;
          const wind = ambient * Math.sin(nowSec * 1.2 + t.phase) * 0.9;
          ctx.globalAlpha = fade;
          for (const b of t.blades) {
            if (b.layer !== layer) continue;
            const sway = (t.sway + wind) * (b.h / 10);
            drawBlade(
              ctx,
              ridge.x + t.lx + b.dx,
              rootY,
              b.h,
              b.lean + sway,
              b.w,
              ink.grass[layer] ?? ink.grass[1],
            );
          }
        }
      };
      drawTuftLayer(0);
      drawTuftLayer(1);

      // Slender woody twiglets with unopened buds.
      ctx.lineCap = "round";
      for (const tw of twigs) {
        const fade = spanFade(tw.lx);
        if (fade <= 0.01) continue;
        const x0 = ridge.x + tw.lx;
        const y0 = baseY(tw.lx) - tw.rootLift;
        const tipX = x0 + tw.lean;
        const tipY = y0 - tw.h;
        ctx.globalAlpha = fade;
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
        drawBud(ctx, tipX, tipY, 1.9, ang, ink, fade);
        drawBud(
          ctx,
          midX - tw.lean * 0.7,
          midY - 3.6,
          1.5,
          ang - (tw.lean > 0 ? 0.9 : -0.9),
          ink,
          fade,
        );
      }

      // Sprouting pastel daisies along the ridge.
      for (const fl of flowers) {
        const fade = spanFade(fl.lx);
        if (fl.growth <= 0.04 || fade <= 0.01) continue;
        const stemT = clamp01(fl.growth / 0.58);
        const headT = clamp01((fl.growth - 0.38) / 0.62);
        const x0 = ridge.x + fl.lx;
        const y0 = baseY(fl.lx) - fl.rootLift + 0.8;
        const wind = ambient * Math.sin(nowSec * 1.15 + fl.phase) * 0.85;
        const topOffset = (fl.lean + fl.sway + wind) * stemT;
        const tx = x0 + topOffset;
        const ty = y0 - fl.stemH * stemT;
        ctx.globalAlpha = fade;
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
          drawDaisy(
            ctx,
            tx,
            ty,
            fl.r,
            gentleRot,
            fl.petalCount,
            daisyTone(isDark, fl.tone),
            ink,
            fade,
            headT,
          );
        }
      }

      if (hasProp(propScene) && anchorLx >= 0) {
        drawSpringProp(
          ctx,
          propScene,
          prop,
          ridge.x + anchorLx,
          propGroundY(),
          isDark,
          nowSec,
          ambient,
          propAlpha,
        );
      }

      for (const p of petals) {
        if (p.cleared) continue;
        const fade = p.lift < GATHER_MAX_LIFT ? 1 : spanFade(p.lx);
        if (fade <= 0.01) continue;
        const plx = p.lx + p.gx;
        drawPetal(
          ctx,
          ridge.x + plx + p.nudgeX,
          baseY(plx) - p.lift - heapLift(p),
          p.size,
          p.rot,
          p.flatten,
          petalTone(isDark, p.tone),
          fade,
        );
      }
      for (const b of blossoms) {
        const fade = spanFade(b.lx);
        if (b.cleared || fade <= 0.01) continue;
        drawBlossom(
          ctx,
          ridge.x + b.lx,
          baseY(b.lx) - b.lift,
          b.r,
          b.rot,
          petalTone(isDark, b.tone),
          ink,
          fade,
          0.82,
        );
      }
      drawTuftLayer(2);

      for (const d of drift) {
        const settling = d.settle >= 0;
        const alpha = settling ? clamp01(1 - d.settle / DRIFT_SETTLE_SEC) : clamp01((d.y + 6) / 24);
        const tone = petalTone(isDark, d.tone);
        if (d.kind === 1) {
          drawBlossom(ctx, d.x, d.y, 3.3, d.rot, tone, ink, alpha * 0.95, settling ? 0.5 : 0.8);
        } else {
          const flip = settling
            ? 0.42
            : 0.45 + 0.5 * Math.abs(Math.cos(nowSec * 1.8 * d.sway + d.phase));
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
    anchoredSpans:
      hasProp(propScene) && anchorLx >= 0 && propAlpha > 0
        ? [{ startX: anchorLx - PROP_HALF_SPAN, endX: anchorLx + PROP_HALF_SPAN }]
        : [],
    sproutedFlowerCount: flowers.filter((fl) => fl.growth > 0.25).length,
  }));
  springProbes.set(engine, () => {
    let maxPropSway = 0;
    for (const sp of prop.springs) maxPropSway = Math.max(maxPropSway, Math.abs(sp.s));
    return {
      scene,
      propScene,
      propAlpha,
      propAnchorLx: anchorLx >= 0 ? anchorLx : null,
      openPetalXs: petals
        .filter((p) => !p.cleared && p.lift < GATHER_MAX_LIFT)
        .map((p) => p.lx + p.gx),
      clearedPetalCount: petals.filter((p) => p.cleared).length,
      activeRipples: prop.ripples.filter((r) => r.age < r.max).length,
      activeDrops: prop.drops.filter((d) => d.active).length,
      bunnyDuck: prop.duck,
      maxPropSway,
    };
  });
  return engine;
}
