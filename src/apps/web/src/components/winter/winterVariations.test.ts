import { describe, expect, it } from "vite-plus/test";

import { WINTER_HOLIDAY_SCENES, WINTER_SCENES, type WinterSceneId } from "./sceneCatalog";
import { SNOW_DARK, SNOW_LIGHT } from "./winterSceneryEngine";
import {
  MAX_SHED_FLAKES,
  computeWinterVariationLayout,
  createWinterSceneInteraction,
  drawWinterVariation,
} from "./winterVariations";

const ALL_SCENES: readonly WinterSceneId[] = [...WINTER_SCENES, ...WINTER_HOLIDAY_SCENES];
const PROP_SCENES = ALL_SCENES.filter((s) => s !== "classic");
const RIDGE = { x: 16, y: 116, w: 800, cornerRadiusPx: 20 };

function createMockContext() {
  const counts = { fill: 0, stroke: 0, nonFinite: 0 };
  const grad = { addColorStop: () => {} };
  const check = (...args: number[]): void => {
    if (args.some((v) => !Number.isFinite(v))) counts.nonFinite++;
  };
  const ctx = {
    fillStyle: "" as unknown,
    strokeStyle: "" as unknown,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    save: () => {},
    restore: () => {},
    translate: check,
    rotate: check,
    scale: check,
    beginPath: () => {},
    closePath: () => {},
    clip: () => {},
    moveTo: check,
    lineTo: check,
    quadraticCurveTo: check,
    bezierCurveTo: check,
    arc: check,
    arcTo: check,
    ellipse: check,
    roundRect: check,
    rect: check,
    fillRect: check,
    strokeRect: check,
    fill: () => {
      counts.fill++;
    },
    stroke: () => {
      counts.stroke++;
    },
    createLinearGradient: (...a: number[]) => (check(...a), grad),
    createRadialGradient: (...a: number[]) => (check(...a), grad),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, counts };
}

function draw(
  scene: WinterSceneId,
  opts: {
    readonly ridge?: typeof RIDGE;
    readonly reducedMotion?: boolean;
    readonly isDark?: boolean;
    readonly now?: number;
    readonly interaction?: ReturnType<typeof createWinterSceneInteraction>;
  } = {},
) {
  const ridge = opts.ridge ?? RIDGE;
  const isDark = opts.isDark ?? true;
  const mock = createMockContext();
  drawWinterVariation(
    mock.ctx,
    scene,
    ridge,
    new Float32Array(ridge.w).fill(7),
    new Float32Array(ridge.w),
    opts.now ?? 12.3,
    isDark,
    opts.reducedMotion ?? false,
    isDark ? SNOW_DARK : SNOW_LIGHT,
    opts.interaction,
  );
  return mock.counts;
}

describe("winterVariations", () => {
  it("draws every prop scene with finite geometry in all themes and motion modes", () => {
    for (const scene of PROP_SCENES) {
      for (const isDark of [true, false]) {
        for (const reducedMotion of [false, true]) {
          for (const now of [0, 4.7, 1234.56]) {
            const counts = draw(scene, { isDark, reducedMotion, now });
            expect(counts.fill, scene).toBeGreaterThan(5);
            expect(counts.nonFinite, scene).toBe(0);
          }
        }
      }
    }
  });

  it("classic and narrow ridges draw nothing and reserve nothing", () => {
    const narrow = { ...RIDGE, w: 300 };
    expect(draw("classic").fill).toBe(0);
    expect(computeWinterVariationLayout("classic", RIDGE).reservedSpans).toEqual([]);
    for (const scene of PROP_SCENES) {
      expect(computeWinterVariationLayout(scene, narrow).reservedSpans).toEqual([]);
      expect(draw(scene, { ridge: narrow }).fill).toBe(0);
    }
  });

  it("reserves one span per prop scene inside the ridge, toward the right", () => {
    for (const w of [320, 480, 800, 1400]) {
      const ridge = { ...RIDGE, w };
      for (const scene of PROP_SCENES) {
        const { reservedSpans, anchorX } = computeWinterVariationLayout(scene, ridge);
        expect(reservedSpans).toHaveLength(1);
        const span = reservedSpans[0]!;
        expect(span.startX).toBeGreaterThan(0);
        expect(span.endX).toBeLessThanOrEqual(w - 16);
        expect(span.startX).toBeLessThan(anchorX);
        expect(span.endX).toBeGreaterThan(anchorX);
        expect(anchorX).toBeGreaterThan(w * 0.6);
      }
    }
  });

  it("brushing props reports animation, sheds bounded snow, and settles", () => {
    const interaction = createWinterSceneInteraction();
    const anchor = RIDGE.x + computeWinterVariationLayout("pines", RIDGE).anchorX;
    expect(interaction.handlePointerMove("pines", RIDGE, 10, 10, 8, 0, 1)).toBe(false);
    expect(interaction.handlePointerMove("pines", RIDGE, anchor - 7, RIDGE.y - 22, 8, 0, 1)).toBe(
      true,
    );
    expect(interaction.hitAt[0]).toBe(1);
    expect(interaction.hitStrength[0]).toBeGreaterThan(0);
    expect(interaction.handlePointerMove("pines", RIDGE, anchor - 7, RIDGE.y - 22, 0, 0, 1.1)).toBe(
      false,
    );

    for (let i = 0; i < 400; i++) {
      interaction.handlePointerMove("pines", RIDGE, anchor - 7, RIDGE.y - 22, -9, 0, 2 + i * 0.5);
    }
    expect(interaction.flakes).toHaveLength(MAX_SHED_FLAKES);
    expect(interaction.hitAt).toHaveLength(4);
    expect(draw("pines", { interaction, now: 200 }).nonFinite).toBe(0);

    interaction.reset();
    expect(interaction.flakes.every((f) => f.born < 0)).toBe(true);
    expect(Array.from(interaction.hitAt).every((t) => t < 0)).toBe(true);
  });

  it("switching scenes clears state and new-year taps spawn one sky sparkle", () => {
    const interaction = createWinterSceneInteraction();
    const anchor = RIDGE.x + computeWinterVariationLayout("new-year", RIDGE).anchorX;
    expect(
      interaction.handlePointerMove("new-year", RIDGE, anchor - 50, RIDGE.y - 70, 5, 1, 3),
    ).toBe(true);
    expect(interaction.sparkTap.born).toBe(3);
    interaction.handlePointerMove("new-year", RIDGE, anchor - 40, RIDGE.y - 60, 5, 1, 3.5);
    expect(interaction.sparkTap.born).toBe(3);
    expect(interaction.scene).toBe("new-year");

    interaction.handlePointerMove("valentines", RIDGE, 0, 0, 1, 0, 4);
    expect(interaction.scene).toBe("valentines");
    expect(interaction.sparkTap.born).toBeLessThan(0);
  });

  it("every scene with tactile targets reacts to a brush over its props", () => {
    const probes: { readonly [S in WinterSceneId]?: readonly [number, number] } = {
      pines: [-20, -11],
      pond: [-22, -9],
      "holiday-lights": [0, -19],
      "new-year": [-28.6, -9],
      valentines: [0, -25],
    };
    for (const [scene, [dx, dy]] of Object.entries(probes) as [WinterSceneId, [number, number]][]) {
      const interaction = createWinterSceneInteraction();
      const anchor = RIDGE.x + computeWinterVariationLayout(scene, RIDGE).anchorX;
      expect(
        interaction.handlePointerMove(scene, RIDGE, anchor + dx, RIDGE.y - 5 + dy, 6, 0, 9),
        scene,
      ).toBe(true);
      expect(draw(scene, { interaction, now: 9.3 }).nonFinite).toBe(0);
    }
  });
});
