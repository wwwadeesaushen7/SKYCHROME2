import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { decodeRadiance } from "../src/visual-assets.js";
import { groundGeometry, orbitalStation, treeGeometry, rockGeometry, planDetailPlacements, TREE_KINDS } from "../src/scenery.js";
import { cloudVolumeData, volumeNoise } from "../src/cloud-volume.js";
import { airframeTextures } from "../src/airframe-textures.js";
import { skinPatternTexture, SKIN_PATTERN_SIZE, SKIN_PATTERN_TYPES } from "../src/skin-patterns.js";
import { CombatEffects, blastEnvelope } from "../src/combat-effects.js";
import { Et, Fs, ee, ue, Gi, et as contracts, Vi as contractMet } from "../src/simulation.js";
import * as T from "../src/three.js";
import {
  ea as Simulation,
  as as quickMissions,
  Fe,
  ps,
} from "../src/simulation.js";
import {
  Ct as campaign,
  W as paints,
  Ge as ranks,
  os as newProfile,
  Q as validateProfile,
  ma as recordFlight,
  we as unlockedLevel,
  xe as unlockedPaint,
  Bs as rankedMission,
  Ga as ProfileStore,
} from "../src/profile.js";
import { SPACE_MISSIONS } from "../src/space.js";
import {
  AIRCRAFT,
  SPACECRAFT,
  createVehicle,
  disposeVehicle,
} from "../src/fleet.js";
import { instrumentTelemetry, fpvCameraPose } from "../src/cockpit.js";
import { normalizeKeys } from "../src/controls.js";
import { enemyFiringSolution } from "../src/enemy-aim.js";
import { cannonSamples } from "../src/cannon-audio.js";
import { planetTextures, surfaceTextures, nebulaTexture, SEA_WAVES, seaWaveHeight } from "../src/materials.js";
import {
  GRAPHICS_QUALITY,
  QUALITY_ORDER,
  normalizeQuality,
  defaultQuality,
  qualityAtLeast,
} from "../src/graphics-quality.js";

test("terrain collision matches the rendered triangle grid and wraps continuously", () => {
  for (const map of ["azure", "glacier", "canyon", "caldera"]) {
    for (const island of Et(map)) {
      assert.equal(island.heights.length, (ee + 1) * (ue + 1));
      for (let j = 2; j < ue; j += 11)
        for (let i = 2; i < ee; i += 13) {
          const x = (i / ee - 0.5) * island.width,
            z = (j / ue - 0.5) * island.depth;
          assert.ok(
            Math.abs(Fs(island, x, z) - island.heights[j * (ee + 1) + i]) <
              0.0001,
          );
          const fx = 0.2,
            fz = 0.35,
            index = j * (ee + 1) + i;
          const h =
            island.heights[index] * (1 - fx - fz) +
            island.heights[index + 1] * fx +
            island.heights[index + ee + 1] * fz;
          assert.ok(
            Math.abs(
              Fs(
                island,
                x + (island.width / ee) * fx,
                z + (island.depth / ue) * fz,
              ) - h,
            ) < 0.0001,
          );
        }
      const x = island.x,
        z = Gi(island.z, 720);
      assert.ok(
        Math.abs(Fe(x, z, 720, map) - Fe(x, z, 720 + 3900, map)) < 0.0001,
      );
    }
    for (let distance = 0; distance < 3900; distance += 13)
      assert.ok(
        Fe(0, 0, distance, map) < 30,
        `${map}: keep the central cruise route open`,
      );
  }
});
test("cloud volume is periodic in all three dimensions and contains useful density detail", () => {
  for (let i = 0; i < 20; i++) {
    const x = i * 0.137,
      y = i * 0.193,
      z = i * 0.271;
    const sample = volumeNoise(x, y, z, 8);
    for (const offset of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ])
      assert.ok(
        Math.abs(
          sample - volumeNoise(x + offset[0], y + offset[1], z + offset[2], 8),
        ) < 1e-12,
      );
  }
  const data = cloudVolumeData(16);
  assert.equal(data.length, 16 ** 3 * 4);
  for (let c = 0; c < 3; c++) {
    let lo = 255,
      hi = 0;
    for (let i = c; i < data.length; i += 4) {
      lo = Math.min(lo, data[i]);
      hi = Math.max(hi, data[i]);
    }
    assert.ok(hi - lo > 50);
  }
});
test("airframe material maps have consistent dimensions, roughness and normalized normals", () => {
  const textures = airframeTextures();
  assert.equal(textures.panels.image.width, 4096);
  assert.equal(textures.panelNormal.image.width, 4096);
  assert.equal(textures.orm.image.width, 2048);
  assert.equal(textures.paintRoughness, textures.orm);
  for (const t of [textures.panels, textures.panelNormal, textures.orm]) {
    assert.equal(t.image.data.length, t.image.width * t.image.width * 4);
    assert.equal(t.anisotropy, 16);
    assert.equal(t.generateMipmaps, true);
  }
  const n = textures.panelNormal.image.data;
  for (let i = 0; i < n.length; i += 148) {
    const length = Math.hypot(
      (n[i] - 128) / 127,
      (n[i + 1] - 128) / 127,
      (n[i + 2] - 128) / 127,
    );
    assert.ok(length > 0.98 && length < 1.02);
  }
});
test("combat effects obey budgets, freeze on pause and expire without leaving lights active", () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(),
    fx = new CombatEffects(scene);
  for (let i = 0; i < 20; i++) fx.burst(i, 40, -20, "high");
  assert.equal(fx.particles.length, 128);
  assert.equal(fx.blasts.length, 8);
  const playing = { status: "playing", speed: 90, mission: { mode: "quick" } };
  fx.update(playing, 0.05, camera);
  assert.ok(fx.light.intensity > 0);
  const age = fx.particles[0].age,
    z = fx.particles[0].z;
  fx.update({ ...playing, status: "paused" }, 1, camera);
  assert.equal(fx.particles[0].age, age);
  assert.equal(fx.particles[0].z, z);
  for (let i = 0; i < 80; i++) fx.update(playing, 0.1, camera);
  assert.equal(fx.mesh.count, 0);
  assert.equal(fx.shockwaves.count, 0);
  assert.equal(fx.light.intensity, 0);
  fx.update({ ...playing, mission: { mode: "space" } }, 0, camera);
  fx.burst(0, 40, -20, "low");
  assert.ok(fx.particles.every((p) => p.space && p.life < 2.4));
  fx.reset();
  assert.equal(fx.particles.length, 0);
  assert.ok(blastEnvelope(0.1) > blastEnvelope(0.2));
  assert.equal(blastEnvelope(1), 0);
});

test("Radiance RLE decodes known HDR intensities and rejects corrupt scanlines", () => {
  const header = Buffer.from(
    "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 8\n",
  );
  const scan = [2, 2, 0, 8, 136, 128, 136, 64, 136, 32, 136, 130];
  const decode = (tail) => {
    const b = Buffer.concat([header, Buffer.from(tail)]);
    return decodeRadiance(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    );
  };
  const result = decode(scan);
  assert.equal(result.width, 8);
  assert.equal(result.height, 1);
  for (let i = 0; i < 8; i++)
    assert.deepEqual([...result.data.slice(i * 4, i * 4 + 4)], [2, 1, 0.5, 1]);
  assert.throws(() => decode(scan.slice(0, -1)), /Truncated/);
  assert.throws(() => decode([2, 2, 0, 8, 137, 128]), /overflow/);
  assert.throws(() => decode([2, 2, 0, 8, 8, 128]), /Truncated/);
  assert.throws(() => decode([2, 2, 0, 9]), /scanline/);
});
test("bundled HDR environments decode with finite, unclipped light intensities", () => {
  for (const name of ["sky-dawn.hdr", "hangar.hdr"]) {
    const b = fs.readFileSync(
      new URL("../public/textures/" + name, import.meta.url),
    );
    const result = decodeRadiance(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    );
    assert.equal(result.width, 1024);
    assert.equal(result.height, 512);
    let peak = 0;
    for (const value of result.data) {
      assert.ok(Number.isFinite(value) && value >= 0);
      peak = Math.max(peak, value);
    }
    assert.ok(peak > 10, "HDR light sources must retain their dynamic range");
  }
});
test("every bundled photographic asset matches its license and integrity manifest", () => {
  const manifest = JSON.parse(
    fs.readFileSync(
      new URL("../public/textures/manifest.json", import.meta.url),
    ),
  );
  assert.equal(manifest.length, 10);
  for (const asset of manifest) {
    const b = fs.readFileSync(
      new URL("../public/textures/" + asset.file, import.meta.url),
    );
    assert.equal(b.length, asset.bytes);
    assert.equal(createHash("sha256").update(b).digest("hex"), asset.sha256);
    assert.ok(["CC0-1.0", "CC-BY-4.0"].includes(asset.license));
    assert.ok(asset.source.startsWith("https://raw.githubusercontent.com/"));
  }
});
test("merged ground scenery and orbital station have valid geometry and normals", () => {
  const station = orbitalStation();
  const geometries = ["azure", "glacier", "canyon", "caldera"].map(
    groundGeometry,
  );
  station.traverse((o) => {
    if (o.geometry) geometries.push(o.geometry);
  });
  for (const geometry of geometries) {
    assert.ok(geometry.attributes.position.count > 100);
    assert.equal(
      geometry.attributes.normal.count,
      geometry.attributes.position.count,
    );
    for (const attribute of Object.values(geometry.attributes))
      for (const value of attribute.array) assert.ok(Number.isFinite(value));
    geometry.computeBoundingSphere();
    assert.ok(geometry.boundingSphere.radius > 0);
    geometry.dispose();
  }
  station.traverse((o) => o.material?.dispose());
});

const tick = (s, seconds, controls = {}) => {
  for (let i = 0; i < seconds * 60; i++) s.update(1 / 60, controls);
};
const free = () => {
  const s = new Simulation(quickMissions.find((m) => m.id === "free"));
  s.start();
  return s;
};

test("enemy lead materially reduces moving-target miss distance across campaign, rank and space", () => {
  for (const mission of [
    campaign[0],
    campaign[99],
    rankedMission(0),
    ...SPACE_MISSIONS,
  ]) {
    const enemy = { x: -18, y: 63, z: -240 };
    const player = { x: 10, y: 45, vx: 38, vy: 18 };
    const time = 240 / 280;
    const aim = enemyFiringSolution(enemy, player, mission, 90, () => 0.5);
    const miss = Math.hypot(
      enemy.x + aim.vx * time - player.x - player.vx * time,
      enemy.y + aim.vy * time - player.y - player.vy * time,
    );
    const oldMiss =
      Math.hypot(player.vx, player.vy) * time * (1 - mission.enemyAccuracy);
    assert.ok(miss < oldMiss * 0.65, `${mission.id}: ${miss} vs ${oldMiss}`);
    // A reversal after launch still defeats predictive fire; it is not homing.
    const evasiveMiss = Math.hypot(
      enemy.x + aim.vx * time - player.x + player.vx * time,
      enemy.y + aim.vy * time - player.y + player.vy * time,
    );
    assert.ok(evasiveMiss > 40);
  }
});
test("enemy aim retains bounded spread and finite close-range trajectories", () => {
  const p = { x: 0, y: 40, vx: 0, vy: 0 };
  for (let i = 0; i < 100; i++) {
    const e = { x: 20, y: 50, z: -200 };
    const shot = enemyFiringSolution(e, p, campaign[0], 90, () => i / 100);
    assert.ok(
      Math.hypot(
        e.x + (shot.vx * 200) / 280,
        e.y + (shot.vy * 200) / 280 - 40,
      ) <= 1.81,
    );
  }
  const shot = enemyFiringSolution({ x: 0, y: 40, z: 0 }, p, {}, 0, () => 0.5);
  assert.ok(Object.values(shot).every(Number.isFinite));
});
test("rotary cannon is bounded, click-free and varied at both common sample rates", () => {
  for (const rate of [44100, 48000]) {
    const variants = new Set();
    for (let v = 0; v < 4; v++) {
      const samples = cannonSamples(rate, v);
      assert.equal(samples[0], 0);
      assert.equal(Math.abs(samples.at(-1)), 0);
      let energy = 0,
        mean = 0,
        peak = 0;
      for (const s of samples) {
        assert.ok(Number.isFinite(s));
        energy += s * s;
        mean += s;
        peak = Math.max(peak, Math.abs(s));
      }
      assert.ok(peak < 0.721 && peak > 0.7);
      assert.ok(Math.abs(mean / samples.length) < 0.005);
      assert.ok(Math.sqrt(energy / samples.length) > 0.08);
      variants.add(samples[230]);
    }
    assert.equal(variants.size, 4);
  }
});
test("planet albedo, cloud, relief and roughness maps have continuous longitude seams", () => {
  const maps = planetTextures(64, 32);
  for (const tex of Object.values(maps)) {
    const { data, width, height } = tex.image;
    assert.equal(data.length, width * height * 4);
    for (let y = 0; y < height; y++)
      assert.deepEqual(
        data.slice(y * width * 4, y * width * 4 + 4),
        data.slice((y * width + width - 1) * 4, (y * width + width) * 4),
      );
    tex.dispose();
  }
});

for (const mission of campaign)
  test(`campaign ${mission.level}: all stages required, progression and replay protection`, () => {
    const s = new Simulation(mission);
    s.start();
    for (let index = 0; index < mission.stages.length; index++) {
      const stage = s.stage;
      s.stageKills = stage.kills;
      s.stageRings = stage.rings;
      s.stageScans = stage.scans || 0;
      s.stageAces = stage.aces || 0;
      s.stageRings--;
      s.checkObjectives();
      assert.equal(s.status, "playing");
      assert.equal(s.stageIndex, index);
      s.stageRings++;
      s.checkObjectives();
    }
    assert.equal(s.status, "won");
    assert.equal(s.completedStages, mission.stages.length);
    const profile = newProfile();
    for (let i = 1; i < mission.level; i++)
      profile.levels[i] = { stars: 3, score: 1000, time: 60 };
    const flight = {
      id: "test-" + mission.level,
      mode: "campaign",
      level: mission.level,
      result: "complete",
      health: 90,
      time: 40,
      score: 5000,
      kills: mission.kills,
      rings: mission.rings,
      mission: mission.name,
    };
    const result = recordFlight(profile, flight);
    assert.equal(result.profile.levels[mission.level].stars, 3);
    assert.equal(
      unlockedLevel(result.profile),
      Math.min(100, mission.level + 1),
    );
    assert.equal(recordFlight(result.profile, flight).duplicate, true);
  });

test("all paint rewards (24 through v3.2.0 + 8 pattern skins in v3.4.0) and rank thresholds survive", () => {
  assert.equal(paints.length, 32);
  assert.equal(campaign.length, 100);
  assert.equal(ranks.length, 8);
  const p = newProfile();
  assert.equal(paints.filter((s) => unlockedPaint(p, s)).length, 3);
  for (let i = 1; i <= 100; i++)
    p.levels[i] = { stars: 3, score: 100, time: 60 };
  p.peakRankPoints = 7000;
  assert.equal(paints.filter((s) => unlockedPaint(p, s)).length, 32);
});
test("ranked victory, defeat and retained peak rank", () => {
  let p = newProfile();
  p.rankPoints = p.peakRankPoints = 750;
  p = recordFlight(p, {
    id: "w",
    mode: "ranked",
    result: "complete",
    score: 15000,
  }).profile;
  assert.equal(p.rankPoints, 900);
  p = recordFlight(p, { id: "l", mode: "ranked", result: "lost" }).profile;
  assert.equal(p.rankPoints, 855);
  assert.equal(p.peakRankPoints, 900);
  for (const rank of ranks) {
    const m = rankedMission(rank.points);
    assert.ok(m.stages.length);
    assert.ok(m.kills > 0);
  }
});
test("old save schema, equipped reward, export/import and guest/account isolation", () => {
  const values = new Map(),
    storage = {
      getItem: (k) => values.get(k) || null,
      setItem: (k, v) => values.set(k, v),
    };
  const a = new ProfileStore(storage);
  let p = newProfile();
  p.name = "Original pilot";
  p.levels[1] = { stars: 2, score: 3200, time: 110 };
  p.equipped = "copper";
  a.change(p);
  const backup = a.export();
  a.switchOwner("account-user");
  assert.equal(a.profile.name, "Spectre");
  a.change({ ...a.profile, name: "Account pilot" });
  a.switchOwner("guest");
  assert.equal(a.profile.name, "Original pilot");
  assert.equal(a.profile.equipped, "copper");
  assert.equal(a.profile.levels[1].score, 3200);
  const b = new ProfileStore({ getItem: () => null, setItem: () => {} });
  b.import(backup);
  assert.deepEqual(b.profile.levels, p.levels);
  assert.equal(validateProfile(JSON.parse(backup).profile).schema, 1);
});
test("interrupted ranked sortie is recorded once", () => {
  const values = new Map(),
    storage = {
      getItem: (k) => values.get(k) || null,
      setItem: (k, v) => values.set(k, v),
    };
  const store = new ProfileStore(storage);
  store.change({ ...store.profile, rankPoints: 300, peakRankPoints: 300 });
  store.beginRanked("interrupted");
  const restored = new ProfileStore(storage);
  assert.equal(restored.profile.rankPoints, 255);
  assert.equal(restored.profile.activeRanked, null);
  assert.equal(new ProfileStore(storage).profile.rankPoints, 255);
});
test("ground collision remains fatal in atmospheric flight", () => {
  const s = free();
  s.player.y = -3;
  s.update(1 / 60, {});
  assert.equal(s.status, "lost");
  assert.match(s.reason, /impact/i);
});
test("boost, brake, pause/resume and cannon still affect simulation", () => {
  const s = free();
  tick(s, 1, { boost: true, fire: true });
  assert.ok(s.speed > 90);
  assert.ok(s.energy < 100);
  assert.ok(s.shots > 0);
  const t = s.time,
    shots = s.shots;
  s.pause();
  tick(s, 1, { fire: true });
  assert.equal(s.time, t);
  assert.equal(s.shots, shots);
  s.resume();
  tick(s, 1, { brake: true });
  assert.ok(s.flight.airbrake > 0.9);
  assert.ok(s.speed < 90);
});
test("homing missile destroys a full-health enemy through actual projectile movement", () => {
  const s = free();
  s.enemies = [
    {
      id: 99,
      x: 0,
      y: 38,
      z: -150,
      vx: 0,
      vy: 0,
      vz: 0,
      hp: 100,
      maxHP: 100,
      phase: 0,
      weave: 0,
      frequency: 0,
      cooldown: 999,
    },
  ];
  s.updateAim({});
  s.shoot(true);
  tick(s, 1.5);
  assert.equal(s.kills, 1);
  assert.equal(s.enemies.length, 0);
  assert.ok(s.missileCooldown > 0);
});
test("four terrain maps have finite surfaces and continuous collision detection", () => {
  for (const map of ["azure", "glacier", "canyon", "caldera"]) {
    assert.ok(Number.isFinite(Fe(300, -350, 0, map)));
    assert.ok(
      ps({ x: 0, y: 40, z: 0 }, { x: 0, y: -20, z: 0 }, 0, 0, map) <= 1,
    );
  }
});
for (const mission of SPACE_MISSIONS)
  test(`${mission.id}: no ground/stall, moving thrusters and objectives`, () => {
    const s = new Simulation(mission);
    s.start();
    s.player.y = -50;
    tick(s, 1, { x: 1, y: -1, brake: true });
    assert.equal(s.status, "playing");
    assert.equal(s.flight.stall, 0);
    assert.equal(s.flight.windX, 0);
    assert.ok(s.player.x > 0);
    assert.ok(s.player.y < -50);
    assert.ok(s.speed < 90);
    for (const stage of mission.stages) {
      s.stageKills = stage.kills;
      s.stageRings = stage.rings;
      s.stageScans = stage.scans || 0;
      s.stageAces = stage.aces || 0;
      s.checkObjectives();
    }
    assert.equal(s.status, "won");
    const p = recordFlight(newProfile(), {
      id: mission.id,
      mode: "space",
      result: "complete",
      score: 2000,
      mission: mission.name,
    }).profile;
    assert.equal(p.rankPoints, 0);
    assert.deepEqual(p.levels, {});
    assert.equal(p.history[0].mission, mission.name);
  });
test("cockpit instruments report real telemetry", () => {
  const s = free();
  tick(s, 0.5, { boost: true, y: 1 });
  s.health = 73;
  s.missileCooldown = 2;
  const d = instrumentTelemetry(s);
  assert.equal(d.speed, Math.round(s.speed * 3.6));
  assert.equal(d.hull, 73);
  assert.equal(d.altitude, Math.round(s.player.y + 2));
  assert.equal(d.missileReady, false);
  assert.ok(d.verticalSpeed > 0);
});
test("V camera migration resolves old bindings without duplicate keys", () => {
  const keys = normalizeKeys({ fire: "KeyV" }, 2);
  assert.equal(keys.camera, "KeyV");
  assert.notEqual(keys.fire, "KeyV");
  assert.equal(new Set(Object.values(keys)).size, Object.keys(keys).length);
  const remapped = normalizeKeys({ ...keys, camera: "KeyC" }, 3);
  assert.equal(remapped.camera, "KeyC");
});
test("six distinct vehicle meshes, independent paint materials and moving surfaces", () => {
  const signatures = new Set();
  for (const info of [...AIRCRAFT, ...SPACECRAFT]) {
    const model = createVehicle(info.id, {
      body: "#bbccdd",
      accent: "#f2a080",
    });
    assert.equal(model.userData.vehicleId, info.id);
    assert.notEqual(model.userData.metal, model.userData.accent);
    let count = 0;
    model.traverse((o) => {
      if (o.geometry) {
        for (const value of o.geometry.attributes.position.array)
          assert.ok(Number.isFinite(value));
        count += o.geometry.attributes.position.count;
      }
    });
    signatures.add(count);
    assert.ok(model.getObjectByName("airbrake"));
    assert.ok(model.getObjectByName("innerFlame"));
    disposeVehicle(model);
  }
  assert.equal(signatures.size, 6);
});

test("v3.2.0 Tempest Run quick mission is playable and staged", () => {
  const tempest = quickMissions.find((m) => m.id === "tempest");
  assert.ok(tempest, "Tempest Run is in the quick mission list");
  assert.equal(quickMissions.length, 4);
  assert.equal(tempest.stages.length, 3);
  assert.equal(tempest.kills, tempest.stages.reduce((a, s) => a + s.kills, 0));
  assert.equal(tempest.rings, tempest.stages.reduce((a, s) => a + s.rings, 0));
  assert.ok(tempest.duration > 0 && tempest.gateRadius < 12.8);
  const sim = new Simulation({ ...tempest, mapId: "caldera" }, 42);
  sim.start();
  for (let i = 0; i < 120 && sim.status === "playing"; i++)
    sim.update(1 / 60, { x: 0.2, y: 0.1 });
  assert.ok(sim.time > 0 && Number.isFinite(sim.player.x));
});

test("v3.2.0 contracts: Missile ace and Gate runner", () => {
  assert.equal(contracts.length, 6);
  const byId = Object.fromEntries(contracts.map((c) => [c.id, c]));
  assert.ok(byId.missile && byId.gates);
  assert.equal(contractMet({ contract: byId.missile, missileKills: 1 }), false);
  assert.equal(contractMet({ contract: byId.missile, missileKills: 2 }), true);
  assert.equal(contractMet({ contract: byId.gates, ringsCollected: 7 }), false);
  assert.equal(contractMet({ contract: byId.gates, ringsCollected: 8 }), true);
  // Existing contracts keep their exact thresholds.
  assert.equal(contractMet({ contract: byId.boost, boostGates: 3, missileKills: 0, ringsCollected: 0 }), true);
  assert.equal(contractMet({ contract: byId.clean, health: 74 }), false);
  assert.equal(contractMet({ contract: null }), false);
});

test("v3.2.0 new paints unlock at levels 15, 45 and 75", () => {
  const p = newProfile();
  const fresh = Object.fromEntries(
    ["jade", "ultraviolet", "monarch"].map((id) => [id, paints.find((s) => s.id === id)]),
  );
  for (const paint of Object.values(fresh)) {
    assert.ok(paint);
    assert.equal(unlockedPaint(p, paint), false);
  }
  for (let i = 1; i <= 75; i++) p.levels[i] = { stars: 1, score: 1, time: 60 };
  for (const paint of Object.values(fresh))
    assert.equal(unlockedPaint(p, paint), true);
  // Old equipped paints remain valid in a v3.1.0-era save.
  const old = validateProfile({ ...newProfile(), equipped: "copper" });
  assert.equal(old.equipped, "copper");
});

test("v3.2.0 simulation compacts entity lists in place", () => {
  const mission = quickMissions.find((m) => m.id === "azure");
  const sim = new Simulation({ ...mission, mapId: "azure" }, 7);
  sim.start();
  const enemies = sim.enemies, bullets = sim.bullets, hostile = sim.hostileBullets;
  sim.bullets.push({ id: 9999, x: 0, y: 40, z: -100, vx: 0, vy: 0, vz: -10, life: 0 });
  for (let i = 0; i < 30; i++) sim.update(1 / 60, { fire: i % 5 === 0 });
  assert.equal(sim.enemies, enemies);
  assert.equal(sim.bullets, bullets);
  assert.equal(sim.hostileBullets, hostile);
  assert.ok(!sim.bullets.some((b) => b.id === 9999), "dead bullet removed");
});

test("v3.3.0 Ultra graphics tier is the realism-first top preset", () => {
  assert.deepEqual(QUALITY_ORDER, ["low", "balanced", "high", "ultra"]);
  const ultra = GRAPHICS_QUALITY.ultra;
  assert.ok(ultra.pixels >= 8294400 && ultra.dpr >= 3);
  assert.equal(ultra.shadowSize, 8192);
  assert.ok(ultra.waterSegments >= 448 && ultra.cloudSteps >= 96);
  assert.ok(ultra.reflectionWidth >= 2560 && ultra.msaaSamples >= 8);
  // Existing tiers keep their previous budgets (saved settings unchanged).
  assert.equal(GRAPHICS_QUALITY.high.pixels, 3840000);
  assert.equal(GRAPHICS_QUALITY.balanced.pixels, 1440000);
  assert.equal(GRAPHICS_QUALITY.low.pixels, 480000);
  // Saved values validate; junk falls back without breaking settings.
  for (const q of QUALITY_ORDER) assert.equal(normalizeQuality(q), q);
  assert.equal(normalizeQuality("potato", "high"), "high");
  assert.equal(normalizeQuality(undefined), "balanced");
  assert.ok(qualityAtLeast("ultra", "high"));
  assert.ok(!qualityAtLeast("balanced", "high"));
  // Fresh-install defaults: Ultra on capable hardware, Low on tiny devices.
  assert.equal(defaultQuality({ deviceMemory: 16, hardwareConcurrency: 12 }), "ultra");
  assert.equal(defaultQuality({}), "ultra");
  assert.equal(defaultQuality({ deviceMemory: 2, hardwareConcurrency: 8 }), "low");
  assert.equal(defaultQuality({ deviceMemory: 8, hardwareConcurrency: 4 }), "balanced");
});

test("v3.3.0 procedural texture resolutions are raised", () => {
  const surface = surfaceTextures("azure");
  assert.equal(surface.ground.image.width, 4096);
  assert.ok(surface.detailNormal.image.width >= 1024);
  assert.equal(surface.ground.anisotropy, 16);
  const nebula = nebulaTexture();
  assert.equal(nebula.image.width, 2048);
  assert.equal(nebula.image.height, 1024);
  assert.equal(cloudVolumeData().length, 96 ** 3 * 4);
});

test("v3.3.0 every vehicle has denser, more realistic detail", () => {
  const textures = airframeTextures();
  for (const info of [...AIRCRAFT, ...SPACECRAFT]) {
    const model = createVehicle(info.id, { body: "#aabbcc", accent: "#dd7744" }, textures);
    let vertices = 0, meshes = 0;
    model.traverse((o) => {
      if (o.geometry) {
        vertices += o.geometry.attributes.position.count;
        meshes++;
      }
    });
    // v3.2 models were a few thousand vertices; v3.3 detail (64-segment
    // lofts, fan/nozzle/canopy/light detail) must stay well above that.
    assert.ok(vertices > 9000, `${info.id} vertices ${vertices}`);
    assert.ok(meshes >= 4, `${info.id} meshes ${meshes}`);
    const metal = model.userData.metal;
    assert.ok(metal.clearcoat >= 0.7 && metal.envMapIntensity >= 1.3);
    assert.equal(metal.normalMap, textures.panelNormal);
    disposeVehicle(model);
  }
});

test("v3.3.0 Ultra combat effects budget exceeds High", () => {
  const scene = new T.Scene();
  const fx = new CombatEffects(scene);
  for (let i = 0; i < 30; i++) fx.burst(i, 40, -20, "ultra");
  assert.equal(fx.particles.length, 512);
  fx.reset();
  for (let i = 0; i < 20; i++) fx.burst(i, 40, -20, "high");
  assert.equal(fx.particles.length, 128);
});

test("v3.4.0 realistic pattern skins: 32 finishes, unlocks, old saves", () => {
  assert.equal(paints.length, 32);
  const fresh = paints.filter((s) => s.pattern);
  assert.equal(fresh.length, 8);
  assert.deepEqual(
    fresh.map((s) => s.pattern.type).sort(),
    [...SKIN_PATTERN_TYPES].sort(),
  );
  const p = newProfile();
  for (const paint of fresh) assert.equal(unlockedPaint(p, paint), false);
  for (let i = 1; i <= 95; i++) p.levels[i] = { stars: 1, score: 1, time: 60 };
  for (const paint of fresh) assert.equal(unlockedPaint(p, paint), true);
  // A pre-v3.4 save with an old equipped paint still validates, and a
  // newly unlocked pattern skin can be equipped and re-validated.
  assert.equal(validateProfile({ ...newProfile(), equipped: "copper" }).equipped, "copper");
  const equipped = validateProfile({ ...p, equipped: "tiger-meet" });
  assert.equal(equipped.equipped, "tiger-meet");
  // Pattern textures are real 2K camo/marking maps, cached per skin.
  for (const id of ["superiority", "aggressor", "tiger-meet"]) {
    const paint = paints.find((s) => s.id === id);
    const tex = skinPatternTexture(paint);
    assert.equal(tex.image.width, SKIN_PATTERN_SIZE);
    assert.equal(tex.anisotropy, 16);
    assert.equal(skinPatternTexture(paint), tex, "cached");
    const colours = new Set();
    for (let i = 0; i < tex.image.data.length; i += 4096)
      colours.add(tex.image.data[i] << 16 | tex.image.data[i + 1] << 8 | tex.image.data[i + 2]);
    assert.ok(colours.size > 8, `${id} has real pattern variation`);
  }
  assert.equal(skinPatternTexture({ id: "plain", body: "#888888" }), null);
});

test("v3.4.0 F-31 Vandal is a selectable realistic jet with moving surfaces", () => {
  assert.equal(AIRCRAFT.length, 4);
  const vandal = AIRCRAFT.find((v) => v.id === "vandal");
  assert.ok(vandal && vandal.number === "06");
  const textures = airframeTextures();
  const paint = paints.find((s) => s.id === "naval-strike");
  const model = createVehicle("vandal", paint, textures);
  assert.equal(model.userData.vehicleId, "vandal");
  // Pattern livery: map carries the colours, material colour stays white.
  assert.equal(model.userData.metal.map, skinPatternTexture(paint));
  assert.equal(model.userData.metal.color.getHexString(), "ffffff");
  assert.equal(model.userData.metal.aoMap, textures.orm);
  assert.equal(model.userData.metal.metalnessMap, textures.orm);
  for (const name of ["aileron", "elevator", "rudder", "flap", "airbrake", "vapour", "innerFlame"])
    assert.ok(model.getObjectByName(name), `vandal has ${name}`);
  let vertices = 0;
  model.traverse((o) => { if (o.geometry) vertices += o.geometry.attributes.position.count; });
  assert.ok(vertices > 60000, `vandal vertices ${vertices}`);
  disposeVehicle(model);
  // Every vehicle exposes the full surface set for animation.
  for (const info of [...AIRCRAFT, ...SPACECRAFT]) {
    const m = createVehicle(info.id, { body: "#aabbcc", accent: "#dd7744" }, textures);
    for (const name of ["aileron", "elevator", "rudder", "flap", "airbrake"])
      assert.ok(m.getObjectByName(name), `${info.id} has ${name}`);
    disposeVehicle(m);
  }
});

test("v3.4.0 flight model: spool, afterburner staging, controls, vapour", () => {
  const mission = quickMissions.find((m) => m.id === "azure");
  const sim = new Simulation({ ...mission, mapId: "azure" }, 11);
  sim.start();
  assert.ok(sim.flight.spool > 0 && sim.flight.afterburner === 0);
  assert.deepEqual(Object.keys(sim.flight.controls).sort(), ["flap", "pitch", "roll", "yaw"]);
  // Afterburner stages in only after the core spools up.
  for (let i = 0; i < 15; i++) sim.update(1 / 60, { boost: true });
  const earlyBurner = sim.flight.afterburner;
  for (let i = 0; i < 75; i++) sim.update(1 / 60, { boost: true });
  assert.ok(sim.flight.afterburner > earlyBurner && sim.flight.afterburner > 0.5);
  assert.ok(sim.flight.spool > 0.9 && sim.speed > 90);
  // Cutting boost spools down and the burner cuts fast.
  for (let i = 0; i < 60; i++) sim.update(1 / 60, {});
  assert.ok(sim.flight.afterburner < 0.2);
  // Control deflections follow stick input; flaps deploy when slow/braking.
  const sim2 = new Simulation({ ...mission, mapId: "azure" }, 12);
  sim2.start();
  for (let i = 0; i < 90; i++) sim2.update(1 / 60, { x: 1, y: 1, brake: true });
  assert.ok(Math.abs(sim2.flight.controls.roll) > 0.3);
  assert.ok(sim2.flight.controls.flap > 0.3, `flap ${sim2.flight.controls.flap}`);
  assert.ok(sim2.flight.vapour >= 0 && sim2.flight.buffet >= 0);
  assert.ok(Number.isFinite(sim2.flight.inducedDrag));
});


test("v3.5.0 trees: multi-type forest placement on every map", () => {
  for (const kind of TREE_KINDS) {
    const g = treeGeometry(kind);
    g.computeBoundingBox();
    assert.ok(g.attributes.position.count > 1000, `${kind} vertices`);
    assert.ok(Math.abs(g.boundingBox.min.y) < 0.1, `${kind} base at ground`);
    assert.ok(g.boundingBox.max.y > 1.8, `${kind} height`);
    g.dispose();
  }
  assert.ok(rockGeometry().attributes.position.count > 100);
  for (const mapId of ["azure", "glacier", "canyon", "caldera"]) {
    const placements = planDetailPlacements(mapId, Et(mapId), Fs);
    const trees = placements.filter((p) => p.kind !== "rock");
    assert.ok(placements.length > 1400, `${mapId} detail ${placements.length}`);
    assert.ok(trees.length > 900, `${mapId} trees ${trees.length}`);
    for (const p of placements) {
      assert.ok(Number.isFinite(p.x + p.y + p.z + p.size));
      assert.ok(p.y >= 3.5 && p.y <= 155, `${mapId} placement height ${p.y}`);
      if (p.kind !== "rock") assert.ok(p.y <= 132, `${mapId} treeline`);
    }
  }
  const azureKinds = new Set(planDetailPlacements("azure", Et("azure"), Fs).map((p) => p.kind));
  assert.ok(azureKinds.has("broadleaf") && azureKinds.has("palm") && azureKinds.has("pine"));
});

test("v3.5.0 sea: Gerstner wave bounds and map texture resolution", () => {
  assert.equal(SEA_WAVES.length, 4);
  const maxAmp = SEA_WAVES.reduce((a, w) => a + w.amplitude, 0);
  assert.ok(maxAmp > 0.9 && maxAmp < 1.4, `total amplitude ${maxAmp}`);
  let sampled = 0;
  for (let x = 0; x < 2400; x += 29)
    for (let z = 0; z < 2400; z += 31)
      sampled = Math.max(sampled, Math.abs(seaWaveHeight(x, z, 2.5)));
  assert.ok(sampled > 0.6 && sampled <= maxAmp + 1e-9, `sampled crest ${sampled}`);
  // Waves actually move over time and average near the gameplay water level.
  assert.notEqual(seaWaveHeight(100, 200, 0), seaWaveHeight(100, 200, 5));
  const surface = surfaceTextures("canyon");
  assert.equal(surface.size, 4096);
  assert.equal(surface.detailNormal.image.width, 2048);
});

test("v3.5.0 jet glitch regressions: flame pivot, caps, shadows, pattern cache", () => {
  const patternPaint = paints.find((p) => p.pattern);
  assert.ok(patternPaint, "a pattern paint exists");
  for (const info of [...AIRCRAFT, ...SPACECRAFT]) {
    const model = createVehicle(info.id, patternPaint, null);
    // Flame cones pivot at the nozzle exit and taper backward (+z):
    // geometry base sits at local y=0, tip at y=+length before rotation.
    for (const flame of model.children.filter((o) => o.name === "innerFlame")) {
      flame.geometry.computeBoundingBox();
      const bb = flame.geometry.boundingBox;
      assert.ok(Math.abs(bb.min.y) < 0.01, `${info.id} flame base pivot ${bb.min.y}`);
      assert.ok(bb.max.y > 1, `${info.id} flame length`);
      assert.equal(flame.renderOrder, 6);
    }
    model.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material.transparent) assert.equal(o.castShadow, false, `${info.id} transparent shadow`);
      for (const v of o.geometry.attributes.position.array)
        assert.ok(Number.isFinite(v), `${info.id} finite geometry`);
    });
    // Disposal must not kill the cached pattern texture for the next jet.
    const mapBefore = model.userData.metal.map;
    disposeVehicle(model);
    const again = createVehicle(info.id, patternPaint, null);
    assert.equal(again.userData.metal.map, mapBefore, `${info.id} pattern cache survives`);
    disposeVehicle(again);
  }
});

test("v3.5.0 FPV screen rotates with the jet", () => {
  const level = { x: 10, y: 50, bank: 0, pitch: 0, roll: 0, yaw: 0 };
  const pose = fpvCameraPose(level);
  assert.deepEqual(pose.position, { x: 10, y: 51.8, z: -6 });
  assert.deepEqual(pose.rotation, { x: 0, y: 0, z: 0 });
  // Full roll: horizon inverted, eye mirrored below the airframe centre.
  const inverted = fpvCameraPose({ ...level, roll: Math.PI });
  assert.ok(Math.abs(inverted.rotation.z - Math.PI) < 1e-9);
  assert.ok(Math.abs(inverted.position.y - 48.2) < 1e-9, `inverted eye ${inverted.position.y}`);
  // Bank alone (steering) rolls the screen; pitch/yaw pass through.
  const banked = fpvCameraPose({ ...level, bank: -0.6, pitch: 0.2, yaw: 0.05 });
  assert.equal(banked.rotation.z, -0.6);
  assert.equal(banked.rotation.x, 0.2);
  assert.equal(banked.rotation.y, 0.05);
  // Toggle off = exact legacy level pose for any attitude.
  const legacy = fpvCameraPose({ ...level, bank: 1, roll: 2, pitch: 0.4 }, { enabled: false });
  assert.deepEqual(legacy.position, { x: 10, y: 51.8, z: -6 });
  assert.equal(legacy.rotation, null);
});


test("v3.5.0 jet glitch regressions: outward fuselage normals, airbrake hinge, planner spread", () => {
  for (const info of [...AIRCRAFT, ...SPACECRAFT]) {
    const model = createVehicle(info.id, { body: "#8899aa", accent: "#cc6644" }, null);
    // Fuselage loft normals must point outward (inside-out loft shipped in
    // v3.4: near wall culled, hollow-shell shading). Sample merged-mesh
    // vertices near the centreline ellipse and check radial agreement.
    let outward = 0, sampled = 0;
    model.traverse((o) => {
      if (!o.isMesh || o.name) return;
      const pos = o.geometry.attributes.position, nor = o.geometry.attributes.normal, uv = o.geometry.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const r = Math.hypot(x, y);
        if (r < 0.3 || r > 1.45) continue;
        // Identify loft vertices by their cylindrical UVs (u = angle/2pi*4
        // in 1/24 steps, v = z*0.15); planar-projected details differ.
        if (Math.abs(uv.getY(i) - z * 0.15) > 1e-4) continue;
        const u = uv.getX(i);
        if (u < 0 || u > 4.01 || Math.abs(u * 24 - Math.round(u * 24)) > 1e-3) continue;
        sampled++;
        if ((nor.getX(i) * x + nor.getY(i) * y) / r > 0.25) outward++;
      }
    });
    if (info.id !== "tie") {
      assert.ok(sampled > 1000, `${info.id} loft samples ${sampled}`);
      assert.ok(outward / sampled > 0.95, `${info.id} outward normals ${outward}/${sampled}`);
    }
    const brake = model.getObjectByName("airbrake");
    if (brake?.geometry) {
      brake.geometry.computeBoundingBox();
      assert.ok(Math.abs(brake.geometry.boundingBox.min.z) < 0.02, `${info.id} airbrake hinge at front edge`);
    }
    disposeVehicle(model);
  }
  // Planner interleaves islands so truncated quality budgets spread evenly.
  const placements = planDetailPlacements("azure", Et("azure"), Fs);
  const first420 = new Set(placements.slice(0, 420).map((p) => p.islandId));
  assert.ok(first420.size >= 14, `balanced budget islands covered ${first420.size}`);
});
