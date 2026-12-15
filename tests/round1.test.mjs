import test from "node:test"; import assert from "node:assert/strict";
globalThis.window ??= globalThis;
const { Vector4 } = await import("../src/three.js");
const q = await import("../src/graphics-quality.js");
const c = await import("../src/controls.js");
const city = await import("../src/city.js");
const tod = await import("../src/time-of-day.js");
test("Vector4 uniform value (v3.10.1 shipped undefined)",()=>{const v=new Vector4(0,-99999,1,0);assert.deepEqual(v.toArray(),[0,-99999,1,0]);v.set(1,2,3,4);assert.equal(v.w,4)});
test("quality tiers never downgraded / auto opt-in",()=>{assert.equal(q.GRAPHICS_QUALITY.ultra.shadowSize,8192);assert.equal(q.GRAPHICS_QUALITY.high.reflectionWidth,1920);assert.equal(q.migrateQuality({quality:"high",qualityVersion:2}).adaptiveResolution,false);assert.equal(q.normalizeQuality("bogus"),"balanced")});
test("controls are complete and unique",()=>{for(const s of [{},{up:"KeyW",down:"KeyW"},{up:"<script>"}]){const k=c.normalizeKeys(s,3);assert.equal(Object.keys(k).length,12);assert.equal(new Set(Object.values(k)).size,12)}});
test("city course finite and monotonic endpoints",()=>{assert.ok(city.CITY_CHECKPOINTS.length>=20);for(const d of [0,1000,city.CITY_COURSE_LENGTH]){const p=city.cityCoursePoint(d);assert.ok(Object.values(p).filter(x=>typeof x==="number").every(Number.isFinite))}});
test("time of day normalization",()=>{assert.equal(tod.normalizeTimeOfDay("night"),"night");assert.equal(tod.normalizeTimeOfDay("x"),"day")});
const profile = await import("../src/profile.js");
test("corrupt save is not overwritten",()=>{const m=new Map([["skychrome-player-v1:guest",'{"schema":1,']]);const st={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};const g=new profile.Ga(st);g.switchOwner("guest");g.change(g.profile);assert.equal(m.get("skychrome-player-v1:guest"),'{"schema":1,');assert.ok(g.error)});
test("null keys and bindable whitelist",()=>{assert.equal(Object.keys(c.normalizeKeys(null,3)).length,12);assert.equal(c.isBindableKey("Semicolon"),false);assert.equal(c.isBindableKey("KeyF"),true)});
test("city bridge ends collide",()=>{const b=city.generateCityBuildings();const deck=b.reduce((a,x)=>x.depth>a.depth?x:a);assert.ok(city.cityBuildingHit(b,{x:deck.x,y:5,distance:deck.distance-170},{x:deck.x,y:5,distance:deck.distance-160}))});
const sim = await import("../src/simulation.js");
test("contracts are possible for the mission",()=>{
  for(let k=0;k<100;k++){
    const small=sim.Ki(null,()=>k/100,{rings:5,kills:1});
    assert.ok(!["gates","cannon","missile"].includes(small.id),small.id);
    const none=sim.Ki("clean",()=>k/100,{rings:0,kills:0});
    assert.equal(none.id,"clean");
  }
  assert.ok(sim.Ki(null,()=>0.999,{rings:12,kills:9}));
});
test("round 1 shader anchors and uniforms stay paired",async()=>{
  const {readFile}=await import("node:fs/promises");
  const read=n=>readFile(new URL("../src/"+n,import.meta.url),"utf8");
  const [cin,ref,mat,world,game]=await Promise.all(["cinematic.js","reflections.js","materials.js","world.js","game.js"].map(read));
  for(const s of ["bloomWideStrength","aoSamples","cloudDetail","sourceCentre-blurCross","EXT_color_buffer_half_float"]) assert.ok(cin.includes(s),s);
  assert.ok(!/renderClouds\(\s*camera,\s*this\.target\.depthTexture,\s*this\.cloudTarget,\s*this\.bloomWide/.test(cin));
  for(const s of ["reflectionDetail","reflectedPosition.w>0.","farSpread","max(reflected/reflWeight"]) assert.ok(ref.includes(s),s);
  assert.ok(mat.includes("vec3 color=mix(waterColor")); // reflection patch anchor
  assert.ok(mat.includes("terrainQuality>0."));
  assert.ok((world.match(/updateProjectionMatrix\(\)/g)||[]).length>=3);
  assert.equal((game.match(/id="modal-title"/g)||[]).length,1);
  assert.ok(game.includes('document.body.append(g("#toast"))'));
  assert.ok(game.includes("R.contextLost"));
});
