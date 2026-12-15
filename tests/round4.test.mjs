import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
globalThis.window ??= globalThis;
const profile = await import("../src/profile.js");
const { mergeSettings } = await import("../src/settings.js");
const { headingTicks } = await import("../src/cockpit.js");
const storage = () => { const m=new Map(); return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}; };

test("failed persist is not reverted and export keeps progress", () => {
  const st=storage(), a=new profile.Ga(st); a.change(a.profile);
  const real=st.setItem; st.setItem=()=>{throw new Error("quota")};
  a.record({id:"q1",mode:"quick",result:"complete",score:500,time:30,kills:2,rings:1,mission:"Quick"});
  assert.equal(a.persistFailed,true); a.refresh();
  assert.equal(a.profile.stats.flights,1);
  assert.equal(JSON.parse(a.export()).profile.stats.flights,1);
  st.setItem=real; a.change(a.profile); assert.equal(a.persistFailed,false);
});

test("export refreshes idle tab", () => {
  const st=storage(), a=new profile.Ga(st), b=new profile.Ga(st);
  a.update(p=>({...p,name:"Newer",xp:999}));
  const out=JSON.parse(b.export()).profile;
  assert.equal(out.name,"Newer"); assert.equal(out.xp,999);
});

test("cross-tab settings merge only changed fields", () => {
  const base={quality:"balanced",volume:.3,keys:{fire:"Space"}};
  const stored={quality:"ultra",volume:.3,keys:{fire:"KeyF"}};
  assert.deepEqual(mergeSettings(base,{...base,volume:.8},stored),{...stored,volume:.8});
  assert.deepEqual(mergeSettings(base,base,stored),stored);
  assert.equal(mergeSettings(base,{...base,quality:"low"},stored).quality,"low");
});

test("heading ticks align to absolute headings", () => {
  const t=headingTicks(7,60);
  assert.ok(t.some(x=>x.heading===0&&x.offset===-7));
  assert.ok(t.some(x=>x.heading===30&&x.offset===23));
  assert.ok(headingTicks(359,40).every(x=>x.heading%10===0));
  assert.ok(headingTicks(360,40).some(x=>x.heading===0));
});

test("round 4 anchors: lease order, wrap, glitter, normals, controls", async () => {
  const game=await readFile(new URL("../src/game.js",import.meta.url),"utf8");
  const es=game.slice(game.indexOf("async function es()"));
  assert.ok(es.indexOf("P.beginRanked($t) === null") < es.indexOf("await ti()"));
  assert.ok(game.includes("worldPosition.z+=${wrap}"));
  assert.ok(game.includes("this.worldDistance.value = ((c % ae) + ae) % ae"));
  assert.ok(game.includes("rawSnapshot"));
  assert.ok(game.includes('setAttribute("aria-pressed"'));
  assert.ok(game.includes("function Xe() {\n  ye = null;"));
  const mat=await readFile(new URL("../src/materials.js",import.meta.url),"utf8");
  assert.ok(mat.includes("Math.min(255, bytes[o] + 26)"));
  assert.ok(mat.includes("detailQuality = terrainQuality"));
  assert.ok(mat.includes("fwidth(p.x)"));
  const city=await readFile(new URL("../src/city-render.js",import.meta.url),"utf8");
  for (const c of ["#8066f2","#809af2","#8f80f2","#7180f2"]) assert.ok(city.includes(c));
  // wrap invariance in double precision
  const wrap=d=>((d%3900)+3900)%3900;
  assert.equal(wrap(1234.5+3900*300),wrap(1234.5));
});

test("build refuses to delete source tree", () => {
  assert.throws(()=>execFileSync(process.execPath,["scripts/build.mjs","src"],{cwd:new URL("..",import.meta.url),stdio:"pipe"}),/Refusing unsafe/);
});
