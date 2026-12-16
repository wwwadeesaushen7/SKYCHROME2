import * as T from "./three.js";
import { skinPatternTexture } from "./skin-patterns.js";

// One planar projection per triangle (not per vertex), in root space.
// Moving surfaces pass their neutral matrix so panel/ORM/normal scale
// and phase match the static airframe at the hinge.
export function assignAircraftPlanarUvs(g, matrix = null) {
  const source = matrix ? g.clone().applyMatrix4(matrix) : g;
  const p = source.attributes.position, n = source.attributes.normal;
  const points = [], normals = [];
  for (let j = 0; j < p.count; j++) {
    const v = new T.Vector3(p.getX(j), p.getY(j), p.getZ(j));
    const w = new T.Vector3(n.getX(j), n.getY(j), n.getZ(j));
    points.push(v); normals.push(w);
  }
  const uv = new Array(p.count * 2);
  const put = (j, axis) => {
    const v = points[j];
    [uv[j * 2], uv[j * 2 + 1]] =
      axis === "y" ? [v.x * 0.2, v.z * 0.15] :
      axis === "x" ? [v.z * 0.15, v.y * 0.25] : [v.x * 0.2, v.y * 0.25];
  };
  const axisFor = (w) =>
    Math.abs(w.y) >= Math.abs(w.x) && Math.abs(w.y) >= Math.abs(w.z) ? "y" :
    Math.abs(w.x) >= Math.abs(w.z) ? "x" : "z";
  if (g.index) {
    // Box control surfaces have per-face vertices.
    for (let j = 0; j < p.count; j++) put(j, axisFor(normals[j]));
  } else {
    for (let j = 0; j < p.count; j += 3) {
      const sum = normals[j].clone().add(normals[j + 1] || normals[j]).add(normals[j + 2] || normals[j]);
      const axis = axisFor(sum);
      for (let k = j; k < Math.min(j + 3, p.count); k++) put(k, axis);
    }
  }
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  if (source !== g) source.dispose();
  return g;
}

export const AIRCRAFT = Object.freeze([
  {
    id: "spectre",
    name: "F/A–27 Spectre",
    role: "Stealth multirole",
    detail: "Twin engines · diamond wings · canted twin tails",
    number: "01",
  },
  {
    id: "kestrel",
    name: "F–19 Kestrel",
    role: "Delta interceptor",
    detail: "Single engine · delta wing · forward canards",
    number: "02",
  },
  {
    id: "thunderbolt",
    name: "A–12 Thunderbolt",
    role: "Close air support",
    detail: "Straight wings · twin engine pods · heavy nose cannon",
    number: "03",
  },
  {
    id: "vandal",
    name: "F–31 Vandal",
    role: "Naval carrier multirole",
    detail: "LERX · swept folding wings · canted twin tails · tail hook",
    number: "06",
  },
]);
export const SPACECRAFT = Object.freeze([
  {
    id: "xwing",
    name: "T–65 X-wing",
    role: "Alliance starfighter",
    detail: "Four laser cannons · split S-foils · astromech",
    number: "04",
  },
  {
    id: "tie",
    name: "TIE fighter",
    role: "Imperial starfighter",
    detail: "Twin ion engines · hexagonal solar panels",
    number: "05",
  },
]);
export const vehicleInfo = (id) =>
  [...AIRCRAFT, ...SPACECRAFT].find((v) => v.id === id) || AIRCRAFT[0];

export function vehicleSilhouette(id) {
  const shapes = {
    spectre:
      '<path d="M60 8 69 44 104 77 80 74 71 68 74 96 62 89 58 89 46 96 49 68 40 74 16 77 51 44Z"/>',
    kestrel:
      '<path d="M60 6 65 37 80 44 66 47 105 89 65 83 63 99 57 99 55 83 15 89 54 47 40 44 55 37Z"/>',
    thunderbolt:
      '<path d="M56 8 64 8 67 48 108 52 108 64 67 65 66 80 86 85 86 94 63 92 60 101 57 92 34 94 34 85 54 80 53 65 12 64 12 52 53 48Z"/><rect x="44" y="66" width="9" height="24"/><rect x="67" y="66" width="9" height="24"/>',
    xwing:
      '<path d="M58 6 62 6 67 50 103 62 103 75 68 68 66 98 54 98 52 68 17 75 17 62 53 50Z"/><path d="M15 32h4v54h-4zm86 0h4v54h-4zM39 50h9v38h-9zm33 0h9v38h-9z"/>',
    vandal:
      '<path d="M60 5 66 30 78 42 70 46 108 74 104 84 72 76 70 88 88 96 86 104 64 99 60 106 56 99 34 104 32 96 50 88 48 76 16 84 12 74 50 46 42 42 54 30Z"/><rect x="40" y="58" width="8" height="26"/><rect x="72" y="58" width="8" height="26"/>',
    tie: '<path d="M9 25 24 8 34 25 34 85 24 102 9 85ZM86 25 96 8 111 25 111 85 96 102 86 85Z"/><circle cx="60" cy="55" r="19"/><path d="M30 51h60v8H30z"/>',
  };
  return `<svg viewBox="0 0 120 110" aria-hidden="true" fill="currentColor">${shapes[id] || shapes.spectre}</svg>`;
}

function wing(points, material, thickness = 0.16) {
  const shape = new T.Shape();
  points.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  const g = new T.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 6,
    steps: 1,
    bevelSize: 0.035,
    bevelThickness: 0.025,
  });
  g.rotateX(Math.PI / 2);
  // Extrusion depth runs downward after the rotation (top at +bevel,
  // bottom at -(thickness+bevel)); centre it so the mesh y is the wing
  // plane and surface details sit on the top face instead of floating.
  g.translate(0, thickness / 2, 0);
  return new T.Mesh(g, material);
}
function loft(stations, material) {
  // Smooth station interpolation preserves each airframe's proportions while
  // removing the six straight fuselage sections of the earlier models.
  const original = stations;
  stations = [];
  const cubic = (a, b, c, d, t) =>
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t * t +
      (-a + 3 * b - 3 * c + d) * t * t * t);
  for (let i = 0; i < original.length - 1; i++)
    for (let j = 0; j < 8; j++) {
      const t = j / 8,
        p0 = original[Math.max(0, i - 1)],
        p1 = original[i],
        p2 = original[i + 1],
        p3 = original[Math.min(original.length - 1, i + 2)];
      stations.push(
        p1.map((_, k) =>
          k
            ? Math.max(0.018, cubic(p0[k], p1[k], p2[k], p3[k], t))
            : cubic(p0[k], p1[k], p2[k], p3[k], t),
        ),
      );
    }
  stations.push(original.at(-1));
  const pos = [],
    uv = [],
    indices = [],
    segments = 96,
    ring = segments + 1; // seam column duplicated for cylindrical UVs
  for (const [z, w, h] of stations)
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      pos.push(Math.cos(a) * w, Math.sin(a) * h, z);
      uv.push((j / segments) * 4, z * 0.15);
    }
  for (let i = 0; i < stations.length - 1; i++)
    for (let j = 0; j < segments; j++) {
      const a = i * ring + j,
        b = a + 1,
        c = a + ring,
        d = b + ring;
      // Outward winding: stations run nose->tail (+Z); the previous order
      // made the whole fuselage inside-out (inward normals, culled near
      // wall, hollow-shell look) on every loft vehicle.
      indices.push(a, b, c, b, d, c);
    }
  // End caps: the loft rings are open, which showed as a visible hole at
  // the tail (and a pinhole at the nose) — fan both ends to a centre point.
  const first = stations[0], last = stations[stations.length - 1];
  const noseCentre = pos.length / 3;
  pos.push(0, 0, first[0] - 0.02);
  uv.push(2, first[0] * 0.15);
  const tailCentre = pos.length / 3;
  pos.push(0, 0, last[0] + 0.02);
  uv.push(2, last[0] * 0.15);
  const tailStart = (stations.length - 1) * ring;
  for (let j = 0; j < segments; j++) {
    const next = j + 1;
    indices.push(noseCentre, next, j);
    indices.push(tailCentre, tailStart + j, tailStart + next);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  // Coincident seam columns hold one-sided normals; average them so
  // the +X seam shades continuously.
  {
    const n = g.attributes.normal;
    for (let i = 0; i < stations.length; i++) {
      const a = i * ring, b = a + segments;
      let x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
  }
  // Cylindrical UVs (angle x station) so panel/pattern textures wrap the
  // fuselage continuously; the merge pass must not overwrite these with
  // planar projections, which sliced skins along the shoulders.
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const mesh = new T.Mesh(g, material);
  mesh.userData.preserveUv = true;
  return mesh;
}
export function createVehicle(id, paint, textures) {
  const root = new T.Group();
  root.name = id;
  // Packed ORM (R=AO, G=roughness, B=metalness): the map carries the real
  // values — painted skin is low-metalness in B, bare metal/panel edges
  // high — so the scalar metalness/roughness become full-range multipliers.
  const orm = textures?.orm || textures?.paintRoughness || null;
  // Pattern liveries (camo, naval, tiger…) carry their colours in the
  // texture itself, so the material colour goes white and the pattern
  // replaces the plain panel map; plain paints keep panels + body tint.
  const pattern = paint?.pattern ? skinPatternTexture(paint) : null;
  // Pattern textures are cached/shared (skin-patterns.js): never mark
  // them vehicle-owned, or disposal would kill the cached copy.
  const metal = new T.MeshPhysicalMaterial({
    color: pattern ? 0xffffff : paint.body,
    // Painted airframe aluminium under a clearcoat: with the ORM map the
    // dielectric paint / bare-metal split comes from the texture; without
    // textures (unit tests) fall back to the moderate scalar values.
    metalness: orm ? 0.9 : 0.32,
    roughness: orm ? 1 : 0.44,
    // v3.8.0: thinner, rougher clearcoat — the old uniform showroom
    // coat read as toy plastic over the weathering.
    clearcoat: 0.35,
    clearcoatRoughness: 0.32,
    specularIntensity: 1.0,
    envMapIntensity: 1.05,
    map: pattern || textures?.panels || null,
    aoMap: orm,
    roughnessMap: orm,
    metalnessMap: orm,
    normalMap: textures?.panelNormal || null,
    normalScale: new T.Vector2(0.6, 0.6),
  });
  const accent = new T.MeshPhysicalMaterial({
    color: paint.accent,
    metalness: orm ? 0.9 : 0.38,
    roughness: orm ? 1 : 0.34,
    clearcoat: 0.45,
    clearcoatRoughness: 0.26,
    envMapIntensity: 1.05,
    map: textures?.panels || null,
    aoMap: orm,
    roughnessMap: orm,
    metalnessMap: orm,
    normalMap: textures?.panelNormal || null,
    normalScale: new T.Vector2(0.45, 0.45),
  });
  const dark = new T.MeshStandardMaterial({
    color: 0x141c24,
    metalness: 0.72,
    roughness: 0.42,
    envMapIntensity: 1.1,
  });
  const chrome = new T.MeshStandardMaterial({
    color: 0xa7b4ba,
    metalness: 0.95,
    roughness: 0.18,
    envMapIntensity: 1.5,
  });
  const rubber = new T.MeshStandardMaterial({
    color: 0x0b0e11,
    metalness: 0.05,
    roughness: 0.92,
  });
  const glass = new T.MeshPhysicalMaterial({
    // Gold-tinted fighter canopy acrylic: near-mirror clearcoat, strong
    // environment reflection and a hint of iridescent coating shift.
    color: 0x6f8f9c,
    metalness: 0,
    roughness: 0.03,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    specularIntensity: 1.4,
    envMapIntensity: 1.9,
    iridescence: 0.35,
    iridescenceIOR: 1.32,
    transparent: id !== "tie",
    opacity: id === "tie" ? 1 : 0.62,
    depthWrite: id === "tie",
    ior: 1.52,
  });
  const glow = new T.MeshBasicMaterial({
    color: id === "tie" ? 0x78ff92 : 0x79caff,
    toneMapped: false,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: 2,
  });
  glow.color.multiplyScalar(3.2);
  // Flames get their own material so burner opacity animation does not
  // fade nozzle cores, cannon tips and ion rings that share `glow`.
  const flameMaterial = glow.clone();
  const heatMetal = new T.MeshStandardMaterial({
    color: 0x7d6a55,
    metalness: 0.92,
    roughness: 0.34,
    envMapIntensity: 1.35,
  });
  const burntMetal = new T.MeshStandardMaterial({
    color: 0x3d3a4a,
    metalness: 0.9,
    roughness: 0.4,
    envMapIntensity: 1.2,
  });
  const formationLight = new T.MeshBasicMaterial({ color: 0x9fe8c8 });
  formationLight.color.multiplyScalar(1.6);
  const navRed = new T.MeshBasicMaterial({ color: 0xff2a22 });
  navRed.color.multiplyScalar(3.4);
  const navGreen = new T.MeshBasicMaterial({ color: 0x2aff7a });
  navGreen.color.multiplyScalar(3.4);
  const strobe = new T.MeshBasicMaterial({ color: 0xffffff });
  strobe.color.multiplyScalar(4.2);
  const beacon = new T.MeshBasicMaterial({ color: 0xff4030 });
  beacon.color.multiplyScalar(2.8);
  const pilotMaterial = new T.MeshStandardMaterial({
    color: 0x3f4940,
    roughness: 0.86,
  });
  const add = (g, m, x = 0, y = 0, z = 0) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    root.add(o);
    return o;
  };
  const box = (m, x, y, z, w, h, d) =>
    add(new T.BoxGeometry(w, h, d), m, x, y, z);
  const tube = (m, x, y, z, r1, r2, len) => {
    const o = add(new T.CylinderGeometry(r1, r2, len, 36), m, x, y, z);
    o.rotation.x = Math.PI / 2;
    return o;
  };
  const fin = (x, z, slant = 0, size = 1) => {
    const o = wing(
      [
        [0, 0],
        [0, -2.5],
        [2.8, -0.7],
        [2.3, 1.5],
      ],
      metal,
      0.12,
    );
    o.rotation.z = Math.PI / 2 + slant;
    o.position.set(x, 0.4, z);
    o.scale.setScalar(size);
    root.add(o);
    return o;
  };
  const intake = (x, y, z, radius) => {
    // Rounded intake lip, recessed dark duct, spinner cone and a dense
    // two-row fan/stator face so the intake reads as a real engine inlet.
    const lip = add(new T.TorusGeometry(radius, radius * 0.13, 10, 40), metal, x, y, z - 0.02);
    tube(rubber, x, y, z + 0.1, radius * 0.98, radius * 0.9, 0.22);
    tube(chrome, x, y, z + 0.08, radius * 0.2, radius * 0.03, 0.34);
    for (let i = 0; i < 26; i++) {
      const a = (i * Math.PI) / 13;
      const blade = box(
        heatMetal,
        x + Math.cos(a) * radius * 0.53,
        y + Math.sin(a) * radius * 0.53,
        z + 0.03,
        radius * 0.66,
        0.03,
        0.05,
      );
      blade.rotation.z = a + 0.38;
      blade.rotation.y = 0.5;
    }
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 9 + 0.12;
      const vane = box(
        dark,
        x + Math.cos(a) * radius * 0.62,
        y + Math.sin(a) * radius * 0.62,
        z + 0.09,
        radius * 0.5,
        0.022,
        0.035,
      );
      vane.rotation.z = a - 0.18;
    }
  };
  const nozzle = (x, y, z, r = 0.55) => {
    // Convergent nozzle with individual turkey-feather petals, heat-blued
    // inner rings, a turbine face and a glowing core.
    tube(heatMetal, x, y, z, r, r * 0.9, 0.72);
    tube(burntMetal, x, y, z + 0.3, r * 0.86, r * 0.78, 0.24);
    tube(dark, x, y, z + 0.42, r * 0.72, r * 0.72, 0.05);
    tube(glow, x, y, z + 0.44, r * 0.42, r * 0.42, 0.04);
    // Flame cone: wide at the nozzle exit, tapering to a rear tip, with
    // the geometry pivot at its base so scale.y animation grows it
    // backward only (previously the cone was reversed and scaled around
    // its centre, so it visibly detached/flickered at the nozzle).
    const flameGeometry = new T.CylinderGeometry(0.04, r * 0.58, 1.35, 24);
    flameGeometry.translate(0, 0.675, 0);
    const flame = add(flameGeometry, flameMaterial, x, y, z + 0.42);
    flame.rotation.x = Math.PI / 2;
    flame.name = "innerFlame";
    flame.renderOrder = 6;
    for (let j = 0; j < 18; j++) {
      const a = (j / 18) * Math.PI * 2;
      const petal = box(
        j % 2 ? heatMetal : burntMetal,
        x + Math.cos(a) * r * 0.97,
        y + Math.sin(a) * r * 0.97,
        z + 0.08,
        0.045,
        r * 0.34,
        0.62,
      );
      petal.rotation.z = a;
      petal.rotation.y = Math.cos(a) * 0.06;
    }
    for (let j = 0; j < 5; j++) {
      add(
        new T.TorusGeometry(r * (0.82 - j * 0.09), 0.022, 6, 40),
        j % 2 ? burntMetal : heatMetal,
        x,
        y,
        z + 0.34 - j * 0.12,
      );
    }
    for (let j = 0; j < 14; j++) {
      const a = (j / 14) * Math.PI * 2;
      const blade = box(
        chrome,
        x + Math.cos(a) * r * 0.45,
        y + Math.sin(a) * r * 0.45,
        z + 0.4,
        r * 0.55,
        0.025,
        0.03,
      );
      blade.rotation.z = a + 0.5;
    }
  };
  const canopy = (x, y, z, w, h, d) => {
    const o = add(new T.SphereGeometry(1, 80, 56), glass, x, y, z);
    o.scale.set(w, h, d);
    const frame = add(new T.TorusGeometry(w, 0.045, 5, 32), dark, x, y, z);
    frame.rotation.x = Math.PI / 2;
    frame.scale.y = d / w;
    for (const end of [-1, 1]) {
      const arch = add(
        new T.TorusGeometry(w * 0.86, 0.027, 5, 28, Math.PI),
        metal,
        x,
        y - 0.08,
        z + end * d * 0.52,
      );
      arch.scale.y = h / w;
    }
    // Longitudinal canopy rails, centre spine and a HUD combiner glass.
    for (const side of [-1, 1]) {
      const rail = box(dark, x + side * w * 0.82, y - h * 0.28, z, 0.045, 0.07, d * 1.72);
      rail.rotation.x = 0.04;
    }
    box(dark, x, y + h * 0.96, z + d * 0.18, 0.035, 0.035, d * 1.05);
    // Windscreen centre post, extra frame arch, canopy sills with latch
    // detail, rear deck fairing and an ejection-seat headrest box.
    const post = box(dark, x, y + h * 0.45, z - d * 0.86, 0.04, h * 1.05, 0.045);
    post.rotation.x = 0.42;
    const midArch = add(
      new T.TorusGeometry(w * 0.92, 0.022, 5, 28, Math.PI),
      dark,
      x,
      y - 0.06,
      z - d * 0.18,
    );
    midArch.scale.y = h / w;
    for (const side of [-1, 1]) {
      box(metal, x + side * w * 1.02, y - h * 0.52, z, 0.09, 0.13, d * 1.9);
      for (let j = 0; j < 3; j++)
        box(dark, x + side * w * 1.06, y - h * 0.44, z - d * 0.6 + j * d * 0.6, 0.03, 0.05, 0.12);
    }
    const deck = box(metal, x, y - h * 0.18, z + d * 1.28, w * 1.15, h * 0.62, d * 0.95);
    deck.rotation.x = 0.16;
    box(dark, x, y + h * 0.52, z + d * 0.42, w * 0.52, h * 0.55, 0.16);
    const hudGlass = box(glass, x, y + h * 0.42, z - d * 0.78, w * 0.72, h * 0.62, 0.018);
    hudGlass.rotation.x = -0.32;
    box(dark, x, y - 0.2, z + 0.45, w * 0.85, h * 0.9, 0.38);
    box(dark, x, y + h * 0.55, z + d * 0.72, w * 0.5, 0.05, 0.16); // rear-view mirror housing
    const helmet = add(
      new T.SphereGeometry(0.21, 28, 20),
      pilotMaterial,
      x,
      y + 0.19,
      z + 0.1,
    );
    const visor = add(
      new T.SphereGeometry(0.215, 16, 10, 0, Math.PI),
      dark,
      x,
      y + 0.2,
      z + 0.08,
    );
    visor.rotation.y = Math.PI;
    box(pilotMaterial, x, y - 0.13, z + 0.13, 0.36, 0.4, 0.28);
  };
  const addWing = (pts, y = 0, thickness = 0.16) => {
    const o = wing(pts, metal, thickness);
    o.position.y = y;
    root.add(o);
    return o;
  };
  // Named moving control surface with a real hinge pivot: geometry is
  // offset so the mesh origin sits on the hinge line and rotation.x
  // (aileron/elevator/flap, trailing edge down = positive) or rotation.y
  // (rudder) deflects it like the real surface. Named meshes are excluded
  // from the merge-by-material pass below and stay addressable.
  const surface = (name, side, x, y, hingeZ, w, h, chord, material = metal) => {
    const g = new T.BoxGeometry(w, h, chord);
    g.translate(0, 0, chord / 2);
    const o = new T.Mesh(g, material);
    // Horizontal surfaces sit proud of the (now centred) wing top face,
    // forming the trailing-edge portion instead of sinking into the wing.
    o.position.set(x, y + (name === "rudder" ? 0 : 0.075), hingeZ);
    o.name = name;
    o.userData.side = side;
    root.add(o);
    return o;
  };
  // Condensation vapour sheet over a wing/LERX: transparent, starts fully
  // invisible, opacity driven by flight.vapour (player) or bank load
  // (enemies). Basic material => no shadow casting in the traverse below.
  const vapourMaterial = new T.MeshBasicMaterial({
    color: 0xf4f9ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: T.DoubleSide,
    fog: false,
  });
  const vapourSheet = (pts, y) => {
    const o = wing(pts, vapourMaterial, 0.03);
    o.position.y = y;
    o.name = "vapour";
    o.renderOrder = 4;
    root.add(o);
    return o;
  };
  // Leading-edge slat segments (static detail) following a wing leading
  // edge from root point to tip point, inset toward the trailing edge.
  const slats = (side, rootPt, tipPt, y) => {
    const at = (t) => [
      side * (rootPt[0] + (tipPt[0] - rootPt[0]) * t),
      rootPt[1] + (tipPt[1] - rootPt[1]) * t,
    ];
    for (const [t0, t1] of [
      [0.22, 0.54],
      [0.57, 0.93],
    ]) {
      const a = at(t0),
        b = at(t1),
        inset = [-side * 0.18, 0.52];
      addWing(
        [a, b, [b[0] + inset[0], b[1] + inset[1]], [a[0] + inset[0], a[1] + inset[1]]],
        y,
        0.06,
      );
    }
  };
  if (id === "tie") {
    add(new T.SphereGeometry(1.8, 64, 44), metal);
    // Hull panel rings, equator seam, top hatch and chin cannon barrels.
    for (const [ry, rr] of [[-1.15, 1.39], [-0.45, 1.74], [0.45, 1.74], [1.15, 1.39]]) {
      const seam = add(new T.TorusGeometry(rr, 0.028, 6, 64), dark, 0, ry, 0);
      seam.rotation.x = Math.PI / 2;
    }
    tube(dark, 0, 1.72, 0, 0.55, 0.62, 0.22).rotation.x = 0;
    tube(chrome, 0, 1.9, 0, 0.16, 0.16, 0.14).rotation.x = 0;
    for (const side of [-1, 1]) {
      tube(dark, side * 0.42, -0.95, -1.55, 0.09, 0.11, 0.85);
      tube(glow, side * 0.42, -0.95, -2.02, 0.055, 0.055, 0.16);
      add(new T.SphereGeometry(0.09, 12, 8), side < 0 ? navRed : navGreen, side * 4.62, 4.35, 0);
    }
    const front = add(
      new T.CylinderGeometry(1.35, 1.35, 0.1, 8),
      glass,
      0,
      0,
      -1.78,
    );
    front.rotation.x = Math.PI / 2;
    const ring = add(
      new T.TorusGeometry(1.35, 0.09, 6, 8),
      chrome,
      0,
      0,
      -1.84,
    );
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4;
      const spoke = box(
        chrome,
        Math.cos(a) * 0.72,
        Math.sin(a) * 0.72,
        -1.86,
        1.5,
        0.055,
        0.05,
      );
      spoke.rotation.z = a;
    }
    for (const side of [-1, 1]) {
      const arm = tube(chrome, side * 3.1, 0, 0, 0.38, 0.5, 3.2);
      arm.rotation.set(0, 0, Math.PI / 2);
      const panel = add(
        new T.CylinderGeometry(4.7, 4.7, 0.22, 6),
        dark,
        side * 4.5,
        0,
        0,
      );
      panel.rotation.z = Math.PI / 2;
      const rim = add(
        new T.TorusGeometry(4.7, 0.14, 6, 6),
        metal,
        side * 4.63,
        0,
        0,
      );
      rim.rotation.y = Math.PI / 2;
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3;
        const spar = box(
          chrome,
          side * 4.65,
          Math.sin(a) * 2.35,
          Math.cos(a) * 2.35,
          0.15,
          0.11,
          4.7,
        );
        spar.rotation.x = -a;
      }
      // Dense solar-cell grid on both faces of each hexagonal wing.
      for (let j = -5; j <= 5; j++)
        for (const face of [4.63, 4.37])
          box(
            chrome,
            side * face,
            j * 0.72,
            0,
            0.02,
            0.02,
            7.6 - Math.abs(j) * 0.72,
          );
      for (let j = -5; j <= 5; j++)
        box(metal, side * 4.66, 0, j * 0.72, 0.02, 7.4 - Math.abs(j) * 0.65, 0.02);
      tube(glow, side * 0.65, -0.6, -1.8, 0.1, 0.1, 0.45);
      nozzle(side * 0.55, 0.1, 1.5, 0.24);
      // Outer hub cap, panel edge frame segments and rear ion-glow ring.
      const hub = tube(chrome, side * 4.72, 0, 0, 0.62, 0.72, 0.24);
      hub.rotation.set(0, 0, Math.PI / 2);
      const hubCap = tube(dark, side * 4.86, 0, 0, 0.3, 0.42, 0.16);
      hubCap.rotation.set(0, 0, Math.PI / 2);
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3 + Math.PI / 6;
        const edge = box(
          metal,
          side * 4.64,
          Math.sin(a) * 4.42,
          Math.cos(a) * 4.42,
          0.1,
          0.16,
          4.9,
        );
        edge.rotation.x = -a + Math.PI / 2;
      }
      add(new T.TorusGeometry(0.34, 0.045, 6, 32), glow, side * 0.55, 0.1, 2.02);
    }
    // Hull greebles: equator equipment boxes, rear hatch, window bolts and
    // formation-light strips on the ball hull.
    for (let j = 0; j < 10; j++) {
      const a = (j / 10) * Math.PI * 2;
      const greeble = box(
        j % 2 ? dark : chrome,
        Math.cos(a) * 1.78,
        Math.sin(a) * 1.78,
        0.55,
        0.34,
        0.22,
        0.5,
      );
      greeble.rotation.z = a;
    }
    tube(dark, 0, 0, 1.78, 0.72, 0.82, 0.2);
    add(new T.TorusGeometry(0.72, 0.05, 6, 40), chrome, 0, 0, 1.88);
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * Math.PI * 2;
      add(
        new T.SphereGeometry(0.045, 8, 6),
        chrome,
        Math.cos(a) * 1.42,
        Math.sin(a) * 1.42,
        -1.9,
      );
    }
    for (const side of [-1, 1])
      box(formationLight, side * 1.72, 0.55, -0.7, 0.05, 0.1, 1.3);
    add(new T.SphereGeometry(0.09, 12, 8), beacon, 0, 2.02, 0);
    add(new T.SphereGeometry(0.09, 12, 8), strobe, 0, -1.86, 0.4);
  } else if (id === "xwing") {
    root.add(
      loft(
        [
          [-9, 0.05, 0.08],
          [-7, 0.45, 0.35],
          [-3, 0.7, 0.65],
          [2, 0.8, 0.7],
          [5, 0.65, 0.6],
        ],
        metal,
      ),
    );
    canopy(0, 0.65, -2, 0.65, 0.6, 1.7);
    box(accent, 0, 0.4, -5.6, 0.12, 0.025, 2.6);
    const droid = add(new T.SphereGeometry(0.43, 32, 22), chrome, 0, 1.05, 1.1);
    box(accent, 0, 1.19, 0.76, 0.25, 0.18, 0.1);
    add(new T.SphereGeometry(0.11, 16, 12), dark, 0, 1.28, 0.78);
    add(new T.SphereGeometry(0.045, 10, 8), beacon, 0.22, 1.32, 0.92);
    // Fuselage greebles, torpedo tubes, panel strips and nose probe.
    for (let j = 0; j < 6; j++)
      box(j % 2 ? dark : chrome, (j % 2 ? 0.34 : -0.34), 0.52, -0.4 + j * 0.72, 0.3, 0.12, 0.5);
    for (const side of [-1, 1]) {
      tube(dark, side * 0.48, -0.32, -3.4, 0.13, 0.13, 1.5);
      box(accent, side * 0.62, 0.18, -5.4, 0.05, 0.3, 2.6);
      add(new T.SphereGeometry(0.08, 12, 8), side < 0 ? navRed : navGreen, side * 6.05, 1.62, 1.9);
    }
    tube(chrome, 0, 0.02, -9.35, 0.02, 0.008, 0.8);
    for (const side of [-1, 1])
      for (const up of [-1, 1]) {
        const w = addWing(
          [
            [side * 0.6, -1.5],
            [side * 6, -0.5],
            [side * 6, 2],
            [side * 0.6, 3.4],
          ],
          up * 0.35,
        );
        w.rotation.z = side * up * 0.22;
        const y = up * 1.3;
        tube(chrome, side * 1.65, up * 0.7, 1.7, 0.5, 0.6, 4.5);
        nozzle(side * 1.65, up * 0.7, 4, 0.48);
        tube(dark, side * 6, y, -2, 0.12, 0.16, 6.7);
        tube(chrome, side * 6, y, -5.2, 0.06, 0.08, 1.3);
        tube(glow, side * 6, y, -5.95, 0.045, 0.045, 0.22);
        for (let j = 0; j < 4; j++)
          box(dark, side * (1.6 + j * 1.15), up * 0.62, 0.9, 0.7, 0.05, 1.5);
        box(accent, side * 4.6, up * 0.95, 0.5, 1.3, 0.1, 2.1);
        // S-foil trailing-edge control surfaces (aileron outboard, flap
        // inboard) plus a wingtip drag-rudder panel, all hinged and
        // canted with the foil so animation can deflect them.
        const cant = side * up * 0.22;
        surface("aileron", side, side * 4.65, up * 1.38, 1.5, 2.2, 0.07, 0.52).rotation.z = cant;
        surface("flap", side, side * 2.15, up * 0.82, 2.48, 1.7, 0.07, 0.52).rotation.z = cant;
        surface("rudder", side, side * 5.85, up * 1.52, 1.15, 0.07, 0.85, 0.72, accent).rotation.z = cant;
        // Cannon cooling rings, engine intake ring, foil root actuator
        // fairing and wing panel strips.
        for (const rz of [-3.4, -4.5])
          add(new T.TorusGeometry(0.17, 0.035, 6, 24), dark, side * 6, y, rz);
        add(new T.TorusGeometry(0.54, 0.06, 8, 36), metal, side * 1.65, up * 0.7, -0.58);
        tube(metal, side * 1.1, up * 0.52, 1.6, 0.16, 0.1, 1.7);
        for (let j = 0; j < 3; j++)
          box(dark, side * (2.4 + j * 1.3), up * (0.88 + j * 0.28), -0.15, 0.05, 0.04, 1.9);
        box(formationLight, side * 3.4, up * 1.06, 0.4, 1.6, 0.03, 0.14);
      }
    // Rear deck greebles, astromech dome panels and spine antennae.
    for (let j = 0; j < 5; j++)
      box(j % 2 ? chrome : dark, (j % 2 ? 0.3 : -0.3), 0.68, 2.2 + j * 0.55, 0.36, 0.14, 0.42);
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * Math.PI * 2;
      box(accent, Math.cos(a) * 0.4, 1.12, 1.1 + Math.sin(a) * 0.4, 0.16, 0.2, 0.16);
    }
    const mast = box(dark, 0, 0.95, 3.9, 0.04, 0.55, 0.3);
    mast.rotation.x = -0.2;
    add(new T.SphereGeometry(0.08, 12, 8), beacon, 0, 0.62, 4.85);
  } else if (id === "vandal") {
    // F-31 Vandal: naval carrier multirole — wide flat fuselage, LERX,
    // swept folding wings, boxy twin intakes with splitter plates, twin
    // outward-canted tails, all-moving tailplanes and an arrestor hook.
    root.add(
      loft(
        [
          [-8.9, 0.03, 0.03],
          [-7, 0.4, 0.38],
          [-4.6, 0.72, 0.62],
          [-1.5, 1.25, 0.78],
          [1.5, 1.35, 0.72],
          [4, 1.15, 0.6],
          [6, 0.85, 0.48],
        ],
        metal,
      ),
    );
    canopy(0, 0.78, -3.6, 0.66, 0.72, 1.7);
    tube(chrome, 0, -0.02, -9.05, 0.025, 0.01, 0.8);
    box(accent, 0, 0.52, -5.5, 0.13, 0.045, 1.7);
    tube(dark, -0.3, 0.02, -7.5, 0.07, 0.09, 0.7);
    for (let j = 0; j < 4; j++)
      box(dark, -0.5, 0.22, -6.9 + j * 0.22, 0.05, 0.3, 0.06);
    for (const side of [-1, 1]) {
      // LERX chine blending forebody into the wing root.
      addWing(
        [
          [side * 0.55, -4.6],
          [side * 2.3, -1.2],
          [side * 2, 0.2],
          [side * 0.8, -0.6],
        ],
        0.3,
        0.1,
      );
      // Swept main wing with fold hinge line and actuator fairing.
      addWing(
        [
          [side * 0.9, -1.4],
          [side * 7.2, 1.6],
          [side * 6.4, 3.1],
          [side * 1, 2.6],
        ],
        -0.05,
      );
      const fold = box(dark, side * 4.55, 0.06, 1.35, 0.05, 0.04, 2.5);
      fold.rotation.y = -side * 0.48;
      tube(metal, side * 4.55, -0.22, 1.5, 0.1, 0.06, 1.1);
      slats(side, [0.9, -1.4], [7.2, 1.6], 0);
      // Trailing-edge flap (inboard) and aileron (outboard), spoiler
      // panels on the upper wing and flap-track fairings below.
      surface("flap", side, side * 2.7, -0.05, 2.42, 2.4, 0.08, 0.55);
      surface("aileron", side, side * 5.2, -0.05, 2.72, 2, 0.08, 0.5);
      for (const sx of [3.1, 4.1]) {
        const spoiler = box(dark, side * sx, 0.06, 1.85, 0.85, 0.03, 0.7);
        spoiler.rotation.y = -side * 0.1;
        tube(metal, side * (sx - 0.6), -0.24, 2.2, 0.09, 0.05, 0.95);
      }
      // All-moving tailplane with elevator surface and root fairing.
      addWing(
        [
          [side * 0.8, 4.2],
          [side * 3.9, 5],
          [side * 3.7, 6],
          [side * 0.8, 5.9],
        ],
        0.25,
        0.13,
      );
      surface("elevator", side, side * 2.3, 0.25, 5.42, 2.6, 0.08, 0.55);
      box(metal, side * 0.85, 0.25, 5.05, 0.35, 0.3, 1.7);
      // Outward-canted twin fin with hinged rudder and ECM tip pod.
      fin(side * 1.25, 4.6, -side * 0.32, 0.95);
      const rudder = surface("rudder", side, side * 1.55, 1.6, 4.95, 0.09, 1.8, 0.8);
      rudder.rotation.z = -side * 0.32;
      box(dark, side * 1.5, 1.6, 4.9, 0.04, 1.9, 0.05).rotation.z = -side * 0.32;
      tube(accent, side * 2.05, 2.95, 4.15, 0.11, 0.13, 1.15);
      box(formationLight, side * 1.72, 1.9, 4.35, 0.04, 0.85, 0.14);
      // Boxy naval intake: duct, splitter plate, lip frame and fan face.
      box(metal, side * 1.35, -0.35, -0.6, 0.95, 0.95, 3.4);
      box(dark, side * 0.82, -0.35, -2.05, 0.05, 0.9, 1);
      box(dark, side * 1.35, 0.16, -2.32, 1.02, 0.09, 0.08);
      box(dark, side * 1.35, -0.86, -2.32, 1.02, 0.09, 0.08);
      box(dark, side * 1.85, -0.35, -2.32, 0.09, 1.02, 0.08);
      intake(side * 1.35, -0.35, -2.3, 0.42);
      // Engine hump and widely spaced twin nozzle.
      tube(metal, side * 0.85, 0.3, 3.2, 0.5, 0.57, 4.4);
      nozzle(side * 0.85, -0.05, 6.05, 0.58);
      // Hardpoints with missiles, wingtip rail and gear-door outlines.
      for (const x of [3.2, 4.8, 6]) {
        box(dark, side * x, -0.38, 1.15, 0.15, 0.5, 1.2);
        tube(chrome, side * x, -0.74, 0.45, 0.1, 0.16, 2.8);
        tube(dark, side * x, -0.74, -1.2, 0.11, 0, 0.5);
        box(dark, side * x, -0.74, 1.6, 0.54, 0.035, 0.35);
        box(dark, side * x, -0.74, 1.6, 0.035, 0.54, 0.35);
      }
      tube(chrome, side * 7.05, -0.12, 1.9, 0.09, 0.14, 2.4);
      tube(dark, side * 7.05, -0.12, 0.55, 0.1, 0, 0.45);
      box(dark, side * 1.5, -0.86, 0.9, 0.7, 0.04, 1.9);
      add(
        new T.SphereGeometry(0.11, 14, 10),
        side < 0 ? navRed : navGreen,
        side * 7.18,
        0.05,
        2.25,
      );
      box(formationLight, side * 1.3, 0.38, -1.7, 0.03, 0.09, 2.2);
      box(formationLight, side * 3.4, 0.07, 0.75, 1.7, 0.025, 0.16);
      const antenna = box(dark, side * 0.58, -0.74, -4.1, 0.035, 0.42, 0.3);
      antenna.rotation.x = 0.25;
      box(chrome, side * 0.58, 0.05, -5.8, 0.17, 0.03, 0.05);
      for (let j = 0; j < 4; j++)
        box(dark, side * 0.95, 0.18, -1.9 + j * 0.25, 0.06, 0.42, 0.07);
      // Vapour sheets over LERX and main wing.
      vapourSheet(
        [
          [side * 0.7, -4.2],
          [side * 2.15, -1.3],
          [side * 1.9, -0.1],
          [side * 0.85, -0.8],
        ],
        0.38,
      );
      vapourSheet(
        [
          [side * 1.2, -0.9],
          [side * 6.9, 1.75],
          [side * 6.2, 3],
          [side * 1.3, 2.45],
        ],
        0.14,
      );
    }
    // Centreline drop tank, arrestor hook, launch-bar/gear doors and
    // dorsal airbrake — the carrier kit that sets the Vandal apart.
    tube(metal, 0, -1.02, 0.7, 0.42, 0.42, 3.6);
    tube(metal, 0, -1.02, -1.45, 0.42, 0.05, 0.9);
    tube(metal, 0, -1.02, 2.85, 0.1, 0.42, 0.8);
    box(accent, 0, -0.62, 0.7, 0.3, 0.22, 1.6);
    const hook = box(chrome, 0, -0.62, 5.55, 0.09, 0.09, 1.7);
    hook.rotation.x = 0.32;
    box(dark, 0, -0.88, 6.25, 0.16, 0.22, 0.3);
    box(dark, 0, -0.72, -4.4, 0.55, 0.04, 2.1);
    box(dark, 0, -0.66, -2.2, 0.4, 0.04, 1.1);
    box(dark, 0, 0.8, -0.9, 0.42, 0.05, 0.62);
    add(new T.SphereGeometry(0.19, 20, 12), metal, 0, 0.82, 0.4).scale.y = 0.55;
    const blade = box(dark, 0, 0.98, 2.3, 0.04, 0.5, 0.42);
    blade.rotation.x = -0.18;
    add(new T.SphereGeometry(0.09, 14, 10), beacon, 0, 0.66, 3.4);
    add(new T.SphereGeometry(0.08, 14, 10), beacon, 0, -0.84, 1.8);
    add(new T.SphereGeometry(0.09, 14, 10), strobe, 0, 0.3, 6.15);
    const brake = box(metal, 0, 0.74, 0.6, 0.85, 0.07, 1.4);
    brake.geometry.translate(0, 0, 0.7);
    brake.name = "airbrake";
  } else {
    const delta = id === "kestrel",
      attack = id === "thunderbolt";
    root.add(
      loft(
        [
          [-8.7, 0.03, 0.03],
          [-6.6, 0.42, 0.42],
          [-4, 0.75, 0.65],
          [-1, attack ? 1 : 1.1, 0.8],
          [2, delta ? 0.85 : 1.15, 0.65],
          [5.7, delta ? 0.58 : 0.82, 0.45],
        ],
        metal,
      ),
    );
    canopy(0, 0.72, -3.3, 0.68, 0.75, 1.65);
    tube(chrome, 0, -0.05, -8.8, 0.025, 0.012, 0.85);
    if (delta) intake(0, -0.52, -1.55, 0.44);
    box(accent, 0, 0.52, -5.4, 0.13, 0.045, 1.6);
    for (const side of [-1, 1]) {
      const pts = attack
        ? [
            [side * 0.8, -0.7],
            [side * 8, -0.3],
            [side * 8, 1.5],
            [side * 1, 2.1],
          ]
        : delta
          ? [
              [side * 0.7, -4],
              [side * 7, 4],
              [side * 0.7, 4.8],
            ]
          : [
              [side * 0.8, -3],
              [side * 6.8, 1.7],
              [side * 5.8, 3.2],
              [side * 0.9, 1.9],
            ];
      addWing(pts, attack ? -0.15 : 0);
      const stripe = box(
        accent,
        side * (attack ? 5 : 4),
        attack ? -0.02 : 0.1,
        attack ? 0.7 : 1.8,
        0.35,
        0.05,
        attack ? 1.5 : 2.3,
      );
      if (delta) {
        addWing(
          [
            [side * 0.65, -4.3],
            [side * 2.8, -3.3],
            [side * 2, -2.4],
            [side * 0.6, -2.8],
          ],
          0.35,
        );
      } else {
        addWing(
          [
            [side * 0.7, 3.8],
            [side * 3.7, 4.5],
            [side * 3.5, 5.5],
            [side * 0.7, 5.5],
          ],
          0.45,
        );
        fin(
          side * (attack ? 2.3 : 1.1),
          4.3,
          -side * (attack ? 0 : 0.25),
          attack ? 0.72 : 1,
        );
      }
      if (attack) {
        tube(metal, side * 2, 1.1, 3, 0.8, 0.9, 4);
        tube(dark, side * 2, 1.1, 1, 0.7, 0.7, 0.12);
        intake(side * 2, 1.1, 0.9, 0.67);
        nozzle(side * 2, 1.1, 5, 0.75);
      } else if (!delta) {
        tube(dark, side * 1, -0.15, -0.5, 0.48, 0.6, 3.5);
        intake(side * 1, -0.15, -2.3, 0.53);
        nozzle(side * 0.78, -0.1, 5.8);
      }
      // Hardpoints, rails, missiles and separate movable control surfaces.
      for (const x of attack ? [3.4, 5.5, 6.8] : [3.5, 5.2]) {
        box(dark, side * x, -0.35, 1, 0.15, 0.5, 1.2);
        tube(chrome, side * x, -0.72, 0.3, 0.1, 0.16, 2.8);
        tube(dark, side * x, -0.72, -1.35, 0.11, 0, 0.5);
        box(dark, side * x, -0.72, 1.45, 0.54, 0.035, 0.35);
        box(dark, side * x, -0.72, 1.45, 0.035, 0.54, 0.35);
      }
      // Hinged moving surfaces: aileron outboard, flap inboard, elevator
      // on the tailplane (canard on the delta Kestrel) and rudder on each
      // fin (the Kestrel's single centreline rudder is added below).
      surface(
        "aileron",
        side,
        side * (attack ? 6.1 : 5),
        attack ? -0.15 : 0,
        attack ? 1.2 : delta ? 3.85 : 2.75,
        2,
        0.08,
        0.5,
      );
      surface(
        "flap",
        side,
        side * (attack ? 3.2 : delta ? 2.4 : 2.6),
        attack ? -0.15 : 0,
        attack ? 1.55 : delta ? 4.1 : 2.08,
        attack ? 2.6 : 2.2,
        0.08,
        attack ? 0.6 : 0.55,
      );
      if (delta) {
        surface("elevator", side, side * 1.7, 0.35, -2.95, 1.9, 0.07, 0.5);
      } else {
        surface("elevator", side, side * 2.1, 0.45, 4.95, 2.4, 0.08, 0.55);
        box(metal, side * 0.8, 0.45, 4.7, 0.32, 0.28, 1.6);
        const rudder = surface(
          "rudder",
          side,
          side * (attack ? 2.3 : 1.39),
          attack ? 1.35 : 1.55,
          4.55,
          0.09,
          attack ? 1.5 : 1.7,
          attack ? 0.65 : 0.75,
        );
        rudder.rotation.z = -side * (attack ? 0 : 0.25);
        box(
          dark,
          side * (attack ? 2.3 : 1.39),
          attack ? 1.35 : 1.55,
          4.5,
          0.04,
          attack ? 1.6 : 1.8,
          0.05,
        ).rotation.z = -side * (attack ? 0 : 0.25);
        // Fin-tip ECM pod.
        tube(
          accent,
          side * (attack ? 2.3 : 1.78),
          attack ? 2.42 : 3.05,
          attack ? 4.05 : 3.75,
          0.1,
          0.12,
          1.05,
        );
      }
      // Leading-edge slats, spoiler panels, flap-track fairings, intake
      // splitter plate and gear-door outlines.
      slats(
        side,
        attack ? [0.8, -0.7] : delta ? [0.7, -4] : [0.8, -3],
        attack ? [8, -0.3] : delta ? [7, 4] : [6.8, 1.7],
        attack ? -0.1 : 0.05,
      );
      for (const sx of attack ? [2.6, 4.2] : [3, 4]) {
        const spoiler = box(
          dark,
          side * sx,
          attack ? -0.02 : 0.1,
          attack ? 0.95 : delta ? 2.6 : 1.9,
          0.9,
          0.03,
          0.65,
        );
        spoiler.rotation.y = -side * (attack ? 0 : 0.32);
        tube(
          metal,
          side * (sx - 0.7),
          attack ? -0.36 : -0.22,
          attack ? 1.35 : delta ? 3.6 : 2.1,
          0.09,
          0.05,
          0.9,
        );
      }
      if (attack) box(dark, side * 2, 0.32, 0.95, 0.06, 0.72, 0.95);
      else if (delta) box(dark, side * 0.52, -0.52, -1.5, 0.05, 0.8, 0.95);
      else box(dark, side * 0.5, -0.15, -2.1, 0.05, 0.88, 0.95);
      box(dark, side * 1.35, attack ? -0.78 : -0.72, 0.8, 0.68, 0.04, 1.8);
      const nav = add(
        new T.SphereGeometry(0.11, 14, 10),
        side < 0 ? navRed : navGreen,
        side * (attack ? 8 : 6.5),
        attack ? -0.02 : 0.1,
        attack ? 1.5 : delta ? 3.7 : 1.5,
      );
      // Formation (slime) light strips, wing fence, flap hinge line and
      // aileron actuator fairings — the small cues that sell scale.
      const strip = box(formationLight, side * 1.08, 0.32, -0.6, 0.03, 0.09, 2.3);
      box(formationLight, side * (attack ? 3.2 : 2.6), attack ? -0.01 : 0.12, attack ? 0.2 : 0.9, 1.5, 0.025, 0.16);
      box(dark, side * (attack ? 5.9 : 4.7), attack ? -0.03 : 0.11, attack ? 1.32 : delta ? 3.85 : 2.75, 2.1, 0.03, 0.06);
      for (const fx of attack ? [3.1, 4.6] : [3.4, 4.9]) {
        const fence = box(metal, side * fx, attack ? 0.08 : 0.2, attack ? 0.55 : 1.35, 0.035, 0.34, 1.15);
        fence.rotation.y = side * (attack ? 0 : 0.35);
        const fairing = tube(metal, side * (fx + 1.4), -0.16, attack ? 1.15 : 2.3, 0.09, 0.05, 0.85);
      }
      // Blade antenna + AoA vane on each forward fuselage side.
      const antenna = box(dark, side * 0.55, -0.72, -3.9, 0.035, 0.42, 0.3);
      antenna.rotation.x = 0.25;
      box(chrome, side * 0.55, 0.05, -5.6, 0.16, 0.03, 0.05);
      for (let j = 0; j < 4; j++)
        box(dark, side * 0.82, 0.1, -1.5 + j * 0.25, 0.06, 0.4, 0.07);
    }
    if (delta) {
      fin(0, 3.8, 0, 1.1);
      tube(dark, 0, -0.7, -1, 0.55, 0.48, 2);
      nozzle(0, 0, 5.8, 0.62);
      // Single centreline rudder, fin-tip pod and chin-intake splitter.
      surface("rudder", 0, 0, 1.7, 4.7, 0.09, 2, 0.8);
      box(dark, 0, 1.7, 4.65, 0.04, 2.1, 0.05);
      tube(accent, 0, 3.42, 3.35, 0.1, 0.12, 1.05);
      box(dark, 0, -0.08, -1.55, 0.85, 0.04, 0.9);
    }
    // Condensation vapour sheets over each wing (plus forebody sheets on
    // the Spectre), opacity driven by flight load at runtime.
    for (const side of [-1, 1]) {
      if (attack)
        vapourSheet(
          [
            [side * 1.1, -0.45],
            [side * 7.8, -0.1],
            [side * 7.8, 1.35],
            [side * 1.3, 1.9],
          ],
          0.02,
        );
      else if (delta)
        vapourSheet(
          [
            [side * 0.95, -3.2],
            [side * 6.7, 3.8],
            [side * 0.95, 4.55],
          ],
          0.16,
        );
      else {
        vapourSheet(
          [
            [side * 1.1, -2.4],
            [side * 6.5, 1.85],
            [side * 5.6, 3.05],
            [side * 1.2, 1.75],
          ],
          0.16,
        );
        vapourSheet(
          [
            [side * 0.6, -4.4],
            [side * 1.9, -1.6],
            [side * 1.7, -0.2],
            [side * 0.75, -0.9],
          ],
          0.55,
        );
      }
    }
    if (attack) {
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2;
        tube(
          dark,
          Math.cos(a) * 0.13,
          -0.28 + Math.sin(a) * 0.13,
          -8,
          0.045,
          0.045,
          1.8,
        );
      }
    }
    // Spine details: refuelling receptacle, GPS dome, anti-collision
    // beacons, tail strobe and gun muzzle.
    box(dark, 0, 0.82, -0.9, 0.42, 0.05, 0.62);
    add(new T.SphereGeometry(0.19, 20, 12), metal, 0, 0.82, 0.35).scale.y = 0.55;
    add(new T.SphereGeometry(0.09, 14, 10), beacon, 0, 0.68, 2.2);
    add(new T.SphereGeometry(0.08, 14, 10), beacon, 0, -0.82, 0.6);
    add(new T.SphereGeometry(0.09, 14, 10), strobe, 0, 0.32, 5.85);
    tube(dark, attack ? 0 : -0.28, attack ? -0.28 : 0.05, -7.6, 0.07, 0.09, 0.7);
    if (!attack && !delta) {
      // Spectre ventral strakes.
      for (const side of [-1, 1]) {
        const strake = box(metal, side * 0.72, -0.62, 4.4, 0.04, 0.62, 1.7);
        strake.rotation.z = side * 0.4;
      }
    }
    if (attack) {
      // Thunderbolt armour cheeks, engine-pod struts and tail boom braces.
      for (const side of [-1, 1]) {
        box(metal, side * 0.92, -0.05, -4.6, 0.1, 0.85, 2.4);
        box(metal, side * 2, 0.55, 2.6, 0.16, 0.75, 1.6);
        box(dark, side * 2, 1.95, 4.2, 0.5, 0.06, 1.1);
      }
    }
    const brake = box(metal, 0, 0.68, 0.75, 0.8, 0.07, 1.3);
    brake.geometry.translate(0, 0, 0.65);
    brake.name = "airbrake";
  }
  // Every vehicle exposes the full moving-surface set so animation code
  // can query safely: spacecraft without an aerodynamic equivalent (TIE
  // ailerons/flaps/elevator/rudder, X-wing elevator, space vapour) get an
  // empty named group instead of a missing entry.
  for (const name of ["aileron", "elevator", "rudder", "flap", "airbrake", "vapour"])
    if (!root.children.find((o) => o.name === name)) {
      const empty = new T.Group();
      empty.name = name;
      root.add(empty);
    }
  for (const mesh of root.children)
    if (mesh.isMesh && ["aileron", "elevator", "rudder", "flap", "airbrake"].includes(mesh.name)) {
      mesh.updateMatrix();
      assignAircraftPlanarUvs(mesh.geometry, mesh.matrix);
    }
  // Merge only static geometry by material. Keep moving parts separately addressable.
  const groups = new Map();
  for (const mesh of [...root.children]) {
    if (!mesh.isMesh || mesh.name) continue;
    mesh.updateMatrix();
    const g = mesh.geometry.index
      ? mesh.geometry.toNonIndexed()
      : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrix);
    if (mesh.userData.preserveUv) {
      if (!groups.has(mesh.material)) groups.set(mesh.material, []);
      groups.get(mesh.material).push(g);
      root.remove(mesh);
      mesh.geometry.dispose();
      continue;
    }
    assignAircraftPlanarUvs(g);
    if (!groups.has(mesh.material)) groups.set(mesh.material, []);
    groups.get(mesh.material).push(g);
    root.remove(mesh);
    mesh.geometry.dispose();
  }
  for (const [mat, geometries] of groups) {
    const g = T.mergeGeometries(geometries);
    if (!g) throw new Error("vehicle geometry merge failed");
    root.add(new T.Mesh(g, mat));
    geometries.forEach((g) => g.dispose());
  }
  root.traverse((o) => {
    if (o.isMesh) {
      // Transparent parts (canopy glass, glow, vapour) must not cast solid
      // shadows, and need a stable draw order vs each other.
      o.castShadow = !o.material.isMeshBasicMaterial && !o.material.transparent;
      o.receiveShadow = true;
      if (o.material === glass) o.renderOrder = 3;
      else if (o.material === glow && o.name !== "innerFlame") o.renderOrder = 5;
    }
  });
  root.userData = { metal, accent, vehicleId: id };
  return root;
}
export function disposeVehicle(root) {
  const materials = new Set(),
    geometries = new Set();
  root.traverse((o) => {
    if (o.geometry) geometries.add(o.geometry);
    if (o.material) materials.add(o.material);
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => {
    // Pattern-livery textures are generated per vehicle; shared airframe
    // textures (panels/normal/ORM) must survive disposal.
    if (m.map?.userData?.vehicleOwned) m.map.dispose();
    m.dispose();
  });
}
