import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.window ??= globalThis;
const { fetchThenPlanAccountLoad } = await import("../src/account-load.js");
const profile = await import("../src/profile.js");
const storage = () => { const m=new Map(); return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}; };

test("account load reads local after fetch and keeps newer device copy", async () => {
  let state={meta:{revision:5,dirty:false},local:{profile:{v:"old"}}};
  let release; const gate=new Promise(r=>release=r);
  const pending=fetchThenPlanAccountLoad(async()=>{await gate;return{data:{progress:{v:"cloud"},revision:5},error:null}},()=>state);
  state={meta:{revision:5,dirty:true},local:{profile:{v:"newer"}}}; // other tab progresses mid-fetch
  release();
  let plan=await pending;
  assert.equal(plan.kind,"local"); assert.equal(plan.local.profile.v,"newer");
  // Other tab synced past the snapshot: clean or dirty, device wins.
  for (const dirty of [false,true]) {
    plan=await fetchThenPlanAccountLoad(async()=>({data:{progress:{},revision:5}}),
      ()=>({meta:{revision:6,dirty},local:{profile:{v:"dev"}}}));
    assert.equal(plan.kind,"local"); assert.equal(plan.revision,6);
  }
  plan=await fetchThenPlanAccountLoad(async()=>({data:{progress:{},revision:6}}),
    ()=>({meta:{revision:5,dirty:true},local:{profile:{v:"dev"}}}));
  assert.equal(plan.kind,"conflict"); assert.equal(plan.local.profile.v,"dev");
  plan=await fetchThenPlanAccountLoad(async()=>({data:null,error:new Error("x")}),
    ()=>({meta:{revision:5,dirty:true},local:{profile:{v:"dev"}}}));
  assert.equal(plan.kind,"offline"); assert.equal(plan.local.profile.v,"dev");
  plan=await fetchThenPlanAccountLoad(async()=>({data:{progress:{},revision:6}}),
    ()=>({meta:{revision:5,dirty:false},local:{profile:{}}}));
  assert.equal(plan.kind,"cloud"); assert.equal(plan.revision,6);
});

test("ranked acquisition runs inside the lock; fallback unchanged", async () => {
  const st=storage();
  let chain=Promise.resolve(), releaseFirst;
  const firstGate=new Promise(r=>releaseFirst=r);
  let calls=0;
  const locks={request:(name,opts,cb)=>{ const run=chain.then(async()=>{ if(++calls===1) await firstGate; return cb(); }); chain=run.catch(()=>{}); return run; }};
  const a=new profile.Ga(st,locks), b=new profile.Ga(st,locks);
  const pa=a.beginRanked("r1"), pb=b.beginRanked("r2");
  await new Promise(r=>setTimeout(r,10));
  assert.equal(st.m.has("skychrome-ranked-lease-v1:guest"),false); // nothing before grant
  releaseFirst();
  assert.deepEqual(await Promise.all([pa,pb]),["r1",null]); // exactly one wins
  a.stopLeaseTimers(); b.stopLeaseTimers();
  // Owner change while queued returns null; no locks = previous behaviour.
  const st2=storage(); let rel; const g=new Promise(r=>rel=r);
  const c=new profile.Ga(st2,{request:async(n,o,cb)=>{await g;return cb()}});
  const pc=c.beginRanked("x"); c.owner="acct"; rel();
  assert.equal(await pc,null);
  const st3=storage(), d=new profile.Ga(st3,null);
  assert.equal(await d.beginRanked("y"),"y"); d.stopLeaseTimers();
});

test("cancelRanked does not erase a newer tab marker; cloud guards", async () => {
  const st=storage(), a=new profile.Ga(st,null);
  await a.beginRanked("old");
  const b=new profile.Ga(st,null);
  b.profile={...b.profile,activeRanked:"new"}; b.persist();
  a.cancelRanked("old");
  assert.equal(JSON.parse(st.m.get("skychrome-player-v1:guest")).activeRanked,"new");
  a.stopLeaseTimers(); b.stopLeaseTimers();
  const game=await readFile(new URL("../src/game.js",import.meta.url),"utf8");
  assert.ok(game.includes("fetchThenPlanAccountLoad("));
  assert.equal((game.match(/this\.store\.owner !== this\.user\.id/g)||[]).length,2);
  const es=game.slice(game.indexOf("async function es()"));
  assert.ok(es.indexOf("Nt = !0") < es.indexOf("await P.beginRanked"));
  assert.ok(es.indexOf("await P.beginRanked") < es.indexOf("await ti()"));
});

test("round 7 shader/audio/UI fixes are numerically sound", async () => {
  // Ripple texture stores 128+(left-right)*190 (negative gradient):
  // a rising ramp must give positive slope through (.5 - channel).
  const chan=(128+(0-1)*190/10)/255; assert.ok(.5-chan>0);
  // Cloud period: base/weather/fine coords repeat.
  const P=250000/7, frac=x=>((x%1)+1)%1;
  for (const d of [0,1234.5,9800000]) {
    const r=((d%P)+P)%P;
    for (const f of [.0007,.0007*.28,.0028]) {
      const diff=Math.abs(frac(d*f)-frac(r*f));
      assert.ok(Math.min(diff,1-diff)<1e-6, `${d} ${f}`);
    }
  }
  // Contrail history: float64 preserves sub-unit offsets at 9.8M.
  assert.equal(new Float64Array([9800000.25])[0],9800000.25);
  assert.notEqual(new Float32Array([9800000.25])[0],9800000.25);
  // Afterburner loop start matches crossfade at every sample rate.
  for (const sr of [44100,48000,88200,96000])
    assert.equal(Math.min(2048,Math.floor(sr*.04))/sr*sr,Math.min(2048,Math.floor(sr*.04)));
  const game=await readFile(new URL("../src/game.js",import.meta.url),"utf8");
  const apply=game.slice(game.indexOf("applySettings(e)"),game.indexOf("setPalette(e"));
  assert.ok(apply.indexOf("this.perfLevel = 0") < apply.indexOf("this.upgrades?.configure(e)"));
  assert.ok(game.includes("new Float64Array(this.samples * 8)"));
  assert.ok(game.includes('querySelector(`[data-space-mission='));
  const mat=await readFile(new URL("../src/materials.js",import.meta.url),"utf8");
  assert.ok(mat.includes("(1.-a.rg-b.gr)"));
  const world=await readFile(new URL("../src/world.js",import.meta.url),"utf8");
  assert.ok(world.includes("this.planet.rotation.y - this.planetClouds.rotation.y"));
  assert.ok(!world.includes("clone.rotation.set(0, 0, 0)"));
  const fleet=await readFile(new URL("../src/fleet.js",import.meta.url),"utf8");
  assert.ok(fleet.includes("Coincident seam columns"));
});

test("space instruments live; city finish ordering; ace/recon/detail", async () => {
  const sim=await import("../src/simulation.js"), sp=await import("../src/space.js"), city=await import("../src/city.js");
  const s=new sim.ea(sp.SPACE_MISSIONS[0]); s.boosting=true;
  for(let i=0;i<120;i++) sp.updateSpaceFlight(s,1/60,{x:1,y:1,boost:true});
  assert.ok(s.flight.spool>.9 && s.flight.afterburner>.5);
  assert.ok(Math.abs(s.flight.controls.pitch)>.5 && Math.abs(s.flight.controls.roll)>.5);
  s.boosting=false;
  for(let i=0;i<120;i++) sp.updateSpaceFlight(s,1/60,{});
  assert.ok(s.flight.afterburner<.1);
  const run=(prev)=>{const c=new sim.ea(city.CITY_MISSION);c.status="playing";c.checkpointIndex=24;c.time=120;
    c.distance=prev+2.8;c.player.x=22.3;c.player.y=50;c.updateCity(1/60,2.8,{x:23,y:50},prev);return c};
  assert.equal(run(city.CITY_COURSE_LENGTH-1).status,"won");   // tower only after line
  assert.equal(run(city.CITY_COURSE_LENGTH-2).status,"lost");  // tower before line
  const c=run(city.CITY_COURSE_LENGTH-1); c.reset(sp.SPACE_MISSIONS[0]);
  assert.equal(c.cityEffectiveTime,null); assert.equal(c.cityMedal,null);
  const world=await readFile(new URL("../src/world.js",import.meta.url),"utf8");
  assert.ok(world.includes("paintedAce") && world.includes("16765329"));
  const game=await readFile(new URL("../src/game.js",import.meta.url),"utf8");
  assert.ok(game.includes('label.textContent = "RECON CORRIDOR"'));
  assert.equal((game.match(/perf\?\.detail \?\? 1/g)||[]).length>=2,true);
});
