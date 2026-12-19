/**
 * Pure geometry helpers and DOM safe-zone measurement for composer-safe ice frost.
 *
 * Keeps interactive controls, focus rings, labels, attachments, validation banners,
 * and prompt/placeholder text completely clear of frost, cracks, glints, and rime
 * while preserving the open top-right hero frost corner.
 */

export type SafeZoneKind = "control" | "text" | "focus" | "attachment";

export interface SafeZoneRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: number;
  readonly kind: SafeZoneKind;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface ComposerFrostLayout {
  readonly structuralZones: SafeZoneRect[];
  readonly typedTextZones: SafeZoneRect[];
  readonly placeholderZones: SafeZoneRect[];
  readonly caretZone: SafeZoneRect | null;
}

const INTERACTIVE_CONTROL_SELECTOR = [
  "button",
  '[role="button"]',
  '[role="combobox"]',
  '[role="switch"]',
  '[role="menuitem"]',
  "a[href]",
  'input:not([type="hidden"])',
  "select",
  '[data-chat-composer-footer="true"] [tabindex]:not([tabindex="-1"])',
  '[data-chat-composer-transition-actions="true"]',
].join(", ");

const LABEL_AND_ATTACHMENT_SELECTOR = [
  '[data-chat-composer-footer="true"] [role="status"]',
  '[data-chat-composer-footer="true"] [data-slot="badge"]',
  '[data-chat-composer-footer="true"] span',
  '[data-chat-composer-footer="true"] p',
  '[data-chat-composer-body="true"] [data-slot="badge"]',
  "[data-chat-composer-attachment]",
  "[data-composer-attachment]",
  '[data-testid*="attachment"]',
  '[data-testid*="secret"]',
  '[data-testid*="validation"]',
  '[data-testid*="error"]',
  '[role="alert"]',
].join(", ");

const INLINE_CHIP_SELECTOR = [
  "[data-context-chip]",
  "[data-mention]",
  '[data-slot="badge"]',
  '[contenteditable="false"]',
].join(", ");

let measureCtxCache: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (measureCtxCache !== undefined) return measureCtxCache;
  if (typeof document === "undefined") {
    measureCtxCache = null;
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    measureCtxCache = canvas.getContext("2d");
  } catch {
    measureCtxCache = null;
  }
  return measureCtxCache;
}

export function snapHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function clampRectToCard(
  left: number,
  top: number,
  right: number,
  bottom: number,
  radius: number,
  kind: SafeZoneKind,
  cardW: number,
  cardH: number,
): SafeZoneRect | null {
  const x0 = snapHalf(Math.max(0, Math.min(cardW, left)));
  const y0 = snapHalf(Math.max(0, Math.min(cardH, top)));
  const x1 = snapHalf(Math.max(0, Math.min(cardW, right)));
  const y1 = snapHalf(Math.max(0, Math.min(cardH, bottom)));
  const w = snapHalf(x1 - x0);
  const h = snapHalf(y1 - y0);
  if (w <= 0.5 || h <= 0.5) return null;
  const r = snapHalf(Math.max(0, Math.min(radius, w / 2, h / 2)));
  return { x: x0, y: y0, w, h, r, kind };
}

export function signedDistanceRoundedRect(px: number, py: number, rect: SafeZoneRect): number {
  const hw = rect.w * 0.5;
  const hh = rect.h * 0.5;
  const cx = rect.x + hw;
  const cy = rect.y + hh;
  const r = Math.max(0, Math.min(rect.r, hw, hh));
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

export function outwardNormalRoundedRect(px: number, py: number, rect: SafeZoneRect): Point2D {
  const hw = rect.w * 0.5;
  const hh = rect.h * 0.5;
  const cx = rect.x + hw;
  const cy = rect.y + hh;
  const r = Math.max(0, Math.min(rect.r, hw, hh));
  const rx = px - cx;
  const ry = py - cy;
  const sx = rx >= 0 ? 1 : -1;
  const sy = ry >= 0 ? 1 : -1;
  const dx = Math.abs(rx) - (hw - r);
  const dy = Math.abs(ry) - (hh - r);

  if (dx > 0 || dy > 0) {
    const qx = Math.max(dx, 0);
    const qy = Math.max(dy, 0);
    const len = Math.hypot(qx, qy);
    if (len > 1e-6) {
      return { x: (qx / len) * sx, y: (qy / len) * sy };
    }
  }
  if (dx > dy) {
    return { x: sx, y: 0 };
  }
  if (dy > dx) {
    return { x: 0, y: sy };
  }
  return { x: 0, y: -1 };
}

export function transformSafeZonesToCorner(
  zones: readonly SafeZoneRect[],
  tx: number,
  ty: number,
  sx: number,
  sy: number,
  maxRadius: number,
  margin = 16,
): SafeZoneRect[] {
  if (zones.length === 0) return [];
  const invSx = sx >= 0 ? 1 : -1;
  const invSy = sy >= 0 ? 1 : -1;
  const bound = maxRadius + margin;
  const result: SafeZoneRect[] = [];
  for (const z of zones) {
    const x0 = (z.x - tx) * invSx;
    const x1 = (z.x + z.w - tx) * invSx;
    const y0 = (z.y - ty) * invSy;
    const y1 = (z.y + z.h - ty) * invSy;
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    if (maxX < -margin || minX > bound || maxY < -margin || minY > bound) continue;
    const w = maxX - minX;
    const h = maxY - minY;
    result.push({
      x: minX,
      y: minY,
      w,
      h,
      r: Math.max(0, Math.min(z.r, w * 0.5, h * 0.5)),
      kind: z.kind,
    });
  }
  return result;
}

export const DEFAULT_SAFE_ZONE_FEATHER_PX = 24;

export interface SafeZoneDistanceResult {
  readonly dist: number;
  readonly nearest: SafeZoneRect | null;
}

export interface SafeZoneFlowSample {
  readonly dirX: number;
  readonly dirY: number;
  readonly strength: number;
  readonly minDist: number;
  readonly headOn: number;
  readonly nearestNormalX: number;
  readonly nearestNormalY: number;
}

export function minSafeZoneDistance(
  px: number,
  py: number,
  zones: readonly SafeZoneRect[],
): SafeZoneDistanceResult {
  if (zones.length === 0) return { dist: Infinity, nearest: null };
  let minDist = Infinity;
  let nearest: SafeZoneRect | null = null;
  for (const z of zones) {
    const d = signedDistanceRoundedRect(px, py, z);
    if (d < minDist) {
      minDist = d;
      nearest = z;
    }
  }
  return { dist: minDist, nearest };
}

function hermiteSmoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Continuous C1 Hermite falloff factor outside rounded safe-zone contours:
 * 0 strictly inside or on the boundary (`dist <= 0`), smoothly rising to 1 at `dist >= featherPx`.
 */
export function safeZoneFalloffFactor(
  px: number,
  py: number,
  zones: readonly SafeZoneRect[],
  featherPx = DEFAULT_SAFE_ZONE_FEATHER_PX,
): number {
  if (zones.length === 0) return 1;
  const { dist } = minSafeZoneDistance(px, py, zones);
  if (dist <= 0) return 0;
  if (featherPx <= 0) return 1;
  return hermiteSmoothstep01(dist / featherPx);
}

/**
 * Blended tangent + outward repulsion flow field across ALL nearby rounded control
 * contours (weighted by `((R - d) / R)^2`) so cracks, stems, and bank contours flow
 * organically around both isolated buttons (Attach) and clusters (Model + Dictate + Send).
 */
export function safeZoneFlowField(
  px: number,
  py: number,
  headingX: number,
  headingY: number,
  zones: readonly SafeZoneRect[],
  influenceRadius = 38,
): SafeZoneFlowSample {
  const hLen = Math.hypot(headingX, headingY);
  const hx = hLen > 1e-6 ? headingX / hLen : 1;
  const hy = hLen > 1e-6 ? headingY / hLen : 0;

  if (zones.length === 0 || influenceRadius <= 0) {
    return {
      dirX: hx,
      dirY: hy,
      strength: 0,
      minDist: Infinity,
      headOn: 0,
      nearestNormalX: 0,
      nearestNormalY: -1,
    };
  }

  let steerX = 0;
  let steerY = 0;
  let totalWeight = 0;
  let maxSingleWeight = 0;
  let minDist = Infinity;
  let nearestNormalX = 0;
  let nearestNormalY = -1;

  for (const z of zones) {
    const d = signedDistanceRoundedRect(px, py, z);
    const n = outwardNormalRoundedRect(px, py, z);
    if (d < minDist) {
      minDist = d;
      nearestNormalX = n.x;
      nearestNormalY = n.y;
    }
    if (d >= influenceRadius) continue;

    const u = Math.max(0, Math.min(1, (influenceRadius - Math.max(0, d)) / influenceRadius));
    const w = u * u;
    if (w <= 1e-5) continue;

    // Two unit tangents along the rounded-rect perimeter; follow the one aligned with heading.
    let tx = -n.y;
    let ty = n.x;
    if (hx * tx + hy * ty < 0) {
      tx = -tx;
      ty = -ty;
    }
    // Stronger outward push when very close to prevent hugging straight into the contour.
    const pushBias = d < 6 ? 0.58 : d < 16 ? 0.34 : 0.16;
    const fx = tx + n.x * pushBias;
    const fy = ty + n.y * pushBias;
    const fLen = Math.hypot(fx, fy) || 1;
    steerX += (fx / fLen) * w;
    steerY += (fy / fLen) * w;
    totalWeight += w;
    if (w > maxSingleWeight) maxSingleWeight = w;
  }

  if (totalWeight <= 1e-5) {
    return {
      dirX: hx,
      dirY: hy,
      strength: 0,
      minDist,
      headOn: 0,
      nearestNormalX,
      nearestNormalY,
    };
  }

  const sLen = Math.hypot(steerX, steerY);
  const dirX = sLen > 1e-6 ? steerX / sLen : hx;
  const dirY = sLen > 1e-6 ? steerY / sLen : hy;
  const headOn = Math.max(0, -(hx * nearestNormalX + hy * nearestNormalY));
  const strength = Math.max(0, Math.min(1, maxSingleWeight));

  return {
    dirX,
    dirY,
    strength,
    minDist,
    headOn,
    nearestNormalX,
    nearestNormalY,
  };
}

/**
 * Checks whether an illustrated shape centered at `(cx, cy)` with radius `objectRadius`
 * fits wholly outside all rounded safe-zone contours plus `extraMargin`.
 * Prevents half-sliced leaves, petals, blossoms, shells, pebbles, or star glints.
 */
export function isAreaClearOfSafeZones(
  cx: number,
  cy: number,
  objectRadius: number,
  zones: readonly SafeZoneRect[],
  extraMargin = 3,
): boolean {
  if (zones.length === 0) return true;
  return minSafeZoneDistance(cx, cy, zones).dist >= objectRadius + extraMargin;
}

export function pointInsideAnySafeZone(
  px: number,
  py: number,
  zones: readonly SafeZoneRect[],
  margin = 0,
): boolean {
  for (const z of zones) {
    if (signedDistanceRoundedRect(px, py, z) <= margin) return true;
  }
  return false;
}

export function segmentClipAgainstSafeZones(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  zones: readonly SafeZoneRect[],
): Point2D | null {
  if (zones.length === 0) return { x: x1, y: y1 };
  if (pointInsideAnySafeZone(x0, y0, zones, 0)) return null;

  const segLen = Math.hypot(x1 - x0, y1 - y0);
  if (segLen < 1e-4) return { x: x1, y: y1 };

  const steps = Math.max(4, Math.min(48, Math.ceil(segLen / 1.5)));
  let prevT = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    if (pointInsideAnySafeZone(px, py, zones, 0)) {
      let lo = prevT;
      let hi = t;
      for (let iter = 0; iter < 8; iter++) {
        const mid = (lo + hi) * 0.5;
        const mx = x0 + (x1 - x0) * mid;
        const my = y0 + (y1 - y0) * mid;
        if (pointInsideAnySafeZone(mx, my, zones, 0)) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      return {
        x: x0 + (x1 - x0) * lo,
        y: y0 + (y1 - y0) * lo,
      };
    }
    prevT = t;
  }
  return { x: x1, y: y1 };
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rad);
    return;
  }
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

const FALLBACK_FEATHER_STEPS = 12;

/**
 * Ensures zero alpha strictly inside rounded safe-zone contours with a continuous smoothstep
 * feather over `featherPx` outside each contour. Individual fills union cleanly with no inverted islands.
 */
export function punchOutSafeZones(
  ctx: CanvasRenderingContext2D,
  zones: readonly SafeZoneRect[],
  featherPx = 12,
): void {
  if (zones.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000000";

  if (featherPx > 0.5) {
    let prevT = 1;
    for (let k = FALLBACK_FEATHER_STEPS - 1; k >= 1; k--) {
      const d = (featherPx * k) / FALLBACK_FEATHER_STEPS;
      const targetT = hermiteSmoothstep01(d / featherPx);
      const conditionalAlpha = prevT > 1e-4 ? Math.max(0, Math.min(1, 1 - targetT / prevT)) : 0;
      prevT = targetT;
      if (conditionalAlpha <= 0.002) continue;
      ctx.globalAlpha = conditionalAlpha;
      for (const z of zones) {
        if (z.w <= 0 || z.h <= 0) continue;
        ctx.beginPath();
        traceRoundedRect(ctx, z.x - d, z.y - d, z.w + d * 2, z.h + d * 2, z.r + d);
        ctx.fill();
      }
    }
  }

  // Exact hard erase strictly inside every rounded contour -> mathematically 0 alpha.
  ctx.globalAlpha = 1;
  for (const z of zones) {
    if (z.w <= 0 || z.h <= 0) continue;
    ctx.beginPath();
    traceRoundedRect(ctx, z.x, z.y, z.w, z.h, z.r);
    ctx.fill();
  }
  ctx.restore();
}

export function hashSafeZones(zones: readonly SafeZoneRect[]): string {
  if (zones.length === 0) return "0";
  // FNV-1a 32-bit over 4px-quantized geometry for stable ARM-friendly cache keys.
  let h = 0x811c9dc5;
  for (const z of zones) {
    const nums = [
      Math.round(z.x / 4),
      Math.round(z.y / 4),
      Math.round(z.w / 4),
      Math.round(z.h / 4),
      Math.round(z.r / 4),
      z.kind === "focus" ? 3 : z.kind === "control" ? 2 : z.kind === "attachment" ? 1 : 0,
    ];
    for (const n of nums) {
      h ^= n & 0xff;
      h = Math.imul(h, 0x01000193);
      h ^= (n >>> 8) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  }
  return `${zones.length}:${(h >>> 0).toString(36)}`;
}

export function serializeSafeZones(zones: readonly SafeZoneRect[]): string {
  if (zones.length === 0) return "";
  let out = "";
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (!z) continue;
    if (i > 0) out += ";";
    out += `${z.kind}:${z.x},${z.y},${z.w},${z.h},${z.r}`;
  }
  return out;
}

function isVisuallyHiddenElement(el: HTMLElement, rect: DOMRect, cs: CSSStyleDeclaration): boolean {
  if (el.classList.contains("sr-only")) return true;
  if (rect.width <= 2 && rect.height <= 2) {
    if (cs.position === "absolute" || cs.position === "fixed") {
      if (
        cs.overflow === "hidden" ||
        cs.clip !== "auto" ||
        (cs.clipPath && cs.clipPath !== "none")
      ) {
        return true;
      }
    }
  }
  return false;
}

function isElementVisible(el: HTMLElement, stopAt: HTMLElement): boolean {
  if (el.hidden) return false;
  let cur: HTMLElement | null = el;
  while (cur) {
    if (cur.getAttribute("aria-hidden") === "true" || cur.hasAttribute("inert")) {
      return false;
    }
    const cs = getComputedStyle(cur);
    if (
      cs.display === "none" ||
      cs.visibility === "hidden" ||
      cs.visibility === "collapse" ||
      Number.parseFloat(cs.opacity) === 0
    ) {
      return false;
    }
    if (cur === stopAt) break;
    cur = cur.parentElement;
  }
  return true;
}

function isElementFocused(el: HTMLElement, activeEl: Element | null): boolean {
  try {
    if (el.matches(":focus, :focus-visible")) return true;
  } catch {
    // Ignore unsupported pseudo selectors in minimal DOM environments.
  }
  return activeEl !== null && (el === activeEl || el.contains(activeEl));
}

function cleanCssContent(raw: string): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === "none" ||
    trimmed === "normal" ||
    trimmed === '""' ||
    trimmed === "''"
  ) {
    return "";
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return trimmed;
}

function rectContainedInAny(
  rect: SafeZoneRect,
  others: readonly SafeZoneRect[],
  tolerance = 1.5,
): boolean {
  for (const o of others) {
    if (
      rect.x >= o.x - tolerance &&
      rect.y >= o.y - tolerance &&
      rect.x + rect.w <= o.x + o.w + tolerance &&
      rect.y + rect.h <= o.y + o.h + tolerance
    ) {
      return true;
    }
  }
  return false;
}

interface RawLineRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function mergeLineRects(rects: readonly RawLineRect[]): RawLineRect[] {
  if (rects.length === 0) return [];
  const sorted = [...rects].sort((a, b) => a.top - b.top || a.left - b.left);
  const merged: RawLineRect[] = [];
  for (const r of sorted) {
    const cy = (r.top + r.bottom) * 0.5;
    let found: RawLineRect | null = null;
    for (const m of merged) {
      const mcy = (m.top + m.bottom) * 0.5;
      if (Math.abs(cy - mcy) < 6) {
        found = m;
        break;
      }
    }
    if (found) {
      found.left = Math.min(found.left, r.left);
      found.top = Math.min(found.top, r.top);
      found.right = Math.max(found.right, r.right);
      found.bottom = Math.max(found.bottom, r.bottom);
    } else {
      merged.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }
  return merged;
}

function collectTextNodeLineRects(
  root: HTMLElement,
  card: HTMLElement,
  cardRect: DOMRect,
): RawLineRect[] {
  const rawRects: RawLineRect[] = [];
  if (
    typeof document.createRange !== "function" ||
    typeof document.createTreeWalker !== "function"
  ) {
    return rawRects;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const canSlice = typeof range.setStart === "function" && typeof range.setEnd === "function";
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent || "";
    if (text.trim().length > 0) {
      const parent = node.parentElement;
      if (!parent || isElementVisible(parent, card)) {
        try {
          if (!canSlice) {
            range.selectNodeContents(node);
            const clientRects = range.getClientRects();
            for (let i = 0; i < clientRects.length; i++) {
              const cr = clientRects[i];
              if (!cr || cr.width <= 0.5 || cr.height <= 0.5) continue;
              rawRects.push({
                left: cr.left - cardRect.left,
                top: cr.top - cardRect.top,
                right: cr.right - cardRect.left,
                bottom: cr.bottom - cardRect.top,
              });
            }
          } else {
            let segStart = 0;
            while (segStart <= text.length) {
              const nlIdx = text.indexOf("\n", segStart);
              const segEnd = nlIdx === -1 ? text.length : nlIdx;
              let trimmedStart = segStart;
              while (
                trimmedStart < segEnd &&
                (text[trimmedStart] === " " ||
                  text[trimmedStart] === "\t" ||
                  text[trimmedStart] === "\r")
              ) {
                trimmedStart++;
              }
              let trimmedEnd = segEnd;
              while (
                trimmedEnd > trimmedStart &&
                (text[trimmedEnd - 1] === " " ||
                  text[trimmedEnd - 1] === "\t" ||
                  text[trimmedEnd - 1] === "\r")
              ) {
                trimmedEnd--;
              }
              if (trimmedEnd > trimmedStart) {
                range.setStart(node, trimmedStart);
                range.setEnd(node, trimmedEnd);
                const clientRects = range.getClientRects();
                for (let i = 0; i < clientRects.length; i++) {
                  const cr = clientRects[i];
                  if (!cr || cr.width <= 0.5 || cr.height <= 0.5) continue;
                  rawRects.push({
                    left: cr.left - cardRect.left,
                    top: cr.top - cardRect.top,
                    right: cr.right - cardRect.left,
                    bottom: cr.bottom - cardRect.top,
                  });
                }
              }
              if (nlIdx === -1) break;
              segStart = nlIdx + 1;
            }
          }
        } catch {
          // Ignore range errors on detached nodes.
        }
      }
    }
    node = walker.nextNode();
  }
  return rawRects;
}

function measureEditorTextZones(
  card: HTMLElement,
  cardRect: DOMRect,
  cardW: number,
  cardH: number,
): SafeZoneRect[] {
  const editor =
    card.querySelector<HTMLElement>('[data-testid="composer-editor"]') ||
    card.querySelector<HTMLElement>('[contenteditable="true"]') ||
    card.querySelector<HTMLElement>("textarea");
  if (!editor || !isElementVisible(editor, card)) return [];

  const edRect = editor.getBoundingClientRect();
  if (edRect.width <= 0.5 || edRect.height <= 0.5) return [];

  const padX = 7;
  const padY = 4;

  if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
    const text = editor.value || "";
    const cs = getComputedStyle(editor);
    const hasText = text.trim().length > 0;
    if (hasText) {
      const lines = text.split(/\r?\n/);
      const lineHeight =
        Number.parseFloat(cs.lineHeight) || (Number.parseFloat(cs.fontSize) || 14) * 1.4;
      const paddingLeft = Number.parseFloat(cs.paddingLeft) || 0;
      const paddingTop = Number.parseFloat(cs.paddingTop) || 0;
      const measureCtx = getMeasureContext();
      if (measureCtx) {
        measureCtx.font =
          cs.font || `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      }
      const out: SafeZoneRect[] = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        if (!line.trim()) continue;
        const measured = measureCtx
          ? measureCtx.measureText(line).width
          : Math.min(edRect.width * 0.72, line.length * 8);
        const w = Math.min(edRect.width, Math.max(12, measured));
        const top = edRect.top - cardRect.top + paddingTop + i * lineHeight;
        const left = edRect.left - cardRect.left + paddingLeft;
        const h = lineHeight + padY * 2;
        const z = clampRectToCard(
          left - padX,
          top - padY,
          left + w + padX,
          top + lineHeight + padY,
          Math.min(h * 0.5, 11),
          "text",
          cardW,
          cardH,
        );
        if (z) out.push(z);
      }
      return out;
    }

    const placeholder =
      editor.placeholder ||
      editor.getAttribute("data-placeholder") ||
      editor.getAttribute("aria-placeholder") ||
      "";
    const measureCtx = getMeasureContext();
    let pWidth = Math.min(edRect.width * 0.72, 340);
    if (placeholder && measureCtx) {
      measureCtx.font =
        cs.font || `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      pWidth = Math.min(edRect.width, Math.max(20, measureCtx.measureText(placeholder).width));
    }
    const lineHeight =
      Number.parseFloat(cs.lineHeight) || (Number.parseFloat(cs.fontSize) || 14) * 1.4;
    const left = edRect.left - cardRect.left + (Number.parseFloat(cs.paddingLeft) || 0);
    const top = edRect.top - cardRect.top + (Number.parseFloat(cs.paddingTop) || 0);
    const h = lineHeight + padY * 2;
    const z = clampRectToCard(
      left - padX,
      top - padY,
      left + pWidth + padX,
      top + lineHeight + padY,
      Math.min(h * 0.5, 11),
      "text",
      cardW,
      cardH,
    );
    return z ? [z] : [];
  }

  const rawText = (editor.innerText || editor.textContent || "").trim();
  const inlineChips = Array.from(editor.querySelectorAll<HTMLElement>(INLINE_CHIP_SELECTOR)).filter(
    (chip) => isElementVisible(chip, card),
  );
  const hasContent = rawText.length > 0 || inlineChips.length > 0;

  if (hasContent) {
    const rawRects = collectTextNodeLineRects(editor, card, cardRect);
    for (const chip of inlineChips) {
      const cr = chip.getBoundingClientRect();
      if (cr.width <= 0.5 || cr.height <= 0.5) continue;
      rawRects.push({
        left: cr.left - cardRect.left,
        top: cr.top - cardRect.top,
        right: cr.right - cardRect.left,
        bottom: cr.bottom - cardRect.top,
      });
    }
    const merged = mergeLineRects(rawRects);
    const out: SafeZoneRect[] = [];
    for (const line of merged) {
      const h = line.bottom - line.top + padY * 2;
      const z = clampRectToCard(
        line.left - padX,
        line.top - padY,
        line.right + padX,
        line.bottom + padY,
        Math.min(h * 0.5, 11),
        "text",
        cardW,
        cardH,
      );
      if (z) out.push(z);
    }
    return out;
  }

  // Empty editor: prefer measuring the actual sibling `.text-placeholder` element
  // rendered by ComposerPromptEditorTiptap (handles narrow/wrapped lines accurately
  // while preserving the open top-right hero frost corner).
  const siblingPlaceholder = editor.parentElement?.querySelector<HTMLElement>(".text-placeholder");
  if (siblingPlaceholder && isElementVisible(siblingPlaceholder, card)) {
    const pRawRects = collectTextNodeLineRects(siblingPlaceholder, card, cardRect);
    if (pRawRects.length > 0) {
      const merged = mergeLineRects(pRawRects);
      const out: SafeZoneRect[] = [];
      for (const line of merged) {
        const h = line.bottom - line.top + padY * 2;
        const z = clampRectToCard(
          line.left - padX,
          line.top - padY,
          line.right + padX,
          line.bottom + padY,
          Math.min(h * 0.5, 11),
          "text",
          cardW,
          cardH,
        );
        if (z) out.push(z);
      }
      if (out.length > 0) return out;
    }
  }

  // Fallback for ::before / data-placeholder / aria-placeholder editors:
  // protect only the placeholder text footprint on the left, preserving the hero corner.
  const pEl =
    editor.querySelector<HTMLElement>("p") ||
    editor.querySelector<HTMLElement>("[data-placeholder]") ||
    editor;
  const pRect = pEl.getBoundingClientRect();
  const baseRect = pRect.width > 0.5 && pRect.height > 0.5 ? pRect : edRect;
  const pcs = getComputedStyle(pEl);
  let beforeContent = "";
  try {
    beforeContent = cleanCssContent(getComputedStyle(pEl, "::before").content);
    if (!beforeContent && pEl !== editor) {
      beforeContent = cleanCssContent(getComputedStyle(editor, "::before").content);
    }
  } catch {
    beforeContent = "";
  }
  const placeholderText =
    beforeContent ||
    pEl.getAttribute("data-placeholder") ||
    editor.getAttribute("data-placeholder") ||
    editor.getAttribute("aria-placeholder") ||
    "";

  const fallbackW = Math.min(baseRect.width * 0.72, 340);
  let textW = fallbackW;
  if (placeholderText) {
    const measureCtx = getMeasureContext();
    if (measureCtx) {
      measureCtx.font =
        pcs.font || `${pcs.fontStyle} ${pcs.fontWeight} ${pcs.fontSize} ${pcs.fontFamily}`;
      const measured = measureCtx.measureText(placeholderText).width;
      if (Number.isFinite(measured) && measured > 4) {
        textW = Math.min(baseRect.width, measured);
      }
    }
  }

  const lineH = Math.min(
    baseRect.height,
    Math.max(
      18,
      Number.parseFloat(pcs.lineHeight) || (Number.parseFloat(pcs.fontSize) || 14) * 1.45,
    ),
  );
  const left = baseRect.left - cardRect.left;
  const top = baseRect.top - cardRect.top;
  const z = clampRectToCard(
    left - padX,
    top - padY,
    left + textW + padX,
    top + lineH + padY,
    Math.min((lineH + padY * 2) * 0.5, 11),
    "text",
    cardW,
    cardH,
  );
  return z ? [z] : [];
}

function measureTextareaWrappedLines(
  text: string,
  maxWidth: number,
  measureCtx: CanvasRenderingContext2D | null,
): Array<{ readonly leftOffset: number; readonly width: number; readonly lastSegWidth: number }> {
  const safeMax = Math.max(24, maxWidth);
  const measureWidth = (s: string): number =>
    measureCtx ? measureCtx.measureText(s).width : s.length * 8;
  const paragraphs = text.split(/\r?\n/);
  const result: Array<{
    readonly leftOffset: number;
    readonly width: number;
    readonly lastSegWidth: number;
  }> = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      result.push({ leftOffset: 0, width: 0, lastSegWidth: 0 });
      continue;
    }
    const leadMatch = para.match(/^[ \t]+/);
    const leadingWs = leadMatch ? leadMatch[0] : "";
    const leadingOffset = leadingWs ? Math.min(safeMax * 0.8, measureWidth(leadingWs)) : 0;
    const body = para.slice(leadingWs.length);
    if (body.length === 0) {
      result.push({
        leftOffset: 0,
        width: 0,
        lastSegWidth: Math.min(safeMax, leadingOffset),
      });
      continue;
    }

    const tokens = body.split(/(\s+)/);
    let currentLine = "";
    let isFirstVisualLine = true;
    const pushLine = (rawLine: string, useLeading: boolean): void => {
      const startOff = useLeading ? leadingOffset : 0;
      const trimmedEnd = rawLine.trimEnd();
      const visWidth =
        trimmedEnd.length > 0
          ? Math.min(Math.max(0, safeMax - startOff), measureWidth(trimmedEnd))
          : 0;
      const lastSegWidth = Math.min(safeMax, startOff + measureWidth(rawLine));
      result.push({ leftOffset: startOff, width: visWidth, lastSegWidth });
    };

    for (const token of tokens) {
      if (!token) continue;
      const lineOffset = isFirstVisualLine ? leadingOffset : 0;
      const availW = Math.max(16, safeMax - lineOffset);
      const candidate = currentLine + token;
      if (currentLine.length === 0 || measureWidth(candidate) <= availW) {
        currentLine = candidate;
      } else {
        pushLine(currentLine, isFirstVisualLine);
        isFirstVisualLine = false;
        currentLine = token.trimStart();
        while (currentLine.length > 1 && measureWidth(currentLine) > safeMax) {
          let lo = 1;
          let hi = currentLine.length - 1;
          let fit = 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (measureWidth(currentLine.slice(0, mid)) <= safeMax) {
              fit = mid;
              lo = mid + 1;
            } else {
              hi = mid - 1;
            }
          }
          pushLine(currentLine.slice(0, fit), false);
          currentLine = currentLine.slice(fit);
        }
      }
    }
    pushLine(currentLine, isFirstVisualLine);
  }
  return result;
}

function measureEditorTypedTextAndCaret(
  card: HTMLElement,
  cardRect: DOMRect,
  cardW: number,
  cardH: number,
): { readonly typedTextZones: SafeZoneRect[]; readonly caretZone: SafeZoneRect | null } {
  const editor =
    card.querySelector<HTMLElement>('[data-testid="composer-editor"]') ||
    card.querySelector<HTMLElement>('[contenteditable="true"]') ||
    card.querySelector<HTMLElement>("textarea");
  if (!editor || !isElementVisible(editor, card)) {
    return { typedTextZones: [], caretZone: null };
  }

  const edRect = editor.getBoundingClientRect();
  if (edRect.width <= 0.5 || edRect.height <= 0.5) {
    return { typedTextZones: [], caretZone: null };
  }

  const padX = 4;
  const padY = 2;

  if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
    const text = editor.value || "";
    if (text.trim().length === 0) {
      return { typedTextZones: [], caretZone: null };
    }
    const cs = getComputedStyle(editor);
    const fontSize = Number.parseFloat(cs.fontSize) || 14;
    const lineHeight = Number.parseFloat(cs.lineHeight) || fontSize * 1.4;
    const paddingLeft = Number.parseFloat(cs.paddingLeft) || 0;
    const paddingRight = Number.parseFloat(cs.paddingRight) || 0;
    const paddingTop = Number.parseFloat(cs.paddingTop) || 0;
    const innerW = Math.max(24, edRect.width - paddingLeft - paddingRight);
    const measureCtx = getMeasureContext();
    if (measureCtx) {
      measureCtx.font =
        cs.font || `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    }

    const wrapped = measureTextareaWrappedLines(text, innerW, measureCtx);
    const typedTextZones: SafeZoneRect[] = [];
    const baseLeft = edRect.left - cardRect.left + paddingLeft;
    const baseTop = edRect.top - cardRect.top + paddingTop;
    for (let i = 0; i < wrapped.length; i++) {
      const seg = wrapped[i];
      if (!seg || seg.width <= 0.5) continue;
      const top = baseTop + i * lineHeight;
      const h = lineHeight + padY * 2;
      const z = clampRectToCard(
        baseLeft + seg.leftOffset - padX,
        top - padY,
        baseLeft + seg.leftOffset + seg.width + padX,
        top + lineHeight + padY,
        Math.min(h * 0.5, 8),
        "text",
        cardW,
        cardH,
      );
      if (z) typedTextZones.push(z);
    }

    let caretZone: SafeZoneRect | null = null;
    if (
      typeof document !== "undefined" &&
      document.activeElement === editor &&
      editor.selectionStart !== null &&
      editor.selectionStart === editor.selectionEnd
    ) {
      const beforeCaret = text.slice(0, editor.selectionStart);
      const caretLines = measureTextareaWrappedLines(beforeCaret, innerW, measureCtx);
      const lineIdx = Math.max(0, caretLines.length - 1);
      const caretSeg = caretLines[lineIdx];
      const caretX = baseLeft + (caretSeg ? caretSeg.lastSegWidth : 0);
      const caretTop = baseTop + lineIdx * lineHeight;
      caretZone = clampRectToCard(
        caretX - 3,
        caretTop - 2,
        caretX + 3,
        caretTop + lineHeight + 2,
        3,
        "text",
        cardW,
        cardH,
      );
    }
    return { typedTextZones, caretZone };
  }

  const rawText = (editor.innerText || editor.textContent || "").trim();
  const inlineChips = Array.from(editor.querySelectorAll<HTMLElement>(INLINE_CHIP_SELECTOR)).filter(
    (chip) => isElementVisible(chip, card),
  );
  if (rawText.length === 0 && inlineChips.length === 0) {
    return { typedTextZones: [], caretZone: null };
  }

  const rawRects = collectTextNodeLineRects(editor, card, cardRect);
  for (const chip of inlineChips) {
    const cr = chip.getBoundingClientRect();
    if (cr.width <= 0.5 || cr.height <= 0.5) continue;
    rawRects.push({
      left: cr.left - cardRect.left,
      top: cr.top - cardRect.top,
      right: cr.right - cardRect.left,
      bottom: cr.bottom - cardRect.top,
    });
  }
  const merged = mergeLineRects(rawRects);
  const typedTextZones: SafeZoneRect[] = [];
  for (const line of merged) {
    const h = line.bottom - line.top + padY * 2;
    const z = clampRectToCard(
      line.left - padX,
      line.top - padY,
      line.right + padX,
      line.bottom + padY,
      Math.min(h * 0.5, 8),
      "text",
      cardW,
      cardH,
    );
    if (z) typedTextZones.push(z);
  }

  let caretZone: SafeZoneRect | null = null;
  if (typeof window !== "undefined" && typeof window.getSelection === "function") {
    try {
      const sel = window.getSelection();
      if (
        sel &&
        sel.rangeCount > 0 &&
        sel.isCollapsed &&
        sel.anchorNode &&
        editor.contains(sel.anchorNode)
      ) {
        const range = sel.getRangeAt(0).cloneRange();
        const clientRects = range.getClientRects();
        let caretRect: DOMRect | null = null;
        if (clientRects.length > 0) {
          const last = clientRects[clientRects.length - 1];
          if (last && last.height > 1) caretRect = last;
        }
        if (!caretRect) {
          const bound = range.getBoundingClientRect();
          if (bound && bound.height > 1) caretRect = bound;
        }
        if (caretRect) {
          const caretX = caretRect.left - cardRect.left;
          const caretTop = caretRect.top - cardRect.top;
          caretZone = clampRectToCard(
            caretX - 3,
            caretTop - 2,
            caretX + 3,
            caretRect.bottom - cardRect.top + 2,
            3,
            "text",
            cardW,
            cardH,
          );
        } else if (typedTextZones.length > 0) {
          const lastLine = typedTextZones[typedTextZones.length - 1];
          if (lastLine) {
            const caretX = lastLine.x + lastLine.w;
            caretZone = clampRectToCard(
              caretX - 3,
              lastLine.y,
              caretX + 3,
              lastLine.y + lastLine.h,
              3,
              "text",
              cardW,
              cardH,
            );
          }
        }
      }
    } catch {
      caretZone = null;
    }
  }

  return { typedTextZones, caretZone };
}

function measureStructuralZones(
  card: HTMLElement,
  cardRect: DOMRect,
  cardW: number,
  cardH: number,
  includeFocusExpansion: boolean,
): SafeZoneRect[] {
  const activeEl =
    includeFocusExpansion && typeof document !== "undefined" ? document.activeElement : null;
  const zones: SafeZoneRect[] = [];
  const controlZones: SafeZoneRect[] = [];
  const seen = new Set<HTMLElement>();

  // 1. Interactive controls (fixed stable padding in frost layout mode so focus never shifts crack topology)
  const controls = card.querySelectorAll<HTMLElement>(INTERACTIVE_CONTROL_SELECTOR);
  for (const el of controls) {
    if (seen.has(el)) continue;
    if (el.closest('[data-testid="holiday-frost-overlay"]')) continue;

    // On desktop, [data-chat-composer-transition-actions="true"] is a flex-1 wrapper
    // whose child controls are measured individually. Skipping non-control wrappers
    // avoids erasing frost in empty footer space between left Attach and right actions.
    if (
      el.hasAttribute("data-chat-composer-transition-actions") &&
      el.tagName !== "BUTTON" &&
      el.getAttribute("role") !== "button" &&
      el.querySelector(
        'button, [role="button"], [role="combobox"], [role="switch"], [role="menuitem"], a[href], input:not([type="hidden"]), select',
      ) !== null
    ) {
      continue;
    }

    if (!isElementVisible(el, card)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0.5 || rect.height <= 0.5) continue;
    const cs = getComputedStyle(el);
    if (isVisuallyHiddenElement(el, rect, cs)) continue;

    seen.add(el);
    const focused = includeFocusExpansion && isElementFocused(el, activeEl);
    const padX = includeFocusExpansion ? (focused ? 9 : 6) : 7;
    const padY = includeFocusExpansion ? (focused ? 8 : 5) : 6;
    const kind: SafeZoneKind = focused ? "focus" : "control";
    const w = rect.width + padX * 2;
    const h = rect.height + padY * 2;
    const capsuleR = Math.min(w * 0.5, h * 0.5);
    const z = clampRectToCard(
      rect.left - cardRect.left - padX,
      rect.top - cardRect.top - padY,
      rect.right - cardRect.left + padX,
      rect.bottom - cardRect.top + padY,
      capsuleR,
      kind,
      cardW,
      cardH,
    );
    if (z) {
      controlZones.push(z);
      zones.push(z);
    }
  }

  // 2. Visible non-empty labels, footer pills, status badges, attachments, secret chips, error banners
  const extras = card.querySelectorAll<HTMLElement>(LABEL_AND_ATTACHMENT_SELECTOR);
  for (const el of extras) {
    if (seen.has(el)) continue;
    if (el.closest('[data-testid="holiday-frost-overlay"]')) continue;
    if (!isElementVisible(el, card)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0.5 || rect.height <= 0.5) continue;
    const cs = getComputedStyle(el);
    if (isVisuallyHiddenElement(el, rect, cs)) continue;

    const isSpanOrP = el.tagName === "SPAN" || el.tagName === "P";
    const isStatusOrAlert =
      el.getAttribute("role") === "status" || el.getAttribute("role") === "alert";
    const text = (el.textContent || "").trim();
    if ((isSpanOrP || isStatusOrAlert) && text.length === 0) continue;

    const relLeft = rect.left - cardRect.left;
    const relTop = rect.top - cardRect.top;
    const rawZone = clampRectToCard(
      relLeft,
      relTop,
      relLeft + rect.width,
      relTop + rect.height,
      6,
      "attachment",
      cardW,
      cardH,
    );
    if (rawZone && rectContainedInAny(rawZone, controlZones, 2)) continue;

    seen.add(el);
    const padX = 6;
    const padY = 4;
    const h = rect.height + padY * 2;
    const z = clampRectToCard(
      relLeft - padX,
      relTop - padY,
      relLeft + rect.width + padX,
      relTop + rect.height + padY,
      Math.min(h * 0.5, 10),
      "attachment",
      cardW,
      cardH,
    );
    if (z) zones.push(z);
  }

  return zones;
}

/**
 * Measures winter frost layout with structural safe zones completely decoupled from
 * transient focus padding, placeholder text, typed lines, and caret position.
 */
export function measureComposerFrostLayout(card: HTMLElement): ComposerFrostLayout {
  const cardRect = card.getBoundingClientRect();
  const cardW = cardRect.width;
  const cardH = cardRect.height;
  if (cardW <= 1 || cardH <= 1) {
    return { structuralZones: [], typedTextZones: [], placeholderZones: [], caretZone: null };
  }
  const structuralZones = measureStructuralZones(card, cardRect, cardW, cardH, false);
  const { typedTextZones, caretZone } = measureEditorTypedTextAndCaret(
    card,
    cardRect,
    cardW,
    cardH,
  );
  const placeholderZones =
    typedTextZones.length === 0 ? measureEditorTextZones(card, cardRect, cardW, cardH) : [];
  return { structuralZones, typedTextZones, placeholderZones, caretZone };
}

/**
 * Measures all visible interactive controls, focus rings, footer pills/badges,
 * attachments, validation banners, and prompt/placeholder text inside `card`.
 */
export function measureComposerSafeZones(card: HTMLElement): SafeZoneRect[] {
  const cardRect = card.getBoundingClientRect();
  const cardW = cardRect.width;
  const cardH = cardRect.height;
  if (cardW <= 1 || cardH <= 1) return [];

  const zones = measureStructuralZones(card, cardRect, cardW, cardH, true);

  // 3. Prompt text & placeholder
  const textZones = measureEditorTextZones(card, cardRect, cardW, cardH);
  for (const z of textZones) {
    zones.push(z);
  }

  return zones;
}
