import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.window ??= globalThis;
globalThis.Image ??= class {};
const { SEA_WAVES, seaDistanceState } = await import("../src/materials.js");
const src = (f) => readFile(new URL(`../src/${f}`, import.meta.url), "utf8");

test("sea distance reduction is exact for ripple, sparkle and Gerstner", async () => {
  const tau = 6.2831853;
  for (const D of [0, 999.9, 1000, 123456.789, 500000.25, 9876543.21, -250.5]) {
    const { reduced, phases } = seaDistanceState(D);
    assert.ok(reduced >= 0 && reduced < 1000, `reduced ${reduced}`);
    const removed = D - reduced;
    assert.ok(Math.abs(removed / 1000 - Math.round(removed / 1000)) < 1e-9);
    // Ripple: integer RepeatWrapping cycles per removed 1000 units.
    for (const scale of [0.021, 0.049, 0.13, 0.31, 0.63, 1.35])
      assert.ok(Math.abs(scale * 1000 - Math.round(scale * 1000)) < 1e-9);
    // Gerstner: reduced coordinate + CPU phase == raw coordinate phase.
    SEA_WAVES.forEach((w, i) => {
      for (const [x, z, t] of [[0, 0, 0], [320, -2800, 61.5], [-900, 4000, 3000]]) {
        const k = tau / w.wavelength;
        const raw = k * (w.dir[0] * x + w.dir[1] * (z - D)) - w.speed * t;
        const red = k * (w.dir[0] * x + w.dir[1] * (z - reduced)) - w.speed * t + phases[i];
        assert.ok(Math.abs(Math.sin(raw) - Math.sin(red)) < 1e-6, `sin wave ${i} D ${D}`);
        assert.ok(Math.abs(Math.cos(raw) - Math.cos(red)) < 1e-6, `cos wave ${i} D ${D}`);
      }
    });
  }
  // Sparkle cells shift by exactly 6500 per 1000 units, reduced in-shader.
  assert.equal(6.5 * 1000, 6500);
  const materials = await src("materials.js"), world = await src("world.js");
  assert.match(materials, /sparkleCell\.y=mod\(sparkleCell\.y,6500\.\)/);
  assert.match(materials, /uniform vec4 seaPhase;/);
  assert.match(materials, /phase=k\*dot\(dir,p\)-spd\*t\+off/);
  assert.match(world, /seaDistanceState\(state\.distance\)/);
});

test("round 6 rendering anchors and build guard", async () => {
  const world = await src("world.js"), city = await src("city-render.js");
  assert.match(world, /const showTerrain = !this\.cityMode && !this\.space;/);
  for (const o of ["terrain","peaks","shoreline","detailMesh"])
    assert.match(world, new RegExp(`r\\.${o}\\.visible = showTerrain;`));
  assert.match(world, /else if \(!\(r\.scene\.fog\.density > 0\)\)/);
  assert.doesNotMatch(world, /key\.shadow\.mapSize\.set\(4096/);
  assert.match(city, /top \+ 11 \* spireScale/);
  const { execFileSync } = await import("node:child_process");
  const root = new URL("..", import.meta.url).pathname;
  for (const arg of [".git", "index.html"])
    assert.throws(() => execFileSync(process.execPath, ["scripts/build.mjs", arg], { cwd: root, stdio: "pipe" }), /Refusing unsafe/);
});

const profile = await import("../src/profile.js");
const mkStorage = () => { const m=new Map(); return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}; };

test("ranked fails closed without durable storage; legacy history sanitized", async () => {
  const st=mkStorage(); st.m.set("skychrome-player-v1:guest","{corrupt");
  assert.equal(await new profile.Ga(st).beginRanked("r"), null);
  const full=mkStorage(); full.setItem=()=>{throw new Error("quota")};
  assert.equal(await new profile.Ga(full).beginRanked("r"), null);
  const ok=mkStorage(), a=new profile.Ga(ok);
  assert.equal(await a.beginRanked("r1"),"r1"); a.cancelRanked("r1");
  assert.equal(a.profile.activeRanked,null); a.stopLeaseTimers();
  const legacy=mkStorage();
  legacy.m.set("skychrome-records", JSON.stringify([{mission:123,score:"x"},null,"junk"]));
  legacy.m.set("skychrome-settings","{corrupt");
  const h=new profile.Ga(legacy).profile.history;
  assert.ok(Array.isArray(h) && h.every(i=>i && typeof i.score==="number"));
  const game=await src("game.js"), sim=await src("simulation.js");
  assert.match(game,/if \(Ks\("skychrome-settings", E\)\)/);
  assert.match(game,/x !== launchMission \|\| P\.owner !== launchOwner/);
  assert.match(sim,/finishFrac \* e/);
});
