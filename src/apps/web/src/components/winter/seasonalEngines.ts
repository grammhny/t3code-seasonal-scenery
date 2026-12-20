/**
 * Season dispatch for the Spring, Summer and Fall card frames and sky engines.
 * Zero DOM access and zero network calls.
 */

import { layoutFallCorner, renderFallCorner, createFallSkyEngine } from "./fallSeason";
import { punchOutSafeZones, transformSafeZonesToCorner } from "./safeZoneGeometry";
import {
  type NonWinterSeasonId,
  type SeasonalCardFrameOptions,
  type SeasonalSkyEngine,
  type SeasonalFramePlacementKind,
  type SeasonalFramePlacement,
  type SeasonalSkyProbe,
  FRAME_FEATHER_PX,
  LEAF_BOUND,
  PETAL_BOUND,
  PEBBLE_BOUND,
  SHELL_BOUND,
  smooth01,
  FRAME_CORNERS,
  type CornerSpec,
  type CornerLayout,
  buildCornerProfile,
  makeCornerLayout,
  skyProbes,
} from "./seasonalShared";
import { layoutSpringCorner, renderSpringCorner, createSpringSkyEngine } from "./springSeason";
import { layoutSummerCorner, renderSummerCorner, createSummerSkyEngine } from "./summerSeason";
import { MAX_FROST_RADIUS, clamp01 } from "./winterSceneryEngine";

export type {
  NonWinterSeasonId,
  SeasonalCardFrameOptions,
  SeasonalFramePlacement,
  SeasonalFramePlacementKind,
  SeasonalSkyEngine,
  SeasonalSkyProbe,
} from "./seasonalShared";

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
    const zones = transformSafeZonesToCorner(
      safeZones,
      tx,
      ty,
      sx,
      sy,
      Math.max(armA, armB) + 40,
      24,
    );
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
    if (season === "fall") layoutFallCorner(layout, options.sceneId);
    else if (season === "spring") layoutSpringCorner(layout, options.sceneId);
    else layoutSummerCorner(layout, options.sceneId);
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
    if (season === "fall") renderFallCorner(ctx, layout, isDark, alphaMul, options.sceneId);
    else if (season === "spring")
      renderSpringCorner(ctx, layout, isDark, alphaMul, options.sceneId);
    else renderSummerCorner(ctx, layout, isDark, alphaMul, options.sceneId);
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // Finishing safety fallback only: the artwork is already shaped around every contour.
  if (safeZones.length > 0) {
    punchOutSafeZones(ctx, safeZones, FRAME_FEATHER_PX);
  }
}

export function probeSeasonalSkyEngine(engine: SeasonalSkyEngine): SeasonalSkyProbe | null {
  const fn = skyProbes.get(engine);
  return fn ? fn() : null;
}

export function createSeasonalSkyEngine(
  season: NonWinterSeasonId,
  sceneId?: string,
): SeasonalSkyEngine {
  const engine =
    season === "spring"
      ? createSpringSkyEngine()
      : season === "summer"
        ? createSummerSkyEngine()
        : createFallSkyEngine();
  if (sceneId !== undefined) engine.setScene(sceneId);
  return engine;
}
