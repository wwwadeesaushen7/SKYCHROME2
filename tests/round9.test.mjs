import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
globalThis.window ??= globalThis;
const images = [];
globalThis.Image = class {
  constructor() { images.push(this); }
};
const { photographicTerrain, photographicBlend, terrainMaterialSets, PBR_MATERIALS } =
  await import("../src/visual-assets.js");
const { decodePbrEntry, jpegDimensions, decodeAllPbrTextures } =
  await import("../scripts/pbr-textures.mjs");
const root = new URL("..", import.meta.url).pathname;
const src = (f) => readFile(new URL(`../src/${f}`, import.meta.url), "utf8");

test("PBR manifest: base64 decode, SHA-256, JPEG magic/dimensions, seamless metrics", async () => {
  const { manifest, files } = await decodeAllPbrTextures(root);
  assert.equal(files.length, 12);
  for (const { entry, data } of files) {
    assert.equal(data[0], 0xff); assert.equal(data[1], 0xd8);
    const dims = jpegDimensions(data);
    assert.equal(dims.width, entry.width);
    assert.equal(dims.height, entry.height);
    assert.equal(entry.width, entry.map === "albedo" ? 2048 : 1024);
  }
  for (const name of ["grass", "rock", "sand", "ice"]) {
    const m = manifest.materials[name];
    assert.ok(m, name);
    // Opposite-edge discontinuity after processing (and after JPEG)
    // is comparable to ordinary adjacent-pixel difference: seamless.
    assert.ok(m.edge_after.ratio < 1.25, `${name} edge ratio ${m.edge_after.ratio}`);
    assert.ok(m.edge_after_jpeg.ratio < 1.3, `${name} jpeg edge ratio ${m.edge_after_jpeg.ratio}`);
    assert.ok(m.edge_before.ratio > m.edge_after.ratio, `${name} improved`);
    // Delivered mean sits on the game-ready target.
    m.mean_srgb.forEach((v, i) =>
      assert.ok(Math.abs(v - m.target_mean_srgb[i]) < 2, `${name} mean ${v}`));
    // Loader metadata matches the manifest the pipeline wrote.
    assert.deepEqual(PBR_MATERIALS[name].meanLinear, m.mean_linear);
    assert.equal(PBR_MATERIALS[name].normalStrength, m.normal_strength);
  }
  assert.match(manifest.provenance, /offset-crossfade/);
  assert.equal(manifest.seamless.method.includes("plateau"), true);
});

test("build decode validation rejects corrupt base64 and hash mismatch", async () => {
  const { manifest } = await decodeAllPbrTextures(root);
  const entry = manifest.files[0];
  const good = await readFile(
    new URL(`../texture-data/pbr/${entry.data_file}`, import.meta.url), "utf8");
  assert.equal(decodePbrEntry(entry, good).length, entry.bytes);
  assert.throws(() => decodePbrEntry(entry, "!!!not-base64!!!"), /base64/);
  const flipped = (good[10] === "A" ? "B" : "A") + good.slice(1);
  // Same length, still base64: must fail on hash (or magic/bytes).
  assert.throws(() => decodePbrEntry(entry, good.slice(0, 10) + flipped.slice(0, 1) + good.slice(11)));
  assert.throws(
    () => decodePbrEntry({ ...entry, sha256: "0".repeat(64) }, good),
    /SHA-256/);
  assert.throws(
    () => decodePbrEntry({ ...entry, bytes: entry.bytes + 1 }, good),
    /bytes/);
});

test("lazy per-map PBR sets and blend follow the active map", async () => {
  assert.deepEqual(terrainMaterialSets("azure"),
    { ground: "grass", rock: "rock", sand: "sand" });
  assert.deepEqual(terrainMaterialSets("canyon"),
    { ground: "rock", rock: "rock", sand: "sand" });
  assert.deepEqual(terrainMaterialSets("caldera"),
    { ground: "rock", rock: "rock", sand: "sand" });
  assert.deepEqual(terrainMaterialSets("glacier"),
    { ground: "ice", rock: "ice", sand: "ice" });
  // Glacier first: only ice images are requested (3 maps).
  const before = images.length;
  const glacier = photographicTerrain("glacier");
  const requested = images.slice(before).map((i) => i.src);
  assert.equal(requested.length, 3);
  assert.ok(requested.every((s) => s.includes("pbr/ice-")), requested.join());
  assert.equal(glacier.ground.material, "ice");
  assert.equal(photographicBlend.value, 0); // not loaded yet
  for (const image of images.slice(before)) image.onload();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(photographicBlend.value, 1);
  // Space borrow does not change the active blend.
  const borrowed = photographicTerrain("caldera", false);
  assert.equal(borrowed.rock.material, "rock");
  assert.equal(photographicBlend.value, 1);
  // Azure needs grass+rock+sand; failing grass keeps blend off and
  // leaves neutral placeholders (procedural fallback, no blackout).
  const azure = photographicTerrain("azure");
  assert.equal(azure.ground.material, "grass");
  assert.equal(photographicBlend.value, 0);
  for (const image of images) {
    if (!image.src) continue;
    if (/grass/.test(image.src)) image.onerror?.();
    else image.onload?.();
  }
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(photographicBlend.value, 0);
  assert.deepEqual([...azure.ground.albedo.image.data], [255, 255, 255, 255]);
  assert.deepEqual([...azure.ground.normal.image.data], [128, 128, 255, 255]);
  assert.equal(azure.ground.albedo.colorSpace, "srgb");
  assert.notEqual(azure.ground.normal.colorSpace, "srgb");
  assert.notEqual(azure.ground.orm.colorSpace, "srgb");
});

test("stochastic anti-tiling shader anchors and no old textures", async () => {
  const mat = await src("materials.js");
  for (const anchor of [
    "skyStochastic", "skyTriplanarPbr", "skyHash22", "textureGrad",
    "transpose(r0)", "inversesqrt(max(dot(w, w)",
    "pow(max(w, vec3(0.0)), vec3(3.0))",
    "quality >= 0.5", "quality >= 0.75",
    "rockOrm.z - groundOrm.z", "sandOrm.z - groundOrm.z",
    "mix(1., pbrAo, .5 * photoBlend)", "clamp(pbrRough, .06, 1.)",
    "skychrome-stochastic-pbr-3.12",
    "groundScale: { value: 0.045 }", "rockScale: { value: 0.032 }",
    "sandScale: { value: 0.06 }",
  ]) assert.ok(mat.includes(anchor), anchor);
  // Different seeds per role so patterns do not correlate.
  assert.ok(mat.includes("groundMean, 7, terrainQuality"));
  assert.ok(mat.includes("weights, rockMean, 23, terrainQuality"));
  assert.ok(mat.includes("sandMean, 41, terrainQuality"));
  const world = await src("world.js");
  assert.ok(world.includes('settings.quality === "balanced" ? 0.5'));
  assert.ok(world.includes("roughnessMap: rockSet.orm"));
  assert.ok(!world.includes("aoMap: rockSet"));
  // Old photographic binaries are gone from src and public/textures.
  const old = ["rock-color.png", "rock-normal.png", "rock-rough.png",
    "grass-color.jpg", "sand-color.jpg", "ice-color.jpg",
    "ice-normal.jpg", "ice-rough.jpg"];
  const srcFiles = await readdir(new URL("../src", import.meta.url));
  for (const f of srcFiles.filter((f) => f.endsWith(".js"))) {
    const text = await src(f);
    for (const name of old) assert.ok(!text.includes(name), `${f} ${name}`);
  }
  const publicTextures = await readdir(
    new URL("../public/textures", import.meta.url));
  for (const name of old) assert.ok(!publicTextures.includes(name), name);
  assert.ok(publicTextures.includes("hangar.hdr"));
  assert.ok(publicTextures.includes("sky-dawn.hdr"));
});
