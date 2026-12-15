import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.window ??= globalThis;
const profile = await import("../src/profile.js");
const { sanitizeSettings } = await import("../src/settings.js");
const storage = () => {
  const m = new Map();
  return { m, getItem:(k)=>m.get(k)??null, setItem:(k,v)=>m.set(k,String(v)), removeItem:(k)=>m.delete(k) };
};

test("ranked lease blocks second tab and expires to recovery", async () => {
  const st=storage(), a=new profile.Ga(st);
  assert.equal(await a.beginRanked("sortie-1"),"sortie-1");
  const b=new profile.Ga(st); // must not recover active sortie as lost
  assert.equal(b.profile.activeRanked,"sortie-1");
  assert.equal(b.profile.stats.flights,0);
  assert.equal(await b.beginRanked("sortie-2"),null);
  assert.ok(b.otherRankedLease());
  const lease=JSON.parse(st.m.get("skychrome-ranked-lease-v1:guest"));
  st.m.set("skychrome-ranked-lease-v1:guest",JSON.stringify({...lease,expires:Date.now()-1}));
  b.recoverRanked();
  assert.equal(b.profile.activeRanked,null);
  assert.equal(b.profile.stats.flights,1);
  assert.equal(st.m.has("skychrome-ranked-lease-v1:guest"),false);
  a.stopLeaseTimers(); b.stopLeaseTimers();
});

test("ranked result clears only its lease", async () => {
  const st=storage(), a=new profile.Ga(st);
  await a.beginRanked("r1");
  a.record({id:"r1",mode:"ranked",result:"complete",score:1000,time:60,kills:1,rings:1,mission:"Ranked"});
  assert.equal(a.profile.activeRanked,null);
  assert.equal(st.m.has("skychrome-ranked-lease-v1:guest"),false);
  a.stopLeaseTimers();
});

test("dormant reads are pure and corrupt account stays protected", () => {
  const st=storage(), a=new profile.Ga(st);
  st.m.set("skychrome-player-v1:acct","{corrupt");
  const result=a.readResult("acct");
  assert.equal(result.readFailed,true);
  assert.equal(a.readFailed,false); // healthy guest untouched
  a.switchOwner("acct",result);
  assert.equal(a.readFailed,true);
  assert.equal(st.m.get("skychrome-player-v1:acct"),"{corrupt");
  // Healthy dormant read cannot clear current protection.
  assert.equal(a.readResult("guest").readFailed,false);
  assert.equal(a.readFailed,true);
  // Explicit clean replacement preserves corrupt bytes first.
  a.switchOwner("acct",profile.os());
  assert.equal(st.m.get("skychrome-player-v1:acct:corrupt-backup"),"{corrupt");
  assert.equal(a.readFailed,false);
});

test("settings sanitizer preserves valid and repairs wrong types", () => {
  const d={volume:.35,sfxVolume:.85,musicVolume:.4,muted:false,musicEnabled:true,reduceMotion:false,assist:true,adaptiveResolution:false,fpvRoll:true,quality:"high",timeOfDay:"day",finish:"arctic",aircraft:"spectre",spacecraft:"xwing",keys:{fire:"Space"}};
  assert.deepEqual(sanitizeSettings({volume:.2,muted:true,quality:"ultra",keys:{fire:"KeyF"},qualityVersion:2},d),
    {...d,volume:.2,muted:true,quality:"ultra",keys:{fire:"KeyF"},qualityVersion:2});
  const bad=sanitizeSettings({volume:"loud",sfxVolume:4,musicVolume:-1,muted:"yes",assist:0,quality:7,keys:null,qualityVersion:"2"},d);
  assert.equal(bad.volume,.35); assert.equal(bad.sfxVolume,1); assert.equal(bad.musicVolume,0);
  assert.equal(bad.muted,false); assert.equal(bad.assist,true); assert.equal(bad.quality,"high");
  assert.deepEqual(bad.keys,d.keys); assert.ok(!("qualityVersion" in bad));
  assert.deepEqual(sanitizeSettings("nope",d),d);
  assert.deepEqual(sanitizeSettings([1],d),d);
});

test("audio queue/cross-tab and cloud refresh anchors", async () => {
  const game=await readFile(new URL("../src/game.js",import.meta.url),"utf8");
  assert.ok(game.includes("t.queue.then(s, s)"));
  assert.ok(game.includes('this.enqueueTrack(e, () => this.importTrackNow(e, s))'));
  assert.ok(game.includes('this.enqueueTrack(e, () => this.resetTrackNow(e))'));
  assert.ok(game.includes('"skychrome-music-change-v1"'));
  assert.ok(game.indexOf("await this.library.write(e, s);") < game.indexOf("this.signalTrack(e);",game.indexOf("await this.library.write(e, s);")));
  const flush=game.slice(game.indexOf("async flush()"),game.indexOf("resolve(e)"));
  assert.ok(flush.indexOf("this.store.refresh()") < flush.indexOf("JSON.stringify(this.store.profile)"));
  assert.ok(flush.includes("meta.revision"));
  assert.ok(game.includes("A ranked sortie is already active in another tab."));
  assert.ok(!game.includes("this.store.read(e.id)"));
});
