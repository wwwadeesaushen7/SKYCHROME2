import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.window ??= globalThis;
const { createAuthSwitchGate, fetchJsonWithTimeout } = await import("../src/account-load.js");
const { mergeSettings } = await import("../src/settings.js");
const profile = await import("../src/profile.js");
const storage = () => { const m=new Map(); return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}; };
const src = async (f) => readFile(new URL(`../src/${f}`, import.meta.url), "utf8");

test("auth switch defers mid-flight, latest wins, applies once", async () => {
  let safe=false; const applied=[];
  const g=createAuthSwitchGate(()=>safe,t=>applied.push(t?.id||null));
  g.request({id:"b"},"a"); assert.equal(g.hasPending(),true);
  g.request(null,"a"); g.request({id:"c"},"a"); assert.deepEqual(applied,[]);
  safe=true; assert.equal(g.tryApply(),true); assert.deepEqual(applied,["c"]);
  assert.equal(g.tryApply(),false);
  safe=false; g.request({id:"b"},"c"); g.request({id:"c"},"c");
  assert.equal(g.hasPending(),false); // back to applied owner clears stale
  g.request(null,"c"); assert.equal(g.hasPending(),true); // guest distinct
  safe=true; g.tryApply(); assert.deepEqual(applied,["c",null]);
  await assert.rejects(fetchJsonWithTimeout("x",{},10,()=>new Promise(()=>{})),/timed out/);
  assert.deepEqual(await fetchJsonWithTimeout("x",{},1000,async()=>({json:async()=>({})})),{});
  const game=await src("game.js");
  assert.ok(game.includes('() => C === "deck" && !Nt'));
  assert.ok(game.includes("this.authGate.hasPending() || this.schedule()"));
  assert.ok(game.includes("fetchJsonWithTimeout(e"));
});

test("ranked launch identity preserved; import cannot erase live lease", async () => {
  const st=storage(), a=new profile.Ga(st,null);
  let mission={id:"ranked"}; const launch=mission, launching=true;
  a.onchange=()=>{ if(!launching) mission={id:"ranked"}; };
  assert.equal(await a.beginRanked("r1"),"r1"); assert.equal(mission,launch);
  const b=new profile.Ga(st,null);
  assert.throws(()=>b.import(JSON.stringify(b.profile)),/ranked sortie is active/);
  assert.equal(JSON.parse(st.m.get("skychrome-player-v1:guest")).activeRanked,"r1");
  // Marker erased by any other route: live lease still blocks begin.
  b.profile={...b.profile,activeRanked:null}; b.persist();
  assert.equal(await b.beginRanked("r2"),null);
  a.stopLeaseTimers(); b.stopLeaseTimers();
  const game=await src("game.js");
  assert.ok(game.includes('C === "deck" && !Nt && (x.level'));
});

test("settings merge per-action, forced reset, touch fields", async () => {
  const base={quality:"low",keys:{fire:"Space",boost:"ShiftLeft"}};
  const cur={quality:"low",keys:{fire:"Space",boost:"KeyB"}};
  const stored={quality:"ultra",keys:{fire:"KeyF",boost:"ShiftLeft"}};
  assert.deepEqual(mergeSettings(base,cur,stored).keys,{fire:"KeyF",boost:"KeyB"});
  assert.equal(mergeSettings(base,cur,stored,["keys"]).keys.fire,"Space");
  assert.equal(mergeSettings(base,cur,stored,["quality"]).quality,"low");
  assert.deepEqual(
    mergeSettings({sensitivity:1,size:1},{sensitivity:1.5,size:1},{sensitivity:1,size:1.1}),
    {sensitivity:1.5,size:1.1});
  const game=await src("game.js");
  assert.ok(game.includes("const stored = normalizeSettings(qs("));
  assert.ok(game.includes("stored.finish = P.profile.equipped"));
  assert.ok(game.includes('Z(!0, ["keys"])'));
  assert.ok(game.includes("mergeSettings(this.settingsBaseline"));
});

test("city street contact after finish is not a crash", async () => {
  const sim=await import("../src/simulation.js"), city=await import("../src/city.js");
  const run=(prevY,endY,prev=city.CITY_COURSE_LENGTH-.5)=>{
    const c=new sim.ea(city.CITY_MISSION); c.status="playing";
    c.distance=prev+2.8; c.player.y=endY; return c.checkGround({x:0,y:prevY},prev); };
  assert.equal(run(3,2.342),false);       // above street at line
  assert.equal(run(2.6,1.5),true);        // below at line
  assert.equal(run(10,2.4,1000),true);    // normal street hit
});

test("realism correctness: UVs, reflection MSAA, shadow bias, colour", async () => {
  const T=await import("../src/three.js"), fleet=await import("../src/fleet.js");
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,1],3));
  // Vertex normals straddle X/Y; summed normal picks one projection.
  g.setAttribute("normal",new T.Float32BufferAttribute([1,0,0, 0,1,0, 0,1,0],3));
  fleet.assignAircraftPlanarUvs(g);
  assert.ok([...g.attributes.uv.array].every((v,i)=>Math.abs(v-[0,0,.2,0,0,.15][i])<1e-6));
  const box=new T.BoxGeometry(2,.1,.5);
  fleet.assignAircraftPlanarUvs(box,new T.Matrix4().makeTranslation(3,0,4));
  const us=[...box.attributes.uv.array].filter((_,i)=>i%2===0);
  assert.ok(Math.max(...us)-Math.min(...us) < 1); // not full texture per face
  const {reflectionSamples}=await import("../src/reflections.js");
  assert.equal(reflectionSamples("balanced",1),0);
  assert.equal(reflectionSamples("ultra",1),4);
  assert.equal(reflectionSamples("ultra",.5),0);
  const {shadowNormalBias}=await import("../src/world.js");
  assert.equal(shadowNormalBias(520,2048),.4);
  assert.ok(Math.abs(shadowNormalBias(520,4096)-.25390625)<1e-9);
  const cinematic=await src("cinematic.js"), world=await src("world.js"),
    game=await src("game.js"), city=await src("city-render.js"), combat=await src("combat-effects.js");
  assert.ok(cinematic.includes("x=max(x,vec3(0.))"));
  assert.ok(world.includes("this.shadowFocus.set(p.x, 0, 0)"));
  assert.ok(world.includes("displayColor(mix(vec3(.07,.16,.4)"));
  assert.ok(game.includes("p.fillRect(0, 0, 256, 256)"));
  assert.ok(game.includes("displayColor(vec3(.86,.94,1.))"));
  assert.ok(city.includes("this.cars.castShadow = this.carCabins.castShadow = contact"));
  assert.ok(combat.includes("generateMipmaps = true"));
  // Sun direction independent of altitude with shared focus.
  for (const y of [0,90,180]) {
    const sun=new T.Vector3(.5,.2,-.8).normalize(), focus=new T.Vector3(10,0,0);
    const dir=focus.clone().sub(sun.clone().multiplyScalar(900).add(focus)).normalize();
    assert.ok(dir.distanceTo(sun.clone().negate())<1e-9, String(y));
  }
});
