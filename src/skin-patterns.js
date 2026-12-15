import * as T from "./three.js";
import { hash } from "./materials.js";
import { fitSquareRGBA } from "./texture-limits.js";

// SKYCHROME v3.4.0 procedural skin patterns (no downloaded assets).
//
// skinPatternTexture(paint) -> DataTexture | null
//   paint.pattern = { type, colors: [hex, ...] }
//   type: "camo" | "desert-camo" | "arctic-camo" | "naval" | "aggressor" |
//         "stealth" | "polished" | "tiger"
// Returns a 4096x4096 sRGB, repeat-wrapped, mipmapped texture with the
// pattern colours baked in, plus panel seams, double rivet rows, screws,
// access hatches, stencils, roundels/stripes, walkway and anti-glare areas,
// weathering streaks, paint chips and edge wear — so a patterned jet keeps
// the same surface detail as the plain airframe maps. Use it as the material
// `map` with material.color set to white (colours are absolute, unlike the
// near-white multiplier in airframeTextures().panels). Pair it with the
// airframe panelNormal / orm for relief and finish.
//
// Colours fall back to paint.body / paint.accent and per-type defaults;
// missing or invalid pattern/type returns null. Textures are cached by
// paint.id (or by type+colours when no id is given). Per-skin generation
// time is recorded in texture.userData.generationMs and in the exported
// patternGenerationMs map (keyed the same way as the cache).

export const SKIN_PATTERN_SIZE = 4096;
export const SKIN_PATTERN_TYPES = [
  "camo",
  "desert-camo",
  "arctic-camo",
  "naval",
  "aggressor",
  "stealth",
  "polished",
  "tiger",
];
export const patternGenerationMs = new Map();

const SIZE = SKIN_PATTERN_SIZE;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => {
  const t0 = (x - a) / (b - a);
  const t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0;
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
const tint = (c, f) => mix3(c, [255, 255, 255], f);

function parseColor(value) {
  if (typeof value === "number" && Number.isFinite(value))
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  if (Array.isArray(value) && value.length >= 3)
    return value.slice(0, 3).map((v) => Math.max(0, Math.min(255, +v || 0)));
  if (typeof value === "string") {
    const m = value.trim().match(/^#?([0-9a-f]{6})$/i);
    if (m) {
      const n = parseInt(m[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const m3 = value.trim().match(/^#([0-9a-f]{3})$/i);
    if (m3) return [...m3[1]].map((ch) => parseInt(ch + ch, 16));
  }
  return null;
}

// Per-type default palettes, used when pattern.colors is missing/short.
// Provided colours always win; defaults only pad the palette.
const DEFAULTS = {
  camo: ["#5a6b4a", "#3d4a33", "#7a8464", "#2e3826"],
  "desert-camo": ["#c2a878", "#a97e4f", "#8a6238", "#e0c898"],
  "arctic-camo": ["#e8eef2", "#c3d2dc", "#93a9ba", "#f7fafc"],
  naval: ["#7d8b96", "#4c5a66", "#d8dee2", "#33404a"],
  aggressor: ["#5b6b52", "#37402f", "#9aa578", "#22271e"],
  stealth: ["#17191c", "#1f2226", "#121417", "#2a2e33"],
  polished: ["#c9ced2", "#aeb6bc", "#dde2e6", "#8f979e"],
  tiger: ["#b9bdc0", "#1c1e20", "#e07b2a", "#8f959a"],
};

function paletteFor(paint, type) {
  const given = (Array.isArray(paint.pattern.colors)
    ? paint.pattern.colors
    : []
  )
    .map(parseColor)
    .filter(Boolean);
  const body = parseColor(paint.body);
  const accent = parseColor(paint.accent);
  const defaults = DEFAULTS[type].map(parseColor);
  const colors = [...given];
  if (!colors.length && body) {
    // No explicit pattern colours: derive a coherent palette from the body
    // colour (accent stays reserved for cheatlines/markings).
    if (type === "stealth")
      colors.push(shade(body, 0.16), shade(body, 0.24), shade(body, 0.1), shade(body, 0.34));
    else if (type === "polished")
      colors.push(tint(body, 0.55), tint(body, 0.32), tint(body, 0.75), shade(body, 0.72));
    else if (type === "tiger")
      colors.push(body, shade(body, 0.22), accent || tint(body, 0.4), shade(body, 0.7));
    else if (type === "naval")
      colors.push(body, shade(body, 0.58), tint(body, 0.45), shade(body, 0.38));
    else
      colors.push(body, shade(body, 0.66), tint(body, 0.3), shade(body, 0.42));
  }
  if (colors.length === 1 && accent) colors.push(accent);
  for (const d of defaults) {
    if (colors.length >= 4) break;
    colors.push(d);
  }
  // Pad by shading/tinting what we have so every generator sees 4 colours.
  while (colors.length < 4)
    colors.push(
      colors.length % 2
        ? shade(colors[0], 0.72)
        : tint(colors[0], 0.28),
    );
  return { colors, accent: accent || colors[2] };
}

// Periodic value-noise grids + column samplers (same approach as
// airframe-textures.js, kept local so this module stays self-contained).
function makeGrid(period, seed) {
  const g = new Float32Array(period * period);
  for (let y = 0; y < period; y++)
    for (let x = 0; x < period; x++) g[y * period + x] = hash(x, y, seed);
  return g;
}
function columnSampler(period, size) {
  const i0 = new Int32Array(size),
    i1 = new Int32Array(size),
    fx = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const u = (x * period) / size,
      iu = Math.floor(u),
      f = u - iu;
    i0[x] = iu % period;
    i1[x] = (iu + 1) % period;
    fx[x] = f * f * (3 - 2 * f);
  }
  return { i0, i1, fx };
}
// Expand a periodic grid horizontally to full width (grid-height rows
// kept) so sampling is one vertical lerp with no per-pixel function calls.
function expandGrid(g, period, size) {
  const cols = columnSampler(period, size);
  const out = new Float32Array(period * size);
  for (let gy = 0; gy < period; gy++) {
    const src = gy * period,
      dst = gy * size;
    for (let x = 0; x < size; x++) {
      const f = cols.fx[x];
      out[dst + x] =
        g[src + cols.i0[x]] + (g[src + cols.i1[x]] - g[src + cols.i0[x]]) * f;
    }
  }
  return out;
}
function expandedRow(period, size, y) {
  const v = (y * period) / size,
    iv = Math.floor(v),
    f = v - iv;
  return {
    r0: (iv % period) * size,
    r1: ((iv + 1) % period) * size,
    fy: f * f * (3 - 2 * f),
  };
}

// Shared noise fields, generated once and reused by every skin.
let shared;
function sharedFields() {
  if (shared) return shared;
  const grain = new Uint8Array(2048 * 2048);
  for (let y = 0; y < 2048; y++)
    for (let x = 0; x < 2048; x++) grain[y * 2048 + x] = hash(x, y, 501) * 255;
  shared = {
    grain,
    blobA: expandGrid(makeGrid(5, 511), 5, SIZE),
    blobB: expandGrid(makeGrid(13, 512), 13, SIZE),
    blobC: expandGrid(makeGrid(37, 513), 37, SIZE),
    fine: expandGrid(makeGrid(256, 514), 256, SIZE),
  };
  return shared;
}

// Panel layout at 4096 (same proportions as the airframe layout).
const BANDS = [
  { y0: 0, h: 512, w: 1024, off: 0 },
  { y0: 512, h: 768, w: 512, off: 256 },
  { y0: 1280, h: 384, w: 2048, off: 0 },
  { y0: 1664, h: 896, w: 1024, off: 512 },
  { y0: 2560, h: 640, w: 512, off: 128 },
  { y0: 3200, h: 896, w: 1024, off: 0 },
];

// Skin render loop as its own function so the JIT can optimise it
// independently of palette/cache setup.
function renderSkin(ctx) {
  const {
    data32, RS, GS, BS, AS, colors, accent, c0, c1, c2, c3,
    isCamo, isDesert, isArctic, isNaval, isAggressor, isStealth, isPolished,
    markedScheme, seamDarken, camoEdge, camoScale, darkMarking, lightMarking,
    type, fBlobA, fBlobB, fBlobC, fFine, fGrain,
  } = ctx;
const panelsByBand = BANDS.map((band, bi) =>
  Array.from({ length: SIZE / band.w }, (_, panelIndex) => {
    const ph1 = hash(panelIndex, bi, 601),
      ph2 = hash(panelIndex, bi, 602),
      ph3 = hash(panelIndex, bi, 603);
    return {
      ph1,
      ph2,
      panelTone:
        type === "polished"
          ? 0.82 + ph1 * 0.36
          : type === "stealth"
            ? 0.86 + ph1 * 0.3
            : 0.96 + ph1 * 0.08,
      hatch:
        ph2 > 0.3
          ? {
              x: 36 + ph3 * band.w * 0.4,
              y: 40 + ph1 * band.h * 0.32,
              w: Math.min(80 + ph2 * 90, band.w * 0.5),
              h: Math.min(56 + ph3 * 64, band.h * 0.45),
            }
          : null,
      stencil:
        ph3 > 0.5
          ? {
              x: 32 + ph1 * band.w * 0.45,
              y: band.h * (0.58 + ph2 * 0.22),
              bits: Array.from({ length: 16 }, (_, i) =>
                Math.floor(hash(panelIndex * 17 + i, bi, 604) * 128),
              ),
            }
          : null,
    };
  }),
);
const navalSin = new Float32Array(SIZE);
for (let x = 0; x < SIZE; x++)
  navalSin[x] = Math.sin((x / SIZE) * Math.PI * 4) * 0.02;

for (let bi = 0; bi < BANDS.length; bi++) {
  const band = BANDS[bi];
  const { w, h, off } = band;
  const invW = 1 / w,
    invH = 1 / h;
  const count = SIZE / w;
  for (let py = 0; py < h; py++) {
    const y = band.y0 + py;
    const v = y / SIZE;
    const edgeY = Math.min(py, h - 1 - py);
    const rivetDy = Math.min(
      Math.abs(py - 30),
      Math.abs(py - 58),
      Math.abs(py - (h - 31)),
      Math.abs(py - (h - 59)),
    );
    const rA = expandedRow(5, SIZE, y),
      rB = expandedRow(13, SIZE, y),
      rC = expandedRow(37, SIZE, y),
      rFine = expandedRow(256, SIZE, y);
    const grainRow = (y & 2047) << 11;
    let x = 0,
      o = y * SIZE;
    while (x < SIZE) {
      const pxStart = (x + off) % w;
      const panelIndex = Math.floor((x + off) / w) % count;
      const segLen = Math.min(w - pxStart, SIZE - x);
      const panel = panelsByBand[bi][panelIndex];
      const { ph1, ph2, panelTone, hatch, stencil } = panel;
      const inHatchY = hatch && py >= hatch.y - 2 && py <= hatch.y + hatch.h + 2;
      const inStencilY = stencil && py >= stencil.y && py < stencil.y + 22;
      const walkwayY = ph1 > 0.9 && py > h * 0.44 && py < h * 0.57;
      for (let s = 0; s < segLen; s++, x++, o++) {
        const px = pxStart + s;
        const u = x / SIZE;
        const edgeX = px < w - 1 - px ? px : w - 1 - px;
        const edge = edgeX < edgeY ? edgeX : edgeY;

        const aA = fBlobA[rA.r0 + x],
          nA = aA + (fBlobA[rA.r1 + x] - aA) * rA.fy;
        const aB = fBlobB[rB.r0 + x],
          nB = aB + (fBlobB[rB.r1 + x] - aB) * rB.fy;
        const aC = fBlobC[rC.r0 + x],
          nC = aC + (fBlobC[rC.r1 + x] - aC) * rC.fy;
        const blob = (nA * 0.52 + nB * 0.33 + nC * 0.15) * camoScale +
          (1 - camoScale) * 0.5;
        const aF = fFine[rFine.r0 + x],
          fine = aF + (fFine[rFine.r1 + x] - aF) * rFine.fy;
        const grain = fGrain[grainRow | (x & 2047)];

        // ---------- base pattern colour (scalar, no allocations) ----------
        let r, g, b;
        if (isCamo) {
          // Organic multi-colour blobs: thresholded fbm with a second,
          // offset field for the darkest patches so shapes interlock.
          const t1 = smooth(0.46 - camoEdge, 0.46 + camoEdge, blob);
          const t2 = smooth(0.62 - camoEdge, 0.62 + camoEdge, blob * 0.72 + nB * 0.28);
          const t3 = smooth(0.34 - camoEdge, 0.34 + camoEdge, blob * 0.6 + nA * 0.4);
          r = c0[0] + (c2[0] - c0[0]) * t3;
          g = c0[1] + (c2[1] - c0[1]) * t3;
          b = c0[2] + (c2[2] - c0[2]) * t3;
          r += (c1[0] - r) * t1;
          g += (c1[1] - g) * t1;
          b += (c1[2] - b) * t1;
          const t2a = t2 * 0.92;
          r += (c3[0] - r) * t2a;
          g += (c3[1] - g) * t2a;
          b += (c3[2] - b) * t2a;
          if (isDesert) {
            const dust = smooth(0.72, 0.95, fine) * 0.35;
            r += (255 - r) * dust * 0.35;
            g += (255 - g) * dust * 0.35;
            b += (255 - b) * dust * 0.35;
          }
          if (isArctic) {
            const shadow = smooth(0.68, 0.92, nC) * 0.22;
            r += (168 - r) * shadow;
            g += (188 - g) * shadow;
            b += (204 - b) * shadow;
          }
        } else if (isNaval) {
          // Two-tone with a soft, wavy demarcation + accent cheatline.
          const demark = 0.52 + (nA - 0.5) * 0.16 + navalSin[x];
          const below = smooth(demark - 0.012, demark + 0.012, v);
          r = c0[0] + (c1[0] - c0[0]) * below;
          g = c0[1] + (c1[1] - c0[1]) * below;
          b = c0[2] + (c1[2] - c0[2]) * below;
          const stripe = (1 - smooth(0.006, 0.016, Math.abs(v - demark + 0.045))) * 0.9;
          r += (accent[0] - r) * stripe;
          g += (accent[1] - g) * stripe;
          b += (accent[2] - b) * stripe;
          const fade = smooth(0.7, 0.95, fine) * 0.12;
          r += (c2[0] - r) * fade;
          g += (c2[1] - g) * fade;
          b += (c2[2] - b) * fade;
        } else if (isAggressor) {
          // Splinter camouflage: two rotated, quantised sawtooth fields
          // (integer frequencies, so the shards tile seamlessly) cut by
          // a hard diagonal band.
          const warp = (nB - 0.5) * 0.34;
          const raw1 = u * 4 + v * 2 + warp;
          const a1 = raw1 - Math.floor(raw1);
          const raw2 = v * 4 - u * 2 - warp;
          const a2 = raw2 - Math.floor(raw2);
          const shard = (a1 < 0.52 ? 0 : 1) + (a2 < 0.48 ? 0 : 2);
          let col = colors[shard];
          if (blob > 0.68) col = c1;
          const rawBand = u * 2 + v + warp * 0.4;
          const bandT = rawBand - Math.floor(rawBand);
          if (bandT > 0.87) col = c3;
          const fade = 1 - smooth(0.75, 0.98, fine) * 0.05;
          r = col[0] * fade;
          g = col[1] * fade;
          b = col[2] * fade;
        } else if (isStealth) {
          // Near-black faceted panels: per-panel shade + diagonal facet
          // split + RAM-tape seams (wider, slightly lighter).
          const facet = px * invW + py * invH > 1 ? 1.07 : 0.94;
          const baseShade = panelTone * facet;
          r = c0[0] * baseShade;
          g = c0[1] * baseShade;
          b = c0[2] * baseShade;
          const blend1 = smooth(0.55, 0.9, blob) * 0.5;
          r += (c1[0] - r) * blend1;
          g += (c1[1] - g) * blend1;
          b += (c1[2] - b) * blend1;
          const blend3 = smooth(0.78, 0.97, fine) * 0.18;
          r += (c3[0] - r) * blend3;
          g += (c3[1] - g) * blend3;
          b += (c3[2] - b) * blend3;
        } else if (isPolished) {
          // Bare metal: strong per-panel tone, brushed grain, oxidation
          // blotches, accent cheatline.
          const brush = (fGrain[grainRow | ((x >> 3) & 2047)] - 128) * 0.09;
          const blend = smooth(0.35, 0.75, blob);
          r = (c0[0] + (c1[0] - c0[0]) * blend) * panelTone + brush;
          g = (c0[1] + (c1[1] - c0[1]) * blend) * panelTone + brush;
          b = (c0[2] + (c1[2] - c0[2]) * blend) * panelTone + brush + 2;
          const oxid = smooth(0.66, 0.92, nB) * 0.28;
          r += (c3[0] - r) * oxid;
          g += (c3[1] - g) * oxid;
          b += (c3[2] - b) * oxid;
          const cheat = (1 - smooth(0.008, 0.02, Math.abs(v - 0.47))) * 0.92;
          r += (accent[0] - r) * cheat;
          g += (accent[1] - g) * cheat;
          b += (accent[2] - b) * cheat;
        } else {
          // tiger: warped, tapered stripes over the base colour.
          const warp = (blob - 0.5) * 0.34 + (nC - 0.5) * 0.08;
          const rawPhase = u * 7 + v * 2 + warp;
          const phase = rawPhase - Math.floor(rawPhase);
          const width = 0.08 + 0.15 * nA;
          const stripe = clamp01(
            smooth(width + 0.035, width - 0.01, Math.abs(phase - 0.5)) *
              smooth(0.3, 0.52, blob + 0.18) *
              1.5,
          );
          r = c0[0] + (c1[0] - c0[0]) * stripe;
          g = c0[1] + (c1[1] - c0[1]) * stripe;
          b = c0[2] + (c1[2] - c0[2]) * stripe;
          const fade = smooth(0.72, 0.95, fine) * 0.15;
          r += (c3[0] - r) * fade;
          g += (c3[1] - g) * fade;
          b += (c3[2] - b) * fade;
          const accentBand = (1 - smooth(0.006, 0.014, Math.abs(v - 0.9))) * 0.85;
          r += (accent[0] - r) * accentBand;
          g += (accent[1] - g) * accentBand;
          b += (accent[2] - b) * accentBand;
        }

        // ---------- surface detail overlay ----------
        if (!isStealth && !isPolished) {
          r *= panelTone;
          g *= panelTone;
          b *= panelTone;
        }
        // Weathering: mottling, grime near seams, dirt streaks.
        const mottle = 0.92 + fine * 0.16;
        const seam = edge < 3.2 ? 1 : edge < 9 ? (9 - edge) / 5.8 : 0;
        const grimeEdgeT = edge < 68 ? 1 - edge * 0.014706 : 0;
        const streak = smooth(0.62, 0.92, nC * 0.6 + fine * 0.4) * 0.16;
        let darken =
          seam * seamDarken +
          grimeEdgeT * grimeEdgeT * 0.14 +
          streak +
          (blob - 0.5) * 0.07;
        // Rivets (double rows) and screws.
        let rivet = 0;
        if (rivetDy < 7) {
          const dx = ((px + 36) % 72) - 36;
          const d2 = dx * dx + rivetDy * rivetDy;
          if (d2 < 36) rivet = 1 - d2 / 36;
        }
        if (edgeX > 22 && edgeX < 68) {
          const dxv =
            px < 68
              ? Math.abs(px - (px < 44 ? 30 : 58))
              : Math.abs(px - (px < w - 45 ? w - 59 : w - 31));
          if (dxv < 7) {
            const dy = ((py + 36) % 72) - 36;
            const d2 = dxv * dxv + dy * dy;
            if (d2 < 36) rivet = Math.max(rivet, 1 - d2 / 36);
          }
        }
        darken += rivet * 0.13;
        // Access hatch outline + handle.
        if (inHatchY && px >= hatch.x - 2 && px <= hatch.x + hatch.w + 2) {
          const dIn = Math.min(
            px - hatch.x,
            hatch.x + hatch.w - px,
            py - hatch.y,
            hatch.y + hatch.h - py,
          );
          if (dIn >= -2 && dIn < 2) darken += 0.26;
          else if (dIn >= 2) darken += 0.03;
          if (
            Math.abs(px - (hatch.x + hatch.w / 2)) < 17 &&
            Math.abs(py - (hatch.y + hatch.h / 2)) < 4
          )
            darken += 0.3;
        }
        // Walkway (dark anti-slip band with dot grid) and anti-glare
        // panel area (matte dark region in the top band).
        if (walkwayY) {
          const dot = px % 17 < 3 && py % 17 < 3 ? 0.16 : 0;
          r = mix(r, 34, 0.55);
          g = mix(g, 36, 0.55);
          b = mix(b, 38, 0.55);
          darken += dot;
        }
        if (bi === 0 && py > h * 0.55 && ph2 > 0.45) {
          const ag = smooth(h * 0.55, h * 0.72, py) * 0.78;
          r = mix(r, 26, ag);
          g = mix(g, 28, ag);
          b = mix(b, 30, ag);
        }
        r = r * mottle * (1 - darken) + (grain - 128) * 0.05;
        g = g * mottle * (1 - darken) + (grain - 128) * 0.05;
        b = b * mottle * (1 - darken) + (grain - 128) * 0.05;

        // Stencil glyphs (contrast chosen against pattern darkness).
        if (inStencilY && px >= stencil.x && px < stencil.x + 8 * 9) {
          const colI = ((px - stencil.x) / 9) | 0;
          const gx = (px - stencil.x) % 9,
            gy = py - stencil.y;
          if (gx >= 2 && gx < 8 && gy >= 2 && gy < 13) {
            const bits = stencil.bits[colI];
            const seg =
              gy < 4 ? 0 : gy > 10 ? 6 : gy > 6 && gy < 9 ? 3 : gx < 5 ? (gy < 7 ? 1 : 4) : gy < 7 ? 2 : 5;
            if (bits & (1 << seg)) {
              const lum = (r + g + b) / 3;
              const ink = lum > 110 ? darkMarking : lightMarking;
              r = mix(r, ink[0], 0.82);
              g = mix(g, ink[1], 0.82);
              b = mix(b, ink[2], 0.82);
            }
          }
        }
        // Roundels + tail band on marked schemes.
        if (markedScheme) {
          const dx = x - 1024,
            dy = y - 1024;
          if (dx > -144 && dx < 144 && dy > -144 && dy < 144) {
            const rr = Math.sqrt(dx * dx + dy * dy);
            if (rr < 128) {
              const ringR = rr > 92 || rr <= 48 ? accent[0] : 238;
              const ringG = rr > 92 || rr <= 48 ? accent[1] : 240;
              const ringB = rr > 92 || rr <= 48 ? accent[2] : 242;
              r = mix(r, ringR, 0.88);
              g = mix(g, ringG, 0.88);
              b = mix(b, ringB, 0.88);
            }
          }
          if (x > 3632 && x < 3824) {
            const bandCol = (y >> 7) & 1 ? accent : darkMarking;
            r = mix(r, bandCol[0], 0.85);
            g = mix(g, bandCol[1], 0.85);
            b = mix(b, bandCol[2], 0.85);
          }
        }
        if (isStealth) {
          // Low-visibility outline roundel.
          const dx = x - 1024,
            dy = y - 1024;
          if (dx > -144 && dx < 144 && dy > -144 && dy < 144) {
            const rr = Math.sqrt(dx * dx + dy * dy);
            if (rr < 128 && rr > 108) {
              r = mix(r, lightMarking[0], 0.55);
              g = mix(g, lightMarking[1], 0.55);
              b = mix(b, lightMarking[2], 0.55);
            }
          }
        }
        // Paint chips revealing primer/metal, clustered by the fine
        // field and concentrated near panel edges; edge wear lightens.
        const chipFieldV = fine * 0.65 + nC * 0.35 + (grain / 255) * 0.12;
        const chipT = 0.94 - (edge < 18 ? (18 - edge) * 0.008 : 0);
        if (chipFieldV > chipT && !isPolished) {
          const amt = clamp01((chipFieldV - chipT) * 9);
          const core = grain > 140;
          const chipCol = core ? [188, 193, 198] : [156, 142, 120];
          r = mix(r, chipCol[0], amt * 0.9);
          g = mix(g, chipCol[1], amt * 0.9);
          b = mix(b, chipCol[2], amt * 0.9);
        }
        if (edge < 14) {
          const wear = (1 - edge * 0.0714285) * 0.16 * smooth(0.45, 0.8, fine);
          r = mix(r, 205, wear);
          g = mix(g, 209, wear);
          b = mix(b, 212, wear);
        }

        const ri = r < 0 ? 0 : r > 255 ? 255 : r | 0;
        const gi = g < 0 ? 0 : g > 255 ? 255 : g | 0;
        const bi2 = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        data32[o] = (255 << AS) | (bi2 << BS) | (gi << GS) | (ri << RS);
      }
    }
  }
}

}

const cache = new Map();

export function skinPatternTexture(paint) {
  if (!paint || typeof paint !== "object") return null;
  const pattern = paint.pattern;
  if (!pattern || typeof pattern !== "object") return null;
  const type = pattern.type;
  if (!SKIN_PATTERN_TYPES.includes(type)) return null;

  const key =
    paint.id != null
      ? String(paint.id)
      : `${type}|${JSON.stringify(pattern.colors || [])}|${paint.body || ""}|${paint.accent || ""}`;
  if (cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit); // LRU touch
    return hit;
  }

  const started = performance.now();
  const { colors, accent } = paletteFor(paint, type);
  const [c0, c1, c2, c3] = colors;
  const F = sharedFields();
  const fBlobA = F.blobA,
    fBlobB = F.blobB,
    fBlobC = F.blobC,
    fFine = F.fine,
    fGrain = F.grain;
  const data = new Uint8Array(SIZE * SIZE * 4);
  const data32 = new Uint32Array(data.buffer);
  const littleEndian =
    new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 4;
  const RS = littleEndian ? 0 : 24,
    GS = littleEndian ? 8 : 16,
    BS = littleEndian ? 16 : 8,
    AS = littleEndian ? 24 : 0;

  // Per-type generator parameters.
  const isCamo = type === "camo" || type === "desert-camo" || type === "arctic-camo";
  const camoEdge =
    type === "arctic-camo" ? 0.09 : type === "desert-camo" ? 0.035 : 0.05;
  const camoScale = type === "arctic-camo" ? 0.72 : type === "desert-camo" ? 0.88 : 1;
  const isStealth = type === "stealth";
  const isPolished = type === "polished";
  const isDesert = type === "desert-camo";
  const isArctic = type === "arctic-camo";
  const isNaval = type === "naval";
  const isAggressor = type === "aggressor";
  const markedScheme =
    isNaval || isAggressor || type === "tiger" || isPolished;
  const seamDarken = isStealth ? -0.1 : 0.34;
  const darkMarking =
    type === "stealth" ? tint(c0, 0.35) : shade(c0, 0.32);
  const lightMarking = type === "stealth" ? tint(c0, 0.22) : tint(c0, 0.72);

  // Panel properties hoisted out of the pixel loop (computed once).
  renderSkin({
    data32, RS, GS, BS, AS, colors, accent, c0, c1, c2, c3,
    isCamo, isDesert, isArctic, isNaval, isAggressor, isStealth, isPolished,
    markedScheme, seamDarken, camoEdge, camoScale, darkMarking, lightMarking,
    type, fBlobA, fBlobB, fBlobC, fFine, fGrain,
  });

  const fitted = fitSquareRGBA(data, SIZE, { srgb: true });
  const texture = new T.DataTexture(fitted.data, fitted.size, fitted.size);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16;
  texture.colorSpace = T.SRGBColorSpace;
  texture.needsUpdate = true;
  const generationMs = Math.round(performance.now() - started);
  texture.userData.generationMs = generationMs;
  texture.userData.patternType = type;
  patternGenerationMs.set(key, generationMs);
  cache.set(key, texture);
  // v3.8.0: cap the cache — each 4096 skin is ~85 MiB with mips, so
  // browsing every finish must not retain gigabytes. Evicted textures
  // are disposed; a jet still wearing one keeps its GPU upload until
  // the material changes, and re-selecting regenerates it.
  while (cache.size > 4) {
    const oldest = cache.keys().next().value;
    cache.get(oldest)?.dispose?.();
    cache.delete(oldest);
    patternGenerationMs.delete(oldest);
  }
  return texture;
}
