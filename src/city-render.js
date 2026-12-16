// Neon Canyon city renderer: instanced downtown buildings with
// procedural facades, streets, a river bridge and street lights. All
// buildings are always rendered (they are collision geometry); only
// non-colliding detail scales by quality tier.
// v3.7.0 realism pass: 512x1024 facades with window frames, mullions,
// blinds, AC units, signage and grime plus matching normal/roughness
// maps; 1024 street texture with crosswalks and wear; rooftop AC units,
// water towers, helipads and spires; neon signage; street trees; moving
// traffic with headlights; lamp posts with glow; haze layers. Artificial
// light strength follows time of day via setTimeOfDay().
import * as T from "./three.js";
import {
  CITY_RIVER,
  CITY_STYLES,
  cityCoursePoint,
  generateCityBuildings,
} from "./city.js";

function hash(a, b, c = 0) {
  let t = Math.imul(a + c * 13, 374761393) ^ Math.imul(b + c * 7, 668265263);
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967295;
}

const FACADE_PALETTES = [
  // glass, concrete, brick, dark, sandstone
  { base: "#39566b", panel: "#2c4356", window: "#9fd4e8", lit: "#ffd9a0", litRatio: 0.34 },
  { base: "#8b8d89", panel: "#74766f", window: "#33424e", lit: "#ffe3ae", litRatio: 0.3 },
  { base: "#7d4a3a", panel: "#6b3e30", window: "#2e3138", lit: "#ffc98a", litRatio: 0.38 },
  { base: "#2c3138", panel: "#22262c", window: "#7fb6c9", lit: "#ffd9a0", litRatio: 0.42 },
  { base: "#b39b72", panel: "#9c855f", window: "#3a4148", lit: "#ffe8b8", litRatio: 0.28 },
];

export const FACADE_TEXTURE_WIDTH = 768;
export const FACADE_TEXTURE_HEIGHT = 1536;
export const CITY_GROUND_TEXTURE_SIZE = 2048;
export const ROOF_TEXTURE_SIZE = 1024;

function facadeTextures(style, band) {
  const palette = FACADE_PALETTES[style];
  const width = FACADE_TEXTURE_WIDTH;
  const height = FACADE_TEXTURE_HEIGHT;
  const floors = [14, 24, 36][band];
  const cols = 12; // v3.8: narrower windows, believable proportions
  const make = (kind) => {
    const emissiveOnly = kind === "emissive";
    const canvas = document.createElement("canvas");
    // Aux maps (emissive/normal/roughness) at half resolution: the
    // 15 facade sets were ~360 MiB with mips at full res.
    const scale = kind === "albedo" ? 1 : 0.5;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle =
      kind === "normal"
        ? "#8080ff"
        : kind === "roughness"
          ? style === 0
            ? "#3a3a3a"
            : "#c8c8c8"
          : emissiveOnly
            ? "#000000"
            : palette.base;
    ctx.fillRect(0, 0, width, height);
    if (kind === "albedo") {
      // Vertical panel shading and floor slabs.
      for (let c = 0; c <= cols; c++) {
        ctx.fillStyle = palette.panel;
        ctx.fillRect((c * width) / cols - 1, 0, 2, height);
      }
      for (let f = 0; f <= floors; f++) {
        ctx.fillStyle = palette.panel;
        ctx.fillRect(0, (f * height) / floors - 1, width, 2);
      }
      // v3.8.0 material grain: brick courses on brick, fine concrete/
      // stone speckle elsewhere, so facades stop reading as flat paint.
      if (style === 2) {
        ctx.fillStyle = "rgba(40,22,16,0.35)";
        for (let y = 0; y < height; y += 9) ctx.fillRect(0, y, width, 1);
        for (let y = 0, row = 0; y < height; y += 9, row++)
          for (let x = (row % 2) * 16; x < width; x += 32)
            ctx.fillRect(x, y, 1, 9);
      } else {
        for (let i = 0; i < 26000; i++) {
          const v = hash(i, style * 17 + band, 301);
          ctx.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.12})` : `rgba(0,0,0,${(0.5 - v) * 0.14})`;
          ctx.fillRect(hash(i, 2, 302) * width, hash(i, 3, 303) * height, 2, 2);
        }
      }
      // Weathering streaks.
      for (let i = 0; i < 90; i++) {
        const x = hash(i, style * 7 + band, 11) * width;
        ctx.fillStyle = `rgba(20,24,28,${0.04 + hash(i, 3, 12) * 0.11})`;
        ctx.fillRect(x, hash(i, 4, 13) * height * 0.5, 2 + hash(i, 5, 14) * 7, 80 + hash(i, 6, 15) * 420);
      }
      // Per-panel tonal variation so no two bays read identical.
      const cellW0 = width / cols;
      const cellH0 = height / floors;
      for (let f = 0; f < floors; f++)
        for (let c = 0; c < cols; c++) {
          const v = hash(c * 57 + f * 91, style * 31 + band, 77);
          ctx.fillStyle = v > 0.5
            ? `rgba(255,255,255,${(v - 0.5) * 0.14})`
            : `rgba(0,0,0,${(0.5 - v) * 0.16})`;
          ctx.fillRect(c * cellW0, f * cellH0, cellW0, cellH0);
        }
      // Street-level grime and a signage band near the base.
      const grime = ctx.createLinearGradient(0, height * 0.86, 0, height);
      grime.addColorStop(0, "rgba(12,14,16,0)");
      grime.addColorStop(1, "rgba(12,14,16,0.42)");
      ctx.fillStyle = grime;
      ctx.fillRect(0, height * 0.86, width, height * 0.14);
      ctx.fillStyle = "rgba(16,20,24,0.85)";
      ctx.fillRect(0, height * 0.925, width, height * 0.045);
      const signColours = ["#ff5f8f", "#39d5ff", "#ffd166", "#7dff9a", "#c792ff"];
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = signColours[(style + i + band) % signColours.length];
        ctx.globalAlpha = 0.5 + hash(i, style, 88) * 0.5;
        const sx = 14 + i * (width / 5);
        ctx.fillRect(sx, height * 0.938, 34 + hash(i, band, 89) * 44, 7);
        ctx.fillRect(sx, height * 0.952, 22 + hash(i, band, 90) * 30, 5);
      }
      ctx.globalAlpha = 1;
    }
    const cellW = width / cols;
    const cellH = height / floors;
    for (let f = 0; f < floors; f++) {
      for (let c = 0; c < cols; c++) {
        const r = hash(c * 131 + f * 17, style * 101 + band * 13, 3606);
        const lit = r < palette.litRatio;
        if (emissiveOnly && !lit) continue;
        if (kind === "normal" || kind === "roughness") {
          const x = c * cellW + cellW * 0.18;
          const y = f * cellH + cellH * 0.2;
          const w = cellW * 0.64;
          const h = cellH * 0.58;
          if (kind === "normal") {
            // Recessed window: bevel shading around the frame.
            ctx.fillStyle = "#8066f2";
            ctx.fillRect(x - 3, y - 3, w + 6, 5);
            ctx.fillStyle = "#809af2";
            ctx.fillRect(x - 3, y + h - 2, w + 6, 5);
            ctx.fillStyle = "#8f80f2";
            ctx.fillRect(x - 3, y, 5, h);
            ctx.fillStyle = "#7180f2";
            ctx.fillRect(x + w - 2, y, 5, h);
          } else {
            // Glass is smooth (dark = low roughness), frames rougher.
            ctx.fillStyle = "#262626";
            ctx.fillRect(x, y, w, h);
            ctx.strokeStyle = "#8a8a8a";
            ctx.lineWidth = 3;
            ctx.strokeRect(x, y, w, h);
          }
          continue;
        }
        const x = c * cellW + cellW * 0.18;
        const y = f * cellH + cellH * 0.2;
        const w = cellW * 0.64;
        const h = cellH * 0.58;
        if (lit) {
          // v3.11.0: warm homes, cool offices, rare green/amber rooms.
          const temp = hash(c * 71 + f * 37, style * 19 + band, 1201);
          ctx.fillStyle = temp < 0.62 ? palette.lit : temp < 0.86 ? "#cfe8ff" : temp < 0.95 ? "#ffe0a8" : "#b9ffd2";
          ctx.globalAlpha = emissiveOnly ? 0.55 + r : 0.75 + r * 0.25;
        } else {
          // Unlit glass: sky reflection gradient, brighter near the top.
          const grad = ctx.createLinearGradient(x, y, x, y + h);
          grad.addColorStop(0, palette.window);
          grad.addColorStop(1, "#1d2831");
          ctx.fillStyle = grad;
          ctx.globalAlpha = 0.55 + r * 0.4;
        }
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
        if (kind === "albedo") {
          // Frame, centre mullion, sill shadow and blinds/curtains.
          ctx.strokeStyle = "rgba(14,18,22,0.85)";
          ctx.lineWidth = 3;
          ctx.strokeRect(x, y, w, h);
          ctx.fillStyle = "rgba(14,18,22,0.75)";
          ctx.fillRect(x + w / 2 - 1.5, y, 3, h);
          if (style === 0) ctx.fillRect(x, y + h / 2 - 1.5, w, 3);
          ctx.fillStyle = "rgba(255,255,255,0.2)";
          ctx.fillRect(x, y, w, 3);
          ctx.fillStyle = "rgba(0,0,0,0.28)";
          ctx.fillRect(x - 2, y + h, w + 4, 4);
          if (lit && hash(c * 43 + f * 11, style, 1202) < 0.38) {
            // Interior depth: ceiling line, furniture/desk silhouette.
            ctx.fillStyle = "rgba(70,42,22,0.38)";
            ctx.fillRect(x + 2, y + h * 0.72, w - 4, h * 0.28);
            ctx.fillRect(x + w * (0.12 + hash(c, f, 1203) * 0.5), y + h * 0.48, w * 0.2, h * 0.26);
          }
          const blind = hash(c * 31 + f * 7, style + band * 3, 91);
          if (blind < 0.42) {
            ctx.fillStyle = lit ? "rgba(120,80,40,0.35)" : "rgba(210,220,228,0.28)";
            const bh = h * (0.25 + blind);
            for (let by = 0; by < bh; by += 5) ctx.fillRect(x + 2, y + by, w - 4, 2);
          }
          // Wall AC unit under some windows on masonry styles.
          if (style !== 0 && hash(c * 13 + f * 29, style, 92) < 0.16) {
            ctx.fillStyle = "#9aa2a8";
            ctx.fillRect(x + w * 0.18, y + h + 5, w * 0.5, Math.max(7, cellH * 0.16));
            ctx.fillStyle = "rgba(30,36,42,0.7)";
            for (let gy = 0; gy < 3; gy++)
              ctx.fillRect(x + w * 0.22, y + h + 8 + gy * 4, w * 0.42, 2);
          }
          // Diagonal sky reflection sweep on glass curtain walls.
          if (style === 0 && !lit) {
            ctx.fillStyle = "rgba(230,248,255,0.13)";
            ctx.beginPath();
            ctx.moveTo(x, y + h);
            ctx.lineTo(x + w * 0.55, y);
            ctx.lineTo(x + w, y);
            ctx.lineTo(x + w * 0.45, y + h);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }
    const texture = new T.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    if (kind === "albedo" || kind === "emissive")
      texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 16;
    return texture;
  };
  return {
    map: make("albedo"),
    emissiveMap: make("emissive"),
    normalMap: make("normal"),
    roughnessMap: make("roughness"),
  };
}

function groundTexture() {
  const size = CITY_GROUND_TEXTURE_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  // City block: pavement, then an avenue down the middle and a cross
  // street, so the repeating tile reads as a street grid from the air.
  ctx.fillStyle = "#3c4147";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 42000; i++) {
    ctx.fillStyle = `rgba(${20 + hash(i, 1, 21) * 40},${24 + hash(i, 2, 22) * 40},${28 + hash(i, 3, 23) * 40},0.35)`;
    ctx.fillRect(hash(i, 4, 24) * size, hash(i, 5, 25) * size, 3, 3);
  }
  const road = size * 0.34;
  ctx.fillStyle = "#23262b";
  ctx.fillRect(size / 2 - road / 2, 0, road, size);
  ctx.fillRect(0, size / 2 - road / 2, size, road);
  ctx.fillStyle = "#565d64";
  ctx.fillRect(size / 2 - road / 2 - 7, 0, 7, size);
  ctx.fillRect(size / 2 + road / 2, 0, 7, size);
  ctx.fillRect(0, size / 2 - road / 2 - 7, size, 7);
  ctx.fillRect(0, size / 2 + road / 2, size, 7);
  // Lane markings.
  ctx.fillStyle = "#e8d98a";
  for (let y = 8; y < size; y += 42) ctx.fillRect(size / 2 - 2, y, 4, 22);
  for (let x = 8; x < size; x += 42) ctx.fillRect(x, size / 2 - 2, 22, 4);
  ctx.fillStyle = "rgba(230,235,238,0.75)";
  for (const offset of [-road / 4, road / 4]) {
    for (let y = 4; y < size; y += 34)
      ctx.fillRect(size / 2 + offset - 1, y, 2, 16);
    for (let x = 4; x < size; x += 34)
      ctx.fillRect(x, size / 2 + offset - 1, 16, 2);
  }
  // Crosswalks, stop lines, pavement joints and oil stains.
  ctx.fillStyle = "rgba(235,240,242,0.8)";
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(size / 2 - road / 2 + 12 + i * (road / 6), size / 2 - road / 2 - 34, road / 9, 24);
    ctx.fillRect(size / 2 - road / 2 - 34, size / 2 - road / 2 + 12 + i * (road / 6), 24, road / 9);
  }
  ctx.strokeStyle = "rgba(18,20,24,0.5)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo((i * size) / 8, 0);
    ctx.lineTo((i * size) / 8, size);
    ctx.moveTo(0, (i * size) / 8);
    ctx.lineTo(size, (i * size) / 8);
    ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(10,12,14,${0.1 + hash(i, 8, 93) * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(
      size / 2 + (hash(i, 9, 94) - 0.5) * road,
      hash(i, 10, 95) * size,
      14 + hash(i, 11, 96) * 42,
      8 + hash(i, 12, 97) * 22,
      hash(i, 13, 98) * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

// v3.8.0: shared rooftop texture — gravel/tar seams, drains, stains,
// parapet shading and a helipad-style marking ring. Roofs are the city
// surface seen most in flight and were flat colour before.
function roofTexture() {
  const size = ROOF_TEXTURE_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#33373d";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 52000; i++) {
    const v = hash(i, 7, 401);
    ctx.fillStyle = v > 0.5 ? `rgba(210,218,224,${(v - 0.5) * 0.16})` : `rgba(8,10,12,${(0.5 - v) * 0.2})`;
    ctx.fillRect(hash(i, 8, 402) * size, hash(i, 9, 403) * size, 2, 2);
  }
  ctx.strokeStyle = "rgba(14,16,19,0.65)";
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo((i * size) / 4, 0); ctx.lineTo((i * size) / 4, size);
    ctx.moveTo(0, (i * size) / 4); ctx.lineTo(size, (i * size) / 4);
    ctx.stroke();
  }
  for (let i = 0; i < 22; i++) {
    ctx.fillStyle = `rgba(12,14,16,${0.08 + hash(i, 10, 404) * 0.18})`;
    ctx.beginPath();
    ctx.ellipse(hash(i, 11, 405) * size, hash(i, 12, 406) * size,
      30 + hash(i, 13, 407) * 110, 18 + hash(i, 14, 408) * 70,
      hash(i, 15, 409) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(232,217,138,0.55)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(232,217,138,0.55)";
  ctx.font = `bold ${Math.round(size * 0.2)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("H", size / 2, size / 2);
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

export class CityRenderer {
  constructor(scene) {
    this.group = new T.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.buildings = generateCityBuildings().filter((b) => !b.collisionOnly);
    this.dummy = new T.Object3D();
    this.quality = "ultra";

    // Ground slab with the street grid; it follows the camera and the
    // texture scrolls with course distance (see update()).
    this.groundTexture = groundTexture();
    this.groundTexture.repeat.set(20, 110);
    this.ground = new T.Mesh(
      new T.PlaneGeometry(1280, 7920),
      new T.MeshStandardMaterial({
        map: this.groundTexture,
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = 0.02;
    this.ground.receiveShadow = true;
    this.group.add(this.ground);

    // Buildings: instanced per style x height band so facade window
    // scale stays believable. Capacity is the full building list; each
    // frame only the visible window is written.
    this.groups = [];
    const box = new T.BoxGeometry(1, 1, 1);
    for (let style = 0; style < CITY_STYLES.length; style++) {
      for (let band = 0; band < 3; band++) {
        const members = this.buildings.filter(
          (b) =>
            b.style === style &&
            (b.height < 45 ? 0 : b.height < 85 ? 1 : 2) === band,
        );
        if (!members.length) continue;
        const { map, emissiveMap, normalMap, roughnessMap } =
          facadeTextures(style, band);
        const mesh = new T.InstancedMesh(
          box,
          new T.MeshStandardMaterial({
            map,
            emissiveMap,
            normalMap,
            normalScale: new T.Vector2(0.55, 0.55),
            roughnessMap,
            emissive: 0xffc98a,
            emissiveIntensity: 0.55,
            roughness: style === 0 ? 0.32 : 0.78,
            metalness: style === 0 ? 0.55 : 0.12,
            envMapIntensity: style === 0 ? 1.25 : 0.65,
          }),
          members.length,
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        this.groups.push({ mesh, members });
      }
    }

    // Rooftop caps (cover the facade-textured top face) and stepped
    // crowns — crowns are collision geometry, so they always render.
    const roofMaterial = new T.MeshStandardMaterial({
      map: roofTexture(),
      roughness: 0.96,
    });
    this.roofs = new T.InstancedMesh(box, roofMaterial, this.buildings.length);
    this.roofs.castShadow = true;
    this.roofs.receiveShadow = true;
    this.roofs.frustumCulled = false;
    this.group.add(this.roofs);
    const crowned = this.buildings.filter((b) => b.crown);
    this.crowns = new T.InstancedMesh(
      box,
      new T.MeshStandardMaterial({ color: 0x4a525c, roughness: 0.7, metalness: 0.25 }),
      Math.max(1, crowned.length),
    );
    this.crowns.castShadow = true;
    this.crowns.receiveShadow = true;
    this.crowns.frustumCulled = false;
    this.crowned = crowned;
    this.group.add(this.crowns);

    // Antennas + red beacons on tall towers (visual only, tier-scaled).
    const antennae = this.buildings.filter((b) => b.antenna);
    this.antennae = antennae;
    this.antennaMesh = new T.InstancedMesh(
      new T.CylinderGeometry(0.16, 0.42, 1, 6),
      new T.MeshStandardMaterial({ color: 0x394048, roughness: 0.6, metalness: 0.6 }),
      Math.max(1, antennae.length),
    );
    this.antennaMesh.frustumCulled = false;
    this.group.add(this.antennaMesh);
    this.beaconMesh = new T.InstancedMesh(
      new T.SphereGeometry(0.85, 10, 8),
      new T.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false }),
      Math.max(1, antennae.length),
    );
    this.beaconMesh.frustumCulled = false;
    this.group.add(this.beaconMesh);

    // Street lights along the avenues (tier-scaled stride).
    this.lightMesh = new T.InstancedMesh(
      new T.SphereGeometry(0.7, 8, 6),
      new T.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }),
      2200,
    );
    this.lightMesh.frustumCulled = false;
    this.group.add(this.lightMesh);

    // v3.7.0 rooftop detail: AC units, water towers, helipads, spires.
    const propMaterial = new T.MeshStandardMaterial({
      color: 0x59626b,
      roughness: 0.72,
      metalness: 0.35,
    });
    this.roofProps = new T.InstancedMesh(box, propMaterial, this.buildings.length * 2);
    this.roofProps.castShadow = true;
    this.roofProps.frustumCulled = false;
    this.group.add(this.roofProps);
    this.waterTowers = new T.InstancedMesh(
      new T.CylinderGeometry(2.6, 2.9, 6, 12),
      new T.MeshStandardMaterial({ color: 0x6e5747, roughness: 0.9 }),
      400,
    );
    this.waterTowers.castShadow = true;
    this.waterTowers.frustumCulled = false;
    this.group.add(this.waterTowers);
    this.helipads = new T.InstancedMesh(
      new T.CircleGeometry(7, 28),
      new T.MeshStandardMaterial({ color: 0x24313a, roughness: 0.85 }),
      300,
    );
    this.helipads.frustumCulled = false;
    this.group.add(this.helipads);
    this.spires = new T.InstancedMesh(
      new T.ConeGeometry(2.2, 22, 8),
      new T.MeshStandardMaterial({ color: 0x39434e, roughness: 0.45, metalness: 0.6 }),
      400,
    );
    this.spires.castShadow = true;
    this.spires.frustumCulled = false;
    this.group.add(this.spires);
    // Neon signage planes facing the course.
    this.signage = new T.InstancedMesh(
      new T.PlaneGeometry(16, 4.5),
      new T.MeshBasicMaterial({ toneMapped: false, side: T.DoubleSide }),
      600,
    );
    this.signage.frustumCulled = false;
    this.group.add(this.signage);
    this.signageColours = [0xff5f8f, 0x39d5ff, 0xffd166, 0x7dff9a, 0xc792ff, 0xff8a5c];
    // Street trees: trunks + canopies along avenues.
    this.treeTrunks = new T.InstancedMesh(
      new T.CylinderGeometry(0.32, 0.5, 5, 6),
      new T.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.95 }),
      1200, // full-course static capacity (v3.10.0)
    );
    this.treeTrunks.frustumCulled = false;
    this.group.add(this.treeTrunks);
    this.treeCanopies = new T.InstancedMesh(
      new T.IcosahedronGeometry(3.4, 1),
      new T.MeshStandardMaterial({ color: 0x2e5d33, roughness: 0.92, flatShading: true }),
      1200,
    );
    this.treeCanopies.castShadow = true;
    this.treeCanopies.frustumCulled = false;
    this.group.add(this.treeCanopies);
    // Moving traffic with headlights.
    this.cars = new T.InstancedMesh(
      new T.BoxGeometry(3.4, 1.5, 7.5),
      new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.55 }),
      240,
    );
    this.cars.frustumCulled = false;
    this.group.add(this.cars);
    this.carCabins = new T.InstancedMesh(
      new T.BoxGeometry(2.9, 1.15, 3.6),
      new T.MeshStandardMaterial({ color: 0x18222c, roughness: 0.18, metalness: 0.4 }),
      240,
    );
    this.carCabins.frustumCulled = false;
    this.group.add(this.carCabins);
    this.headlights = new T.InstancedMesh(
      new T.SphereGeometry(0.42, 8, 6),
      new T.MeshBasicMaterial({ color: 0xfff2c4, toneMapped: false }),
      480,
    );
    this.headlights.frustumCulled = false;
    this.group.add(this.headlights);
    this.carColours = [0xb8bcc2, 0x2c4a72, 0x8c2f2f, 0x22262c, 0xd8d3c4, 0x3f6b4f, 0xc77b2e];
    // Lamp posts + additive glow halos.
    this.lampPosts = new T.InstancedMesh(
      new T.CylinderGeometry(0.14, 0.2, 9, 6),
      new T.MeshStandardMaterial({ color: 0x30363e, roughness: 0.6, metalness: 0.6 }),
      2200,
    );
    this.lampPosts.frustumCulled = false;
    this.group.add(this.lampPosts);
    this.lampGlow = new T.InstancedMesh(
      new T.SphereGeometry(2.6, 10, 8),
      new T.MeshBasicMaterial({
        color: 0xffc98a,
        transparent: true,
        opacity: 0.12,
        blending: 2, // AdditiveBlending (vendored shim has no constant)
        depthWrite: false,
        toneMapped: false,
      }),
      2200,
    );
    this.lampGlow.frustumCulled = false;
    this.group.add(this.lampGlow);
    // Haze layers between tower rows (atmospheric depth).
    const hazeCanvas = document.createElement("canvas");
    hazeCanvas.width = 64;
    hazeCanvas.height = 256;
    const hz = hazeCanvas.getContext("2d");
    const grad = hz.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.35)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    hz.fillStyle = grad;
    hz.fillRect(0, 0, 64, 256);
    const hazeTexture = new T.CanvasTexture(hazeCanvas);
    this.haze = [];
    for (let i = 0; i < 8; i++) {
      const plane = new T.Mesh(
        new T.PlaneGeometry(1100, 230),
        new T.MeshBasicMaterial({
          map: hazeTexture,
          color: 0xd8c9b8,
          transparent: true,
          opacity: 0.1,
          depthWrite: false,
          fog: false,
        }),
      );
      plane.position.y = 95;
      plane.frustumCulled = false;
      this.group.add(plane);
      this.haze.push(plane);
    }
    this.timeOfDay = null;
    this.lightScale = 1;
    this.beaconScale = 1;

    // River + bridge at CITY_RIVER. v3.9.0: animated ripple normal
    // map + stronger environment reflection so the river reads as
    // moving water reflecting sky/city light, not a flat slab. The
    // offset scrolls in update().
    const riverCanvas = document.createElement("canvas");
    riverCanvas.width = riverCanvas.height = 256;
    const rc = riverCanvas.getContext("2d");
    rc.fillStyle = "#8080ff";
    rc.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const v = hash(i, 401);
      rc.fillStyle = `rgba(${90 + v * 80},${90 + hash(i, 402) * 80},255,0.5)`;
      const x = hash(i, 403) * 256, y = hash(i, 404) * 256;
      for (const ox of x < 32 ? [0, 256] : x > 224 ? [0, -256] : [0])
        for (const oy of y < 32 ? [0, 256] : y > 224 ? [0, -256] : [0]) {
          rc.beginPath();
          rc.ellipse(x + ox, y + oy,
            6 + hash(i, 405) * 22, 1.5 + hash(i, 406) * 3.5,
            (hash(i, 407) - 0.5) * 0.5, 0, Math.PI * 2);
          rc.fill();
        }
    }
    this.riverNormal = new T.CanvasTexture(riverCanvas);
    this.riverNormal.wrapS = this.riverNormal.wrapT = T.RepeatWrapping;
    this.riverNormal.repeat.set(10, 2);
    this.riverNormal.anisotropy = 8;
    this.river = new T.Mesh(
      new T.PlaneGeometry(1600, CITY_RIVER.width, 48, 8),
      new T.MeshStandardMaterial({
        color: 0x14425e,
        roughness: 0.05,
        metalness: 0.0,
        envMapIntensity: 2.2,
        normalMap: this.riverNormal,
        normalScale: new T.Vector2(0.55, 0.55),
      }),
    );
    this.river.rotation.x = -Math.PI / 2;
    this.river.position.y = 0.35;
    this.group.add(this.river);
    this.bridge = new T.Group();
    const deckMaterial = new T.MeshStandardMaterial({
      color: 0x3a4048,
      roughness: 0.85,
    });
    const bridgeX = cityCoursePoint(CITY_RIVER.distance).x;
    const deck = new T.Mesh(new T.BoxGeometry(64, 3, CITY_RIVER.width + 160), deckMaterial);
    deck.position.set(bridgeX, 7, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.bridge.add(deck);
    for (const side of [-1, 1]) {
      const tower = new T.Mesh(new T.BoxGeometry(7, 86, 7), deckMaterial);
      tower.position.set(bridgeX + side * 30, 43, 0);
      tower.castShadow = true;
      this.bridge.add(tower);
      const beacon = new T.Mesh(
        new T.SphereGeometry(1.4, 10, 8),
        new T.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false }),
      );
      beacon.position.set(bridgeX + side * 30, 88, 0);
      this.bridge.add(beacon);
    }
    this.group.add(this.bridge);

    // Next-checkpoint highlight: pulsing ring + light beam so the target
    // gate reads clearly between towers.
    this.nextRing = new T.Mesh(
      new T.TorusGeometry(17, 0.55, 10, 56),
      new T.MeshBasicMaterial({ color: 0xffe066, toneMapped: false }),
    );
    this.nextRing.frustumCulled = false;
    this.group.add(this.nextRing);
    this.beam = new T.Mesh(
      new T.CylinderGeometry(1.1, 1.1, 260, 10, 1, true),
      new T.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.beam.frustumCulled = false;
    this.group.add(this.beam);
  }

  // v3.10.0 static course: buildings/props/lights/trees never move
  // relative to the course, so their instance matrices are written
  // ONCE in course coordinates and the whole group scrolls with
  // group.position.z = distance. Previously ~3,900 matrices were
  // recomputed and ~1.2 MB of instance buffers re-uploaded every
  // frame. Only traffic, beacons, haze and the checkpoint ring
  // update per frame now.
  buildStatic() {
    if (!this.course) {
      this.course = new T.Group();
      this.group.add(this.course);
      for (const mesh of [
        ...this.groups.map((g) => g.mesh),
        this.roofs,
        this.crowns,
        this.antennaMesh,
        this.roofProps,
        this.waterTowers,
        this.helipads,
        this.spires,
        this.signage,
        this.treeTrunks,
        this.treeCanopies,
        this.lightMesh,
        this.lampPosts,
        this.lampGlow,
        this.river,
        this.bridge,
      ])
        this.course.add(mesh);
      this.river.position.z = -CITY_RIVER.distance;
      this.bridge.position.z = -CITY_RIVER.distance;
      this.colour = new T.Color();
      // Traffic colours are static per car: upload once.
      for (let i = 0; i < 240; i++)
        this.cars.setColorAt(
          i,
          this.colour.setHex(this.carColours[i % this.carColours.length]),
        );
      if (this.cars.instanceColor) this.cars.instanceColor.needsUpdate = true;
    }
    const dummy = this.dummy;
    const colour = this.colour;
    for (const { mesh, members } of this.groups) {
      members.forEach((b, i) => {
        dummy.position.set(b.x, b.height / 2, -b.distance);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.width, b.height, b.depth);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, colour.setScalar(b.tint));
      });
      mesh.count = members.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.buildings.forEach((b, i) => {
      dummy.position.set(b.x, b.height + 0.7, -b.distance);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.width + 1.6, 1.4, b.depth + 1.6);
      dummy.updateMatrix();
      this.roofs.setMatrixAt(i, dummy.matrix);
    });
    this.roofs.count = this.buildings.length;
    this.roofs.instanceMatrix.needsUpdate = true;
    this.crowned.forEach((b, i) => {
      dummy.position.set(b.x, b.height + b.crown.height / 2, -b.distance);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.crown.width, b.crown.height, b.crown.depth);
      dummy.updateMatrix();
      this.crowns.setMatrixAt(i, dummy.matrix);
    });
    this.crowns.count = this.crowned.length;
    this.crowns.instanceMatrix.needsUpdate = true;
    const propStride =
      this.quality === "low" ? 3 : this.quality === "balanced" ? 2 : 1;
    let propCount = 0, towerCount = 0, padCount = 0, spireCount = 0, signCount = 0;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      const z = -b.distance;
      const top = b.height + (b.crown ? b.crown.height : 0);
      if (i % propStride === 0 && propCount < this.buildings.length * 2 - 2) {
        for (let k = 0; k < 2; k++) {
          const r = hash(i, k, 101);
          dummy.position.set(
            b.x + (r - 0.5) * b.width * 0.55,
            b.height + 2.2,
            z + (hash(i, k, 102) - 0.5) * b.depth * 0.55,
          );
          dummy.rotation.set(0, hash(i, k, 103) * Math.PI, 0);
          dummy.scale.set(4 + r * 5, 3 + hash(i, k, 104) * 2.4, 4 + hash(i, k, 105) * 5);
          dummy.updateMatrix();
          this.roofProps.setMatrixAt(propCount++, dummy.matrix);
        }
      }
      if (hash(i, 1, 106) < 0.16 && towerCount < 400 && b.height > 34) {
        dummy.position.set(b.x + b.width * 0.24, b.height + 4.5, z - b.depth * 0.2);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.waterTowers.setMatrixAt(towerCount++, dummy.matrix);
      }
      if (hash(i, 2, 107) < 0.12 && padCount < 300 && b.height > 52 && !b.crown) {
        dummy.position.set(b.x, b.height + 1.45, z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.helipads.setMatrixAt(padCount++, dummy.matrix);
      }
      if (hash(i, 3, 108) < 0.14 && spireCount < 400 && b.height > 72) {
        const spireScale = 0.8 + hash(i, 4, 109) * 0.7;
        dummy.position.set(b.x, top + 11 * spireScale, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, spireScale, 1);
        dummy.updateMatrix();
        this.spires.setMatrixAt(spireCount++, dummy.matrix);
      }
      if (hash(i, 5, 110) < 0.3 && signCount < 600 && b.height > 30) {
        const facing = b.x >= 0 ? -1 : 1;
        dummy.position.set(
          b.x + facing * (b.width / 2 + 0.4),
          Math.min(b.height - 6, 20 + hash(i, 6, 111) * 26),
          z,
        );
        dummy.rotation.set(0, facing > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
        dummy.scale.set(0.8 + hash(i, 7, 112) * 0.9, 1, 1);
        dummy.updateMatrix();
        this.signage.setMatrixAt(signCount, dummy.matrix);
        this.signage.setColorAt(
          signCount,
          colour.setHex(this.signageColours[i % this.signageColours.length]),
        );
        signCount++;
      }
    }
    this.roofProps.count = propCount;
    this.waterTowers.count = towerCount;
    this.helipads.count = padCount;
    this.spires.count = spireCount;
    this.signage.count = signCount;
    for (const mesh of [this.roofProps, this.waterTowers, this.helipads, this.spires, this.signage]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    const stride =
      this.quality === "low" ? 4 : this.quality === "balanced" ? 2 : 1;
    let antennaCount = 0;
    for (let i = 0; i < this.antennae.length; i += stride) {
      const b = this.antennae[i];
      const top = b.height + (b.crown ? b.crown.height : 0);
      dummy.position.set(b.x, top + 9, -b.distance);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 18, 1);
      dummy.updateMatrix();
      this.antennaMesh.setMatrixAt(antennaCount++, dummy.matrix);
    }
    this.antennaMesh.count = antennaCount;
    this.antennaMesh.instanceMatrix.needsUpdate = true;
    const courseEnd =
      (this.buildings[this.buildings.length - 1]?.distance || 11440) + 600;
    const lightStride =
      this.quality === "low" ? 288 : this.quality === "balanced" ? 192 : 128;
    let lightCount = 0;
    for (let d = 0; d < courseEnd && lightCount < 2200; d += lightStride) {
      for (let x = -288; x <= 288 && lightCount < 2200; x += 64) {
        dummy.position.set(x + 6.5, 9, -d);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(this.lightScale);
        dummy.updateMatrix();
        this.lightMesh.setMatrixAt(lightCount, dummy.matrix);
        this.lampGlow.setMatrixAt(lightCount, dummy.matrix);
        dummy.position.y = 4.5;
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.lampPosts.setMatrixAt(lightCount, dummy.matrix);
        lightCount++;
      }
    }
    this.lightMesh.count = lightCount;
    this.lampGlow.count = lightCount;
    this.lampPosts.count = lightCount;
    this.lightMesh.instanceMatrix.needsUpdate = true;
    this.lampGlow.instanceMatrix.needsUpdate = true;
    this.lampPosts.instanceMatrix.needsUpdate = true;
    const treeStride = lightStride;
    let treeCount = 0;
    for (let d = 64; d < courseEnd && treeCount < 1200; d += treeStride) {
      for (let x = -288; x <= 288 && treeCount < 1200; x += 64) {
        const jitter = (hash(d, x, 113) - 0.5) * 18;
        dummy.position.set(x - 6.5, 2.5, -(d + jitter));
        dummy.rotation.set(0, hash(d, x, 114) * Math.PI, 0);
        const treeScale = 0.8 + hash(d, x, 115) * 0.55;
        dummy.scale.set(treeScale, treeScale, treeScale);
        dummy.updateMatrix();
        this.treeTrunks.setMatrixAt(treeCount, dummy.matrix);
        dummy.position.y = 7.6 * treeScale;
        dummy.updateMatrix();
        this.treeCanopies.setMatrixAt(treeCount, dummy.matrix);
        treeCount++;
      }
    }
    this.treeTrunks.count = treeCount;
    this.treeCanopies.count = treeCount;
    this.treeTrunks.instanceMatrix.needsUpdate = true;
    this.treeCanopies.instanceMatrix.needsUpdate = true;
  }

  setQuality(quality) {
    const next = quality || "ultra";
    if (next === this.quality && this.course) return;
    this.quality = next;
    // High/Ultra contact grounding: bridge shadows the river, cars
    // cast/receive, rooftop props sit in building shadows.
    const contact = next === "high" || next === "ultra";
    for (const mesh of [this.river, this.roofProps, this.waterTowers, this.spires, this.treeCanopies, this.cars, this.carCabins, this.helipads])
      if (mesh) mesh.receiveShadow = contact;
    this.cars.castShadow = this.carCabins.castShadow = contact;
    this.bridge?.traverse((o) => {
      if (o.material?.isMeshStandardMaterial) o.receiveShadow = contact || o.geometry?.parameters?.width === 64;
    });
    if (this.riverNormal) this.riverNormal.anisotropy = contact ? 16 : 8;
    this.buildStatic();
  }

  // v3.7.0: artificial light follows time of day — windows, signage,
  // street lamps and beacons are subtle by day and carry the scene at
  // night; ground/river tints and haze colour follow the preset.
  setTimeOfDay(preset) {
    this.timeOfDay = preset;
    if (!preset) return;
    for (const { mesh } of this.groups)
      mesh.material.emissiveIntensity = preset.cityEmissive;
    const lightScale = 0.55 + preset.streetLight * 0.75;
    if (lightScale !== this.lightScale) {
      this.lightScale = lightScale;
      if (this.course) this.buildStatic();
    }
    this.beaconScale = 0.8 + preset.streetLight * 0.55;
    if (this.lampGlow)
      this.lampGlow.material.opacity = 0.03 + preset.streetLight * 0.13;
    if (this.signage)
      this.signage.material.color.setScalar(0.45 + preset.streetLight * 0.55);
    if (this.ground)
      this.ground.material.color.setHex(
        preset.id === "night" ? 0x5a6a82 : preset.id === "morning" ? 0xd8bfa4 : 0xffffff,
      );
    if (this.river)
      this.river.material.color.setHex(
        preset.id === "night" ? 0x0a2e44 : preset.id === "morning" ? 0x2a5a6e : 0x14425e,
      );
    if (this.beam)
      this.beam.material.opacity = preset.id === "night" ? 0.3 : 0.16;
    for (const plane of this.haze || []) {
      plane.material.color.setHex(preset.fogColor);
      plane.material.opacity =
        preset.id === "morning" ? 0.16 : preset.id === "night" ? 0.1 : 0.07;
    }
  }

  update(state, time) {
    const distance = state.distance;
    const dummy = this.dummy;
    if (!this.course) this.buildStatic();
    // Static course scrolls as one group; matrices never rewrite.
    this.course.position.z = distance;
    this.ground.position.z = -3300;
    this.groundTexture.offset.set(0, (distance % 72) / 72 - 1 / 6);
    const minDist = distance - 260;
    const maxDist = distance + 2900;
    // Beacons pulse: only the visible window, binary-searched start.
    const stride =
      this.quality === "low" ? 4 : this.quality === "balanced" ? 2 : 1;
    let lo = 0, hi = this.antennae.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.antennae[mid].distance < minDist) lo = mid + 1;
      else hi = mid;
    }
    let beaconCount = 0;
    for (let i = lo - (lo % stride); i < this.antennae.length; i += stride) {
      const b = this.antennae[i];
      if (b.distance > maxDist) break;
      if (b.distance < minDist) continue;
      const top = b.height + (b.crown ? b.crown.height : 0);
      dummy.position.set(b.x, top + 18.4, -(b.distance - distance));
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(this.beaconScale * (1 + Math.sin(time * 2.4 + i) * 0.25));
      dummy.updateMatrix();
      this.beaconMesh.setMatrixAt(beaconCount++, dummy.matrix);
    }
    this.beaconMesh.count = beaconCount;
    if (beaconCount) this.beaconMesh.instanceMatrix.needsUpdate = true;
    // Traffic: cars stream along avenues in both directions.
    {
      const carTarget =
        this.quality === "low" ? 40 : this.quality === "balanced" ? 90 : this.quality === "high" ? 150 : 220;
      let carCount = 0;
      let headCount = 0;
      for (let i = 0; i < carTarget; i++) {
        const lane = Math.floor(hash(i, 1, 116) * 10);
        const avenue = -288 + lane * 64;
        const direction = lane % 2 ? 1 : -1;
        const speed = 16 + hash(i, 2, 117) * 14;
        const span = 3200;
        const travelled = hash(i, 3, 118) * span + time * speed * direction - distance;
        const wrapped = ((travelled % span) + span) % span;
        const z = 240 - wrapped;
        const x = avenue + direction * 5;
        dummy.position.set(x, 1.1, z);
        dummy.rotation.set(0, direction > 0 ? 0 : Math.PI, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.cars.setMatrixAt(carCount, dummy.matrix);
        dummy.position.y = 2.3;
        dummy.position.z = z - direction * 0.4;
        dummy.updateMatrix();
        this.carCabins.setMatrixAt(carCount, dummy.matrix);
        carCount++;
        for (const side of [-1, 1]) {
          if (headCount >= 480) break;
          dummy.position.set(x + side * 1.15, 1.15, z - direction * 3.9);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.7 + this.lightScale * 0.5);
          dummy.updateMatrix();
          this.headlights.setMatrixAt(headCount++, dummy.matrix);
        }
      }
      this.cars.count = carCount;
      this.carCabins.count = carCount;
      this.headlights.count = headCount;
      for (const mesh of [this.cars, this.carCabins, this.headlights])
        mesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.haze.length; i++) {
      const spacing = 420;
      const span = spacing * this.haze.length;
      const offset = ((distance + i * spacing) % span + span) % span;
      this.haze[i].position.z = 160 - offset;
      this.haze[i].position.x = 0;
    }
    if (this.riverNormal)
      this.riverNormal.offset.set((time * 0.014) % 1, (time * 0.03) % 1);
    const riverVisible = Math.abs(CITY_RIVER.distance - distance) < 3400;
    this.river.visible = riverVisible;
    this.bridge.visible = riverVisible;
    const next = state.rings?.[0];
    const showNext = !!next && state.mission?.mode === "city";
    this.nextRing.visible = showNext;
    this.beam.visible = showNext;
    if (showNext) {
      const pulse = 1 + Math.sin(time * 5) * 0.045;
      this.nextRing.position.set(next.x, next.y, next.z);
      this.nextRing.scale.setScalar(pulse);
      this.nextRing.rotation.z = time * 0.7;
      this.beam.position.set(next.x, next.y + 110, next.z);
    }
  }
}
