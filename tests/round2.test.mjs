import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.window ??= globalThis;
const profile = await import("../src/profile.js");
const city = await import("../src/city.js");
const sim = await import("../src/simulation.js");
const { assetUrl } = await import("../src/asset-url.js");
const limits = await import("../src/texture-limits.js");
const read = (n) => readFile(new URL("../src/" + n, import.meta.url), "utf8");

test("idle tab cannot overwrite newer profile progress", () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const a = new profile.Ga(st), b = new profile.Ga(st);
  a.record({ id: "a", mode: "campaign", level: 1, result: "complete", health: 80, time: 60, score: 1000, kills: 1, rings: 2, mission: "One" });
  b.update((p) => ({ ...p, name: "Bravo" }));
  let saved = JSON.parse(m.get("skychrome-player-v1:guest"));
  assert.ok(saved.levels[1]);
  assert.equal(saved.name, "Bravo");
  b.record({ id: "b", mode: "quick", result: "complete", time: 30, score: 100, kills: 0, rings: 0, mission: "Two" });
  saved = JSON.parse(m.get("skychrome-player-v1:guest"));
  assert.equal(saved.stats.flights, 2);
  assert.deepEqual(new Set(saved.processed), new Set(["a", "b"]));
  // A ranked result must not clear another tab's in-progress marker.
  const p = { ...profile.os(), activeRanked: "other-tab" };
  assert.equal(profile.ma(p, { id: "r1", mode: "ranked", result: "lost", time: 0, score: 0 }).profile.activeRanked, "other-tab");
});

test("city medal derives from stored whole seconds", () => {
  assert.equal(city.cityEffectiveSeconds(121.4, 4), 125);
  assert.equal(city.cityMedal(125).id, "gold");
  assert.equal(city.cityEffectiveSeconds(121.5, 4), 126);
  assert.equal(profile.Q({ ...profile.os(), cityBest: { time: 125, score: 1, medal: "silver" } }).cityBest.medal, "gold");
  assert.equal(profile.Q({ ...profile.os(), cityBest: { time: 170, score: 1, medal: null } }).cityBest.medal, "bronze");
  assert.equal(profile.Q({ ...profile.os(), cityBest: { time: 0.4, score: 1, medal: "gold" } }).cityBest, null);
  assert.equal(profile.ma(profile.os(), { id: "c1", mode: "city", result: "complete", time: 125, medal: "silver", score: 5000, kills: 0, rings: 0 }).profile.cityBest.medal, "gold");
});

test("caldera crater floors clear animated sea crests", () => {
  // Mean sea -2, crests about -0.02; post-smoothing mesh/collision data.
  let checked = 0;
  for (const island of sim.Et("caldera"))
    for (let n = 0; n <= sim.ue; n++)
      for (let o = 0; o <= sim.ee; o++) {
        const x = (o / sim.ee - 0.5) * island.width;
        const z = (n / sim.ue - 0.5) * island.depth;
        if (Math.hypot(x / island.size / 1.3, z / island.size / 1.5) <= 0.35) {
          checked++;
          assert.ok(island.heights[n * (sim.ee + 1) + o] > 0, `${island.id} ${o},${n}`);
        }
      }
  assert.ok(checked > 1000);
});

test("runtime assets resolve from module, not page route", () => {
  const base = "https://h/skychrome/assets/chunk-X.js";
  assert.equal(assetUrl("textures/pbr/rock-albedo.jpg", base), "https://h/skychrome/textures/pbr/rock-albedo.jpg");
  assert.equal(assetUrl("audio/lobby-theme.mp3", base), "https://h/skychrome/audio/lobby-theme.mp3");
  assert.equal(assetUrl("account-config.json", base), "https://h/skychrome/account-config.json");
  assert.equal(assetUrl("credits.html", base), "https://h/skychrome/credits.html");
});

test("texture limits only clamp below device maximum", () => {
  assert.equal(limits.clampedTextureSize(4096, 8192), 4096);
  assert.equal(limits.clampedTextureSize(4096, 4096), 4096);
  assert.equal(limits.clampedTextureSize(4096, 2048), 2048);
  assert.equal(limits.clampedTextureSize(4096, 0), 4096);
  assert.deepEqual(limits.fitDimensions(2560, 1440, 2048), { width: 2048, height: 1152 });
  assert.deepEqual(limits.fitDimensions(1920, 1080, 2048), { width: 1920, height: 1080 });
  const data = new Uint8Array(4 * 4 * 4);
  assert.equal(limits.fitSquareRGBA(data, 4, { max: 4096 }).data, data);
  // 2x2 black/white -> 1x1: sRGB linear average is ~188, alpha linear.
  const bw = new Uint8Array([0,0,0,0, 255,255,255,255, 255,255,255,255, 0,0,0,0]);
  const fitted = limits.fitSquareRGBA(bw, 2, { srgb: true, max: 1 });
  assert.equal(fitted.size, 1);
  assert.ok(Math.abs(fitted.data[0] - 188) <= 1, fitted.data[0]);
  assert.equal(fitted.data[3], 128);
  const flat = new Uint8Array(3 * 3 * 4).fill(128);
  assert.ok([...limits.fitSquareRGBA(flat, 3, { max: 2 }).data].every((v) => v === 128));
});

test("audio settings/races, dither order and idempotent patches", async () => {
  const [game, cin, ref, visual] = await Promise.all(["game.js", "cinematic.js", "reflections.js", "visual-assets.js"].map(read));
  const audio = game.slice(game.indexOf("function ZAudio()"), game.indexOf("function Z(persistSettings"));
  assert.ok(audio.includes('saveSettingsMerged()') && audio.includes("q.set(E)"));
  assert.ok(!/applySettings|resize|Qs\(\)|keys-summary/.test(audio));
  assert.ok(game.includes("Da(q, E, ZAudio, ne)"));
  assert.ok(game.includes("Z(false)"));
  assert.ok(game.includes("if (h !== null)"));
  assert.ok((game.match(/return null/g) || []).length >= 3);
  assert.ok(game.includes("const restored = await i.resetTrack(o)"));
  assert.ok(game.includes("playback === o.playback"));
  assert.ok(game.includes("r.playback = (r.playback || 0) + 1"));
  assert.ok(game.indexOf("setMaxTextureSize(this.renderer.capabilities.maxTextureSize)") < game.indexOf("this.hangarEnvironment = this.pmrem.fromCubemap(Zt()"));
  assert.ok(!/new URL\(`\.\/\$\{(s\.path|Dt\[e\]\.path)/.test(game));
  assert.ok(!visual.includes("location.href"));
  assert.ok(cin.indexOf("#include <colorspace_fragment>") < cin.indexOf("gl_FragColor.rgb+=dither"));
  assert.ok(!cin.includes("c+=dither"));
  assert.ok(cin.includes("m.uniforms.cinematicHdr = this.hdr; // rebind"));
  assert.ok(ref.includes('!m.fragmentShader.includes("uniform sampler2D reflectionMap;")'));
});
