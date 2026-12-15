// Shared by visible terrain and collision sampling. Deterministic across saves.
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const ease = (v) => {
  v = clamp(v);
  return v * v * (3 - 2 * v);
};
export function terrainNoise(x, z, seed = 0) {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = ease(x - ix),
    fz = ease(z - iz);
  const hash = (a, b) => {
    let n =
      Math.imul(a, 374761393) ^
      Math.imul(b, 668265263) ^
      Math.imul(seed + 31, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  return (
    (hash(ix, iz) * (1 - fx) + hash(ix + 1, iz) * fx) * (1 - fz) +
    (hash(ix, iz + 1) * (1 - fx) + hash(ix + 1, iz + 1) * fx) * fz
  );
}
export function ridges(x, z, seed = 0, octaves = 4) {
  let sum = 0,
    weight = 0.56,
    total = 0;
  for (let i = 0; i < octaves; i++) {
    const ridge = 1 - Math.abs(terrainNoise(x, z, seed + i * 17) * 2 - 1);
    sum += ridge * ridge * weight;
    total += weight;
    const nx = x * 1.72 + z * 1.03;
    z = z * 1.72 - x * 1.03;
    x = nx;
    weight *= 0.5;
  }
  return sum / total;
}
export function islandHeight(x, z, island) {
  const seed = island.id + 71,
    u = x / island.size,
    v = z / island.size;
  // v3.9.0: warp was 0.24 (a quarter of the island radius), folding
  // ridges into near-vertical spikes the grid rendered as glitch
  // facets (measured 15 units of rise per unit run). 0.13 keeps the
  // organic coast/ridge wander without the folds.
  const wx = (terrainNoise(u * 2 + 11, v * 2, seed) - 0.5) * 0.13;
  const wz = (terrainNoise(u * 2, v * 2 + 17, seed) - 0.5) * 0.13;
  const radius = Math.hypot(u / 1.3, v / 1.5);
  // Preserve the original island extents and leave the flight corridor open.
  // v3.9.0: fade the coast wobble out with radius. Unfaded, coast
  // stayed positive past the terrain grid rectangle on every island,
  // so land ended in an open cliff slice at the mesh boundary (and
  // collision fell off a 12-22 m ledge there). With the fade, coast
  // is below the waterline before the boundary on all sides.
  const wobble = 1 - ease((radius - 0.8) / 0.3);
  const coast =
    1 -
    radius +
    (Math.sin(x * 0.036 + island.id) * 0.15 +
      Math.cos(z * 0.035 + x * 0.012) * 0.12 +
      Math.sin(z * 0.08 - x * 0.053) * 0.05) *
      wobble;
  // v3.9.0 seabed shelf: v3.8 returned a flat -3 the instant coast
  // crossed 0 while height just inside the coast was ~0, so every
  // island ended in a vertical 3-unit skirt that clipped through the
  // water plane as a hard glitch line. Ease down to the seabed over
  // coast in [-0.14, 0] instead; land heights are unchanged.
  // Seabed at -4.5 (was -3): v3.9 wave troughs reach y=-3.98, so a
  // -3 plateau poked through troughs as sand patches around islands.
  if (coast <= 0) return -4.5 + 4.5 * ease(1 + coast / 0.14);
  // v3.9.0: coast can reach ~1.32 near the centre (sin terms add on
  // top of 1-radius), so body reached 1.43 and peaks overshot the
  // island's design height by ~40%. Clamp the body term at 1.
  const body = Math.pow(Math.min(coast, 1), 1.28);
  const ridge = ridges((u + wx) * 1.65, (v + wz) * 1.65, seed, 3); // v3.9.0: 4th octave was sub-grid detail
  // v3.9.0: exponent was 10, carving gorges narrower than the terrain
  // grid could sample — single-vertex spikes/notches (up to 30 units
  // over 2 units) that read as island glitches and mismatched the
  // collision surface between vertices. Exponent 4 keeps drainage
  // valleys but at a width the grid resolves.
  const drainage = Math.pow(
    1 - Math.abs(terrainNoise((u + wx) * 8, (v + wz) * 8, seed + 29) * 2 - 1),
    4,
  );
  let height = island.height * body * (0.48 + ridge * 0.72 - drainage * 0.13);
  if (island.mapId === "glacier")
    height =
      island.height *
      Math.pow(Math.min(coast, 1), 1.05) *
      (0.48 + Math.pow(ridge, 1.5) * 0.8 - drainage * 0.08);
  if (island.mapId === "canyon") {
    const shelf = ease((coast - 0.06) / 0.45);
    const top =
      island.height * shelf * (0.8 + terrainNoise(u * 3, v * 3, seed) * 0.22);
    const step = 11,
      q = top / step,
      fraction = q - Math.floor(q);
    height =
      (Math.floor(q) + ease((fraction - 0.2) / 0.65)) * step -
      drainage * shelf * 7;
  }
  if (island.mapId === "caldera") {
    const crater = Math.exp(-Math.pow(radius / 0.25, 4));
    // Animated sea crests reach about -0.02 (mean level -2 + wave sum),
    // so a -1.1 floor let waves clip through the bowl. Floor genuinely
    // carved interior at 1.2, but never raise low uncarved coast.
    height = Math.max(
      Math.min(height, 1.2),
      height - crater * island.height * 0.7,
    );
  }
  return Math.max(
    -4.5,
    height +
      (terrainNoise(x * 0.1, z * 0.1, seed) - 0.5) * 1.3 * ease(coast * 8),
  );
}

export function distantHeight(x, z, layer, mapId) {
  const scale = mapId === "glacier" ? 900 : mapId === "canyon" ? 450 : 650;
  // v3.9.0: also fade toward the plane's left/right edges (|x|->3350)
  // so distant ranges sink into the sea instead of ending in a
  // vertical slice at the geometry boundary.
  const edgeFade = 1 - ease((Math.abs(x) - 2400) / 950);
  const envelope =
    Math.pow(Math.max(0, 1 - Math.abs(z) / 600), 0.75) *
    edgeFade *
    (1 - ease((Math.abs(z) - 380) / 170)); // sink front/back edges too
  const ridge = ridges(x * 0.0018, z * 0.003 + layer * 13, 187 + layer, 5);
  let height = scale * (0.15 + ridge * 0.95) * envelope;
  if (mapId === "canyon") height = Math.min(height, scale * 0.65);
  return height - 45;
}
