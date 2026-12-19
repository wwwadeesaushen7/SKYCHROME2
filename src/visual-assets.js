import * as T from "./three.js";
import { assetUrl } from "./asset-url.js";

export const visualAssets = { loaded: 0, total: 0, pending: 0, errors: [] };
export const photographicBlend = { value: 0 };
const cache = new Map();
const url = (name) => assetUrl(`textures/${name}`);
function track(promise, name) {
  visualAssets.total++;
  visualAssets.pending++;
  return promise
    .then((value) => {
      visualAssets.loaded++;
      return value;
    })
    .catch((error) => {
      visualAssets.errors.push(`${name}: ${error.message}`);
      throw error;
    })
    .finally(() => visualAssets.pending--);
}
function imageEntry(name, color = false, normal = false) {
  if (cache.has(name)) return cache.get(name);
  const texture = new T.Texture();
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.anisotropy = 16;
  if (color) texture.colorSpace = T.SRGBColorSpace;
  // Neutral 1x1 placeholder: Three's empty texture is (0,0,0,0), so a
  // permanently failed map would black out unconditional consumers
  // (Space rocks), decode as a (-1,-1,-1) normal and zero roughness.
  // loaded stays false, so terrain photographic blend is unchanged and
  // the procedural terrain fallback remains visible.
  texture.image = {
    data: new Uint8Array(normal ? [128, 128, 255, 255] : [255, 255, 255, 255]),
    width: 1,
    height: 1,
  };
  texture.needsUpdate = true;
  const entry = {
    texture,
    loaded: false,
    started: false,
    ready: null,
    start() {
      if (entry.started) return entry.ready;
      entry.started = true;
      entry.ready = track(
        new Promise((resolve, reject) => {
          const bitmap = new Image();
          bitmap.onload = () => {
            texture.image = bitmap;
            texture.needsUpdate = true;
            entry.loaded = true;
            resolve(texture);
          };
          bitmap.onerror = () =>
            reject(new Error("Bundled texture could not be loaded"));
          bitmap.src = url(name);
        }),
        name,
      );
      return entry.ready;
    },
  };
  cache.set(name, entry);
  return entry;
}

// Round 9 generated PBR sets (scripts/make-pbr-textures.py ->
// texture-data/pbr/manifest.json). meanLinear is the decoded albedo
// mean in linear space, used by the stochastic sampler's variance-
// preserving contrast restoration; normalStrength scales the shader
// normal perturb per material. Albedo is sRGB; normal/ORM are linear.
export const PBR_MATERIALS = {
  grass: { meanLinear: [0.112608, 0.204047, 0.048264], normalStrength: 0.8 },
  rock: { meanLinear: [0.2513, 0.206579, 0.161619], normalStrength: 1.0 },
  sand: { meanLinear: [0.571338, 0.408881, 0.229642], normalStrength: 0.55 },
  ice: { meanLinear: [0.462138, 0.606214, 0.717156], normalStrength: 0.75 },
};
// Which generated material fills each terrain role, per map. Only the
// sets a map needs are loaded: azure grass+rock+sand, canyon/caldera
// rock+sand, glacier ice only.
export function terrainMaterialSets(mapId) {
  if (mapId === "glacier")
    return { ground: "ice", rock: "ice", sand: "ice" };
  if (mapId === "canyon" || mapId === "caldera")
    return { ground: "rock", rock: "rock", sand: "sand" };
  return { ground: "grass", rock: "rock", sand: "sand" };
}
const sets = new Map();
let activeTerrainMap;
function materialSet(material, load) {
  let set = sets.get(material);
  if (!set) {
    const entries = {
      albedo: imageEntry(`pbr/${material}-albedo.jpg`, true),
      normal: imageEntry(`pbr/${material}-normal.jpg`, false, true),
      orm: imageEntry(`pbr/${material}-orm.jpg`),
    };
    set = {
      material,
      albedo: entries.albedo.texture,
      normal: entries.normal.texture,
      orm: entries.orm.texture,
      meanLinear: [...PBR_MATERIALS[material].meanLinear],
      normalStrength: PBR_MATERIALS[material].normalStrength,
      entries,
      get loaded() {
        return Object.values(entries).every((e) => e.loaded);
      },
    };
    sets.set(material, set);
  }
  if (load) {
    const fresh = Object.values(set.entries).filter((e) => !e.started);
    if (fresh.length) {
      Promise.allSettled(fresh.map((e) => e.start())).then(() => {
        // Re-evaluate the map active at settlement, not the first caller.
        if (activeTerrainMap) photographicTerrain(activeTerrainMap);
      });
    }
  }
  return set;
}
// activate=false only borrows the rock set (Space rocks); it must not
// change the blend for the terrain map actually being shown, and it
// does not load ground/sand sets the borrower does not need.
export function photographicTerrain(mapId, activate = true) {
  if (activate) activeTerrainMap = mapId;
  const roles = terrainMaterialSets(mapId);
  const ground = materialSet(roles.ground, activate);
  const rock = materialSet(roles.rock, true);
  const sand = materialSet(roles.sand, activate);
  if (activate) {
    const required = [...new Set([ground, rock, sand])];
    photographicBlend.value = required.every((s) => s.loaded) ? 1 : 0;
  }
  return { ground, rock, sand };
}

// Radiance RGBE scanlines. Bundled HDRI Haven maps use modern per-channel RLE.
export function decodeRadiance(buffer) {
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  const line = () => {
    let s = "";
    while (offset < bytes.length) {
      const c = bytes[offset++];
      if (c === 10) break;
      s += String.fromCharCode(c);
    }
    return s.trim();
  };
  if (!line().startsWith("#?")) throw new Error("Invalid Radiance header");
  let header;
  do {
    header = line();
  } while (header && offset < bytes.length);
  const match = /^-Y (\d+) \+X (\d+)$/.exec(line());
  if (!match) throw new Error("Unsupported HDR image orientation");
  const height = Number(match[1]),
    width = Number(match[2]);
  if (width < 8 || width > 8192 || height < 1 || height > 4096)
    throw new Error("Unsupported HDR dimensions");
  const data = new Float32Array(width * height * 4),
    scan = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    if (
      bytes[offset++] !== 2 ||
      bytes[offset++] !== 2 ||
      ((bytes[offset++] << 8) | bytes[offset++]) !== width
    )
      throw new Error("Invalid HDR scanline");
    for (let channel = 0; channel < 4; channel++) {
      let x = 0;
      while (x < width) {
        const code = bytes[offset++];
        if (!code) throw new Error("Invalid HDR run");
        if (code > 128) {
          const count = code - 128,
            value = bytes[offset++];
          if (value === undefined) throw new Error("Truncated HDR data");
          if (x + count > width) throw new Error("HDR run overflow");
          scan.fill(value, channel * width + x, channel * width + x + count);
          x += count;
        } else {
          if (x + code > width || offset + code > bytes.length)
            throw new Error("Truncated HDR data");
          scan.set(bytes.subarray(offset, offset + code), channel * width + x);
          offset += code;
          x += code;
        }
      }
    }
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4,
        e = scan[width * 3 + x];
      const scale = e ? Math.pow(2, e - 128) / 256 : 0;
      data[p] = scan[x] * scale;
      data[p + 1] = scan[width + x] * scale;
      data[p + 2] = scan[width * 2 + x] * scale;
      data[p + 3] = 1;
    }
  }
  return { data, width, height };
}
async function hdr(name) {
  return track(
    fetch(url(name))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buffer) => {
        const { data, width, height } = decodeRadiance(buffer);
        // Neutral daylight white balance for the purple dawn capture.
        if (name === "sky-dawn.hdr") {
          for (let i = 0; i < data.length; i += 4) {
            data[i] *= 0.85;
            data[i + 1] *= 1.15;
            data[i + 2] *= 0.7;
          }
        }
        // Half float linear filtering is core WebGL2; full float is not.
        const half = new Uint16Array(data.length);
        const view = new DataView(new ArrayBuffer(4));
        for (let i = 0; i < data.length; i++) {
          view.setFloat32(0, data[i]);
          const x = view.getUint32(0), sign = (x >> 16) & 0x8000;
          let exp = ((x >> 23) & 255) - 112, frac = x & 0x7fffff;
          if (exp <= 0) half[i] = sign;
          else if (exp >= 31) half[i] = sign | 0x7c00;
          else half[i] = sign | (exp << 10) | (frac >> 13);
        }
        const t = new T.DataTexture(half, width, height);
        t.type = T.HalfFloatType;
        t.mapping = 303;
        t.flipY = true;
        t.minFilter = t.magFilter = T.LinearFilter;
        t.needsUpdate = true;
        return t;
      }),
    name,
  );
}
export function loadLighting(owner, onready) {
  for (const [name, target] of [
    ["sky-dawn.hdr", "outdoor"],
    ["hangar.hdr", "hangar"],
  ]) {
    hdr(name)
      .then((texture) => {
        const environment = owner.pmrem.fromEquirectangular(texture);
        texture.dispose();
        onready(target, environment);
        owner.needsRender = true;
      })
      .catch(() => {});
  }
}
