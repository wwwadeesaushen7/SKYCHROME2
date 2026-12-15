import * as T from "./three.js";
import { hash } from "./materials.js";
import { fitSquareRGBA } from "./texture-limits.js";

// SKYCHROME v3.4.0 airframe skin maps (all procedural, seamless tiling).
//
//   panels       4096x4096 sRGB  near-white albedo multiplier: panel tone
//                variation, seams, double rivet rows, screws, access
//                hatches, stencils/markings, weathering, rain/oil streaks,
//                exhaust soot, clustered paint chips, edge wear, brushed
//                grain, carbon-weave panels, scratches, walkways.
//   panelNormal  4096x4096 linear tangent-space normal derived (Sobel) from
//                the same height field that drives albedo/ORM, so grooves,
//                rivets, chips and weave line up across all three maps.
//   orm          4096x4096 linear packed ORM: R = ambient occlusion,
//                G = roughness, B = metalness. `paintRoughness` is the same
//                texture object (back-compat alias), so it can be assigned
//                to aoMap / roughnessMap / metalnessMap simultaneously.
//
// ORM is authored in absolute terms: assign it with material.roughness = 1
// and material.metalness = 1 to get the intended finish (paint ~0.45 rough /
// ~0.18 metal, grime & soot rough and dielectric, chipped bare metal
// ~0.32 rough / ~0.94 metal, primer rough and dielectric, oil streaks
// smooth). aoMap in three r180 samples the material's default UV channel,
// so no second UV set is required.
//
// Performance: soft weathering is synthesised once into a 1024 field and
// bilinearly upsampled; chips/scratches live in 2048 fields; the 4096 loop
// is panel-segment based (per-panel properties are hoisted) with precomputed
// sampler index arrays and no per-pixel hash storms. Generation is measured
// into `generationMs`.

const SIZE = 4096;
const ORM_SIZE = 4096;
const FIELD = 2048; // weathering field resolution (v3.8: was 1024, upsampled 4x = soft grime)
const DETAIL = 2048; // chip / scratch field resolution

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => {
  const t0 = (x - a) / (b - a);
  const t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0;
  return t * t * (3 - 2 * t);
};

// Periodic value-noise grid, period x period, values in [0, 1).
function makeGrid(period, seed) {
  const g = new Float32Array(period * period);
  for (let y = 0; y < period; y++)
    for (let x = 0; x < period; x++) g[y * period + x] = hash(x, y, seed);
  return g;
}
// Rectangular periodic grid (for anisotropic streak noise).
function makeGridWH(w, h, seed) {
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) g[y * w + x] = hash(x, y, seed);
  return g;
}
// Precomputed column sampler for a periodic grid stretched over `size` px.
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
// Bilinear sample of a square periodic grid at column x of the output.
function sampleGrid(g, cols, x, row) {
  const f = cols.fx[x],
    i0 = cols.i0[x],
    i1 = cols.i1[x];
  const a = g[row.r0 + i0] + (g[row.r0 + i1] - g[row.r0 + i0]) * f;
  const b = g[row.r1 + i0] + (g[row.r1 + i1] - g[row.r1 + i0]) * f;
  return a + (b - a) * row.fy;
}

// Expand a periodic grid horizontally to full output width (grid-height
// rows kept), so sampling is a single vertical lerp: 2 reads, no calls.
function expandGrid(g, period, size) {
  const cols = columnSampler(period, size);
  const out = new Float32Array(period * size);
  for (let gy = 0; gy < period; gy++) {
    const src = gy * period,
      dst = gy * size;
    for (let x = 0; x < size; x++) {
      const f = cols.fx[x];
      out[dst + x] = g[src + cols.i0[x]] + (g[src + cols.i1[x]] - g[src + cols.i0[x]]) * f;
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

// Soft weathering field, 1024x1024 interleaved RGBA floats, stored as
// precombined coefficients so the 4096 loop needs no per-channel maths:
//   R tone mottling 0..1, G albedo darkening (grime+streaks+oil) / 95,
//   B roughness delta (grime/streaks rough, oil smooth) mapped from
//     [-55, 120], A AO delta (grime/streaks) / 45.
function weatherField() {
  const out = new Float32Array(FIELD * FIELD * 4);
  const fields = [
    [6, 101], [24, 102], [96, 103], // tone
    [9, 111], [41, 112], [160, 113], // grime
    [13, 131], [57, 132], // oil
  ].map(([p, seed]) => ({ p, g: expandGrid(makeGrid(p, seed), p, FIELD) }));
  const [g0, g1, g2, g3, g4, g5, g6, g7] = fields.map((f) => f.g);
  const streakGrid = makeGridWH(190, 9, 121); // tall cells -> vertical streaks
  const streakFine = makeGridWH(420, 14, 122);
  const cStreak = columnSampler(190, FIELD),
    cStreakFine = columnSampler(420, FIELD);
  for (let y = 0; y < FIELD; y++) {
    const rows = fields.map(({ p }) => expandedRow(p, FIELD, y));
    const [r0, r1, r2, r3, r4, r5, r6, r7] = rows;
    const streakRow = (periodY, width) => {
      const v = (y * periodY) / FIELD,
        iv = Math.floor(v),
        f = v - iv;
      return {
        r0: (iv % periodY) * width,
        r1: ((iv + 1) % periodY) * width,
        fy: f * f * (3 - 2 * f),
      };
    };
    const rStreak = streakRow(9, 190),
      rStreakFine = streakRow(14, 420);
    let o = y * FIELD * 4;
    for (let x = 0; x < FIELD; x++, o += 4) {
      let a = g0[r0.r0 + x];
      const v0 = a + (g0[r0.r1 + x] - a) * r0.fy;
      a = g1[r1.r0 + x];
      const v1 = a + (g1[r1.r1 + x] - a) * r1.fy;
      a = g2[r2.r0 + x];
      const v2 = a + (g2[r2.r1 + x] - a) * r2.fy;
      a = g3[r3.r0 + x];
      const v3 = a + (g3[r3.r1 + x] - a) * r3.fy;
      a = g4[r4.r0 + x];
      const v4 = a + (g4[r4.r1 + x] - a) * r4.fy;
      a = g5[r5.r0 + x];
      const v5 = a + (g5[r5.r1 + x] - a) * r5.fy;
      a = g6[r6.r0 + x];
      const v6 = a + (g6[r6.r1 + x] - a) * r6.fy;
      a = g7[r7.r0 + x];
      const v7 = a + (g7[r7.r1 + x] - a) * r7.fy;
      out[o] = v0 * 0.44 + v1 * 0.33 + v2 * 0.23;
      const grime = smooth(0.38, 0.92, v3 * 0.45 + v4 * 0.35 + v5 * 0.2);
      const streakRaw =
        sampleGrid(streakGrid, cStreak, x, rStreak) * 0.68 +
        sampleGrid(streakFine, cStreakFine, x, rStreakFine) * 0.32;
      const streak = smooth(0.52, 0.88, streakRaw);
      const oil = smooth(0.55, 0.9, v6 * 0.62 + v7 * 0.38);
      const dirtStreak = streak * (0.35 + grime * 0.65);
      out[o + 1] = clamp01((grime * 30 + dirtStreak * 30 + oil * 20) / 95);
      out[o + 2] = clamp01((grime * 62 + dirtStreak * 44 - oil * 52 + 55) / 175);
      out[o + 3] = clamp01((grime * 26 + dirtStreak * 16) / 45);
    }
  }
  return out;
}

// Clustered paint-chip intensity field (2048) + per-chip kind noise.
// Chips cluster where the fbm field peaks; fine speckle breaks up edges so
// chip shapes are ragged rather than blobby.
function chipField(grainTile) {
  const intensity = new Uint8Array(DETAIL * DETAIL);
  const kind = new Int8Array(DETAIL * DETAIL); // signed grain: primer vs bare metal
  const fields = [
    [11, 201],
    [47, 202],
    [190, 203],
  ].map(([p, seed]) => ({ p, g: expandGrid(makeGrid(p, seed), p, DETAIL) }));
  const [g0, g1, g2] = fields.map((f) => f.g);
  for (let y = 0; y < DETAIL; y++) {
    const [r0, r1, r2] = fields.map(({ p }) => expandedRow(p, DETAIL, y));
    let o = y * DETAIL;
    const grainRow = (y & 1023) << 10;
    const kindRow = ((y + 317) & 1023) << 10;
    for (let x = 0; x < DETAIL; x++, o++) {
      let a = g0[r0.r0 + x];
      const v0 = a + (g0[r0.r1 + x] - a) * r0.fy;
      a = g1[r1.r0 + x];
      const v1 = a + (g1[r1.r1 + x] - a) * r1.fy;
      a = g2[r2.r0 + x];
      const v2 = a + (g2[r2.r1 + x] - a) * r2.fy;
      const cluster = v0 * 0.46 + v1 * 0.34 + v2 * 0.2;
      const speckle = (grainTile[grainRow | (x & 1023)] + 128) / 255;
      const v = cluster * 0.86 + speckle * 0.14;
      intensity[o] = smooth(0.52, 0.86, v) * 255;
      // Ragged primer/metal mix inside a chip, from an offset grain read.
      kind[o] = grainTile[kindRow | ((x + 761) & 1023)];
    }
  }
  return { intensity, kind };
}

// Sparse scratch field (2048): short random-walk scuffs plus a few long
// panel-length scores, drawn with wrap so tiling stays seamless.
function scratchField() {
  const out = new Uint8Array(DETAIL * DETAIL);
  let seed = 987654321;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const plot = (x, y, v) => {
    const i = ((y & (DETAIL - 1)) * DETAIL + (x & (DETAIL - 1))) | 0;
    if (v > out[i]) out[i] = v;
  };
  for (let s = 0; s < 1100; s++) {
    let x = rnd() * DETAIL,
      y = rnd() * DETAIL;
    const long = s < 70;
    let angle = rnd() * Math.PI * 2;
    if (long) angle = (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.22;
    const length = long ? 260 + rnd() * 620 : 14 + rnd() * 110;
    const strength = 120 + rnd() * 135;
    for (let step = 0; step < length; step++) {
      angle += (rnd() - 0.5) * (long ? 0.012 : 0.09);
      x += Math.cos(angle);
      y += Math.sin(angle);
      const fade = Math.sin((step / length) * Math.PI);
      const v = strength * (0.35 + 0.65 * fade);
      plot(Math.round(x), Math.round(y), v);
      if (rnd() < 0.4) plot(Math.round(x) + 1, Math.round(y), v * 0.45);
    }
  }
  return out;
}

// Panel layout: horizontal bands, each split into equal panels with a
// per-band offset (staggered seams). Widths/offsets divide SIZE so the
// layout tiles seamlessly; features are evaluated in panel-local coords.
const BANDS = [
  { y0: 0, h: 512, w: 1024, off: 0 },
  { y0: 512, h: 768, w: 512, off: 256 },
  { y0: 1280, h: 384, w: 2048, off: 0 },
  { y0: 1664, h: 896, w: 1024, off: 512 },
  { y0: 2560, h: 640, w: 512, off: 128 },
  { y0: 3200, h: 896, w: 1024, off: 0 },
];

function panelProps(band, index) {
  const h1 = hash(index, band, 301),
    h2 = hash(index, band, 302),
    h3 = hash(index, band, 303),
    h4 = hash(index, band, 304),
    h5 = hash(index, band, 305),
    h6 = hash(index, band, 306);
  const { w, h } = BANDS[band];
  const carbon = h5 > 0.86;
  const walkway = !carbon && h6 > 0.9;
  const antiGlare = !carbon && !walkway && h6 < 0.1;
  // Access hatch (most panels) and stencil block (some panels).
  const hatch =
    h2 > 0.22
      ? {
          x: 70 + h3 * (w * 0.42),
          y: 80 + h4 * (h * 0.34),
          w: 150 + h1 * 190,
          h: 110 + h2 * 130,
        }
      : null;
  if (hatch) {
    hatch.w = Math.min(hatch.w, w - hatch.x - 64);
    hatch.h = Math.min(hatch.h, h - hatch.y - 64);
  }
  const stencil =
    h3 > 0.45
      ? {
          x: 64 + h1 * (w * 0.5),
          y: h * (0.55 + h4 * 0.25),
          cols: 9,
          rows: 2,
          // 7-segment-ish glyph bits, precomputed per glyph cell.
          bits: Array.from({ length: 18 }, (_, i) =>
            Math.floor(hash(index * 31 + i, band, 307) * 128),
          ),
        }
      : null;
  return {
    tone: (h1 - 0.5) * 15,
    warm: (h2 - 0.5) * 7,
    rough: 112 + h3 * 34,
    metal: 38 + h4 * 26,
    height: (h5 - 0.5) * 0.016,
    carbon,
    walkway,
    antiGlare,
    hatch,
    stencil,
    hazard: h4 > 0.82 && !carbon,
    roundel: h1 > 0.78 && !carbon && !walkway,
    soot: h6 > 0.55 ? (h6 - 0.55) * 1.7 : 0,
    chipAmt: 0.35 + h2 * 0.85,
    primerWarm: h3,
  };
}

// Precomputed fastener offsets along a panel edge.
const SEAM_GROOVE = new Float32Array(65);
const GRIME_EDGE = new Float32Array(65);
const EDGE_WEAR = new Float32Array(65);
for (let e = 0; e < 65; e++) {
  const seam = e < 2.5 ? 1 : e < 8 ? (8 - e) / 5.5 : 0;
  SEAM_GROOVE[e] = seam * seam;
  const gt = e < 64 ? 1 - e * 0.015625 : 0;
  GRIME_EDGE[e] = gt * gt;
  const wt = e < 16 ? 1 - e * 0.0625 : 0;
  EDGE_WEAR[e] = wt * Math.sqrt(wt);
}
// Packed RGBA writes (shifts chosen for host endianness).
const LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 4;
const RS = LITTLE_ENDIAN ? 0 : 24,
  GS = LITTLE_ENDIAN ? 8 : 16,
  BS = LITTLE_ENDIAN ? 16 : 8,
  AS = LITTLE_ENDIAN ? 24 : 0;
const RIVET_DX = new Int16Array(2048);
const SCREW_DX = new Int16Array(2048);
for (let px = 0; px < 2048; px++) {
  RIVET_DX[px] = ((px + 36) % 72) - 36;
  SCREW_DX[px] = ((px + 144) % 288) - 144;
}

// Main 4096 panel render loop, kept as its own function so the JIT can
// optimise it independently of the setup code.
function renderPanels(ctx) {
  const {
    albedo, height, ormData, weatherWide, chipIntensity, chipKind,
    scratches, grainTile, brushRow, panelsByBand,
  } = ctx;
  const albedo32 = new Uint32Array(albedo.buffer);
for (let bi = 0; bi < BANDS.length; bi++) {
  const band = BANDS[bi];
  const { w, h, off } = band;
  const count = SIZE / w;
  for (let py = 0; py < h; py++) {
    const y = band.y0 + py;
    const edgeY = Math.min(py, h - 1 - py);
    const crownY = 4 * (py / h) * (1 - py / h);
    const sootRow = Math.pow(py / h, 3);
    // Rivet/screw row proximity (double rivet rows inset from seams).
    const rivetDy = Math.min(
      Math.abs(py - 30),
      Math.abs(py - 58),
      Math.abs(py - (h - 31)),
      Math.abs(py - (h - 59)),
    );
    const screwDy = Math.min(Math.abs(py - 30), Math.abs(py - (h - 31)));
    // Weather field row.
    const wv = (y * FIELD) / SIZE,
      wiv = Math.floor(wv),
      wfyRaw = wv - wiv,
      wfy = wfyRaw * wfyRaw * (3 - 2 * wfyRaw);
    const wr0 = (wiv % FIELD) * SIZE * 4,
      wRowDelta = (((wiv + 1) % FIELD) - (wiv % FIELD)) * SIZE * 4;
    const grainRow = (y & 1023) << 10;
    const brush = brushRow[y];
    const detailRow = (y >> 1) * DETAIL;
    const ormRow = y * ORM_SIZE * 4;
    let x = 0,
      wp = wr0,
      ai = y * SIZE,
      hi = y * SIZE,
      di = detailRow,
      oi = ormRow;
    while (x < SIZE) {
      const pxStart = (x + off) % w;
      const panelIndex = Math.floor((x + off) / w) % count;
      const segLen = Math.min(w - pxStart, SIZE - x);
      const P = panelsByBand[bi][panelIndex];
      const hatch = P.hatch,
        stencil = P.stencil;
      const pTone = P.tone,
        pWarm = P.warm,
        pRough = P.rough,
        pMetal = P.metal,
        pHeight = P.height,
        pCarbon = P.carbon,
        pAntiGlare = P.antiGlare,
        pSoot = P.soot,
        pChipAmt = P.chipAmt,
        pPrimerWarm = P.primerWarm;
      const inHatchY =
        hatch && py >= hatch.y - 4 && py <= hatch.y + hatch.h + 4;
      const inStencilY =
        stencil && py >= stencil.y && py < stencil.y + stencil.rows * 22;
      const walkwayY = P.walkway && py > h * 0.43 && py < h * 0.57;
      const hazardY = P.hazard && py > h - 74 && py < h - 34;
      const roundelCy = h * 0.5,
        roundelCx = w * 0.72;
      const inRoundelY = P.roundel && Math.abs(py - roundelCy) < 96;
      const segFeatures =
        inHatchY || inStencilY || hazardY || walkwayY || inRoundelY;
      let crownT = pxStart / w;
      const crownStep = 1 / w;
      const chipBase = 196 - pChipAmt * 34;
      const sootBase = pSoot * sootRow;
      for (let s = 0; s < segLen; s++, x++) {
        const px = pxStart + s;
        const edgeX = px < w - 1 - px ? px : w - 1 - px;
        const edge = edgeX < edgeY ? edgeX : edgeY;
        // --- weathering (vertical lerp of pre-expanded field) ---
        const wb = wp + wRowDelta;
        const wTop0 = weatherWide[wp],
          wTop1 = weatherWide[wp + 1],
          wTop2 = weatherWide[wp + 2],
          wTop3 = weatherWide[wp + 3];
        const tone =
          (wTop0 + (weatherWide[wb] - wTop0) * wfy) * 0.00392157;
        const darken =
          (wTop1 + (weatherWide[wb + 1] - wTop1) * wfy) * 0.372549; // /255 * 95
        // v3.7.0: ORM is full 4096 resolution, sampled every pixel so
        // roughness/AO/metalness line up exactly with albedo/normal.
        const ormPixel = true;
        const roughDelta = ormPixel
          ? (wTop2 + (weatherWide[wb + 2] - wTop2) * wfy) * 0.686275 - 55
          : 0;
        const aoDelta = ormPixel
          ? (wTop3 + (weatherWide[wb + 3] - wTop3) * wfy) * 0.176471
          : 0; // /255 * 45
        wp += 4;

        const grain = grainTile[grainRow | (x & 1023)];
        const brushed = brush + grainTile[grainRow | ((x >> 3) & 1023)] * 0.016;

        // --- seams, grime halo, edge wear ---
        const seamGroove = edge < 65 ? SEAM_GROOVE[edge] : 0;
        const grimeEdge = edge < 65 ? GRIME_EDGE[edge] : 0;
        const edgeWearBase = edge < 65 ? EDGE_WEAR[edge] : 0;

        // --- rivets & screws ---
        let rivet = 0,
          screw = 0,
          screwSlot = 0;
        if (rivetDy < 6) {
          const dx = RIVET_DX[px];
          const d2 = dx * dx + rivetDy * rivetDy;
          if (d2 < 30) rivet = 1 - d2 / 30;
        }
        if (edgeX > 24 && edgeX < 64) {
          // vertical double rivet rows near side seams
          const dxv =
            px < 64
              ? Math.abs(px - (px < 44 ? 30 : 58))
              : Math.abs(px - (px < w - 45 ? w - 59 : w - 31));
          if (dxv < 6) {
            const dy = RIVET_DX[py];
            const d2 = dxv * dxv + dy * dy;
            if (d2 < 30) rivet = Math.max(rivet, 1 - d2 / 30);
          }
        }
        if (screwDy < 10) {
          const dx = SCREW_DX[px];
          const d2 = dx * dx + screwDy * screwDy;
          if (d2 < 81) {
            screw = 1 - d2 / 81;
            if (Math.abs(dx) < 1.6 || screwDy < 1.6) screwSlot = 1;
          }
        }

        // --- panel features (hatch/stencil/markings), gated per segment ---
        let hatchLine = 0,
          hatchInside = 0,
          stencilAmt = 0,
          hazard = 0,
          roundel = 0,
          walkway = 0;
        if (segFeatures) {
          // --- access hatch outline + corner screws ---
          hatchLine = 0;
            hatchInside = 0;
          if (inHatchY && px >= hatch.x - 4 && px <= hatch.x + hatch.w + 4) {
            const dxIn = Math.min(px - hatch.x, hatch.x + hatch.w - px);
            const dyIn = Math.min(py - hatch.y, hatch.y + hatch.h - py);
            const dIn = Math.min(dxIn, dyIn);
            if (dIn >= -3 && dIn < 3) hatchLine = 1 - Math.abs(dIn) / 3;
            else if (dIn >= 3) hatchInside = 1;
            // handle recess near hatch centre
            const hx = Math.abs(px - (hatch.x + hatch.w / 2));
            const hy = Math.abs(py - (hatch.y + hatch.h / 2));
            if (hx < 34 && hy < 7) hatchLine = Math.max(hatchLine, 0.85);
          }

          // --- stencil glyphs ---
          stencilAmt = 0;
          if (inStencilY && px >= stencil.x && px < stencil.x + stencil.cols * 16) {
            const col = ((px - stencil.x) / 16) | 0;
            const row = ((py - stencil.y) / 22) | 0;
            const gx = (px - stencil.x) % 16,
              gy = (py - stencil.y) % 22;
            if (gx >= 3 && gx < 13 && gy >= 3 && gy < 19) {
              const bits = stencil.bits[row * stencil.cols + col];
              const seg =
                gy < 6 ? 0 : gy > 15 ? 6 : gy > 9 && gy < 13 ? 3 : gx < 8 ? (gy < 11 ? 1 : 4) : gy < 11 ? 2 : 5;
              if (bits & (1 << seg)) stencilAmt = 0.9;
            }
          }

          // --- markings: hazard stripes, roundel, walkway, anti-glare ---
          hazard = 0;
          if (hazardY) hazard = ((px + py) >> 4) & 1 ? 1 : -1;
          roundel = 0;
          if (inRoundelY && Math.abs(px - roundelCx) < 96) {
            const dx = px - roundelCx,
              dy = py - roundelCy,
              r = Math.sqrt(dx * dx + dy * dy);
            if (r < 88) roundel = r > 64 ? 1 : r > 34 ? -0.55 : 0.75;
          }
          walkway = 0;
          if (walkwayY) {
            walkway = 1;
            // anti-slip dot grid + border lines
            if ((px % 34) < 5 && (py % 34) < 5) walkway = 1.35;
            if (Math.abs(py - h * 0.43) < 3 || Math.abs(py - h * 0.57) < 3)
              walkway = 0.4;
          }
        }

        // --- carbon weave ---
        let weave = 0;
        if (pCarbon) {
          const cell = ((px >> 3) + (py >> 3)) & 1;
          const along = cell ? (py & 7) / 7 : (px & 7) / 7;
          weave = (cell ? 1 : -1) * (0.35 + 0.65 * Math.sqrt(4 * along * (1 - along)));
        }

        // --- chips & scratches (2048 fields) ---
        const chipI = chipIntensity[di];
        const chipThreshold = chipBase - edgeWearBase * 88 - hatchLine * 40;
        const chipRaw = (chipI - chipThreshold) * 0.033333;
        const chip = chipRaw < 0 ? 0 : chipRaw > 1 ? 1 : chipRaw;
        const coreRaw = (chipI - chipThreshold - 20) * 0.038462;
        const chipCore = coreRaw < 0 ? 0 : coreRaw > 1 ? 1 : coreRaw;
        const metalChip = chipCore > 0 ? chipCore * (chipKind[di] > -32 ? 1 : 0.25) : 0;
        const scratch = scratches[di] * 0.00392157;
        let edgeWear = 0;
        if (edgeWearBase > 0) {
          const wearRaw = (chipI - 60) * 0.007143;
          edgeWear =
            edgeWearBase * (wearRaw < 0 ? 0 : wearRaw > 1 ? 1 : wearRaw);
        }

        const soot = sootBase * (0.45 + darken * 0.011);

        // --- albedo (near-white multiplier) ---
        let v =
          240 +
          pTone +
          (tone - 0.5) * 24 -
          darken -
          soot * 96 -
          seamGroove * 54 -
          grimeEdge * (10 + darken * 0.24) -
          hatchLine * 42 -
          hatchInside * 5 -
          rivet * 16 -
          screw * 12 -
          screwSlot * 46 -
          stencilAmt * 66 +
          hazard * -34 +
          roundel * -40 +
          brushed +
          grain * 0.05 +
          weave * 13 +
          edgeWear * 16;
        if (pCarbon) v -= 26;
        if (pAntiGlare) v -= 62;
        if (walkway) v = v * (1 - 0.38 * Math.min(walkway, 1)) - (walkway > 1 ? 10 : 0);
        let r = v + pWarm - darken * 0.05 - soot * 6;
        let g = v - darken * 0.11 - soot * 4;
        let b = v - pWarm - darken * 0.19;
        // Primer ring, then bare-metal core.
        if (chip > 0) {
          const pr = 158 + pPrimerWarm * 26,
            pg = 146 + pPrimerWarm * 12,
            pb = 124 - pPrimerWarm * 8;
          r += (pr - r) * chip;
          g += (pg - g) * chip;
          b += (pb - b) * chip;
          if (metalChip > 0) {
            r += (196 - r) * metalChip;
            g += (202 - g) * metalChip;
            b += (208 - b) * metalChip;
          }
        }
        if (scratch > 0) {
          const sAmt = scratch * 0.85;
          r += (205 - r) * sAmt;
          g += (210 - g) * sAmt;
          b += (214 - b) * sAmt;
        }
        if (edgeWear > 0 && chip === 0) {
          r += (198 - r) * edgeWear * 0.7;
          g += (203 - g) * edgeWear * 0.7;
          b += (207 - b) * edgeWear * 0.7;
        }
        const ri = r < 0 ? 0 : r > 255 ? 255 : r | 0;
        const gi = g < 0 ? 0 : g > 255 ? 255 : g | 0;
        const bi2 = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        albedo32[ai++] =
          (255 << AS) | (bi2 << BS) | (gi << GS) | (ri << RS);

        // --- height (for normal map) ---
        const crownX = 4 * crownT * (1 - crownT);
        crownT += crownStep;
        let heightV =
          0.5 +
          pHeight +
          crownX * crownY * 0.02 -
          seamGroove * 0.13 -
          hatchLine * 0.07 +
          rivet * 0.05 +
          screw * 0.035 -
          screwSlot * 0.03 -
          chip * 0.028 -
          scratch * 0.018 +
          weave * 0.012 +
          (tone - 0.5) * 0.008 +
          grain * 0.00004;
        if (walkway > 1) heightV += 0.012;
        height[hi++] = heightV * 65535; // range is safely inside [0,1]

        // --- ORM (full resolution, every pixel) ---
        if (ormPixel) {
          let ao =
            252 -
            seamGroove * 104 -
            grimeEdge * 34 -
            hatchLine * 58 -
            aoDelta -
            soot * 30 -
            rivet * 22 -
            screwSlot * 40 -
            chip * 18;
          let rough =
            pRough +
            (tone - 0.5) * 26 +
            roughDelta +
            seamGroove * 26 +
            stencilAmt * 14 +
            grain * 0.09 -
            brushed * 2.2;
          if (pCarbon) rough = 96 + weave * 16 + darken * 0.32;
          if (pAntiGlare) rough = 218 + darken * 0.2;
          if (walkway) rough = 232;
          let metal = pMetal + (tone - 0.5) * 14;
          if (pCarbon) metal = 92;
          if (rivet > 0) metal += rivet * 60;
          if (screw > 0) metal += screw * 110;
          if (chip > 0) {
            rough += (202 - rough) * chip;
            metal += (24 - metal) * chip;
            if (metalChip > 0) {
              rough += (82 - rough) * metalChip;
              metal += (240 - metal) * metalChip;
            }
          }
          if (scratch > 0) {
            rough += (66 - rough) * scratch;
            metal += (232 - metal) * scratch;
          }
          if (edgeWear > 0 && chip === 0) {
            rough += (88 - rough) * edgeWear;
            metal += (225 - metal) * edgeWear;
          }
          ormData[oi] = ao < 0 ? 0 : ao > 255 ? 255 : ao;
          ormData[oi + 1] = rough < 0 ? 0 : rough > 255 ? 255 : rough;
          ormData[oi + 2] = metal < 0 ? 0 : metal > 255 ? 255 : metal;
          ormData[oi + 3] = 255;
          oi += 4;
        }
        if (x & 1) di++;
      }
    }
  }
}

}

function normalFromHeight(height) {
  // --- normal map from height (Sobel, wrap-aware) ---
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const normal32 = new Uint32Array(normal.buffer);
  const strength = 5.2 / 65535;
  for (let y = 0; y < SIZE; y++) {
    const yUp = ((y + SIZE - 1) % SIZE) * SIZE,
      yMid = y * SIZE,
      yDn = ((y + 1) % SIZE) * SIZE;
    let o = yMid;
    for (let x = 0; x < SIZE; x++, o++) {
      const xl = x === 0 ? SIZE - 1 : x - 1,
        xr = x === SIZE - 1 ? 0 : x + 1;
      const dx =
        (height[yUp + xl] + 2 * height[yMid + xl] + height[yDn + xl] -
          height[yUp + xr] - 2 * height[yMid + xr] - height[yDn + xr]) *
        strength;
      const dy =
        (height[yUp + xl] + 2 * height[yUp + x] + height[yUp + xr] -
          height[yDn + xl] - 2 * height[yDn + x] - height[yDn + xr]) *
        strength;
      const invLen = 127 / Math.sqrt(dx * dx + dy * dy + 1);
      const nr = (128 + dx * invLen) | 0;
      const ng = (128 + dy * invLen) | 0;
      const nb = (128 + invLen) | 0;
      normal32[o] = (255 << AS) | (nb << BS) | (ng << GS) | (nr << RS);
    }
  }

  return normal;
}

let cached;
export function airframeTextures() {
  if (cached) return cached;
  const started = performance.now();

  const grainTile = new Int8Array(1024 * 1024); // signed, centred on 0
  for (let y = 0; y < 1024; y++)
    for (let x = 0; x < 1024; x++)
      grainTile[y * 1024 + x] = hash(x, y, 401) * 255 - 128;
  // Brushed-metal row profile (smoothed random walk, wraps).
  const brushRow = new Float32Array(SIZE);
  {
    let v = 0;
    const raw = new Float32Array(SIZE);
    for (let y = 0; y < SIZE; y++) {
      v = v * 0.72 + (hash(y, 7, 402) - 0.5) * 2.4;
      raw[y] = v;
    }
    for (let y = 0; y < SIZE; y++)
      brushRow[y] =
        (raw[(y + SIZE - 1) % SIZE] + raw[y] * 2 + raw[(y + 1) % SIZE]) / 4;
  }

  const weather = weatherField();
  const chips = chipField(grainTile);
  const scratches = scratchField();

  const albedo = new Uint8Array(SIZE * SIZE * 4);
  const height = new Uint16Array(SIZE * SIZE); // quantised, 0.5 = flat
  // ORM is point-sampled on even pixels (its features are all several
  // texels wide at 2048), which avoids a full-res accumulation pass.
  const ormData = new Uint8Array(ORM_SIZE * ORM_SIZE * 4);

  // Expand the weather field horizontally to full width once (byte
  // quantised; it is a soft field), so the 4096 loop only lerps vertically.
  const weatherWide = new Uint8Array(SIZE * FIELD * 4);
  {
    // v3.11.0: FIELD rose to 2048 in v3.8 but this still expanded 4x,
    // overwriting rows and retaining only the left half of the field.
    // Derive the ratio so the sizes can never drift apart again.
    const ratio = SIZE / FIELD;
    const sub = Array.from({ length: ratio }, (_, k) => {
      const x = k / ratio;
      return x * x * (3 - 2 * x);
    });
    for (let fy = 0; fy < FIELD; fy++) {
      const srcRow = fy * FIELD * 4;
      let o = fy * SIZE * 4;
      for (let fx = 0; fx < FIELD; fx++) {
        const p0 = srcRow + fx * 4,
          p1 = srcRow + ((fx + 1) % FIELD) * 4;
        const a0 = weather[p0],
          a1 = weather[p0 + 1],
          a2 = weather[p0 + 2],
          a3 = weather[p0 + 3];
        const d0 = weather[p1] - a0,
          d1 = weather[p1 + 1] - a1,
          d2 = weather[p1 + 2] - a2,
          d3 = weather[p1 + 3] - a3;
        for (let k = 0; k < ratio; k++, o += 4) {
          const f = sub[k];
          weatherWide[o] = (a0 + d0 * f) * 255;
          weatherWide[o + 1] = (a1 + d1 * f) * 255;
          weatherWide[o + 2] = (a2 + d2 * f) * 255;
          weatherWide[o + 3] = (a3 + d3 * f) * 255;
        }
      }
    }
  }

  const chipIntensity = chips.intensity,
    chipKind = chips.kind;
  const panelsByBand = BANDS.map((band, bi) =>
    Array.from({ length: SIZE / band.w }, (_, i) => panelProps(bi, i)),
  );

  renderPanels({
    albedo, height, ormData, weatherWide, chipIntensity, chipKind,
    scratches, grainTile, brushRow, panelsByBand,
  });
  const normal = normalFromHeight(height);

  const make = (data, size, color) => {
    // Artwork coordinates are absolute 4096; fit only the upload.
    const fitted = fitSquareRGBA(data, size, { srgb: color });
    const t = new T.DataTexture(fitted.data, fitted.size, fitted.size);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 16;
    if (color) t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const orm = make(ormData, ORM_SIZE, false);
  const panels = make(albedo, SIZE, true);
  cached = {
    panels,
    panelNormal: make(normal, SIZE, false),
    paintRoughness: orm,
    orm,
    generationMs: Math.round(performance.now() - started),
    size: panels.image.width,
    ormSize: orm.image.width,
  };
  return cached;
}
