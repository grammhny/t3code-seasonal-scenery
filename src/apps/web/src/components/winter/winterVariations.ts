/**
 * Pure Canvas 2D architectural winter miniatures settled into the composer snowdrift.
 *
 * Three curated variations rotated per launch (or user-selected):
 * - "cottage": cozy snow-roofed timber cottage with warm glowing windows & gentle chimney smoke
 * - "igloo": carved snow-block dome with arched entrance & soft interior lantern glow
 * - "classic": quiet classic snowdrift + interactive snowmen only (no-op)
 *
 * Zero DOM access and zero network calls.
 */

import type { WinterVariation } from "./seasonalStore";
import { clamp01, type RidgeSpec, type SnowPalette } from "./winterSceneryEngine";

export interface WinterVariationSpan {
  readonly startX: number;
  readonly endX: number;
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
  variation: WinterVariation,
  ridge: RidgeSpec,
): WinterVariationLayout {
  if (variation === "classic" || ridge.w < 320) {
    return { reservedSpans: [], anchorX: 0, width: 0 };
  }
  if (variation === "cottage") {
    const localX = Math.round(ridge.w - Math.max(58, Math.min(92, ridge.w * 0.14)));
    return {
      reservedSpans: [{ startX: localX - 34, endX: localX + 34 }],
      anchorX: localX,
      width: 36,
    };
  }
  const localX = Math.round(ridge.w - Math.max(62, Math.min(98, ridge.w * 0.16)));
  return {
    reservedSpans: [{ startX: localX - 36, endX: localX + 36 }],
    anchorX: localX,
    width: 40,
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
    const phase = reducedMotion ? (i + 0.35) / wispCount : ((nowSec * 0.17 + i / wispCount) % 1);
    const rise = phase * 18;
    const sway = Math.sin(phase * Math.PI * 1.9 + i * 1.2) * (1.8 + phase * 2.8) + phase * 3.8;
    const radiusX = 1.6 + phase * 3.4;
    const radiusY = 1.2 + phase * 2.1;
    const alpha = Math.sin(phase * Math.PI) * (isDark ? 0.34 : 0.28);
    if (alpha > 0.01) {
      ctx.fillStyle = `rgba(${smokeRgb}, ${clamp01(alpha)})`;
      ctx.beginPath();
      ctx.ellipse(chimneyTopX + sway, chimneyTopY - 1.2 - rise, radiusX, radiusY, -0.2, 0, Math.PI * 2);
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
  const bands: ReadonlyArray<{ readonly y0: number; readonly y1: number; readonly xs: readonly number[] }> = [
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

export function drawWinterVariation(
  ctx: CanvasRenderingContext2D,
  variation: WinterVariation,
  ridge: RidgeSpec,
  heightCur: Float32Array,
  cornerDrop: Float32Array,
  nowSec: number,
  isDark: boolean,
  reducedMotion: boolean,
  palette: SnowPalette,
): void {
  if (variation === "classic") return;
  const layout = computeWinterVariationLayout(variation, ridge);
  if (layout.reservedSpans.length === 0 || heightCur.length === 0) return;

  const cx = ridge.x + layout.anchorX;
  const baseY = resolveAnchorY(layout.anchorX, ridge, heightCur, cornerDrop);

  if (variation === "cottage") {
    drawCottage(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette);
  } else {
    drawIgloo(ctx, cx, baseY, nowSec, isDark, reducedMotion, palette);
  }
}
