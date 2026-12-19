import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.window ??= globalThis;
const images = [];
globalThis.Image = class { constructor() { images.push(this); } };
const p = await import("../src/profile.js");
const { photographicTerrain, photographicBlend } = await import("../src/visual-assets.js");
const { planetTextures } = await import("../src/materials.js");
const src = (f) => readFile(new URL(`../src/${f}`, import.meta.url), "utf8");

test("personal best survives history truncation and legacy seeding", () => {
  let prof = p.ma(p.os(), {id:"best",mode:"quick",result:"complete",score:99999,time:60,kills:1,rings:1,mission:"Best"}).profile;
  for (let i=0;i<30;i++) prof = p.ma(prof,{id:"f"+i,mode:"quick",result:"lost",score:100,time:60,kills:0,rings:0,mission:"X"}).profile;
  assert.equal(prof.history.length, 30);
  assert.equal(prof.bestScore, 99999);
  const legacy = {...p.os()}; delete legacy.bestScore;
  legacy.levels = {1:{stars:2,score:4321,time:90}};
  assert.equal(p.Q(legacy).bestScore, 4321);
});

test("ranked RP cap reports only granted RP; abandon is lost", async () => {
  const at = (rp) => { const o=p.os(); o.rankPoints=rp; o.peakRankPoints=rp; return o; };
  const win = {id:"w",mode:"ranked",result:"complete",score:60000,time:300,kills:30,rings:20,mission:"R"};
  assert.equal(p.ma(at(1000000), win).rp, 0);
  const near = p.ma(at(999950), win);
  assert.equal(near.rp, 50); assert.equal(near.profile.rankPoints, 1000000);
  const lost = p.ma(at(1000), {...win,id:"l",result:"lost",score:10});
  assert.equal(lost.rp, -45); assert.equal(lost.profile.history[0].result, "lost");
  const game = await src("game.js"), prof = await src("profile.js");
  assert.ok(game.includes('x.mode === "ranked" || f.status === "lost" ? "lost" : "practice"'));
  assert.ok(!game.includes("120–150") && !prof.includes("120–150"));
});

test("failed photographic maps keep neutral placeholders, blend off", async () => {
  const maps = photographicTerrain("caldera");
  for (const i of images) i.onerror();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(photographicBlend.value, 0);
  assert.deepEqual([...maps.rock.albedo.image.data], [255,255,255,255]);
  assert.deepEqual([...maps.rock.normal.image.data], [128,128,255,255]);
  assert.deepEqual([...maps.rock.orm.image.data], [255,255,255,255]);
});

test("planet seam columns are not duplicated", () => {
  const d = planetTextures(64, 32).map.image.data;
  let same = 0;
  for (let y=0;y<32;y++) {
    const a=[...d.slice(y*256, y*256+4)], b=[...d.slice(y*256+252, y*256+256)];
    if (a.join()===b.join()) same++;
  }
  assert.ok(same < 32, `identical seam rows ${same}`);
});

test("round 5 anchors: context loss, touch, keys, audio, shaders, a11y", async () => {
  const game = await src("game.js"), mat = await src("materials.js"),
        world = await src("world.js"), scenery = await src("scenery.js");
  const es = game.slice(game.indexOf("async function es()"));
  assert.ok(es.indexOf("R.contextLost") < es.indexOf("P.beginRanked"));
  assert.ok(game.includes('C !== "paused" || Bt || R?.contextLost'));
  assert.ok(game.includes("R.contextLost && q.silence()"));
  assert.ok(game.includes("if (!this.context || this.silenced) return;"));
  const li = game.slice(game.indexOf("function li(i)"), game.indexOf("function Ee("));
  assert.ok(li.includes("K.resetAim()") && !li.includes("K.start()"));
  assert.ok(game.includes('(C === "playing" &&'));
  assert.ok(game.includes('Me.addEventListener("contextmenu"'));
  const voice = game.slice(game.indexOf("  voice({"));
  assert.ok(voice.slice(0,600).includes('this.context.state !== "running"'));
  assert.ok(!mat.includes("pow(1.-max(dot") && mat.includes("clamp(ray.y,0.,1.)"));
  assert.ok(!world.includes("pow(1.-abs(dot"));
  assert.ok(world.includes("owner.hangarEnvironment?.dispose()"));
  assert.ok(scenery.indexOf("if (buried) continue;") < scenery.indexOf('kind === "rock" ? rocks++'));
  assert.ok(!game.includes('id="graphics-status" role="status"'));
  assert.ok(game.includes("currently ${te(E.keys[i])}"));
  assert.ok(game.includes('setAttribute("role", "img")'));
});
