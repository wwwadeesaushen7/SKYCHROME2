import * as T from "./three.js";

// v3.5.0 ground detail: real multi-type trees (broadleaf, pine, palm, dry
// juniper) plus rocks, one merged vertex-coloured geometry per kind so each
// kind is a single InstancedMesh. Foliage is many displaced faceted clusters
// with per-vertex colour jitter (leaf speckle) instead of smooth spheres,
// trunks taper and branch, and every tree is built with its base at y=0 so
// placement can sit it exactly on the terrain height.
function jitter(x, y, z, seed = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
  return n - Math.floor(n);
}
function addPart(parts, g, color, x = 0, y = 0, z = 0, speckle = 0.16) {
  g.translate(x, y, z);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tint = new T.Color(color);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
    // Leaf/bark speckle + lighter toward the top of the canopy.
    const v = 1 - speckle / 2 + jitter(px, py, pz) * speckle + Math.max(0, py - 1) * 0.05;
    colors[i * 3] = tint.r * v;
    colors[i * 3 + 1] = tint.g * v;
    colors[i * 3 + 2] = tint.b * v;
  }
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  parts.push(g.index ? g.toNonIndexed() : g);
  if (g.index) g.dispose();
}
function foliage(parts, x, y, z, r, palette, seed = 0, squash = 0.82) {
  const g = new T.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const s = 1 + (jitter(px * 3, py * 3, pz * 3, seed) - 0.5) * 0.42;
    p.setXYZ(i, px * s, py * s * squash, pz * s);
  }
  g.computeVertexNormals();
  addPart(parts, g, palette[Math.abs(seed) % palette.length], x, y, z, 0.34);
}
function trunk(parts, height, lean = 0, color = 0x5d4632, radius = 0.09) {
  // Stacked, slightly offset tapered segments read as a real bent trunk
  // with a root flare at the base instead of a straight pole.
  const segments = 4;
  let x = 0;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments, t1 = (i + 1) / segments;
    const r0 = radius * (1.7 - t0 * 1.05), r1 = radius * (1.7 - t1 * 1.05);
    const seg = new T.CylinderGeometry(r1, r0, height / segments + 0.03, 9);
    seg.rotateZ(lean * (0.4 + t0));
    x += Math.sin(lean) * (height / segments) * (0.4 + t0);
    addPart(parts, seg, color, x, (t0 + t1) * 0.5 * height, 0, 0.22);
  }
  return x;
}
function branch(parts, x, y, z, angle, length, color = 0x65503a) {
  const g = new T.CylinderGeometry(0.016, 0.042, length, 6);
  g.translate(0, length / 2, 0);
  g.rotateZ(0.95);
  g.rotateY(angle);
  addPart(parts, g, color, x, y, z, 0.2);
}

export const TREE_KINDS = Object.freeze(["broadleaf", "pine", "palm", "dry"]);

export function treeGeometry(kind = "broadleaf") {
  const parts = [];
  if (kind === "pine") {
    trunk(parts, 1.5, 0.02, 0x4e3a2a, 0.075);
    const greens = [0x2e4d2c, 0x365a32, 0x274228, 0x3f6638];
    // Tiered conical whorls, widest at the bottom, with a leader spike.
    for (let tier = 0; tier < 6; tier++) {
      const t = tier / 5;
      const y = 0.62 + t * 1.55;
      const r = 0.78 * (1 - t * 0.78);
      const cone = new T.CylinderGeometry(r * 0.24, r, 0.52, 14);
      const p = cone.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
        const s = 1 + (jitter(px * 4, py * 4, pz * 4, tier) - 0.5) * 0.3;
        p.setXYZ(i, px * s, py - Math.hypot(px, pz) * 0.16, pz * s);
      }
      cone.computeVertexNormals();
      addPart(parts, cone, greens[tier % greens.length], 0, y, 0, 0.36);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.256 + tier * 0.7;
        foliage(parts, Math.cos(a) * r * 0.82, y - 0.14, Math.sin(a) * r * 0.82, r * 0.34, greens, tier * 5 + i);
      }
    }
    foliage(parts, 0, 2.42, 0, 0.17, greens, 99, 1.5);
  } else if (kind === "palm") {
    const topX = trunk(parts, 1.9, 0.16, 0x7a6248, 0.07);
    const greens = [0x3f7a34, 0x4c8a3a, 0x356b2e, 0x5c9a42];
    // Drooping fronds: flattened tapered blades arcing out and down.
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const frond = new T.CylinderGeometry(0.008, 0.085, 1.25, 5);
      frond.translate(0, 0.62, 0);
      frond.scale(1, 1, 0.28);
      frond.rotateZ(1.85 + (i % 3) * 0.14);
      frond.rotateY(a);
      addPart(parts, frond, greens[i % greens.length], topX, 1.92, 0, 0.3);
    }
    for (let i = 0; i < 5; i++)
      foliage(parts, topX + Math.cos(i * 2.4) * 0.16, 1.86, Math.sin(i * 2.4) * 0.16, 0.15, [0x8a6b3a], i);
  } else if (kind === "dry") {
    trunk(parts, 0.95, 0.07, 0x6e563e, 0.085);
    for (let i = 0; i < 6; i++) branch(parts, 0, 0.72 + (i % 3) * 0.16, 0, i * 1.05, 0.72, 0x75604a);
    const olives = [0x5c6636, 0x6b7440, 0x4e5c30, 0x7a7f4a];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      foliage(parts, Math.cos(a) * 0.42, 1.18 + (i % 3) * 0.22, Math.sin(a) * 0.42, 0.27 + (i % 3) * 0.05, olives, i);
    }
  } else {
    // Broadleaf: bent trunk, spreading branches, dense layered canopy.
    trunk(parts, 1.15, 0.035, 0x5d4632, 0.1);
    for (let i = 0; i < 7; i++) branch(parts, 0, 0.82 + (i % 3) * 0.17, 0, i * 0.9, 0.85);
    const greens = [0x40642f, 0x4d7438, 0x36552a, 0x5d8642, 0x2f4f28];
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4;
      const ring = i < 6 ? 0.52 : i < 12 ? 0.34 : 0.14;
      foliage(
        parts,
        Math.cos(a) * ring,
        1.28 + (i % 4) * 0.24 + (i >= 12 ? 0.34 : 0),
        Math.sin(a) * ring,
        0.4 + (i % 4) * 0.06,
        greens,
        i,
      );
    }
  }
  const merged = T.mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

export function rockGeometry() {
  const parts = [];
  const g = new T.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const s = 0.78 + jitter(x * 2, y * 2, z * 2) * 0.42;
    p.setXYZ(i, x * s, y * s * 0.82, z * s);
  }
  g.computeVertexNormals();
  addPart(parts, g, 0xffffff, 0, 0, 0, 0.24);
  const merged = T.mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

// Which detail kinds grow on each map, and where (height band in metres).
// Placement code in game.js picks a kind per sampled point from these rules.
export const DETAIL_RULES = Object.freeze({
  azure: Object.freeze([
    { kind: "palm", maxHeight: 20, share: 0.2 },
    { kind: "pine", minHeight: 32, share: 0.42 },
    { kind: "broadleaf", share: 0.58 },
    { kind: "rock", share: 0.12 },
  ]),
  glacier: Object.freeze([
    { kind: "pine", maxHeight: 78, share: 0.42 },
    { kind: "rock", share: 0.58 },
  ]),
  canyon: Object.freeze([
    { kind: "dry", maxHeight: 62, share: 0.3 },
    { kind: "rock", share: 0.7 },
  ]),
  caldera: Object.freeze([
    { kind: "pine", maxHeight: 96, share: 0.5 },
    { kind: "dry", maxHeight: 70, share: 0.14 },
    { kind: "rock", share: 0.36 },
  ]),
});

let foliageTexture;
// Near-white leaf/bark speckle detail map: multiplies the vertex colours so
// canopies and trunks gain fine surface detail instead of flat shading.
export const FOLIAGE_TEXTURE_SIZE = 1024;
export function foliageDetailTexture() {
  if (foliageTexture) return foliageTexture;
  const size = FOLIAGE_TEXTURE_SIZE;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const leaf =
        jitter(Math.floor(x / 7), Math.floor(y / 11), 3) * 0.5 +
        jitter(x, y, 7) * 0.28 +
        jitter(Math.floor(x / 23), Math.floor(y / 23), 11) * 0.32 +
        jitter(Math.floor(x / 3), Math.floor(y / 5), 13) * 0.22;
      const v = Math.max(0, Math.min(255, 150 + leaf * 130));
      const o = (y * size + x) * 4;
      data[o] = v * 0.94;
      data[o + 1] = v;
      data[o + 2] = v * 0.9;
      data[o + 3] = 255;
    }
  foliageTexture = new T.DataTexture(data, size, size);
  foliageTexture.wrapS = foliageTexture.wrapT = T.RepeatWrapping;
  foliageTexture.magFilter = T.LinearFilter;
  foliageTexture.minFilter = T.LinearMipmapLinearFilter;
  foliageTexture.generateMipmaps = true;
  foliageTexture.anisotropy = 16;
  foliageTexture.colorSpace = T.SRGBColorSpace;
  foliageTexture.needsUpdate = true;
  return foliageTexture;
}

// Backwards-compatible single-geometry entry point (tests, older callers):
// each map's signature tree, or rock where trees do not grow.
export function groundGeometry(mapId) {
  if (mapId === "azure") return treeGeometry("broadleaf");
  if (mapId === "glacier" || mapId === "caldera") return treeGeometry("pine");
  if (mapId === "canyon") return treeGeometry("dry");
  return rockGeometry();
}

export function orbitalStation() {
  const group = new T.Group(),
    metal = [],
    panels = [],
    lights = [];
  const add = (list, g, x = 0, y = 0, z = 0, angle = 0) => {
    g.rotateZ(angle);
    g.translate(x, y, z);
    list.push(g.index ? g.toNonIndexed() : g);
    if (g.index) g.dispose();
  };
  add(metal, new T.TorusGeometry(120, 8, 20, 160));
  const hub = new T.CylinderGeometry(21, 21, 95, 40);
  hub.rotateX(Math.PI / 2);
  add(metal, hub);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    add(
      metal,
      new T.BoxGeometry(106, 5, 6),
      Math.cos(a) * 65,
      Math.sin(a) * 65,
      0,
      a,
    );
    add(
      metal,
      new T.BoxGeometry(24, 15, 24),
      Math.cos(a) * 120,
      Math.sin(a) * 120,
      0,
      a,
    );
    add(
      lights,
      new T.BoxGeometry(12, 2, 1),
      Math.cos(a) * 120,
      Math.sin(a) * 120,
      13,
      a,
    );
  }
  for (const side of [-1, 1]) {
    add(metal, new T.BoxGeometry(180, 6, 5), side * 210);
    for (const y of [-36, 36]) {
      add(panels, new T.BoxGeometry(150, 48, 2), side * 210, y);
      for (let i = -4; i <= 4; i++)
        add(metal, new T.BoxGeometry(0.8, 48, 2.5), side * 210 + i * 17, y);
      for (let i = -2; i <= 2; i++)
        add(metal, new T.BoxGeometry(150, 0.6, 2.5), side * 210, y + i * 11);
    }
  }
  for (const [parts, material] of [
    [
      metal,
      new T.MeshStandardMaterial({
        color: 0x8a969c,
        metalness: 0.65,
        roughness: 0.43,
      }),
    ],
    [
      panels,
      new T.MeshStandardMaterial({
        color: 0x142942,
        metalness: 0.55,
        roughness: 0.28,
      }),
    ],
    [
      lights,
      new T.MeshBasicMaterial({
        color: new T.Color(0x9ad6ff).multiplyScalar(3),
      }),
    ],
  ]) {
    group.add(new T.Mesh(T.mergeGeometries(parts), material));
    parts.forEach((g) => g.dispose());
  }
  group.rotation.set(0.1, -0.22, 0.18);
  group.position.set(-950, 200, -2400);
  return group;
}

// Deterministic placement planner (v3.5.0): given island descriptors and a
// height sampler, returns clustered tree/rock placements sitting on the
// terrain. Pure and Node-testable; game.js turns these into InstancedMeshes.
function detailHash(a, b, seed = 0) {
  let t = Math.imul(a + seed * 13, 374761393) ^ Math.imul(b + seed * 7, 668265263);
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967295;
}
function patchNoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const c = (a, b) => detailHash(((a % 64) + 64) % 64, ((b % 64) + 64) % 64, seed);
  return (
    (c(ix, iy) * (1 - sx) + c(ix + 1, iy) * sx) * (1 - sy) +
    (c(ix, iy + 1) * (1 - sx) + c(ix + 1, iy + 1) * sx) * sy
  );
}
export function planDetailPlacements(mapId, islands, heightAt, perIslandCap = 175) {
  const rules = DETAIL_RULES[mapId] || DETAIL_RULES.azure;
  const treeRules = rules.filter((r) => r.kind !== "rock");
  const treeChance = { azure: 0.92, glacier: 0.62, canyon: 0.52, caldera: 0.72 }[mapId] ?? 0.7;
  const placements = [];
  const perIsland = [];
  for (const island of islands) {
    const islandPlacements = [];
    let trees = 0, rocks = 0;
    const treeCap = Math.round(perIslandCap * 0.8);
    const rockCap = perIslandCap - treeCap;
    for (let attempt = 0; attempt < 12000 && (trees < treeCap || rocks < rockCap); attempt++) {
      const u = (detailHash(attempt, island.id, 41) - 0.5) * island.width * 0.96;
      const v = (detailHash(attempt, island.id, 77) - 0.5) * island.depth * 0.96;
      const h = heightAt(island, u, v);
      if (h < 3.5 || h > 155) continue;
      const slope =
        Math.hypot(
          heightAt(island, u + 3, v) - heightAt(island, u - 3, v),
          heightAt(island, u, v + 3) - heightAt(island, u, v - 3),
        ) / 6;
      const patch = patchNoise(u * 0.016 + island.id * 7, v * 0.016, 123);
      const canTree = slope <= 0.62 && h <= 132 && trees < treeCap; // v3.9.0: was 0.78, trees floated on downhill side of steep slopes
      const wantsTree =
        canTree &&
        detailHash(attempt, island.id, 301) < treeChance * (0.22 + patch * 0.95);
      let kind;
      if (wantsTree) {
        const eligible = treeRules.filter(
          (r) =>
            (r.minHeight === undefined || h >= r.minHeight) &&
            (r.maxHeight === undefined || h <= r.maxHeight),
        );
        if (!eligible.length) continue;
        const shareSum = eligible.reduce((sum, r) => sum + r.share, 0) || 1;
        let acc = 0;
        kind = eligible[eligible.length - 1].kind;
        const roll = detailHash(attempt, island.id, 303);
        for (const rule of eligible) {
          acc += rule.share / shareSum;
          if (roll <= acc) { kind = rule.kind; break; }
        }
      } else {
        if (rocks >= rockCap) continue;
        // v3.9.0: rocks had no slope limit and cantilevered over
        // cliff edges with metres of air under the footprint.
        if (slope > 1.2) continue;
        if (slope < 0.12 && detailHash(attempt, island.id, 311) > 0.35) continue;
        kind = "rock";
      }
      // v3.9.0: neighbouring island meshes overlap; reject spots
      // where another island's surface is above this one, or the
      // tree/rock ends up buried under the neighbour.
      const worldX = island.x + island.cos * u + island.sin * v;
      const worldZ = -island.sin * u + island.cos * v;
      let buried = false;
      for (const other of islands) {
        if (other === island) continue;
        const dz = (((other.z - island.z + 1950) % 3900) + 3900) % 3900 - 1950;
        const rx = worldX - other.x;
        const rz = worldZ - dz;
        if (Math.abs(rx) > other.radius || Math.abs(rz) > other.radius) continue;
        const oh = heightAt(other, other.cos * rx - other.sin * rz, other.sin * rx + other.cos * rz);
        if (oh > h + 0.5) { buried = true; break; }
      }
      if (buried) continue;
      // Count only accepted placements; buried candidates used to
      // consume the per-island cap (3 missing glacier instances).
      kind === "rock" ? rocks++ : trees++;
      islandPlacements.push({
        slope,
        kind,
        islandId: island.id,
        islandZ: island.z,
        x: island.x + island.cos * u + island.sin * v,
        y: h,
        z: -island.sin * u + island.cos * v,
        size: 2.1 + detailHash(attempt, island.id, 98) * 3.1,
        rotationY: detailHash(attempt, island.id, 317) * Math.PI * 2,
        leanX: (detailHash(attempt, island.id, 313) - 0.5) * 0.07,
        leanZ: (detailHash(attempt, island.id, 319) - 0.5) * 0.07,
        tint: 0.78 + detailHash(attempt, island.id, 19) * 0.44,
        squash: 0.88 + detailHash(attempt, island.id, 331) * 0.24,
      });
    }
    perIsland.push(islandPlacements);
  }
  // Interleave round-robin across islands: quality tiers truncate the
  // instance count, so island-by-island order would leave later islands
  // bare on Balanced/High. Interleaved order spreads any budget evenly.
  const maxPerIsland = Math.max(0, ...perIsland.map((list) => list.length));
  for (let i = 0; i < maxPerIsland; i++)
    for (const list of perIsland) if (list[i]) placements.push(list[i]);
  return placements;
}
