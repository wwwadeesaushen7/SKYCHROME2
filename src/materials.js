import * as T from "./three.js";
import { photographicTerrain, photographicBlend } from "./visual-assets.js";
import { clampedTextureSize } from "./texture-limits.js";

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => {
  const t0 = (x - a) / (b - a);
  const t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0;
  return t * t * (3 - 2 * t);
};
export function hash(x, y, z = 0) {
  let n =
    Math.imul(x + 17, 374761393) ^
    Math.imul(y + 31, 668265263) ^
    Math.imul(z + 7, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function noise(x, y, z = 0, period = 0) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z);
  const fx = smooth(0, 1, x - ix),
    fy = smooth(0, 1, y - iy),
    fz = smooth(0, 1, z - iz);
  const at = (a, b, c) =>
    hash(
      period ? ((a % period) + period) % period : a,
      period ? ((b % period) + period) % period : b,
      c,
    );
  const plane = (k) =>
    (at(ix, iy, k) * (1 - fx) + at(ix + 1, iy, k) * fx) * (1 - fy) +
    (at(ix, iy + 1, k) * (1 - fx) + at(ix + 1, iy + 1, k) * fx) * fy;
  return plane(iz) * (1 - fz) + plane(iz + 1) * fz;
}
function fbm(x, y, z, octaves = 5) {
  let value = 0,
    amplitude = 0.5,
    total = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise(x, y, z) * amplitude;
    total += amplitude;
    x *= 2.03;
    y *= 2.03;
    z *= 2.03;
    amplitude *= 0.5;
  }
  return value / total;
}
function texture(data, width, height, color = false) {
  const t = new T.DataTexture(data, width, height);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 16;
  if (color) t.colorSpace = T.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
// v3.4.0 terrain palettes: [ground, rock, shore] plus variation colours
// blended in by moisture/detail fields during synthesis.
const palettes = {
  azure: {
    ground: [75, 94, 46],
    groundAlt: [122, 106, 62], // dry soil patches
    groundWet: [52, 72, 40], // damp hollows
    rock: [112, 108, 95],
    rockAlt: [84, 96, 66], // moss in crevices
    shore: [174, 160, 121],
    strata: 0.12,
    crack: 0.5,
    veg: 0.5,
  },
  glacier: {
    ground: [210, 226, 233],
    groundAlt: [150, 190, 214], // blue ice
    groundWet: [120, 165, 198],
    rock: [92, 109, 121],
    rockAlt: [196, 214, 224], // snow dusting
    shore: [130, 151, 157],
    strata: 0.08,
    crack: 0.85, // crevasses
    veg: 0,
  },
  canyon: {
    ground: [170, 110, 67],
    groundAlt: [196, 140, 84],
    groundWet: [128, 78, 48],
    rock: [145, 86, 51],
    rockAlt: [198, 142, 94], // pale strata bands
    shore: [185, 149, 104],
    strata: 0.58,
    crack: 0.65,
    veg: 0.08,
  },
  caldera: {
    ground: [67, 75, 54],
    groundAlt: [52, 50, 46], // ash fields
    groundWet: [40, 44, 36],
    rock: [65, 61, 57],
    rockAlt: [104, 72, 52], // oxidised / faintly warm crack tint
    shore: [80, 75, 66],
    strata: 0.3,
    crack: 0.8,
    veg: 0.3,
  },
};

// Periodic value-noise grids with precomputed column samplers, shared
// across layers/maps so 2048 synthesis stays fast (no per-pixel hashing).
function makeGrid(period, seed) {
  const g = new Float32Array(period * period);
  for (let y = 0; y < period; y++)
    for (let x = 0; x < period; x++) g[y * period + x] = hash(x, y, seed);
  return g;
}
const samplerCache = new Map();
function columnSampler(period, size) {
  const key = period + ":" + size;
  if (samplerCache.has(key)) return samplerCache.get(key);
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
  const sampler = { i0, i1, fx };
  samplerCache.set(key, sampler);
  return sampler;
}
// Expand a periodic grid horizontally to full output width (grid-height
// rows kept) so sampling in the 2048 loop is one vertical lerp per field.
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
let grainTile;
function sharedGrain() {
  if (grainTile) return grainTile;
  grainTile = new Uint8Array(2048 * 2048);
  for (let y = 0; y < 2048; y++)
    for (let x = 0; x < 2048; x++) grainTile[y * 2048 + x] = hash(x, y, 701) * 255;
  return grainTile;
}

export const SURFACE_TEXTURE_SIZE = 4096;
export const DETAIL_NORMAL_SIZE = 4096;
const SURFACE_SIZE = SURFACE_TEXTURE_SIZE;
const surfaces = new Map();
// Returns { ground, rock, shore, detailNormal, generationMs, size }.
// ground/rock are 4096 sRGB with relief height in alpha (as before, used
// for cavity/wet darkening and bump relief in the terrain shader);
// detailNormal is a 4096 linear normal map derived from a dedicated
// fine-detail height field (pebbles, cracks, grain) for triplanar
// micro-normal perturbation. Only the current map is cached (memory).
export function surfaceTextures(mapId = "azure") {
  if (surfaces.has(mapId)) return surfaces.get(mapId);
  const started = performance.now();
  const pal = palettes[mapId] || palettes.azure;
  const size = clampedTextureSize(SURFACE_SIZE);
  const grain = sharedGrain();
  const layers = [0, 1].map((layer) => {
    const base = layer ? pal.rock : pal.ground;
    const alt = layer ? pal.rockAlt : pal.groundAlt;
    const wet = layer ? pal.rockAlt : pal.groundWet;
    const bytes = new Uint8Array(size * size * 4);
    const seed = layer * 40;
    const gBroad = expandGrid(makeGrid(7, 711 + seed), 7, size),
      gMoist = expandGrid(makeGrid(11, 712 + seed), 11, size),
      gDetail = expandGrid(makeGrid(29, 713 + seed), 29, size),
      gVein = expandGrid(makeGrid(19, 714 + seed), 19, size),
      gVeinFine = expandGrid(makeGrid(83, 715 + seed), 83, size),
      gGrain = expandGrid(makeGrid(211, 716 + seed), 211, size),
      gMicro = expandGrid(makeGrid(421, 717 + seed), 421, size);
    const strataAmt = pal.strata * (layer ? 1 : 0.35);
    const crackAmt = pal.crack * (layer ? 1 : 0.55);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const rBroad = expandedRow(7, size, y),
        rMoist = expandedRow(11, size, y),
        rDetail = expandedRow(29, size, y),
        rVein = expandedRow(19, size, y),
        rVeinFine = expandedRow(83, size, y),
        rGrain = expandedRow(211, size, y),
        rMicro = expandedRow(421, size, y);
      const grainRow = (y & 2047) << 11;
      let o = y * size * 4;
      for (let x = 0; x < size; x++, o += 4) {
        const tBroad = gBroad[rBroad.r0 + x],
          broad = tBroad + (gBroad[rBroad.r1 + x] - tBroad) * rBroad.fy;
        const tMoist = gMoist[rMoist.r0 + x],
          moist = tMoist + (gMoist[rMoist.r1 + x] - tMoist) * rMoist.fy;
        const tDetail = gDetail[rDetail.r0 + x],
          detail = tDetail + (gDetail[rDetail.r1 + x] - tDetail) * rDetail.fy;
        const tGrains = gGrain[rGrain.r0 + x],
          grains = tGrains + (gGrain[rGrain.r1 + x] - tGrains) * rGrain.fy;
        const tVein = gVein[rVein.r0 + x],
          vein = Math.abs(tVein + (gVein[rVein.r1 + x] - tVein) * rVein.fy - 0.5);
        const tVeinFine = gVeinFine[rVeinFine.r0 + x],
          veinFine = Math.abs(
            tVeinFine + (gVeinFine[rVeinFine.r1 + x] - tVeinFine) * rVeinFine.fy - 0.5,
          );
        const crack =
          (1 - smooth(0.008, 0.045, vein)) * 0.75 +
          (1 - smooth(0.01, 0.05, veinFine)) * 0.45;
        const crackClamped = crack > 1 ? 1 : crack;
        // Warped strata bands (strong on canyon rock, subtle elsewhere).
        // Triangle wave instead of sin: same banding, much cheaper.
        const strataPhase = v * 28 + broad * 1.43 + detail * 0.48;
        const strataFrac = strataPhase - Math.floor(strataPhase);
        const strata = 1 - Math.abs(strataFrac * 2 - 1);
        const strataBand = smooth(0.32, 0.68, strata);
        // Pebbles / coarse grains catching the light.
        const pebble = smooth(0.76, 0.94, grains) * (layer ? 0.7 : 0.45);
        const tMicro = gMicro[rMicro.r0 + x],
          microField = tMicro + (gMicro[rMicro.r1 + x] - tMicro) * rMicro.fy;
        const micro = grain[grainRow | (x & 2047)] / 255;

        let height = layer
          ? 0.24 + detail * 0.4 + grains * 0.18 + micro * 0.07 -
            crackClamped * 0.2 * crackAmt + pebble * 0.05
          : 0.26 + detail * 0.27 + grains * 0.2 + micro * 0.06 -
            crackClamped * 0.1 * crackAmt + pebble * 0.03;
        height += (strataBand - 0.5) * 0.09 * strataAmt;
        if (mapId === "glacier" && !layer)
          height = 0.52 + grains * 0.1 + broad * 0.08 - crackClamped * 0.22;

        // Colour: base -> alt by moisture/strata, wet darkening in
        // hollows (low height), crack shadowing, pebble highlights.
        const altMix = layer
          ? clamp(strataBand * strataAmt + smooth(0.62, 0.92, moist) * 0.35)
          : clamp(smooth(0.55, 0.9, moist) * 0.75 + strataBand * strataAmt * 0.4);
        const wetMix = smooth(0.42, 0.16, height) * (layer ? 0.25 : 0.55);
        const light =
          0.64 +
          broad * 0.34 +
          height * 0.42 -
          crackClamped * 0.34 * crackAmt +
          pebble * 0.16 +
          (microField - 0.5) * 0.14;
        for (let c = 0; c < 3; c++) {
          let col = base[c] + (alt[c] - base[c]) * altMix;
          col += (wet[c] - col) * wetMix;
          const value = col * light + (grains - 0.5) * 15 + (micro - 0.5) * 10 + (microField - 0.5) * 18;
          bytes[o + c] = value < 0 ? 0 : value > 255 ? 255 : value;
        }
        // Sparkle glints in snow/ice and pale mineral flecks in rock.
        if (micro > 0.965 && (mapId === "glacier" || layer)) {
          bytes[o] = Math.min(255, bytes[o] + 26);
          bytes[o + 1] = Math.min(255, bytes[o + 1] + 28);
          bytes[o + 2] = Math.min(255, bytes[o + 2] + 30);
        }
        bytes[o + 3] = clamp(height) * 255; // independent linear relief channel
      }
    }
    return texture(bytes, size, size, true);
  });

  // Fine-detail normal map from its own height field (pebble bumps,
  // crack grooves, multi-octave grain), Sobel-derived, wrap-aware.
  const dSize = clampedTextureSize(DETAIL_NORMAL_SIZE);
  const dHeight = new Float32Array(dSize * dSize);
  {
    const gA = expandGrid(makeGrid(9, 731), 9, dSize),
      gB = expandGrid(makeGrid(41, 732), 41, dSize),
      gC = expandGrid(makeGrid(173, 733), 173, dSize),
      gVein = expandGrid(makeGrid(61, 734), 61, dSize),
      gMicro = expandGrid(makeGrid(347, 735), 347, dSize);
    for (let y = 0; y < dSize; y++) {
      const rA = expandedRow(9, dSize, y),
        rB = expandedRow(41, dSize, y),
        rC = expandedRow(173, dSize, y),
        rVein = expandedRow(61, dSize, y),
        rMicro = expandedRow(347, dSize, y);
      const grainRow = (y & 2047) << 11;
      let o = y * dSize;
      for (let x = 0; x < dSize; x++, o++) {
        const tA = gA[rA.r0 + x],
          a = tA + (gA[rA.r1 + x] - tA) * rA.fy;
        const tB = gB[rB.r0 + x],
          b = tB + (gB[rB.r1 + x] - tB) * rB.fy;
        const tC = gC[rC.r0 + x],
          c = tC + (gC[rC.r1 + x] - tC) * rC.fy;
        const tVein = gVein[rVein.r0 + x],
          vein = Math.abs(tVein + (gVein[rVein.r1 + x] - tVein) * rVein.fy - 0.5);
        const crack = 1 - smooth(0.01, 0.06, vein);
        const pebble = smooth(0.72, 0.95, c);
        const tMicro = gMicro[rMicro.r0 + x],
          microField = tMicro + (gMicro[rMicro.r1 + x] - tMicro) * rMicro.fy;
        dHeight[o] =
          a * 0.3 + b * 0.26 + c * 0.18 + pebble * 0.16 -
          crack * 0.3 * pal.crack +
          microField * 0.14 +
          (grain[grainRow | (x & 2047)] / 255) * 0.06;
      }
    }
  }
  const dNormal = new Uint8Array(dSize * dSize * 4);
  {
    // Fields are normalised by texture size; scale slope with it.
    const strength = (2.4 * dSize) / DETAIL_NORMAL_SIZE;
    for (let y = 0; y < dSize; y++) {
      const yUp = ((y + dSize - 1) % dSize) * dSize,
        yMid = y * dSize,
        yDn = ((y + 1) % dSize) * dSize;
      let o = yMid * 4;
      for (let x = 0; x < dSize; x++, o += 4) {
        const xl = x === 0 ? dSize - 1 : x - 1,
          xr = x === dSize - 1 ? 0 : x + 1;
        const dx =
          (dHeight[yUp + xl] + 2 * dHeight[yMid + xl] + dHeight[yDn + xl] -
            dHeight[yUp + xr] - 2 * dHeight[yMid + xr] - dHeight[yDn + xr]) *
          strength;
        const dy =
          (dHeight[yUp + xl] + 2 * dHeight[yUp + x] + dHeight[yUp + xr] -
            dHeight[yDn + xl] - 2 * dHeight[yDn + x] - dHeight[yDn + xr]) *
          strength;
        const len = Math.sqrt(dx * dx + dy * dy + 1);
        dNormal[o] = 128 + (dx / len) * 127;
        dNormal[o + 1] = 128 + (dy / len) * 127;
        dNormal[o + 2] = 128 + 127 / len;
        dNormal[o + 3] = 255;
      }
    }
  }

  const result = {
    ground: layers[0],
    rock: layers[1],
    shore: new T.Color(...pal.shore.map((v) => v / 255)).convertSRGBToLinear(),
    detailNormal: texture(dNormal, dSize, dSize, false),
    detailNormalSize: dSize,
    generationMs: Math.round(performance.now() - started),
    size,
  };
  // Keep only the current map cached: 4096x4096 layers are large, and
  // retaining all four maps would grow memory without bound on map hops.
  for (const [id, old] of surfaces) {
    if (id === mapId) continue;
    old.ground.dispose();
    old.rock.dispose();
    old.detailNormal.dispose();
    surfaces.delete(id);
  }
  surfaces.set(mapId, result);
  return result;
}

export const terrainQuality = { value: 0 };
// Round 9 terrain: generated realistic PBR sets (grass/rock/sand/ice,
// albedo+normal+ORM) sampled with stochastic triangular-grid texturing
// (Heitz-Neyret style, as used in real games) so the texture does not
// read as duplicated pictures: UV space is split into equilateral
// triangles, each lattice vertex gets a hashed random rotation+offset,
// three rotated samples are blended with sharpened barycentric weights
// and variance-preserving contrast restoration around the known mean
// colour. Rock/ice-cliff role is triplanar (each plane stochastic);
// ground/sand roles are planar XZ. Splat blending is height-aware
// (ORM B) plus macro noise, like real terrain shaders. Tiers:
// Low stochastic albedo only, Balanced + stochastic normal, High/Ultra
// + stochastic ORM; single-tap maps use the dominant vertex transform
// so they stay aligned with the dominant albedo patch.
export function terrainMaterial(previous, worldDistance, mapId) {
  const maps = surfaceTextures(mapId);
  const photo = photographicTerrain(mapId);
  const mat = new T.MeshStandardMaterial({
    roughness: 0.9,
    map: maps.ground,
    metalness: 0,
  });
  mat.name = "Terrain · generated PBR / stochastic anti-tiling / triplanar rock";
  mat.uniforms = { ...previous.uniforms, map: { value: maps.ground } };
  const tint = {
    azure: [0.95, 1.0, 0.92],
    canyon: [1.18, 0.8, 0.55],
    caldera: [0.55, 0.57, 0.53],
    glacier: [1, 1, 1],
  }[mapId] ?? [0.95, 1.0, 0.92];
  const roleTint = {
    azure: { ground: 0.92, rock: 1, sand: 1 },
    canyon: { ground: 0.95, rock: 1, sand: 0.9 },
    caldera: { ground: 0.85, rock: 1, sand: 0.5 },
    glacier: { ground: 1, rock: 1, sand: 1 },
  }[mapId] ?? { ground: 0.92, rock: 1, sand: 1 };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      worldDistance,
      rockMap: { value: maps.rock },
      groundMap: { value: maps.ground },
      shoreColor: { value: maps.shore },
      groundAlbedo: { value: photo.ground.albedo },
      groundNormal: { value: photo.ground.normal },
      groundOrmTex: { value: photo.ground.orm },
      rockAlbedo: { value: photo.rock.albedo },
      rockNormal: { value: photo.rock.normal },
      rockOrmTex: { value: photo.rock.orm },
      sandAlbedo: { value: photo.sand.albedo },
      sandNormal: { value: photo.sand.normal },
      sandOrmTex: { value: photo.sand.orm },
      groundMean: { value: new T.Color(...photo.ground.meanLinear) },
      rockMean: { value: new T.Color(...photo.rock.meanLinear) },
      sandMean: { value: new T.Color(...photo.sand.meanLinear) },
      groundNormalStrength: { value: photo.ground.normalStrength },
      rockNormalStrength: { value: photo.rock.normalStrength },
      sandNormalStrength: { value: photo.sand.normalStrength },
      // World-space texture scales: tile ~22 units ground, ~31 rock,
      // ~17 sand. Large enough not to read as wallpaper from the air,
      // small enough that 2048 detail survives low flight.
      groundScale: { value: 0.045 },
      rockScale: { value: 0.032 },
      sandScale: { value: 0.06 },
      photoBlend: photographicBlend,
      detailNormal: { value: maps.detailNormal },
      terrainQuality,
      vegTint: {
        value: new T.Color(
          ...(mapId === "azure"
            ? [0.32, 0.5, 0.24]
            : mapId === "caldera"
              ? [0.3, 0.38, 0.22]
              : mapId === "canyon"
                ? [0.42, 0.4, 0.24]
                : [0.85, 0.9, 0.95]),
        ),
      },
      vegAmount: {
        value: { azure: 0.55, caldera: 0.34, canyon: 0.1, glacier: 0 }[mapId] ?? 0.3,
      },
      highTint: {
        value: new T.Color(
          ...(mapId === "glacier"
            ? [0.92, 0.96, 1.0]
            : mapId === "canyon"
              ? [0.78, 0.6, 0.42]
              : [0.62, 0.64, 0.6]),
        ),
      },
      highAmount: {
        value: { glacier: 0.65, canyon: 0.3, azure: 0.22, caldera: 0.18 }[mapId] ?? 0.25,
      },
      strataAmount: {
        value: { canyon: 0.3, caldera: 0.14, azure: 0.07, glacier: 0.05 }[mapId] ?? 0.08,
      },
      surfaceTint: { value: new T.Color(...tint) },
      groundTintMul: { value: roleTint.ground },
      rockTintMul: { value: roleTint.rock },
      sandTintMul: { value: roleTint.sand },
    });
    shader.vertexShader =
      "uniform float worldDistance; attribute float islandZ; varying vec3 surfacePosition; varying vec3 surfaceNormal;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `
      #include <begin_vertex>
      surfacePosition = vec3(position.x, position.y, position.z + islandZ);
      surfaceNormal = normal;
      transformed.z += mod(mod(islandZ + worldDistance + 3400., 3900.) + 3900., 3900.) - 3400.;
    `,
    );
    shader.fragmentShader =
      `uniform sampler2D groundMap; uniform sampler2D rockMap; uniform vec3 shoreColor;
      uniform sampler2D groundAlbedo, groundNormal, groundOrmTex;
      uniform sampler2D rockAlbedo, rockNormal, rockOrmTex;
      uniform sampler2D sandAlbedo, sandNormal, sandOrmTex;
      uniform sampler2D detailNormal;
      uniform vec3 groundMean, rockMean, sandMean, surfaceTint;
      uniform float groundNormalStrength, rockNormalStrength, sandNormalStrength;
      uniform float groundScale, rockScale, sandScale;
      uniform float groundTintMul, rockTintMul, sandTintMul;
      uniform float photoBlend, terrainQuality;
      uniform vec3 vegTint, highTint; uniform float vegAmount, highAmount, strataAmount;
      varying vec3 surfacePosition; varying vec3 surfaceNormal;
      vec4 triplanar(sampler2D tex, vec3 p, vec3 w) {
        return texture2D(tex, p.yz) * w.x + texture2D(tex, p.xz) * w.y + texture2D(tex, p.xy) * w.z;
      }
      struct SkyPbr { vec3 albedo; vec3 orm; vec2 normalXY; };
      uint skyMixHash(uint n) {
        n = (n ^ (n >> 13u)) * 1274126177u;
        return n ^ (n >> 16u);
      }
      vec2 skyHash22(ivec2 id, int seed) {
        uint x = uint(id.x) + uint(seed) * 1013904223u;
        uint y = uint(id.y) + uint(seed) * 1664525u;
        uint a = skyMixHash(x * 374761393u + y * 668265263u);
        uint b = skyMixHash(x * 2246822519u + y * 3266489917u + 2654435769u);
        return vec2(float(a), float(b)) / 4294967295.0;
      }
      mat2 skyRot(float angle) {
        float c = cos(angle), s = sin(angle);
        return mat2(c, s, -s, c);
      }
      // Stochastic triangular-grid sampling of one PBR set. Identical
      // hash/transforms/weights for albedo, normal and ORM; normal XY
      // is rotated back by the inverse rotation. textureGrad with
      // rotated derivatives keeps mip selection correct under rotation
      // and makes the quality branches derivative-safe.
      SkyPbr skyStochastic(sampler2D albedoTex, sampler2D normalTex,
          sampler2D ormTex, vec2 uv, vec2 duvdx, vec2 duvdy,
          vec3 mean, int seed, float quality) {
        float b = uv.y * 1.15470054;
        float a = uv.x - 0.5 * b;
        vec2 cell = floor(vec2(a, b));
        vec2 f = vec2(a, b) - cell;
        bool upper = f.x + f.y >= 1.0;
        ivec2 id0 = ivec2(cell) + (upper ? ivec2(1, 1) : ivec2(0, 0));
        ivec2 id1 = ivec2(cell) + ivec2(1, 0);
        ivec2 id2 = ivec2(cell) + ivec2(0, 1);
        vec3 w = upper ? vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x)
                       : vec3(1.0 - f.x - f.y, f.x, f.y);
        w = pow(max(w, vec3(0.0)), vec3(3.0));
        w /= max(w.x + w.y + w.z, 0.000001);
        vec2 rnd0 = skyHash22(id0, seed);
        vec2 rnd1 = skyHash22(id1, seed);
        vec2 rnd2 = skyHash22(id2, seed);
        mat2 r0 = skyRot(rnd0.x * 6.2831853);
        mat2 r1 = skyRot(rnd1.x * 6.2831853);
        mat2 r2 = skyRot(rnd2.x * 6.2831853);
        vec2 c0 = vec2(float(id0.x) + 0.5 * float(id0.y), 0.8660254 * float(id0.y));
        vec2 c1 = vec2(float(id1.x) + 0.5 * float(id1.y), 0.8660254 * float(id1.y));
        vec2 c2 = vec2(float(id2.x) + 0.5 * float(id2.y), 0.8660254 * float(id2.y));
        vec2 uv0 = r0 * (uv - c0) + vec2(rnd0.y, fract(rnd0.y * 7.13));
        vec2 uv1 = r1 * (uv - c1) + vec2(rnd1.y, fract(rnd1.y * 7.13));
        vec2 uv2 = r2 * (uv - c2) + vec2(rnd2.y, fract(rnd2.y * 7.13));
        vec3 albedo =
          textureGrad(albedoTex, uv0, r0 * duvdx, r0 * duvdy).rgb * w.x +
          textureGrad(albedoTex, uv1, r1 * duvdx, r1 * duvdy).rgb * w.y +
          textureGrad(albedoTex, uv2, r2 * duvdx, r2 * duvdy).rgb * w.z;
        // Variance-preserving contrast restoration around the mean.
        float restore = inversesqrt(max(dot(w, w), 0.000001));
        // Clamp: restoration can push dark soil below zero / bright
        // sand above one in blend zones, which would light wrong.
        albedo = clamp(mean + (albedo - mean) * restore, vec3(0.0), vec3(1.25));
        vec2 normalXY;
        if (quality >= 0.5) {
          normalXY =
            transpose(r0) * (textureGrad(normalTex, uv0, r0 * duvdx, r0 * duvdy).xy * 2.0 - 1.0) * w.x +
            transpose(r1) * (textureGrad(normalTex, uv1, r1 * duvdx, r1 * duvdy).xy * 2.0 - 1.0) * w.y +
            transpose(r2) * (textureGrad(normalTex, uv2, r2 * duvdx, r2 * duvdy).xy * 2.0 - 1.0) * w.z;
          normalXY *= min(restore, 1.6);
          float m = length(normalXY);
          if (m > 0.95) normalXY *= 0.95 / m;
        } else if (w.x >= w.y && w.x >= w.z) {
          normalXY = transpose(r0) * (textureGrad(normalTex, uv0, r0 * duvdx, r0 * duvdy).xy * 2.0 - 1.0);
        } else if (w.y >= w.z) {
          normalXY = transpose(r1) * (textureGrad(normalTex, uv1, r1 * duvdx, r1 * duvdy).xy * 2.0 - 1.0);
        } else {
          normalXY = transpose(r2) * (textureGrad(normalTex, uv2, r2 * duvdx, r2 * duvdy).xy * 2.0 - 1.0);
        }
        vec3 orm;
        if (quality >= 0.75) {
          orm =
            textureGrad(ormTex, uv0, r0 * duvdx, r0 * duvdy).rgb * w.x +
            textureGrad(ormTex, uv1, r1 * duvdx, r1 * duvdy).rgb * w.y +
            textureGrad(ormTex, uv2, r2 * duvdx, r2 * duvdy).rgb * w.z;
        } else if (w.x >= w.y && w.x >= w.z) {
          orm = textureGrad(ormTex, uv0, r0 * duvdx, r0 * duvdy).rgb;
        } else if (w.y >= w.z) {
          orm = textureGrad(ormTex, uv1, r1 * duvdx, r1 * duvdy).rgb;
        } else {
          orm = textureGrad(ormTex, uv2, r2 * duvdx, r2 * duvdy).rgb;
        }
        return SkyPbr(albedo, orm, normalXY);
      }
      // Triplanar stochastic sampling for the cliff role; each plane
      // gets its own seed so the three projections do not correlate.
      SkyPbr skyTriplanarPbr(sampler2D albedoTex, sampler2D normalTex,
          sampler2D ormTex, vec3 p, vec3 dpdx, vec3 dpdy, vec3 weights,
          vec3 mean, int seed, float quality, out vec3 perturb) {
        vec3 tw = weights;
        if (tw.x < 0.02) tw.x = 0.0;
        if (tw.y < 0.02) tw.y = 0.0;
        if (tw.z < 0.02) tw.z = 0.0;
        tw /= max(tw.x + tw.y + tw.z, 0.001);
        vec3 albedo = vec3(0.0);
        vec3 orm = vec3(0.0);
        perturb = vec3(0.0);
        if (tw.x > 0.0) {
          SkyPbr s = skyStochastic(albedoTex, normalTex, ormTex, p.yz,
            dpdx.yz, dpdy.yz, mean, seed, quality);
          albedo += s.albedo * tw.x; orm += s.orm * tw.x;
          perturb += vec3(0.0, s.normalXY.x, s.normalXY.y) * tw.x;
        }
        if (tw.y > 0.0) {
          SkyPbr s = skyStochastic(albedoTex, normalTex, ormTex, p.xz,
            dpdx.xz, dpdy.xz, mean, seed + 101, quality);
          albedo += s.albedo * tw.y; orm += s.orm * tw.y;
          perturb += vec3(s.normalXY.x, 0.0, s.normalXY.y) * tw.y;
        }
        if (tw.z > 0.0) {
          SkyPbr s = skyStochastic(albedoTex, normalTex, ormTex, p.xy,
            dpdx.xy, dpdy.xy, mean, seed + 202, quality);
          albedo += s.albedo * tw.z; orm += s.orm * tw.z;
          perturb += vec3(s.normalXY.x, s.normalXY.y, 0.0) * tw.z;
        }
        return SkyPbr(albedo, orm, vec2(0.0));
      }\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      vec3 weights = pow(abs(normalize(surfaceNormal)), vec3(4.));
      weights /= max(dot(weights, vec3(1.)), .001);
      vec3 spDx = dFdx(surfacePosition);
      vec3 spDy = dFdy(surfacePosition);
      vec4 rockProc = triplanar(rockMap, surfacePosition * .038, weights);
      vec4 groundProc = texture2D(groundMap, surfacePosition.xz * .07);
      float macroVar = texture2D(groundMap, surfacePosition.xz * .002).a;
      float macroNoise = texture2D(groundMap, surfacePosition.xz * .0013 + vec2(.37, .61)).a;
      float drainage = texture2D(groundMap, surfacePosition.xz * .008).a;
      // Splat factors: slope/height first, broken by macro noise so the
      // boundary is irregular, then refined by PBR height below.
      float cliffBase = 1. - smoothstep(.52, .86, normalize(surfaceNormal).y);
      float cliff = clamp(cliffBase + (macroNoise - .5) * .5 * 4. * cliffBase * (1. - cliffBase), 0., 1.);
      float shoreBase = 1. - smoothstep(.5, 7., surfacePosition.y);
      float shore = clamp(shoreBase + (macroVar - .5) * .35 * 4. * shoreBase * (1. - shoreBase), 0., 1.);
      float wet = 1. - smoothstep(-1., 2.8, surfacePosition.y);
      vec3 groundPhoto = groundMean;
      vec3 groundOrm = vec3(1., .92, .5);
      vec2 groundNxy = vec2(0.);
      vec3 rockPhoto = rockMean;
      vec3 rockOrm = vec3(1., .88, .5);
      vec3 rockPerturb = vec3(0.);
      vec3 sandPhoto = sandMean;
      vec3 sandOrm = vec3(1., .96, .5);
      vec2 sandNxy = vec2(0.);
      if (photoBlend > .001) {
        if (cliff < .99) {
          SkyPbr g = skyStochastic(groundAlbedo, groundNormal, groundOrmTex,
            surfacePosition.xz * groundScale, spDx.xz * groundScale,
            spDy.xz * groundScale, groundMean, 7, terrainQuality);
          groundPhoto = g.albedo; groundOrm = g.orm; groundNxy = g.normalXY;
        }
        if (cliff > .01) {
          vec3 rp;
          SkyPbr r = skyTriplanarPbr(rockAlbedo, rockNormal, rockOrmTex,
            surfacePosition * rockScale, spDx * rockScale, spDy * rockScale,
            weights, rockMean, 23, terrainQuality, rp);
          rockPhoto = r.albedo; rockOrm = r.orm; rockPerturb = rp;
        }
        if (shore > .01) {
          SkyPbr s = skyStochastic(sandAlbedo, sandNormal, sandOrmTex,
            surfacePosition.xz * sandScale, spDx.xz * sandScale,
            spDy.xz * sandScale, sandMean, 41, terrainQuality);
          sandPhoto = s.albedo; sandOrm = s.orm; sandNxy = s.normalXY;
        }
        // Height-aware splat: raised rock/sand wins the boundary,
        // sunken ground keeps it, so edges follow the material relief.
        cliff = clamp(cliff + (rockOrm.z - groundOrm.z) * .18 * 4. * cliff * (1. - cliff), 0., 1.);
        shore = clamp(shore + (sandOrm.z - groundOrm.z) * .15 * 4. * shore * (1. - shore), 0., 1.);
      }
      vec3 groundRgb = mix(groundProc.rgb, groundPhoto * surfaceTint * groundTintMul, photoBlend);
      vec3 rockRgb = mix(rockProc.rgb, rockPhoto * surfaceTint * rockTintMul, photoBlend);
      vec4 surface = vec4(mix(groundRgb, rockRgb, cliff),
                          mix(groundProc.a, rockProc.a, cliff));
      float veg = vegAmount * smoothstep(.34, .78, macroVar) * (1. - cliff) *
        (1. - smoothstep(16., 95., surfacePosition.y));
      surface.rgb = mix(surface.rgb, vegTint * (.62 + macroVar * .7), veg * .6);
      float strataBand = .5 + .5 * sin(surfacePosition.y * 1.3 + macroVar * 10.);
      surface.rgb *= 1. + (strataBand - .5) * strataAmount * cliff;
      float scree = smoothstep(.22, .52, cliff) * (1. - smoothstep(.68, .95, cliff));
      surface.rgb = mix(surface.rgb, shoreColor * 1.06, scree * .16);
      float high = highAmount * smoothstep(52., 135., surfacePosition.y) * (1. - cliff * .45);
      surface.rgb = mix(surface.rgb, highTint * (.7 + macroVar * .45), high * .55);
      vec3 sand = mix(shoreColor * (.68 + groundProc.a * .5),
                      sandPhoto * surfaceTint * sandTintMul, photoBlend);
      float macro = macroVar;
      float cavity = .82 + .18 * smoothstep(.08, .62, surface.a);
      cavity = mix(cavity, 1., photoBlend * .5);
      vec3 blendedOrm = mix(mix(groundOrm, rockOrm, cliff), sandOrm, shore);
      float pbrAo = blendedOrm.x;
      float pbrRough = blendedOrm.y;
      float microFade = (1. - smoothstep(160., 1100., length(vViewPosition))) *
        (1. - photoBlend * .55);
      vec4 microA = texture2D(groundMap, surfacePosition.xz * .55);
      vec4 microB = texture2D(rockMap, surfacePosition.xz * 1.35 + vec2(.41, .17));
      float microGrain = mix(microA.a, microB.a, cliff);
      vec3 microTint = mix(microA.rgb, microB.rgb, cliff);
      diffuseColor.rgb *= mix(surface.rgb, sand, shore) * (.65 + macro * .6 + drainage * .12) *
        (1. - wet * .32) * cavity * mix(1., pbrAo, .5 * photoBlend);
      diffuseColor.rgb *= mix(vec3(1.), microTint * 1.65 + .28, microFade * .34);
      diffuseColor.rgb *= .9 + microGrain * .22 * microFade;
      float relief = mix(groundProc.a * .22, rockProc.a * .8, cliff) * (1. - shore * .6) * (1. - photoBlend * .88);
      vec3 pbrPerturb = mix(vec3(groundNxy.x, 0., groundNxy.y) * groundNormalStrength,
                            rockPerturb * rockNormalStrength, cliff);
      pbrPerturb = mix(pbrPerturb,
                       vec3(sandNxy.x, 0., sandNxy.y) * sandNormalStrength, shore);
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `
      #include <roughnessmap_fragment>
      float procRough = clamp(.82 + surface.a * .15, .6, 1.);
      roughnessFactor = mix(mix(procRough, clamp(pbrRough, .06, 1.), photoBlend), .28, wet);
      roughnessFactor = clamp(roughnessFactor + (macroVar - .5) * .09 - veg * .06, .06, 1.);
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `
      #include <normal_fragment_maps>
      vec3 sigmaX = dFdx(-vViewPosition), sigmaY = dFdy(-vViewPosition);
      vec3 r1 = cross(sigmaY, normal), r2 = cross(normal, sigmaX);
      float determinant = dot(sigmaX, r1);
      if(abs(determinant)>.000001) normal = normalize(abs(determinant) * normal - sign(determinant) * (dFdx(relief) * r1 + dFdy(relief) * r2));
      float pbrFade = 1. - smoothstep(300., 2000., length(vViewPosition)) * .55;
      normal = normalize(normal + mat3(viewMatrix) * pbrPerturb * photoBlend * .62 * pbrFade);
      // Procedural fine-detail normal (pebbles/cracks/grain), triplanar
      // at two scales; reduced where the PBR normal already carries it.
      vec3 dxn=texture2D(detailNormal,surfacePosition.yz*.42).xyz*2.-1.;
      vec3 dyn=texture2D(detailNormal,surfacePosition.xz*.42).xyz*2.-1.;
      vec3 dzn=texture2D(detailNormal,surfacePosition.xy*.42).xyz*2.-1.;
      vec3 detailPerturb=vec3(0.,dxn.x,dxn.y)*weights.x+vec3(dyn.x,0.,dyn.y)*weights.y+vec3(dzn.x,dzn.y,0.)*weights.z;
      vec3 dxn2=texture2D(detailNormal,surfacePosition.yz*.11+vec2(.37,.71)).xyz*2.-1.;
      vec3 dyn2=texture2D(detailNormal,surfacePosition.xz*.11+vec2(.37,.71)).xyz*2.-1.;
      vec3 dzn2=texture2D(detailNormal,surfacePosition.xy*.11+vec2(.37,.71)).xyz*2.-1.;
      detailPerturb+=(vec3(0.,dxn2.x,dxn2.y)*weights.x+vec3(dyn2.x,0.,dyn2.y)*weights.y+vec3(dzn2.x,dzn2.y,0.)*weights.z)*.55;
      float detailFade=1.-smoothstep(400.,2400.,length(vViewPosition));
      normal=normalize(normal+mat3(viewMatrix)*detailPerturb*(.16+.42*cliff)*(.35+.65*detailFade)*(1.-photoBlend*.3));
      // Specular antialiasing (Balanced and up): detail that changes
      // within a pixel becomes roughness instead of sparkling aliases.
      if(terrainQuality>0.){vec3 dnX=dFdx(normal);vec3 dnY=dFdy(normal);
       float variance=min((dot(dnX,dnX)+dot(dnY,dnY))*2.,.18);
       roughnessFactor=clamp(sqrt(roughnessFactor*roughnessFactor+terrainQuality*variance),.06,1.);}
    `,
    );
  };
  mat.customProgramCacheKey = () => "skychrome-stochastic-pbr-3.12";
  return mat;
}

const display = `vec3 displayColor(vec3 c){c=max(c,vec3(0.));c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return sqrt(clamp(c,0.,1.));}`;
const glslNoise = `
float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.)),f.x),f.y);}
float f2(vec2 p){return n2(p)*.57+n2(p*2.03)*.28+n2(p*4.09)*.15;}`;
export function upgradeSky(material) {
  Object.assign(material.uniforms, {
    time: { value: 0 },
    detail: { value: 1 },
    starAmount: { value: 0 },
  });
  material.vertexShader = `varying vec3 skyRay;void main(){skyRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  material.fragmentShader =
    display +
    glslNoise +
    `
    varying vec3 skyRay; uniform vec3 top,horizon,sunDirection,sunColor; uniform float time,detail,starAmount;
    void main(){
      vec3 ray=normalize(skyRay);float altitude=clamp(ray.y,0.,1.);float mu=dot(ray,sunDirection);
      vec3 color=mix(horizon,top,pow(smoothstep(0.,.55,altitude),.6));
      // Rayleigh-style blue deepening overhead, warm aerosol band at the
      // horizon and a two-lobe Mie forward-scatter around the sun.
      color=mix(color,top*vec3(.82,.9,1.12),smoothstep(.25,.95,altitude)*.3);
      color+=horizon*vec3(1.05,.82,.58)*pow(1.-altitude,6.)*.18;
      float mie=.006/pow(max(.02,1.04-1.02*mu),1.25);
      float aureole=.045/pow(max(.015,1.012-1.01*mu),1.6);
      color+=sunColor*(mie*.45+aureole*.15+pow(max(mu,0.),24.)*.05+pow(max(mu,0.),420.)*.5);
      if(detail>.5 && ray.y>.025){
        vec2 p=ray.xz/(ray.y+.15)*1.65+vec2(time*.0015,0.);
        float cirrus=smoothstep(.58,.74,f2(p*vec2(.9,4.2)+f2(p*3.)))*smoothstep(.02,.22,ray.y);
        float cirrusFine=smoothstep(.6,.78,f2(p*vec2(2.6,9.5)+f2(p*6.5)*1.4))*smoothstep(.03,.3,ray.y);
        float cirrusWisp=smoothstep(.62,.82,f2(p*vec2(5.5,18.)+f2(p*13.)*1.8+vec2(time*.004,0.)))*smoothstep(.05,.42,ray.y);
        vec3 cirrusTint=mix(vec3(.42,.48,.55),sunColor*.85,pow(max(mu,0.),3.)*.75);
        color=mix(color,cirrusTint,cirrus*.2+cirrusFine*.14+cirrusWisp*.09);
      }
      // Aerosol horizon haze, warmer toward the sun azimuth.
      vec3 hazeTint=mix(horizon*1.04,sunColor*.92,pow(max(mu,0.),2.5)*.55);
      color=mix(color,hazeTint,pow(1.-altitude,11.)*.25);
      // v3.7.0 night stars: hashed cell points, fading near horizon.
      if(starAmount>.01 && ray.y>.02){
        vec3 cell=floor(ray*220.);
        float starHash=fract(sin(dot(cell,vec3(12.9898,78.233,37.719)))*43758.5453);
        float star=smoothstep(.9985,1.,starHash)*smoothstep(.02,.3,ray.y);
        float twinkle=.78+.22*sin(time*(1.5+starHash*3.)+starHash*80.);
        vec3 starTint=mix(vec3(.72,.82,1.),vec3(1.,.86,.68),fract(starHash*17.));
        color+=starTint*star*starAmount*1.6*twinkle;
      }
      float disc=smoothstep(.99997,.99999,mu);color=mix(color,sunColor*3.5,disc);
      gl_FragColor=vec4(displayColor(color),1.);
    }`;
  material.needsUpdate = true;
}

// v3.9.0 sea: multi-scale Gerstner waves (long swell + chop with
// horizontal crest displacement), analytic slopes for lighting, crest
// foam/whitecaps, depth colour with analytic island shallows/surf, sun
// and moon glitter, and sharp planar reflections (src/reflections.js).
// SEA_WAVES mirrors the GLSL constants so Node tests can verify
// amplitude/wavelength bounds; keep the two in sync. Gameplay water
// level is unchanged (mean height 0 around the existing ocean plane at
// y=-2, total amplitude < 2 so crests stay at/below y=0), so
// collision/clearance logic is unaffected.
export const SEA_WAVES = Object.freeze([
  Object.freeze({ dir: [0.82, 0.57], wavelength: 380, amplitude: 0.95, speed: 0.85, steepness: 0.55 }),
  Object.freeze({ dir: [-0.45, 0.89], wavelength: 220, amplitude: 0.58, speed: 1.05, steepness: 0.5 }),
  Object.freeze({ dir: [0.96, -0.28], wavelength: 120, amplitude: 0.3, speed: 1.45, steepness: 0.42 }),
  Object.freeze({ dir: [-0.2, -0.98], wavelength: 64, amplitude: 0.15, speed: 1.9, steepness: 0.35 }),
]);
// v3.11.5: endless-distance precision. The raw distance reached
// float32 shader uniforms, so after long free flight the sea
// coordinate quantised (sparkle/ripple jitter). Every ripple scale
// is an integer number of RepeatWrapping cycles per 1000 units
// (.021/.049/.13/.31/.63/1.35 -> 21/49/130/310/630/1350) and the
// sparkle cell is reduced modulo 6500 in-shader, so reducing the
// distance modulo 1000 is exact for both. Gerstner wavelengths do
// not divide 1000, so the removed whole thousands are folded into
// per-wave phase offsets here in double precision, using the same
// 6.2831853 constant as the GLSL. Never a 3900 wrap: that is the
// terrain cycle and would jump the sea.
export function seaDistanceState(distance) {
  const reduced = ((distance % 1000) + 1000) % 1000;
  const removed = distance - reduced;
  const tau = 6.2831853;
  const phases = SEA_WAVES.map((w) => {
    const a = -(tau / w.wavelength) * w.dir[1] * removed;
    // Reduce modulo true 2*pi (GLSL sin/cos), not the 6.2831853
    // wave-number constant, or the error grows with distance.
    const turn = Math.PI * 2;
    return ((a % turn) + turn) % turn;
  });
  return { reduced, phases };
}
export function seaWaveHeight(x, z, t) {
  let h = 0;
  for (const w of SEA_WAVES) {
    const k = (Math.PI * 2) / w.wavelength;
    h += w.amplitude * Math.sin(k * (w.dir[0] * x + w.dir[1] * z) - w.speed * t);
  }
  return h;
}
// Ocean grid concentration (v3.9.0): the 16000-unit ocean plane used a
// uniform grid, so even Ultra vertices sat 25 units apart and the
// geometric waves aliased into invisibility. Remap grid coordinates
// with a signed power curve so vertices cluster near the flight
// corridor (x=0, plane-y=-3000 which is world z at the camera) and
// spread out toward the horizon, where fog hides the coarseness.
// Monotonic, endpoints fixed, pure for tests.
export function waterGridCoordinate(u, centre = 0, half = 8000, power = 1.45) {
  // Piecewise signed-power remap of [-half, half] onto itself,
  // concentrated at `centre`: each side scales by its own length so
  // both endpoints stay fixed for any centre inside the range.
  const clamped = Math.max(-half, Math.min(half, u));
  if (clamped < centre) {
    const t = (centre - clamped) / (half + centre);
    return centre - Math.pow(t, power) * (half + centre);
  }
  const t = (clamped - centre) / (half - centre);
  return centre + Math.pow(t, power) * (half - centre);
}
const waves = `
uniform vec4 seaPhase;
vec3 gerstner(vec2 p,float t,out vec2 slope,out float crest){
  vec3 disp=vec3(0.);slope=vec2(0.);crest=0.;
  // wave(dir, wavelength, amplitude, speed, steepness) x4 — see SEA_WAVES
  for(int i=0;i<4;i++){
    vec2 dir;float len,amp,spd,steep,off;
    if(i==0){dir=vec2(.82,.57);len=380.;amp=.95;spd=.85;steep=.55;off=seaPhase.x;}
    else if(i==1){dir=vec2(-.45,.89);len=220.;amp=.58;spd=1.05;steep=.5;off=seaPhase.y;}
    else if(i==2){dir=vec2(.96,-.28);len=120.;amp=.3;spd=1.45;steep=.42;off=seaPhase.z;}
    else{dir=vec2(-.2,-.98);len=64.;amp=.15;spd=1.9;steep=.35;off=seaPhase.w;}
    float k=6.2831853/len;
    float phase=k*dot(dir,p)-spd*t+off;
    float s=sin(phase),c=cos(phase);
    disp.y+=amp*s;
    disp.xz+=dir*(steep*amp*c);
    slope+=dir*(amp*k*c);
    crest+=max(s,0.)*amp;
  }
  crest/=1.98;
  return disp;
}`;
export function upgradeWater(material) {
  // Island shallows/surf (v3.9.0): 16 islands as vec4(x, wrappedZ,
  // size, angle), refreshed per frame by the renderer. The fragment
  // shader evaluates the same coast function as terrain-shape.js so
  // turquoise shallows and the animated surf band hug the real coast.
  material.uniforms.detailQuality = terrainQuality;
  material.uniforms.seaPhase = { value: new T.Vector4(0, 0, 0, 0) };
  material.uniforms.islands = {
    value: Array.from({ length: 16 }, () => new T.Vector4(0, -99999, 1, 0)),
  };
  material.vertexShader =
    waves +
    `
    uniform float time,distance;varying vec3 vWorld;varying float vCrest;varying vec2 vSlope;
    void main(){vec4 world=modelMatrix*vec4(position,1.);vec2 slope;float crest;
    vec3 disp=gerstner(vec2(world.x,world.z-distance),time,slope,crest);
    world.xyz+=disp;vSlope=slope;vCrest=crest;vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`;
  material.fragmentShader =
    display +
    waves +
    `
    varying vec3 vWorld;varying float vCrest;varying vec2 vSlope;
    uniform float time,distance;uniform vec3 eye,waterColor,fogColor,skyColor,sunDirection,sunColor;uniform sampler2D ripple;
    uniform vec4 islands[16];uniform float detailQuality;
    float whash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    // Coast value matching islandHeight(): >0 land, 0 waterline,
    // negative open sea (magnitude ~ distance/size). Returns the
    // largest (closest to land) value over all islands.
    float coastValue(vec2 p){
      float best=-10.;
      for(int i=0;i<16;i++){
        vec4 isl=islands[i];
        vec2 d=p-isl.xy;
        float reach=isl.z*2.6;
        if(dot(d,d)>reach*reach) continue;
        float ca=cos(isl.w),sa=sin(isl.w);
        vec2 local=vec2(ca*d.x-sa*d.y,sa*d.x+ca*d.y);
        vec2 uv=local/isl.z;
        float radius=length(vec2(uv.x/1.3,uv.y/1.5));
        float wobble=1.-smoothstep(.8,1.1,radius);
        float coast=1.-radius+(sin(local.x*.036+float(i))*.15
          +cos(local.y*.035+local.x*.012)*.12
          +sin(local.y*.08-local.x*.053)*.05)*wobble;
        best=max(best,coast);
      }
      return best;
    }
    void main(){
      vec2 p=vec2(vWorld.x,vWorld.z-distance);float range=length(eye-vWorld);
      float nearDetail=1.-smoothstep(180.,2100.,range);
      vec4 a=texture2D(ripple,p*.021+vec2(time*.012,-time*.008));
      vec4 b=texture2D(ripple,p*.049+vec2(-time*.008,time*.017));
      vec4 c2=texture2D(ripple,p*.13+vec2(time*.03,time*.021));
      vec4 d2=texture2D(ripple,p*.31+vec2(-time*.045,-time*.03));
      vec4 e2=texture2D(ripple,p*.63+vec2(time*.07,-time*.052));
      vec4 f2=texture2D(ripple,p*1.35+vec2(-time*.11,time*.09));
      vec2 slope=vSlope+(1.-a.rg-b.gr)*(.17*nearDetail+.02)+(.5-c2.rg)*.13*nearDetail+(.5-d2.gr)*.07*nearDetail+(.5-e2.rg)*.04*nearDetail+(.5-f2.rg)*.022*nearDetail; // ripple stores negative gradient
      vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));vec3 view=normalize(eye-vWorld);
      float fresnel=.02+.98*pow(max(0.,1.-max(dot(normal,view),0.)),5.);
      // Reflection factor: physical fresnel, lifted slightly so sky,
      // island and jet reflections read from flight altitude too.
      float reflectMix=clamp(fresnel*1.25+.05,0.,1.);
      vec3 reflection=mix(fogColor,skyColor,smoothstep(-.05,.65,reflect(-view,normal).y));
      float sss=pow(max(dot(view,-sunDirection),0.),3.)*max(sunDirection.y,0.);
      // Depth colour: dark troughs, turquoise sunlit crests (subsurface).
      vec3 deep=mix(waterColor*(.38+a.b*.18),waterColor*1.1+vec3(.01,.09,.1),sss*.55);
      vec3 shallowTint=waterColor*1.5+vec3(.03,.22,.2);
      deep=mix(deep,shallowTint,clamp(vCrest*.75+sss*.35,0.,1.)*.55);
      // Island shallows: turquoise shelf fading to deep blue offshore,
      // plus an animated surf band rolling onto the waterline.
      float coast=coastValue(vWorld.xz);
      float shelf=exp(min(coast,0.)*7.5)*smoothstep(-.55,-.3,coast);
      deep=mix(deep,shallowTint*1.12,shelf*.72);
      // Sun caustic lace on the shelf, near-detail only.
      float caustic=pow(max(0.,1.-abs(a.b-b.b)*3.2),6.)*shelf*nearDetail*max(sunDirection.y,0.);
      deep+=vec3(.05,.09,.08)*caustic;
      // Surf centred on the real waterline: with the -4.5 seabed
      // shelf, islandHeight == -2 (water level) at coast ~= -0.064.
      float surfBand=(1.-smoothstep(.0,.13,abs(coast+.064)))
        *(.55+.45*sin(time*1.5-coast*46.+a.b*5.));
      float surf=clamp(surfBand,0.,1.)*(.35+.65*nearDetail);
      vec3 color=mix(waterColor,reflection,reflectMix);
      color=mix(deep+vec3(.002,.02,.024)*nearDetail,reflection,reflectMix);
      float nh=max(dot(normal,normalize(view+sunDirection)),0.);
      float rough=mix(.2,.09,nearDetail),a2=pow(rough,4.);
      float spec=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.));
      color+=sunColor*min(spec*.02,3.)*smoothstep(-.05,.12,sunDirection.y);
      vec2 sparkleCell=floor(p*6.5);sparkleCell.y=mod(sparkleCell.y,6500.);
      float sparkle=pow(whash(sparkleCell+floor(time*2.7)),7.);
      float cellsPerPixel=max(fwidth(p.x),fwidth(p.y))*6.5;
      sparkle*=mix(1.,1.-smoothstep(.7,1.6,cellsPerPixel),detailQuality);
      float glitter=pow(nh,340.)*(.3+1.7*sparkle)*nearDetail;
      color+=sunColor*glitter*1.5*smoothstep(-.02,.14,sunDirection.y);
      // Whitecaps: foam breaks on Gerstner crests, broken up by ripple
      // detail so it streaks instead of forming smooth bands.
      float crestFoam=smoothstep(.6,.9,vCrest+(a.b-.5)*.34+(c2.b-.5)*.2)*nearDetail;
      float rippleFoam=smoothstep(.8,.98,a.b*b.b+c2.b*.22+e2.b*.14)*nearDetail;
      float foam=clamp(crestFoam*.85+rippleFoam*.4+surf*.8,0.,1.);
      color=mix(color,vec3(.74,.8,.79),foam*.66);
      float haze=1.-exp(-range*range*.000000095);
      vec3 hazeColor=mix(fogColor,skyColor,.38);
      gl_FragColor=vec4(displayColor(mix(color,hazeColor,haze)),1.);
    }`;
  material.needsUpdate = true;
}

export function planetTextures(width = 1024, height = 512) {
  const albedo = new Uint8Array(width * height * 4),
    relief = albedo.slice(),
    clouds = albedo.slice(),
    roughness = albedo.slice(),
    cities = albedo.slice();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // Texel centres: (width-1) duplicated the seam column under
      // RepeatWrapping, smearing one texel interval.
      const latitude = ((y + 0.5) / height - 0.5) * Math.PI,
        longitude = ((x + 0.5) / width) * Math.PI * 2;
      const dx = Math.cos(latitude) * Math.cos(longitude),
        dy = Math.sin(latitude),
        dz = Math.cos(latitude) * Math.sin(longitude);
      const n = fbm(dx * 3.6 + 7, dy * 3.6 + 11, dz * 3.6 + 3);
      const mountains = fbm(dx * 24 + 20, dy * 24, dz * 24, 3);
      const land = smooth(0.49, 0.535, n),
        ice = smooth(0.78, 0.94, Math.abs(dy) + n * 0.1);
      const desert =
        smooth(0.25, 0.55, Math.abs(dy)) *
        (1 - smooth(0.55, 0.7, Math.abs(dy))) *
        smooth(0.46, 0.62, n);
      const depth = smooth(0.18, 0.49, n);
      let c = [
        4 + depth * 14 + mountains * 7,
        16 + depth * 34 + mountains * 22,
        42 + depth * 42 + mountains * 29,
      ];
      const ground = [
        35 + mountains * 52 + desert * 83,
        55 + mountains * 57 + desert * 46,
        29 + mountains * 30 + desert * 31,
      ];
      c = c.map(
        (v, k) =>
          (v * (1 - land) + ground[k] * land) * (1 - ice) +
          [211, 225, 233][k] * ice,
      );
      // Turquoise shallows hugging every coastline.
      const shallow = smooth(0.455, 0.495, n) * (1 - land) * (1 - ice);
      c = c.map((v, k) => v * (1 - shallow * 0.65) + [38, 128, 138][k] * shallow * 0.65);
      const warp = fbm(dx * 7 + 80, dy * 7 + 40, dz * 7 + 60, 3);
      const cloud =
        smooth(
          0.51,
          0.71,
          fbm(dx * 13 + warp * 1.8 + 30, dy * 13 + warp * 0.7, dz * 13, 4),
        ) * 0.85;
      const city =
        land *
        (1 - ice) *
        smooth(0.48, 0.53, n) *
        (1 - smooth(0.55, 0.62, n)) *
        (mountains > 0.63 ? 1 : 0);
      const i = (y * width + x) * 4;
      albedo.set([...c, 255], i);
      relief.set(
        [
          128 + land * mountains * 85,
          128 + land * mountains * 85,
          128 + land * mountains * 85,
          255,
        ],
        i,
      );
      roughness.set([0, land * 220 + (1 - land) * 65, 0, 255], i);
      clouds.set([235, 241, 247, cloud * 255], i);
      cities.set([city * 255, city * 170, city * 65, 255], i);
    }
  return {
    map: texture(albedo, width, height, true),
    bumpMap: texture(relief, width, height),
    roughnessMap: texture(roughness, width, height),
    clouds: texture(clouds, width, height, true),
    cities: texture(cities, width, height, true),
  };
}

export function nebulaTexture() {
  const w = 2048,
    h = 1024,
    data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = ((x + 0.5) / w) * Math.PI * 2,
        v = ((y + 0.5) / h) * Math.PI;
      const dx = Math.sin(v) * Math.cos(u),
        dy = Math.cos(v),
        dz = Math.sin(v) * Math.sin(u);
      const dust = fbm(dx * 7 + 40, dy * 7 + 18, dz * 7 + 9, 4);
      const band = Math.exp(-Math.pow((dy + dx * 0.25 - dz * 0.12) * 4.2, 2));
      const lanes = fbm(dx * 18 + 90, dy * 18 + 30, dz * 18 + 70, 3);
      const glow =
        Math.pow(Math.max(0, dust - 0.27), 2) *
        band *
        (0.55 + lanes * 0.8) *
        (lanes > 0.72 ? 0.35 : 1);
      data.set(
        [2 + glow * 44, 3 + glow * 58, 7 + glow * 100, 255],
        (y * w + x) * 4,
      );
    }
  return texture(data, w, h, true);
}
