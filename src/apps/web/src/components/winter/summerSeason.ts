/**
 * Summer scenery: sand-drift corner tucks and the interactive sand-berm sky engine with
 * its scenes (beach, sandcastle, tidepool, midsummer, fireworks).
 */

import {
  type SeasonalSkyEngine,
  TAU,
  FAST_SWEEP_SPEED_PX_PER_SEC,
  PEBBLE_BOUND,
  SHELL_BOUND,
  clampRange,
  sampleArray,
  computeCornerDrop,
  computeEdgePad,
  ridgeTaper,
  pointerDtSec,
  computeShoulders,
  shoulderHeight,
  SAND_DARK,
  SAND_LIGHT,
  pebbleTone,
  SCALLOP_TONE,
  CONCH_TONE,
  drawBlade,
  drawPebble,
  drawScallop,
  drawConch,
  drawGroundShadow,
  fillRidgeMound,
  SAND_SPECKS,
  BERM_RIPPLES,
  type CornerLayout,
  fitClearRadius,
  traceCornerProfilePath,
  traceCornerContour,
  skyProbes,
  smooth01,
  drawDaisy,
  daisyTone,
  drawSprigLeaf,
  SPRING_DARK,
  SPRING_LIGHT,
  type PetalTone,
  type SandPalette,
  type SpringInk,
} from "./seasonalShared";
import { isSceneForSeason, type SummerSceneId } from "./sceneCatalog";
import { clamp01, mulberry32, type RidgeSpec } from "./winterSceneryEngine";

export function layoutSummerCorner(layout: CornerLayout, sceneId?: string): void {
  const { spec, profile } = layout;
  const rng = mulberry32(spec.seed * 389 + 17);
  const sk = clampRange(spec.scale, 0.7, 1.05);
  const rRot = [rng(), rng(), rng()];
  const tryPebble = (
    onTop: boolean,
    frac: number,
    maxR: number,
    tone: number,
    rot: number,
  ): void => {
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
    layout.shells.push({
      x,
      y,
      s: rb / SHELL_BOUND,
      rot: (rot - 0.5) * 0.8,
      scallop: sceneId !== "sandcastle",
    });
  };
  if (spec.hero && sceneId === "tidepool") {
    tryPebble(true, 0.2, 4.2, 2, rRot[0] ?? 0.5);
    tryPebble(false, 0.28, 3.2, 0, rRot[1] ?? 0.3);
    tryShell(true, 0.36, 3.6, rRot[2] ?? 0.6);
  } else if (spec.hero) {
    tryShell(true, 0.2, 4.6, rRot[0] ?? 0.5);
    tryPebble(false, 0.28, 3.4, 1, rRot[1] ?? 0.3);
    tryPebble(true, 0.34, 2.6, 0, rRot[2] ?? 0.6);
  } else {
    tryPebble(true, 0.62, 2.4, 2, rRot[0] ?? 0.4);
  }
}

export function renderSummerCorner(
  ctx: CanvasRenderingContext2D,
  layout: CornerLayout,
  isDark: boolean,
  alphaMul: number,
  _sceneId?: string,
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
    if (sh.scallop) drawScallop(ctx, sh.x, sh.y, sh.s, sh.rot, SCALLOP_TONE, alphaMul);
    else drawConch(ctx, sh.x, sh.y, sh.s * 0.9, sh.rot, CONCH_TONE, alphaMul);
  }
  ctx.restore();
}

interface BeachAnchor {
  readonly homeLx: number;
  readonly kind: "scallop" | "conch" | "pebble";
  readonly size: number;
  readonly rot: number;
  readonly tone: number;
  readonly sink: number;
  ox: number;
  vx: number;
  hop: number;
  vy: number;
  spin: number;
  vspin: number;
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
  /** 0 = sand grain, 1 = flower petal. */
  tone: number;
}

interface FireworkBurst {
  active: boolean;
  x: number;
  y: number;
  age: number;
  radius: number;
  hue: number;
  readonly ang: Float32Array;
  readonly spd: Float32Array;
}

interface ReservedSpan {
  readonly startX: number;
  readonly endX: number;
}

interface SummerPropInk {
  readonly rock: string;
  readonly rockShade: string;
  readonly rockHi: string;
  readonly rockRim: string;
  readonly wetRgb: string;
  readonly water: string;
  readonly waterDeep: string;
  readonly waterHi: string;
  readonly star: string;
  readonly starShade: string;
  readonly starDot: string;
  readonly crab: string;
  readonly crabShade: string;
  readonly crabRim: string;
  readonly eye: string;
  readonly bucket: string;
  readonly bucketShade: string;
  readonly bucketBand: string;
  readonly handle: string;
  readonly spadeBlade: string;
  readonly spadeRim: string;
  readonly wood: string;
  readonly flag: string;
  readonly slit: string;
  readonly stem: string;
  readonly stemHi: string;
  readonly poppy: string;
  readonly poppyRim: string;
  readonly poppyCore: string;
  readonly cornflower: PetalTone;
  readonly ribbonA: string;
  readonly ribbonB: string;
  readonly paper: string;
  readonly paperHi: string;
  readonly paperRib: string;
  readonly cap: string;
  readonly twig: string;
  readonly fw: readonly [string, string, string, string];
  readonly fwAlpha: number;
  readonly spark: string;
  readonly wire: string;
  readonly coating: string;
  readonly petal: string;
}

const PROPS_DARK: SummerPropInk = {
  rock: "#6a6e75",
  rockShade: "#43464c",
  rockHi: "#a4a9b0",
  rockRim: "rgba(20,22,26,0.8)",
  wetRgb: "40,30,20",
  water: "#3f8fa6",
  waterDeep: "#24596b",
  waterHi: "rgba(220,245,255,0.7)",
  star: "#f08454",
  starShade: "#c4562f",
  starDot: "#ffd2b0",
  crab: "#e2583c",
  crabShade: "#a83a22",
  crabRim: "rgba(70,18,8,0.8)",
  eye: "#1d1512",
  bucket: "#3db2c4",
  bucketShade: "#1f7686",
  bucketBand: "#e9fbff",
  handle: "#cfd6dc",
  spadeBlade: "#f4c53a",
  spadeRim: "rgba(110,72,8,0.8)",
  wood: "#c08850",
  flag: "#ef5a43",
  slit: "rgba(74,44,16,0.8)",
  stem: "#5f8a3f",
  stemHi: "#9cc46a",
  poppy: "#e2493a",
  poppyRim: "rgba(110,20,14,0.7)",
  poppyCore: "#2e2220",
  cornflower: { fill: "#7f9cf0", deep: "#4f6fd0", rim: "rgba(30,44,120,0.6)" },
  ribbonA: "#6c9be6",
  ribbonB: "#f4cf55",
  paper: "#f0a24a",
  paperHi: "#ffe2a6",
  paperRib: "rgba(150,70,20,0.55)",
  cap: "#7a3b22",
  twig: "#8a6040",
  fw: ["255,200,150", "255,170,196", "170,206,255", "196,236,186"],
  fwAlpha: 0.72,
  spark: "#ffd98a",
  wire: "#9aa0a6",
  coating: "#5a5550",
  petal: "#fbe3ec",
};

const PROPS_LIGHT: SummerPropInk = {
  rock: "#868a92",
  rockShade: "#5c6068",
  rockHi: "#c6cad0",
  rockRim: "rgba(40,42,48,0.75)",
  wetRgb: "90,60,30",
  water: "#5fb2c9",
  waterDeep: "#357f96",
  waterHi: "rgba(255,255,255,0.85)",
  star: "#e8703f",
  starShade: "#b84d26",
  starDot: "#ffe0c6",
  crab: "#d84a2e",
  crabShade: "#9c321c",
  crabRim: "rgba(90,24,10,0.8)",
  eye: "#1d1512",
  bucket: "#2a9db1",
  bucketShade: "#18687a",
  bucketBand: "#ffffff",
  handle: "#8f979e",
  spadeBlade: "#efba22",
  spadeRim: "rgba(120,80,10,0.85)",
  wood: "#a8733e",
  flag: "#e04530",
  slit: "rgba(90,52,18,0.8)",
  stem: "#4e7a32",
  stemHi: "#7fae52",
  poppy: "#d63a2a",
  poppyRim: "rgba(110,20,14,0.75)",
  poppyCore: "#2e2220",
  cornflower: { fill: "#6584e0", deep: "#4262c4", rim: "rgba(30,44,120,0.65)" },
  ribbonA: "#4f84d8",
  ribbonB: "#eabf34",
  paper: "#ec9638",
  paperHi: "#ffd894",
  paperRib: "rgba(140,62,16,0.6)",
  cap: "#6e3219",
  twig: "#7a5234",
  fw: ["222,120,52", "208,80,120", "62,124,204", "70,150,96"],
  fwAlpha: 0.82,
  spark: "#e8a332",
  wire: "#7d838a",
  coating: "#6d6862",
  petal: "#f2b8cc",
};

const SUMMER_MOTE_COUNT = 4;
const SUMMER_MAX_GRAINS = 40;
const SAND_MAX_HEIGHT = 18;
/** Sand stays this low under scene props so they are never buried. */
const PROP_PAD_HEIGHT = 5.6;
const PROP_MIN_RIDGE = 320;
const PROP_HALF_SPAN: Readonly<Record<SummerSceneId, number>> = {
  beach: 0,
  sandcastle: 40,
  tidepool: 42,
  midsummer: 38,
  fireworks: 22,
};
const FW_SPARKS = 16;
const FW_MAX_BURSTS = 2;
const FW_LIFE = 2.8;
const CASTLE_MAX_ERODE = 0.62;
const CASTLE_TOWERS: ReadonlyArray<{
  readonly x: number;
  readonly wb: number;
  readonly wt: number;
  readonly h: number;
}> = [
  { x: -15, wb: 8.6, wt: 6.6, h: 17 },
  { x: 0, wb: 11, wt: 9, h: 25 },
  { x: 15, wb: 8.6, wt: 6.6, h: 15.5 },
];
const CRAB_HOME = -1;
const CRAB_MIN = -30;
const CRAB_MAX = 30;
const CROWN_X = -6;
const LANTERN_HOOK_X = 18.5;
const CROWN_FLOWERS: ReadonlyArray<readonly [number, number]> = [
  [0.2, 0],
  [0.83, 2],
  [1.46, 1],
  [2.08, 0],
  [2.71, 3],
  [3.34, 2],
  [3.97, 0],
  [4.6, 1],
  [5.22, 3],
  [5.85, 2],
];

function makeBurst(): FireworkBurst {
  return {
    active: false,
    x: 0,
    y: 0,
    age: 0,
    radius: 16,
    hue: 0,
    ang: new Float32Array(FW_SPARKS),
    spd: new Float32Array(FW_SPARKS),
  };
}

function seedBurst(b: FireworkBurst, radius: number, hue: number, r: () => number): void {
  b.radius = radius;
  b.hue = hue;
  for (let i = 0; i < FW_SPARKS; i++) {
    b.ang[i] = (i / FW_SPARKS) * TAU + (r() - 0.5) * 0.3;
    b.spd[i] = 0.72 + r() * 0.28;
  }
}

function drawBurst(
  ctx: CanvasRenderingContext2D,
  b: FireworkBurst,
  x: number,
  y: number,
  age: number,
  ink: SummerPropInk,
  alphaMul: number,
): void {
  const u = clamp01(age / FW_LIFE);
  const a = ink.fwAlpha * clamp01(age / 0.25) * Math.pow(1 - u, 1.6) * alphaMul;
  if (a < 0.01) return;
  const grow = 1 - Math.exp(-age * 3.2);
  const droop = 7 * u * u;
  const tail = 2.2 + 2.6 * (1 - u);
  const rgb = ink.fw[b.hue % ink.fw.length] ?? ink.fw[0];
  ctx.globalAlpha = 1;
  ctx.strokeStyle = `rgba(${rgb},${a})`;
  ctx.lineWidth = 0.9;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < FW_SPARKS; i++) {
    const ang = b.ang[i] ?? 0;
    const r = b.radius * (b.spd[i] ?? 1) * grow;
    const cx = Math.cos(ang);
    const cy = Math.sin(ang);
    const px = x + cx * r;
    const py = y + cy * r + droop;
    ctx.moveTo(px - cx * tail, py - cy * tail - droop * 0.2);
    ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.fillStyle = `rgba(${rgb},${Math.min(1, a * 1.3)})`;
  ctx.beginPath();
  for (let i = 0; i < FW_SPARKS; i++) {
    const ang = b.ang[i] ?? 0;
    const r = b.radius * (b.spd[i] ?? 1) * grow;
    ctx.rect(x + Math.cos(ang) * r - 0.6, y + Math.sin(ang) * r + droop - 0.6, 1.2, 1.2);
    if (i % 2 === 0) {
      const ia = ang + 0.2;
      ctx.rect(x + Math.cos(ia) * r * 0.5 - 0.5, y + Math.sin(ia) * r * 0.5 + droop - 0.5, 1, 1);
    }
  }
  ctx.fill();
}

function drawContactShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  pal: SandPalette,
  a: number,
): void {
  ctx.globalAlpha = a * pal.shadowAlpha;
  ctx.fillStyle = `rgb(${pal.shadowRgb})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

/** Small sand heap hugging the base of a prop so it reads as planted in the berm. */
function drawSandCollar(
  ctx: CanvasRenderingContext2D,
  x: number,
  gy: number,
  hw: number,
  h: number,
  pal: SandPalette,
  fill: CanvasGradient | string,
  a: number,
): void {
  ctx.globalAlpha = a;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x - hw, gy + 0.6);
  ctx.quadraticCurveTo(x - hw * 0.45, gy - h, x, gy - h * 0.9);
  ctx.quadraticCurveTo(x + hw * 0.5, gy - h, x + hw, gy + 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal.crestLine;
  ctx.lineWidth = 0.7;
  ctx.globalAlpha = a * 0.85;
  ctx.beginPath();
  ctx.moveTo(x - hw * 0.75, gy - h * 0.35);
  ctx.quadraticCurveTo(x, gy - h * 1.15, x + hw * 0.75, gy - h * 0.35);
  ctx.stroke();
}

function drawTower(
  ctx: CanvasRenderingContext2D,
  x: number,
  gy: number,
  wb: number,
  wt: number,
  h: number,
  e: number,
  pal: SandPalette,
  grad: CanvasGradient | string,
  a: number,
): number {
  const top = gy - h * (1 - 0.32 * e);
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(x - wb / 2, gy + 0.6);
    ctx.lineTo(x - wt / 2, top);
    ctx.lineTo(x + wt / 2, top);
    ctx.lineTo(x + wb / 2, gy + 0.6);
    ctx.closePath();
  };
  trace();
  ctx.globalAlpha = a;
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.32;
  ctx.fillStyle = pal.base;
  ctx.beginPath();
  ctx.rect(x + wt * 0.12, top - 4, wb, h + 6);
  ctx.fill();
  ctx.globalAlpha = a * 0.5;
  ctx.fillStyle = pal.crest;
  ctx.beginPath();
  ctx.rect(x - wb / 2, top - 4, wb * 0.2, h + 6);
  ctx.fill();
  // Bucket-mold rings.
  ctx.globalAlpha = a;
  ctx.strokeStyle = pal.ripple;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (const f of [0.36, 0.7]) {
    const y = gy - (gy - top) * f;
    const hw = wb / 2 + (wt / 2 - wb / 2) * f;
    ctx.moveTo(x - hw + 0.5, y);
    ctx.lineTo(x + hw - 0.5, y);
  }
  ctx.stroke();
  ctx.restore();

  const mh = 2.8 * clamp01(1 - e * 1.7);
  ctx.globalAlpha = a;
  ctx.fillStyle = grad;
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 0.7;
  if (mh > 0.3) {
    const n = wt > 8 ? 3 : 2;
    const mw = wt / (n * 2 - 1);
    ctx.beginPath();
    for (let k = 0; k < n; k++) ctx.rect(x - wt / 2 + k * 2 * mw, top - mh, mw, mh + 0.4);
    ctx.fill();
    ctx.stroke();
  }
  if (e > 0.25) {
    ctx.globalAlpha = a * clamp01((e - 0.25) / 0.2);
    ctx.beginPath();
    ctx.moveTo(x - wt / 2, top + 0.3);
    ctx.quadraticCurveTo(x - wt * 0.25, top - 1.7, x, top - 0.6);
    ctx.quadraticCurveTo(x + wt * 0.3, top - 1.3, x + wt / 2, top + 0.3);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = a;
  trace();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.strokeStyle = pal.crestLine;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x - wt / 2 + 0.4, top + 0.6);
  ctx.lineTo(x + wt / 2 - 0.4, top + 0.6);
  ctx.stroke();

  if (e > 0.02) {
    const sh = 1 + e * 5.5;
    const sw = wb * 0.55 + e * 5;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x - sw, gy + 0.6);
    ctx.quadraticCurveTo(x - sw * 0.3, gy - sh, x + sw * 0.2, gy - sh * 0.85);
    ctx.quadraticCurveTo(x + sw * 0.8, gy - sh * 0.4, x + sw * 1.1, gy + 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  return top - mh;
}

function drawArchSlit(
  ctx: CanvasRenderingContext2D,
  x: number,
  bottom: number,
  w: number,
  h: number,
  color: string,
  a: number,
): void {
  ctx.globalAlpha = a;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, bottom);
  ctx.lineTo(x - w / 2, bottom - h + w / 2);
  ctx.arc(x, bottom - h + w / 2, w / 2, Math.PI, 0);
  ctx.lineTo(x + w / 2, bottom);
  ctx.closePath();
  ctx.fill();
}

function drawBucket(
  ctx: CanvasRenderingContext2D,
  bx: number,
  gy: number,
  ink: SummerPropInk,
  pal: SandPalette,
  a: number,
): void {
  const top = gy - 7.9;
  const wt = 4.9;
  const wb = 3.8;
  drawContactShadow(ctx, bx + 1, gy + 0.7, 6, 1.5, pal, a);
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(bx - wb, gy + 0.6);
    ctx.lineTo(bx - wt, top);
    ctx.lineTo(bx + wt, top);
    ctx.lineTo(bx + wb, gy + 0.6);
    ctx.closePath();
  };
  trace();
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.bucket;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.75;
  ctx.fillStyle = ink.bucketShade;
  ctx.beginPath();
  ctx.rect(bx + 1.2, top - 1, 6, 10);
  ctx.fill();
  ctx.globalAlpha = a * 0.35;
  ctx.fillStyle = ink.bucketBand;
  ctx.beginPath();
  ctx.rect(bx - 3.4, top, 1.1, 9);
  ctx.fill();
  ctx.globalAlpha = a * 0.85;
  ctx.beginPath();
  ctx.rect(bx - 6, top + 2, 12, 1.1);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = a;
  trace();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = ink.bucketShade;
  ctx.beginPath();
  ctx.ellipse(bx, top, wt, 1.25, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = pal.mid;
  ctx.beginPath();
  ctx.ellipse(bx, top + 0.25, wt - 1, 0.75, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(bx, top, wt, 1.25, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = ink.handle;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(bx - wt + 0.4, top + 0.6);
  ctx.quadraticCurveTo(bx - 1.5, top - 6.2, bx + wt - 0.4, top + 0.6);
  ctx.stroke();
}

function drawSpade(
  ctx: CanvasRenderingContext2D,
  x: number,
  gy: number,
  ink: SummerPropInk,
  pal: SandPalette,
  sandFill: CanvasGradient | string,
  a: number,
): void {
  ctx.save();
  ctx.translate(x, gy + 0.8);
  ctx.rotate(-0.3);
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.wood;
  ctx.beginPath();
  ctx.rect(-0.6, -15, 1.2, 11);
  ctx.fill();
  ctx.strokeStyle = ink.wood;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-2, -15.4);
  ctx.lineTo(2, -15.4);
  ctx.stroke();
  ctx.fillStyle = ink.spadeBlade;
  ctx.beginPath();
  ctx.moveTo(-2.5, 0);
  ctx.lineTo(-2.7, -3);
  ctx.quadraticCurveTo(0, -5, 2.7, -3);
  ctx.lineTo(2.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ink.spadeRim;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
  drawSandCollar(ctx, x, gy, 5, 2.2, pal, sandFill, a);
}

function drawSandcastle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  gy: number,
  erode: Float32Array,
  nowSec: number,
  motion: boolean,
  pal: SandPalette,
  ink: SummerPropInk,
  propGrad: CanvasGradient | string,
  sandFill: CanvasGradient | string,
  a: number,
): void {
  drawContactShadow(ctx, cx + 1, gy + 0.7, 24, 2.6, pal, a);
  drawSpade(ctx, cx - 27, gy, ink, pal, sandFill, a);

  // Curtain wall behind the towers.
  const wallE = ((erode[0] ?? 0) + (erode[1] ?? 0) + (erode[2] ?? 0)) / 3;
  const wallTop = gy - 10.5 * (1 - 0.25 * wallE);
  ctx.globalAlpha = a;
  ctx.fillStyle = propGrad;
  ctx.beginPath();
  ctx.rect(cx - 12, wallTop, 24, gy + 0.6 - wallTop);
  const mh = 2.2 * clamp01(1 - wallE * 1.7);
  if (mh > 0.3) {
    for (const mx of [-9.6, -7.0, 6.2, 8.8]) ctx.rect(cx + mx, wallTop - mh, 1.8, mh + 0.4);
  }
  ctx.fill();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 0.75;
  ctx.stroke();
  drawScallop(ctx, cx - 8.3, gy - 5.2, 1.9, 0.1, SCALLOP_TONE, a);

  const tops: number[] = [0, 0, 0];
  for (const idx of [1, 0, 2]) {
    const t = CASTLE_TOWERS[idx];
    if (!t) continue;
    tops[idx] = drawTower(ctx, cx + t.x, gy, t.wb, t.wt, t.h, erode[idx] ?? 0, pal, propGrad, a);
  }
  const keepE = erode[1] ?? 0;
  drawArchSlit(ctx, cx, gy + 0.4, 4.2, 6.4, ink.slit, a);
  drawArchSlit(ctx, cx, gy - 15 * (1 - 0.32 * keepE), 1.8, 3.2, ink.slit, a);
  drawArchSlit(ctx, cx - 15, gy - 8.5 * (1 - 0.3 * (erode[0] ?? 0)), 1.4, 2.6, ink.slit, a);
  drawArchSlit(ctx, cx + 15, gy - 8 * (1 - 0.3 * (erode[2] ?? 0)), 1.4, 2.6, ink.slit, a);

  // Pennant on the keep: it can lean when the keep slumps but never falls.
  const poleBase = Math.min(tops[1] ?? gy - 25, gy - 18);
  const px = cx + 0.5;
  const py0 = poleBase - 8.5;
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.twig;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(px, poleBase + 0.5);
  ctx.lineTo(px, py0);
  ctx.stroke();
  const wave = motion ? Math.sin(nowSec * 2.2) : 0.3;
  ctx.fillStyle = ink.flag;
  ctx.beginPath();
  ctx.moveTo(px, py0);
  ctx.quadraticCurveTo(px + 3.5, py0 - 0.6 + wave * 0.6, px + 7, py0 + 1.6 + wave * 0.4);
  ctx.quadraticCurveTo(px + 3.5, py0 + 2.6 - wave * 0.5, px, py0 + 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ink.crabRim;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  drawSandCollar(ctx, cx, gy, 22, 2.6, pal, sandFill, a);
  drawBucket(ctx, cx + 27.5, gy, ink, pal, a);
}

function drawRock(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  by: number,
  h: number,
  big: boolean,
  ink: SummerPropInk,
  pal: SandPalette,
  a: number,
): void {
  const w = x1 - x0;
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(x0, by);
    ctx.bezierCurveTo(
      x0 - w * 0.04,
      by - h * 0.78,
      x0 + w * 0.2,
      by - h * 1.03,
      x0 + w * 0.5,
      by - h,
    );
    ctx.bezierCurveTo(x0 + w * 0.82, by - h * 0.97, x1 + w * 0.04, by - h * 0.55, x1, by);
    ctx.closePath();
  };
  drawContactShadow(ctx, x0 + w * 0.56, by - 0.2, w * 0.62, 1.8, pal, a);
  trace();
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.rock;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.7;
  ctx.fillStyle = ink.rockShade;
  ctx.beginPath();
  ctx.ellipse(x0 + w * 0.74, by - h * 0.25, w * 0.55, h * 0.75, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.45;
  ctx.fillStyle = `rgb(${ink.wetRgb})`;
  ctx.beginPath();
  ctx.rect(x0 - 2, by - h * 0.28, w + 4, h * 0.28 + 1);
  ctx.fill();
  ctx.globalAlpha = a * 0.7;
  ctx.fillStyle = ink.rockHi;
  ctx.beginPath();
  ctx.ellipse(x0 + w * 0.36, by - h * 0.8, w * 0.22, h * 0.12, -0.2, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.85;
  ctx.beginPath();
  for (const [u, v] of [
    [0.2, 0.38],
    [0.27, 0.31],
    [0.8, 0.42],
  ] as const) {
    ctx.moveTo(x0 + w * u + 0.55, by - h * v);
    ctx.arc(x0 + w * u, by - h * v, 0.55, 0, TAU);
  }
  ctx.fill();
  if (big) {
    ctx.globalAlpha = a;
    ctx.strokeStyle = ink.rockShade;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.6, by - h * 0.98);
    ctx.quadraticCurveTo(x0 + w * 0.66, by - h * 0.62, x0 + w * 0.54, by - h * 0.42);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = a;
  trace();
  ctx.strokeStyle = ink.rockRim;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  if (big) {
    ctx.lineCap = "round";
    ctx.strokeStyle = ink.stem;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.42, by - h * 0.98);
    ctx.bezierCurveTo(
      x0 + w * 0.3,
      by - h * 0.7,
      x0 + w * 0.16,
      by - h * 0.6,
      x0 + w * 0.1,
      by - h * 0.18,
    );
    ctx.stroke();
    ctx.strokeStyle = ink.stemHi;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.46, by - h * 0.97);
    ctx.bezierCurveTo(
      x0 + w * 0.4,
      by - h * 0.76,
      x0 + w * 0.28,
      by - h * 0.64,
      x0 + w * 0.26,
      by - h * 0.4,
    );
    ctx.stroke();
  }
}

function drawStarfish(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  ink: SummerPropInk,
  a: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = a;
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const ao = -Math.PI / 2 + (k * TAU) / 5;
    const ai = ao + Math.PI / 5;
    if (k === 0) ctx.moveTo(Math.cos(ao) * r, Math.sin(ao) * r);
    else ctx.lineTo(Math.cos(ao) * r, Math.sin(ao) * r);
    ctx.lineTo(Math.cos(ai) * r * 0.45, Math.sin(ai) * r * 0.45);
  }
  ctx.closePath();
  ctx.fillStyle = ink.star;
  ctx.fill();
  ctx.lineJoin = "round";
  ctx.strokeStyle = ink.star;
  ctx.lineWidth = r * 0.34;
  ctx.stroke();
  ctx.globalAlpha = a * 0.6;
  ctx.strokeStyle = ink.starShade;
  ctx.lineWidth = Math.max(0.4, r * 0.12);
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const ao = -Math.PI / 2 + (k * TAU) / 5;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ao) * r * 0.8, Math.sin(ao) * r * 0.8);
  }
  ctx.stroke();
  ctx.globalAlpha = a * 0.9;
  ctx.fillStyle = ink.starDot;
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const ao = -Math.PI / 2 + (k * TAU) / 5;
    for (const f of [0.38, 0.66]) {
      const dx = Math.cos(ao) * r * f + Math.cos(ao + Math.PI / 2) * r * 0.12;
      const dy = Math.sin(ao) * r * f + Math.sin(ao + Math.PI / 2) * r * 0.12;
      ctx.moveTo(dx + 0.35, dy);
      ctx.arc(dx, dy, 0.35, 0, TAU);
    }
  }
  ctx.fill();
  ctx.restore();
}

function drawCrab(
  ctx: CanvasRenderingContext2D,
  x: number,
  gy: number,
  leg: number,
  moving: boolean,
  ink: SummerPropInk,
  pal: SandPalette,
  a: number,
): void {
  const bob = moving ? Math.abs(Math.sin(leg * 2)) * 0.35 : 0;
  const by = gy - bob;
  drawContactShadow(ctx, x + 0.5, gy + 0.3, 6.5, 1.3, pal, a);
  ctx.globalAlpha = a;
  ctx.lineCap = "round";
  ctx.strokeStyle = ink.crabShade;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lift = moving ? Math.max(0, Math.sin(leg + i * 2.1 + (s > 0 ? Math.PI : 0))) * 1.1 : 0;
      ctx.moveTo(x + s * (2.6 + i * 0.6), by - 2.6 + i * 0.5);
      ctx.lineTo(x + s * (5 + i), by - 3.8 + i * 0.5 - lift);
      ctx.lineTo(x + s * (6 + i * 1.5), gy + 0.2 - lift * 0.6);
    }
  }
  ctx.stroke();
  ctx.strokeStyle = ink.crab;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(x + s * 3.4, by - 3.6);
    ctx.quadraticCurveTo(x + s * 5.4, by - 4.4, x + s * 5.6, by - 6.2);
  }
  ctx.stroke();
  ctx.fillStyle = ink.crab;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(x + s * 5.8 + 1.6, by - 7.2);
    ctx.ellipse(x + s * 5.8, by - 7.2, 1.6, 1.15, s * 0.5, 0, TAU);
  }
  ctx.fill();
  ctx.strokeStyle = ink.crabRim;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(x + s * 5.6, by - 7.3);
    ctx.lineTo(x + s * 7.2, by - 8.1);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, by - 3.3, 4.4, 2.7, 0, 0, TAU);
  ctx.fillStyle = ink.crab;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.6;
  ctx.fillStyle = ink.crabShade;
  ctx.beginPath();
  ctx.ellipse(x + 0.6, by - 1.5, 4.6, 1.8, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.5;
  ctx.fillStyle = ink.starDot;
  ctx.beginPath();
  ctx.ellipse(x - 1.4, by - 4.6, 1.8, 0.8, -0.2, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.crabRim;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(x, by - 3.3, 4.4, 2.7, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = ink.crabShade;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x - 1.3, by - 5.6);
  ctx.lineTo(x - 1.6, by - 7.4);
  ctx.moveTo(x + 1.3, by - 5.6);
  ctx.lineTo(x + 1.6, by - 7.4);
  ctx.stroke();
  ctx.fillStyle = ink.eye;
  ctx.beginPath();
  ctx.moveTo(x - 0.85, by - 7.6);
  ctx.arc(x - 1.6, by - 7.6, 0.75, 0, TAU);
  ctx.moveTo(x + 2.35, by - 7.6);
  ctx.arc(x + 1.6, by - 7.6, 0.75, 0, TAU);
  ctx.fill();
}

function drawTidepool(
  ctx: CanvasRenderingContext2D,
  cx: number,
  gy: number,
  nowSec: number,
  motion: boolean,
  pal: SandPalette,
  ink: SummerPropInk,
  a: number,
): void {
  ctx.globalAlpha = a * 0.3;
  ctx.fillStyle = `rgb(${ink.wetRgb})`;
  ctx.beginPath();
  ctx.ellipse(cx + 2, gy + 0.4, 27, 3.4, 0, 0, TAU);
  ctx.fill();
  drawRock(ctx, cx - 25, cx - 4, gy + 0.8, 15, true, ink, pal, a);

  const pcx = cx + 7.5;
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.waterDeep;
  ctx.beginPath();
  ctx.ellipse(pcx, gy - 0.1, 9.5, 2.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = ink.water;
  ctx.beginPath();
  ctx.ellipse(pcx + 0.3, gy + 0.2, 8.4, 1.8, 0, 0, TAU);
  ctx.fill();
  const shimmer = motion ? Math.sin(nowSec * 0.7) * 1.2 : 0;
  ctx.strokeStyle = ink.waterHi;
  ctx.lineWidth = 0.7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(pcx - 5 + shimmer, gy - 0.5);
  ctx.lineTo(pcx - 1.5 + shimmer, gy - 0.5);
  ctx.moveTo(pcx + 3 - shimmer, gy + 0.6);
  ctx.lineTo(pcx + 6 - shimmer, gy + 0.6);
  ctx.stroke();
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(pcx, gy - 0.1, 9.5, 2.5, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  drawRock(ctx, cx + 15, cx + 26, gy + 0.8, 8.5, false, ink, pal, a);
  drawStarfish(ctx, cx - 15, gy - 8.4, 4.3, 0.35, ink, a);
  drawConch(ctx, cx - 1.5, gy - 0.4, 2.1, -0.3, CONCH_TONE, a);
  drawScallop(ctx, cx + 28.5, gy - 1.1, 2.4, 0.25, SCALLOP_TONE, a);
}

function drawPoppy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  ink: SummerPropInk,
  a: number,
): void {
  ctx.globalAlpha = a;
  ctx.fillStyle = ink.poppy;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const px = x + Math.cos(rot + (k * Math.PI) / 2) * r * 0.42;
    const py = y + Math.sin(rot + (k * Math.PI) / 2) * r * 0.42;
    ctx.moveTo(px + r * 0.58, py);
    ctx.arc(px, py, r * 0.58, 0, TAU);
  }
  ctx.fill();
  ctx.strokeStyle = ink.poppyRim;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.fillStyle = ink.poppyCore;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.26, 0, TAU);
  ctx.fill();
}

function drawLantern(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  angle: number,
  ink: SummerPropInk,
  a: number,
): void {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.twig;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 2.6);
  ctx.stroke();
  ctx.fillStyle = ink.cap;
  ctx.beginPath();
  ctx.rect(-2.1, 2.4, 4.2, 1.3);
  ctx.rect(-1.7, 13.4, 3.4, 1.2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 8.6, 4.6, 5.2, 0, 0, TAU);
  ctx.fillStyle = ink.paper;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = a * 0.85;
  ctx.fillStyle = ink.paperHi;
  ctx.beginPath();
  ctx.ellipse(-0.5, 8.2, 2.4, 4.2, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a * 0.25;
  ctx.fillStyle = ink.cap;
  ctx.beginPath();
  ctx.ellipse(3.8, 9, 2.2, 5.4, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.paperRib;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (const ry of [5.6, 8.6, 11.6]) {
    const d = (ry - 8.6) / 5.2;
    const w = 4.6 * Math.sqrt(Math.max(0, 1 - d * d));
    ctx.moveTo(-w, ry);
    ctx.quadraticCurveTo(0, ry + 0.9, w, ry);
  }
  ctx.stroke();
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(0, 8.6, 4.6, 5.2, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = ink.flag;
  ctx.lineWidth = 0.9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 14.6);
  ctx.lineTo(0, 17.4);
  ctx.stroke();
  ctx.restore();
}

function drawMidsummer(
  ctx: CanvasRenderingContext2D,
  cx: number,
  gy: number,
  lanternAngle: number,
  isDark: boolean,
  pal: SandPalette,
  ink: SummerPropInk,
  sandFill: CanvasGradient | string,
  a: number,
): void {
  const spring: SpringInk = isDark ? SPRING_DARK : SPRING_LIGHT;
  const ccx = cx + CROWN_X;
  const ccy = gy - 2.4;
  const rx = 15;
  const ry = 4.4;
  drawContactShadow(ctx, ccx + 1, gy + 0.4, 17, 2.2, pal, a);

  ctx.globalAlpha = a;
  ctx.lineCap = "round";
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ink.ribbonA;
  ctx.beginPath();
  ctx.moveTo(ccx + 10, ccy - 2);
  ctx.bezierCurveTo(ccx + 17, ccy - 1, ccx + 15, gy + 0.2, ccx + 23, gy - 0.4);
  ctx.stroke();
  ctx.strokeStyle = ink.ribbonB;
  ctx.beginPath();
  ctx.moveTo(ccx + 11, ccy - 1.2);
  ctx.bezierCurveTo(ccx + 16, ccy + 1.4, ccx + 18, gy + 0.9, ccx + 24.5, gy + 0.5);
  ctx.stroke();

  const ring = (from: number, to: number): void => {
    ctx.globalAlpha = a;
    ctx.strokeStyle = ink.stem;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(ccx, ccy, rx, ry, 0, from, to);
    ctx.stroke();
    ctx.strokeStyle = ink.stemHi;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(ccx, ccy - 0.5, rx, ry, 0, from, to);
    ctx.stroke();
  };
  const leaves = (back: boolean): void => {
    for (let j = 0; j < 8; j++) {
      const ang = (j * TAU) / 8 + 0.45;
      if (Math.sin(ang) < 0 !== back) continue;
      const lx = ccx + Math.cos(ang) * rx;
      const ly = ccy + Math.sin(ang) * ry;
      drawSprigLeaf(ctx, lx, ly, 3.4, ang + Math.PI / 2 + 0.5, spring, a);
    }
  };
  const flowers = (back: boolean): void => {
    for (const [ang, kind] of CROWN_FLOWERS) {
      const sinA = Math.sin(ang);
      if (sinA < 0 !== back) continue;
      const fx = ccx + Math.cos(ang) * rx;
      const fy = ccy + sinA * ry - 0.6;
      const r = 3.5 * (0.78 + 0.22 * (sinA + 1) * 0.5);
      if (kind === 2) drawPoppy(ctx, fx, fy, r, ang, ink, a);
      else if (kind === 1) drawDaisy(ctx, fx, fy, r * 0.95, ang, 9, ink.cornflower, spring, a);
      else if (kind === 3)
        drawDaisy(ctx, fx, fy, r * 0.85, ang, 5, daisyTone(isDark, 3), spring, a);
      else drawDaisy(ctx, fx, fy, r, ang, 8, daisyTone(isDark, 0), spring, a);
    }
  };
  ring(Math.PI, TAU);
  leaves(true);
  flowers(true);
  ring(0, Math.PI);
  leaves(false);
  flowers(false);

  const px = cx + LANTERN_HOOK_X + 5.5;
  ctx.globalAlpha = a;
  ctx.strokeStyle = ink.twig;
  ctx.lineWidth = 1.3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(px, gy + 0.4);
  ctx.quadraticCurveTo(px + 1, gy - 16, px - 0.4, gy - 30);
  ctx.quadraticCurveTo(px - 2.6, gy - 32.4, px - 5.5, gy - 31);
  ctx.stroke();
  drawSandCollar(ctx, px, gy, 4.5, 2, pal, sandFill, a);
  drawLantern(ctx, cx + LANTERN_HOOK_X, gy - 30.8, lanternAngle, ink, a);
}

function drawSparklers(
  ctx: CanvasRenderingContext2D,
  x: number,
  gy: number,
  nowSec: number,
  motion: boolean,
  pal: SandPalette,
  ink: SummerPropInk,
  sandFill: CanvasGradient | string,
  a: number,
): void {
  const sticks: ReadonlyArray<readonly [number, number, number]> = [
    [-2.5, -0.24, 23],
    [2.5, 0.28, 19.5],
  ];
  ctx.lineCap = "round";
  for (let i = 0; i < sticks.length; i++) {
    const s = sticks[i];
    if (!s) continue;
    const [ox, ang, len] = s;
    const bx = x + ox;
    const by = gy + 0.5;
    const dx = Math.sin(ang);
    const dy = -Math.cos(ang);
    const at = (f: number): readonly [number, number] => [bx + dx * len * f, by + dy * len * f];
    const [x0, y0] = at(0);
    const [x1, y1] = at(0.42);
    const [x2, y2] = at(0.9);
    const [tx, ty] = at(1);
    ctx.globalAlpha = a;
    ctx.strokeStyle = ink.wire;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.strokeStyle = ink.coating;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.fillStyle = ink.spark;
    ctx.beginPath();
    ctx.arc(tx, ty, 1.1, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = ink.spark;
    ctx.lineWidth = 0.6;
    ctx.globalAlpha = a * 0.85;
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const ra = (k * TAU) / 7 + (motion ? nowSec * 0.9 + i : 0.4 + i);
      const rl = 2 + 1.6 * (motion ? 0.5 + 0.5 * Math.sin(nowSec * 2.6 + k * 1.9 + i) : 0.6);
      ctx.moveTo(tx + Math.cos(ra) * 1.6, ty + Math.sin(ra) * 1.6);
      ctx.lineTo(tx + Math.cos(ra) * (1.6 + rl), ty + Math.sin(ra) * (1.6 + rl));
    }
    ctx.stroke();
  }
  drawSandCollar(ctx, x, gy, 7, 2.4, pal, sandFill, a);
}

export function createSummerSkyEngine(): SeasonalSkyEngine {
  const rng = mulberry32(211);
  let W = 0;
  let H = 0;
  let ridge: RidgeSpec = { x: 0, y: 0, w: 0 };
  let edgePad = 16;
  let len = 0;
  let cornerDrop = new Float32Array(0);
  let sandCur = new Float32Array(0);
  let sandBase = new Float32Array(0);
  let sandTarget = new Float32Array(0);
  let sandCap = new Float32Array(0);
  let allAnchors: BeachAnchor[] = [];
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
  let propGrad: CanvasGradient | null = null;
  let sandGradKey = "";
  let sandGradCtx: CanvasRenderingContext2D | null = null;

  let scene: SummerSceneId = "beach";
  let pendingScene: SummerSceneId | null = null;
  let propVis = 1;
  let hasDrawn = false;
  let propX = 0;
  let reserved: ReservedSpan[] = [];
  const erode = new Float32Array(3);
  const erodeAt = new Float64Array(3).fill(-10);
  let crabX = 0;
  let crabTarget = 0;
  let crabHold = 0;
  let crabIdle = 6;
  let crabFleeing = false;
  let crabLeg = 0;
  let crabMoving = false;
  let lanternA = 0;
  let lanternW = 0;
  const bursts: FireworkBurst[] = [makeBurst(), makeBurst()];
  const staticBloom = makeBurst();
  seedBurst(staticBloom, 18, 0, mulberry32(907));
  let fwClock = 0;
  let fwNextAt = 1.2;
  let fwHue = 0;
  let lastLaunchAt = -10;

  function baseY(lx: number): number {
    const i = Math.max(0, Math.min(len - 1, Math.round(lx)));
    return ridge.y + (cornerDrop[i] ?? 0);
  }
  function heightAt(lx: number): number {
    const i = Math.round(lx);
    return i >= 0 && i < len ? (sandCur[i] ?? 0) : 0;
  }
  function hasProps(): boolean {
    return reserved.length > 0;
  }
  function inReserved(lx: number, margin: number): boolean {
    for (const s of reserved) if (lx > s.startX - margin && lx < s.endX + margin) return true;
    return false;
  }
  function reserveWeight(i: number): number {
    let w = 0;
    for (const s of reserved) w = Math.max(w, smooth01(Math.min(i - s.startX, s.endX - i) / 16));
    return w;
  }
  function propGroundY(lx: number): number {
    const h = (heightAt(lx - 10) + heightAt(lx) + heightAt(lx + 10)) / 3;
    return baseY(lx) + 0.6 - Math.min(PROP_PAD_HEIGHT, h);
  }

  function resetSceneState(): void {
    erode.fill(0);
    erodeAt.fill(-10);
    crabX = 0;
    crabTarget = 0;
    crabHold = 0;
    crabIdle = 6;
    crabFleeing = false;
    crabMoving = false;
    lanternA = 0;
    lanternW = 0;
    for (const b of bursts) b.active = false;
    fwClock = 0;
    fwNextAt = 1.2;
    for (const an of allAnchors) {
      an.ox = 0;
      an.vx = 0;
      an.hop = 0;
      an.vy = 0;
      an.spin = 0;
      an.vspin = 0;
    }
  }

  function layoutScene(): void {
    const half = PROP_HALF_SPAN[scene];
    propX = Math.round(len - Math.max(62, Math.min(98, len * 0.16)));
    reserved =
      half > 0 && len >= PROP_MIN_RIDGE ? [{ startX: propX - half, endX: propX + half }] : [];
    // Scene props replace the tall right dune with a low one so they sit on, not in, the sand.
    const peakR = reserved.length > 0 ? 2.6 : 10.4;
    for (let i = 0; i < len; i++) {
      const taper = ridgeTaper(i, len, edgePad);
      const t = ((sandBase[i] ?? 0) + shoulderHeight(i, shoulders, 8.6, peakR, 1)) * taper;
      const w = reserveWeight(i);
      sandTarget[i] = t * (1 - w) + Math.min(t, PROP_PAD_HEIGHT) * w;
      const cap = SAND_MAX_HEIGHT * ridgeTaper(i, len, edgePad);
      sandCap[i] = cap * (1 - w) + Math.min(cap, PROP_PAD_HEIGHT + 1.5) * w;
    }
    anchors = allAnchors.filter((an) => !inReserved(an.homeLx, 6));
    resetSceneState();
  }

  function rebuild(): void {
    shoulders = computeShoulders(len, edgePad);
    sandCur = new Float32Array(len);
    sandBase = new Float32Array(len);
    sandTarget = new Float32Array(len);
    sandCap = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sandBase[i] = 4.8 + 0.45 * Math.sin(i * 0.047 + 0.6) + 0.25 * Math.sin(i * 0.16 + 2.1);
    }
    allAnchors = [];
    blades = [];
    if (len > edgePad * 2 + 60) {
      const s = shoulders.scale;
      const { lc, rc } = shoulders;
      const defs: ReadonlyArray<
        readonly [number, BeachAnchor["kind"], number, number, number, number]
      > = [
        [rc - 22 * s, "pebble", 3.5 * s, 0.25, 1, 0.3],
        [rc - 3 * s, "scallop", 5.8 * s, -0.12, 0, 0.34],
        [rc + 15 * s, "pebble", 3.0 * s, -0.3, 0, 0.28],
        [rc + 24 * s, "pebble", 2.2 * s, 0.5, 2, 0.25],
        [lc - 10 * s, "pebble", 2.9 * s, 0.4, 1, 0.28],
        [lc + 7 * s, "conch", 4.8 * s, -0.18, 0, 0.3],
        [lc + 21 * s, "pebble", 2.4 * s, -0.2, 2, 0.25],
      ];
      for (const [homeLx, kind, size, rot, tone, sink] of defs) {
        allAnchors.push({
          homeLx,
          kind,
          size,
          rot,
          tone,
          sink,
          ox: 0,
          vx: 0,
          hop: 0,
          vy: 0,
          spin: 0,
          vspin: 0,
        });
      }
      const grassX = lc - 22 * s;
      const bladeDefs: ReadonlyArray<readonly [number, number, number, boolean]> = [
        [-2.4, 10, -2.6, false],
        [0, 12.5, 1.6, true],
        [2.2, 8.5, 3.2, false],
      ];
      for (const [dx, h, lean, light] of bladeDefs) {
        blades.push({
          lx: grassX + dx * s,
          h: h * s,
          lean: lean * s,
          w: 1.6,
          phase: dx * 1.3,
          light,
        });
      }
    }
    layoutScene();
    sandCur.set(sandTarget);
  }

  function applyScene(next: SummerSceneId): void {
    scene = next;
    pendingScene = null;
    if (len > 0) layoutScene();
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
      motes.push({
        bx,
        by,
        phase: rng() * TAU,
        r: 0.65 + rng() * 0.35,
        x: bx,
        y: by,
        ox: 0,
        vx: 0,
      });
    }
  }

  function spray(x: number, y: number, count: number, dir: number, speed: number, tone = 0): void {
    for (let i = 0; i < count && grains.length < SUMMER_MAX_GRAINS; i++) {
      grains.push({
        x: x + (rng() - 0.5) * 8,
        y: y - rng() * 1.5,
        vx: dir * speed * (0.4 + rng() * 0.8) + (rng() - 0.5) * 16,
        vy: -(10 + rng() * 22),
        life: 0,
        max: tone === 1 ? 0.9 + rng() * 0.5 : 0.45 + rng() * 0.45,
        r: tone === 1 ? 1.3 + rng() * 0.5 : 0.7 + rng() * 0.6,
        tone,
      });
    }
  }

  function launchBurst(x: number, y: number): boolean {
    const b = bursts.find((it) => !it.active);
    if (!b) return false;
    fwHue = (fwHue + 1 + Math.floor(rng() * 3)) % 4;
    seedBurst(b, 13 + rng() * 8, fwHue, rng);
    b.active = true;
    b.x = x;
    b.y = y;
    b.age = 0;
    return true;
  }

  function sceneInteract(
    localX: number,
    localY: number,
    dx: number,
    isFast: boolean,
    dir: number,
    nowSec: number,
  ): boolean {
    const cx = ridge.x + propX;
    const gy = propGroundY(propX);
    if (localY < gy - 46 || localY > gy + 10) return false;
    const rel = localX - cx;
    if (scene === "sandcastle") {
      if (!isFast || Math.abs(rel) > 24) return false;
      const idx = rel < -6 ? 0 : rel > 6 ? 2 : 1;
      const tower = CASTLE_TOWERS[idx];
      if (!tower || nowSec - (erodeAt[idx] ?? -10) < 0.12) return true;
      erodeAt[idx] = nowSec;
      const e = Math.min(CASTLE_MAX_ERODE, (erode[idx] ?? 0) + 0.24);
      erode[idx] = e;
      spray(cx + tower.x, gy - tower.h * (1 - 0.32 * e), 5, dir, 30);
      return true;
    }
    if (scene === "tidepool") {
      const crabWX = cx + CRAB_HOME + crabX;
      if (!isFast || Math.abs(localX - crabWX) > 70) return false;
      const away = localX <= crabWX ? 1 : -1;
      crabTarget = clampRange(crabX + away * 24, CRAB_MIN, CRAB_MAX);
      crabHold = 2.6;
      crabFleeing = true;
      return true;
    }
    if (scene === "midsummer") {
      let hit = false;
      if (Math.abs(localX - (cx + LANTERN_HOOK_X)) < 16 && localY < gy - 8) {
        lanternW += clampRange(dx, -20, 20) * (isFast ? 0.22 : 0.08);
        hit = true;
      }
      if (isFast && Math.abs(rel - CROWN_X) < 18 && localY > gy - 14) {
        if (nowSec - lastSprayAt > 0.15) {
          lastSprayAt = nowSec;
          spray(localX, gy - 4, 4, dir, 24, 1);
        }
        hit = true;
      }
      return hit;
    }
    return false;
  }

  function stepScene(dt: number, nowSec: number): void {
    const k = Math.min(dt, 0.05);
    for (const an of anchors) {
      if (an.hop < 0 || an.vy !== 0) {
        an.vy += 170 * k;
        an.hop += an.vy * k;
        if (an.hop >= 0) {
          an.hop = 0;
          an.vy = an.vy > 28 ? -an.vy * 0.32 : 0;
        }
      }
      const air = an.hop < 0;
      an.vx *= Math.exp(-k * (air ? 0.6 : 6));
      if (Math.abs(an.vx) < 0.05) an.vx = 0;
      if (an.vx !== 0) {
        const nx = an.ox + an.vx * k;
        const world = an.homeLx + nx;
        if (
          Math.abs(nx) > 24 ||
          world < edgePad + 8 ||
          world > len - edgePad - 8 ||
          inReserved(world, 4)
        ) {
          an.vx = 0;
        } else {
          an.ox = nx;
        }
      }
      an.spin += an.vspin * k;
      an.vspin *= Math.exp(-k * (air ? 0.4 : 7));
      if (!air && Math.abs(an.vspin) < 0.4) {
        an.vspin = 0;
        const rest = Math.round(an.spin / TAU) * TAU;
        an.spin += (rest - an.spin) * Math.min(1, k * 5);
      }
    }
    if (scene === "sandcastle") {
      for (let i = 0; i < 3; i++) erode[i] = Math.max(0, (erode[i] ?? 0) - dt * 0.045);
    } else if (scene === "tidepool") {
      crabHold = Math.max(0, crabHold - dt);
      if (crabFleeing && crabHold === 0) {
        crabFleeing = false;
        crabTarget = 0;
      }
      crabIdle -= dt;
      if (!crabFleeing && crabIdle <= 0) {
        crabIdle = 5 + rng() * 4;
        crabTarget = (rng() - 0.5) * 10;
      }
      const vmax = crabFleeing ? 46 : 11;
      const stepX = clampRange(crabTarget - crabX, -vmax * dt, vmax * dt);
      crabX += stepX;
      crabMoving = Math.abs(stepX) > 1e-3;
      crabLeg += Math.abs(stepX) * 1.4;
    } else if (scene === "midsummer") {
      lanternW += (-9 * Math.sin(lanternA) - 1.4 * lanternW + 0.25 * Math.sin(nowSec * 0.8)) * k;
      lanternA = clampRange(lanternA + lanternW * k, -0.6, 0.6);
    }
    if (scene === "fireworks") {
      fwClock += dt;
      if (fwClock >= fwNextAt) {
        fwNextAt = fwClock + 3.5 + rng() * 3.5;
        launchBurst(ridge.x + len * (0.48 + rng() * 0.44), 18 + rng() * 36);
      }
      for (const b of bursts) {
        if (!b.active) continue;
        b.age += dt;
        if (b.age >= FW_LIFE) b.active = false;
      }
    }
  }

  const engine: SeasonalSkyEngine = {
    season: "summer",
    setScene(sceneId) {
      const next: SummerSceneId = isSceneForSeason("summer", sceneId) ? sceneId : "beach";
      if (next === scene) {
        pendingScene = null;
        return;
      }
      if (!hasDrawn || len <= edgePad * 2) {
        applyScene(next);
        sandCur.set(sandTarget);
        propVis = 1;
        return;
      }
      pendingScene = next;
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
        sandGrad = null;
        propGrad = null;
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
      const speed = dist / dtSec;
      const isFast = speed >= FAST_SWEEP_SPEED_PX_PER_SEC;
      const dir = dx >= 0 ? 1 : -1;
      let touched = false;

      for (const m of motes) {
        const dd = Math.hypot(m.x - localX, m.y - localY);
        if (dd < 40) {
          m.vx += clampRange(dx, -30, 30) * (isFast ? 1.6 : 0.6) * (1 - dd / 40);
          touched = true;
        }
      }
      if (pendingScene === null && propVis > 0.5 && hasProps()) {
        touched = sceneInteract(localX, localY, dx, isFast, dir, nowSec) || touched;
      }
      // A deliberate fast upward flick in the sky sets off one extra soft burst.
      if (
        scene === "fireworks" &&
        pendingScene === null &&
        isFast &&
        dy < -Math.abs(dx) * 0.8 &&
        localY < ridge.y - 40 &&
        nowSec - lastLaunchAt > 3 &&
        launchBurst(localX, Math.max(14, localY - 10))
      ) {
        lastLaunchAt = nowSec;
        touched = true;
      }
      if (localY < ridge.y - 30 || localY > ridge.y + 10) return touched;

      for (const b of blades) {
        if (Math.abs(ridge.x + b.lx - localX) < 22) {
          grassSwayV += clampRange(dx, -30, 30) * (isFast ? 1.8 : 0.8);
          touched = true;
          break;
        }
      }

      for (const an of anchors) {
        const lx = an.homeLx + an.ox;
        const h = heightAt(lx);
        if (h < 1) continue;
        const surf = baseY(lx) + 0.6 - h;
        if (Math.abs(ridge.x + lx - localX) > an.size + 9) continue;
        if (localY < surf - 16 || localY > surf + 8) continue;
        if (isFast) {
          an.vx += dir * clampRange(speed * 0.09, 22, 60);
          if (an.hop >= 0 && an.vy === 0) an.vy = -(an.kind === "pebble" ? 26 : 38);
          an.vspin += dir * (an.kind === "pebble" ? 5 : 9);
        } else {
          an.vx += clampRange(dx, -6, 6) * 2.2;
          an.vspin += clampRange(dx, -6, 6) * 0.25;
        }
        touched = true;
      }

      // Full-width sand sculpting: every column including both shoulders can be pushed or wiped cleanly away.
      const rx = Math.round(localX - ridge.x);
      if (rx < edgePad || rx >= len - edgePad) return touched;
      const R = isFast ? 28 : 16;
      let moved = 0;
      for (let off = -R; off <= R; off++) {
        const xi = rx + off;
        if (xi < edgePad || xi >= len - edgePad) continue;
        const kk = Math.cos((off / R) * (Math.PI / 2));
        const cur = sandCur[xi] ?? 0;
        const take = isFast
          ? cur * Math.min(0.74, 0.58 * kk * kk)
          : Math.min(Math.max(0, cur - 0.8), cur * (isDragging ? 0.3 : 0.16) * kk * kk);
        if (take > 0.005) {
          sandCur[xi] = cur - take;
          moved += take;
        }
      }
      if (moved <= 0.02) return touched;
      touched = true;
      if (!isFast) {
        // Slow push: carry the sand a little ahead into a soft heap (capped low under props).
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
            sandCur[xi] = Math.min(sandCap[xi] ?? 0, (sandCur[xi] ?? 0) + moved * 0.9 * wgt);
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
      if (pendingScene !== null) applyScene(pendingScene);
      else if (len > 0) resetSceneState();
      propVis = 1;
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
      hasDrawn = true;
      const pal = isDark ? SAND_DARK : SAND_LIGHT;
      const ink = isDark ? PROPS_DARK : PROPS_LIGHT;
      const motion = dt > 0;

      if (pendingScene !== null) {
        if (!motion) {
          applyScene(pendingScene);
          propVis = 1;
        } else {
          propVis -= dt * 3;
          if (propVis <= 0) {
            applyScene(pendingScene);
            propVis = 0;
          }
        }
      } else if (propVis < 1) {
        propVis = motion ? Math.min(1, propVis + dt * 2) : 1;
      }

      if (motion) {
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
        const refill = Math.min(1, dt * (propVis < 1 ? 2.2 : 0.085));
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
          gr.vy += (gr.tone === 1 ? 40 : 90) * dt;
          gr.vx *= Math.exp(-dt * (gr.tone === 1 ? 3 : 2));
          gr.x += gr.vx * dt;
          gr.y += gr.vy * dt;
        }
        stepScene(dt, nowSec);
      }

      // Fireworks sit high in the sky, behind everything on the berm.
      if (scene === "fireworks") {
        if (motion) {
          for (const b of bursts) if (b.active) drawBurst(ctx, b, b.x, b.y, b.age, ink, propVis);
        } else {
          drawBurst(ctx, staticBloom, ridge.x + len * 0.74, 40, 0.9, ink, 1);
        }
      }

      // Soft grounded shadows scaled by live sand height so cleared shoulders leave zero dark smudges.
      const shAL = pal.shadowAlpha * clamp01(heightAt(shoulders.lc) / 7);
      const shAR = pal.shadowAlpha * clamp01(heightAt(shoulders.rc) / 7);
      drawGroundShadow(
        ctx,
        ridge.x + shoulders.lc,
        ridge.y + 1.2,
        shoulders.wl * 2.4,
        3.2,
        pal.shadowRgb,
        shAL,
      );
      drawGroundShadow(
        ctx,
        ridge.x + shoulders.rc,
        ridge.y + 1.2,
        shoulders.wr * 2.4,
        3.2,
        pal.shadowRgb,
        shAR,
      );

      // Sand body: warm cream crest -> golden midtone -> toasted umber base.
      const key = `${ridge.y}|${isDark ? 1 : 0}`;
      if (!sandGrad || !propGrad || sandGradKey !== key || sandGradCtx !== ctx) {
        const g = ctx.createLinearGradient(0, ridge.y - 15, 0, ridge.y + 1);
        g.addColorStop(0, pal.crest);
        g.addColorStop(0.45, pal.mid);
        g.addColorStop(1, pal.base);
        sandGrad = g;
        const pg = ctx.createLinearGradient(0, ridge.y - 34, 0, ridge.y);
        pg.addColorStop(0, pal.crest);
        pg.addColorStop(0.6, pal.mid);
        pg.addColorStop(1, pal.base);
        propGrad = pg;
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

      // Scene props planted on the low sand pad reserved for them.
      if (hasProps() && propVis > 0.01) {
        const a = clamp01(propVis);
        const cx = ridge.x + propX;
        const gy = propGroundY(propX);
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (scene === "sandcastle") {
          drawSandcastle(ctx, cx, gy, erode, nowSec, motion, pal, ink, propGrad, sandGrad, a);
        } else if (scene === "tidepool") {
          drawTidepool(ctx, cx, gy, nowSec, motion, pal, ink, a);
          const clx = propX + CRAB_HOME + crabX;
          drawCrab(
            ctx,
            ridge.x + clx,
            propGroundY(clx) + 1.4,
            crabLeg,
            crabMoving && motion,
            ink,
            pal,
            a,
          );
        } else if (scene === "midsummer") {
          drawMidsummer(ctx, cx, gy, lanternA, isDark, pal, ink, sandGrad, a);
        } else if (scene === "fireworks") {
          drawSparklers(ctx, cx, gy, nowSec, motion, pal, ink, sandGrad, a);
        }
        ctx.restore();
      }

      // Shells & pebbles nestled INTO the sand; a flick tumbles them and they settle again.
      for (const an of anchors) {
        const lx = an.homeLx + an.ox;
        const h = heightAt(lx);
        const vis = clamp01((h - 0.5) / 2.6);
        if (vis <= 0.02) continue;
        const lipY = baseY(lx) + 0.6;
        const surf = lipY - h;
        const x = ridge.x + lx;
        // `sink` = fraction of the object hidden below the sand collar.
        const lift = an.kind === "scallop" ? 0.62 : an.kind === "conch" ? 0.42 : 0.4;
        const y = surf - an.size * (lift - an.sink * 0.5) + an.hop;
        const rot = an.rot + an.spin;
        ctx.globalAlpha = (0.4 * vis) / (1 - an.hop * 0.3);
        ctx.fillStyle = `rgb(${pal.shadowRgb})`;
        ctx.beginPath();
        ctx.ellipse(x + 0.8, surf + 0.2, an.size * 1.25, an.size * 0.4, 0, 0, TAU);
        ctx.fill();
        if (an.kind === "scallop") drawScallop(ctx, x, y, an.size, rot, SCALLOP_TONE, vis);
        else if (an.kind === "conch") drawConch(ctx, x, y, an.size, rot, CONCH_TONE, vis);
        else drawPebble(ctx, x, y, an.size, rot, pebbleTone(an.tone), vis);
        const collarAlpha = clamp01((h - 1.4) / 3.0) * clamp01(1 + an.hop / 3);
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
      const wind = motion ? Math.sin(nowSec * 1.1) * 1.1 : 0;
      for (const b of blades) {
        const h = heightAt(b.lx);
        const vis = clamp01((h - 0.5) / 2.4);
        if (vis <= 0.02) continue;
        const rootY = baseY(b.lx) + 0.6 - h + Math.min(1.2, h * 0.35);
        const bh = b.h * (0.4 + 0.6 * vis);
        const sway =
          (grassSway + wind * (motion ? 1 + 0.3 * Math.sin(nowSec * 0.7 + b.phase) : 0)) *
          (bh / 12);
        ctx.globalAlpha = vis;
        drawBlade(
          ctx,
          ridge.x + b.lx,
          rootY,
          bh,
          b.lean * vis + sway,
          b.w,
          b.light ? pal.grass[1] : pal.grass[0],
        );
      }
      ctx.globalAlpha = 1;

      // 3-4 whisper-tiny warm sun motes near the shoulders (no halos).
      ctx.fillStyle = pal.mote;
      for (const m of motes) {
        const pulse = 0.65 + 0.35 * Math.sin(nowSec * 0.9 + m.phase);
        ctx.globalAlpha = clamp01((isDark ? 0.55 : 0.5) * pulse);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      }

      if (grains.length > 0) {
        for (let tone = 0; tone < 2; tone++) {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = tone === 0 ? pal.mid : ink.petal;
          ctx.beginPath();
          let any = false;
          for (const gr of grains) {
            if (gr.tone !== tone) continue;
            const sz = gr.r * (1 - (gr.life / gr.max) * 0.6);
            ctx.rect(gr.x - sz * 0.5, gr.y - sz * 0.5, sz, sz);
            any = true;
          }
          if (any) ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },
  };
  skyProbes.set(engine, () => {
    let sparks = 0;
    for (const b of bursts) if (b.active) sparks += FW_SPARKS;
    return {
      ridgeHeights: sandCur.slice(),
      ambientCount: motes.length,
      transientCount: grains.length + sparks,
      anchoredSpans: reserved.map((s) => ({ startX: s.startX, endX: s.endX })),
    };
  });
  summerProbes.set(engine, () => ({
    scene,
    pendingScene,
    propX,
    crabOffset: crabX,
    castleErosion: Array.from(erode),
    lanternAngle: lanternA,
    activeBursts: bursts.filter((b) => b.active).length,
    anchors: anchors.map((an) => ({
      homeLx: an.homeLx,
      ox: an.ox,
      hop: an.hop,
      spin: an.spin,
      resting: an.vx === 0 && an.vy === 0 && an.vspin === 0 && an.hop === 0,
    })),
  }));
  return engine;
}

/** Read-only scene diagnostics for tests. */
export interface SummerSceneProbe {
  readonly scene: SummerSceneId;
  readonly pendingScene: SummerSceneId | null;
  readonly propX: number;
  readonly crabOffset: number;
  readonly castleErosion: readonly number[];
  readonly lanternAngle: number;
  readonly activeBursts: number;
  readonly anchors: ReadonlyArray<{
    readonly homeLx: number;
    readonly ox: number;
    readonly hop: number;
    readonly spin: number;
    readonly resting: boolean;
  }>;
}

const summerProbes = new WeakMap<SeasonalSkyEngine, () => SummerSceneProbe>();

export function probeSummerScene(engine: SeasonalSkyEngine): SummerSceneProbe | null {
  const fn = summerProbes.get(engine);
  return fn ? fn() : null;
}

export const SUMMER_MAX_TRANSIENTS = SUMMER_MAX_GRAINS + FW_SPARKS * FW_MAX_BURSTS;
