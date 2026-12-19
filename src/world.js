import * as T from "./three.js";
import { createVehicle, disposeVehicle, AIRCRAFT } from "./fleet.js";
import { Cockpit } from "./cockpit.js";
import { CinematicRenderer } from "./cinematic.js";
import { WaterReflection } from "./reflections.js";
import { orbitalStation } from "./scenery.js";
import { CityRenderer } from "./city-render.js";
import { qualityPreset, isHighEndQuality } from "./graphics-quality.js";
import { Et as islandsForMap, Gi as wrapIslandZ } from "./simulation.js";
import {
  loadLighting,
  visualAssets,
  photographicTerrain,
} from "./visual-assets.js";

import {
  hash,
  surfaceTextures,
  terrainMaterial,
  upgradeSky,
  upgradeWater,
  seaDistanceState,
  waterGridCoordinate,
  terrainQuality,
  planetTextures,
  nebulaTexture,
} from "./materials.js";

const EMPTY_ISLANDS = Object.freeze([]);
export const shadowNormalBias = (extent, size) =>
  Math.max(0.08, Math.min(0.4, (extent * 2) / size));

export class UpgradeRenderer {
  constructor(owner, textures, paintFor) {
    this.owner = owner;
    this.assets = visualAssets;
    this.textures = textures;
    this.paintFor = paintFor;
    this.cockpit = new Cockpit(owner.camera);
    owner.camera.near = 0.05;
    owner.camera.updateProjectionMatrix();
    owner.scene.add(owner.camera);
    this.shadowSun = new T.DirectionalLight(0xfff4d8, 1.8);
    this.shadowSun.castShadow = true;
    const shadow = this.shadowSun.shadow;
    shadow.mapSize.set(4096, 4096);
    shadow.camera.left = shadow.camera.bottom = -360;
    shadow.camera.right = shadow.camera.top = 360;
    shadow.camera.near = 1;
    shadow.camera.far = 1800;
    shadow.camera.updateProjectionMatrix(); // v3.11.0: was left at Three's +/-5 default on Low/Balanced
    // Steep, smooth-shaded terrain needs enough separation at grazing sun
    // angles to avoid self-shadow stippling across individual triangles.
    shadow.bias = -0.00045;
    shadow.normalBias = 0.18;
    shadow.radius = 4;
    owner.scene.add(this.shadowSun, this.shadowSun.target);
    owner.sunLight.intensity = 1.1;
    owner.renderer.shadowMap.enabled = true;
    owner.renderer.shadowMap.type = 2;
    // v3.10.0: shadow map updates are explicit (once per frame, or
    // alternate frames on Ultra/adaptive) via needsUpdate in
    // CinematicRenderer.draw — never implicitly per render pass.
    owner.renderer.shadowMap.autoUpdate = false;
    this.enemyModels = [];
    this.shadowFocus = new T.Vector3();
    this.spaceGroup = new T.Group();
    this.spaceBackground = new T.Color(0x02040c);
    this.spaceGroup.visible = false;
    owner.scene.add(this.spaceGroup);
    // Lazy: facade generation is expensive and memory-heavy; only
    // build the city when City mode is first entered (ensureCity).
    this.city = null;
    this.cityMode = false;
    this.timePreset = null;
    // v3.10.0: night sky (moon canvas) and Space (planet/nebula
    // procedural textures) build lazily on first use, not at startup
    // for every player regardless of mode.
    this.nightSky = null;
    this.spaceBuilt = false;
    upgradeSky(owner.sky.material);
    upgradeWater(owner.ocean.material);
    this.configure(owner.settings);
    this.enhanceTerrain();
    this.cinematic = new CinematicRenderer(owner);
    this.reflection = new WaterReflection(owner);
    // configure() above ran before the reflection existed; size its
    // targets to the selected tier now (was left at constructor size
    // until the next settings change).
    this.reflection.configure(
      owner.settings.quality,
      owner.perf?.reflection ?? 1,
    );
    if (owner.timePreset) this.applyTimeOfDay(owner.timePreset);
    this.lighting = {};
    loadLighting(owner, (name, environment) => {
      this.lighting[name] = environment;
      if (name === "hangar") {
        owner.hangar.scene.environment = environment.texture;
        // The initial cubemap PMREM target is now unused; free it once.
        owner.hangarEnvironment?.dispose();
        owner.hangarEnvironment = null;
      }
    });
    // The hangar's key light now casts a real aircraft shadow onto its floor.
    const key = owner.hangar.scene.children.find((o) => o.isDirectionalLight);
    key.castShadow = true;
    const hangarShadow = Math.min(4096, owner.renderer.capabilities.maxTextureSize || 4096);
    key.shadow.mapSize.set(hangarShadow, hangarShadow);
    Object.assign(key.shadow.camera, {
      left: -18,
      right: 18,
      top: 18,
      bottom: -18,
      near: 1,
      far: 90,
    });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = 0.035;
    // v3.8.0: procedural concrete hangar floor (the close-up showcase
    // surface was flat Phong colour). Identified by its shininess.
    const floorCanvas = document.createElement("canvas");
    floorCanvas.width = floorCanvas.height = 1024;
    const fc = floorCanvas.getContext("2d");
    fc.fillStyle = "#2b3038";
    fc.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 64000; i++) {
      const v = hash(i, 91);
      fc.fillStyle = v > 0.5 ? `rgba(205,216,228,${(v - 0.5) * 0.13})` : `rgba(6,8,10,${(0.5 - v) * 0.18})`;
      fc.fillRect(hash(i, 92) * 1024, hash(i, 93) * 1024, 2, 2);
    }
    fc.strokeStyle = "rgba(10,12,15,0.7)";
    fc.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      fc.beginPath();
      fc.moveTo((i * 1024) / 4, 0); fc.lineTo((i * 1024) / 4, 1024);
      fc.moveTo(0, (i * 1024) / 4); fc.lineTo(1024, (i * 1024) / 4);
      fc.stroke();
    }
    for (let i = 0; i < 30; i++) {
      fc.fillStyle = `rgba(8,10,12,${0.06 + hash(i, 94) * 0.14})`;
      fc.beginPath();
      fc.ellipse(hash(i, 95) * 1024, hash(i, 96) * 1024,
        24 + hash(i, 97) * 90, 14 + hash(i, 98) * 54, hash(i, 99) * 3, 0, Math.PI * 2);
      fc.fill();
    }
    const floorTexture = new T.CanvasTexture(floorCanvas);
    floorTexture.wrapS = floorTexture.wrapT = T.RepeatWrapping;
    floorTexture.repeat.set(14, 14);
    floorTexture.colorSpace = T.SRGBColorSpace;
    floorTexture.anisotropy = 16;
    owner.hangar.scene.traverse((o) => {
      if (o.isMesh) o.receiveShadow = true;
      if (o.isMesh && o.material?.shininess === 65 && !o.material.map) {
        o.material.map = floorTexture;
        o.material.color.setHex(0xffffff);
        o.material.needsUpdate = true;
      }
    });
    owner.hangar.scene.environmentIntensity = 0.9;
    const lights = owner.hangar.scene.children.filter(
      (o) => o.isDirectionalLight,
    );
    lights[0].color.setHex(0xfff1dc);
    lights[0].intensity = 2.1;
    lights[1].color.setHex(0xb5c8df);
    lights[1].intensity = 0.65;
    lights[2].intensity = 0.45;
    owner.hangar.scene.children.find((o) => o.isHemisphereLight).intensity =
      0.65;
  }
  // v3.7.0 night sky for atmospheric modes: star points + moon disc,
  // shown by time-of-day preset; never visible in Space mode.
  buildNightSky() {
    const count = 2600;
    const dummy = new T.Object3D();
    this.nightStars = new T.InstancedMesh(
      new T.SphereGeometry(1, 4, 3),
      new T.MeshBasicMaterial({
        color: 0xdceaff,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
        toneMapped: false,
      }),
      count,
    );
    for (let i = 0; i < count; i++) {
      const theta = hash(i, 21) * Math.PI * 2;
      const y = Math.abs(hash(i, 22) * 2 - 1) * 0.98 + 0.02;
      const r = 4700;
      const flat = Math.sqrt(Math.max(0, 1 - y * y));
      dummy.position.set(
        Math.cos(theta) * flat * r,
        y * r,
        Math.sin(theta) * flat * r,
      );
      dummy.scale.setScalar(1.2 + Math.pow(hash(i, 23), 2.2) * 3.4);
      dummy.updateMatrix();
      this.nightStars.setMatrixAt(i, dummy.matrix);
    }
    this.nightStars.frustumCulled = false;
    // v3.8.0: procedural moon surface (maria + craters) instead of a
    // flat white disc.
    const moonCanvas = document.createElement("canvas");
    moonCanvas.width = 1024;
    moonCanvas.height = 512;
    const mc = moonCanvas.getContext("2d");
    mc.fillStyle = "#d7dde6";
    mc.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 26000; i++) {
      const v = hash(i, 71);
      mc.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.14})` : `rgba(90,100,118,${(0.5 - v) * 0.16})`;
      mc.fillRect(hash(i, 72) * 1024, hash(i, 73) * 512, 2, 2);
    }
    for (let i = 0; i < 26; i++) {
      mc.fillStyle = `rgba(96,108,128,${0.1 + hash(i, 74) * 0.2})`;
      mc.beginPath();
      mc.ellipse(hash(i, 75) * 1024, 60 + hash(i, 76) * 392,
        30 + hash(i, 77) * 130, 18 + hash(i, 78) * 70, hash(i, 79) * 3, 0, Math.PI * 2);
      mc.fill();
    }
    for (let i = 0; i < 240; i++) {
      const x = hash(i, 80) * 1024, y = hash(i, 81) * 512;
      const r = 2 + Math.pow(hash(i, 82), 2) * 22;
      mc.strokeStyle = "rgba(120,132,150,0.5)";
      mc.lineWidth = 1.6;
      mc.beginPath(); mc.arc(x, y, r, 0, Math.PI * 2); mc.stroke();
      mc.fillStyle = "rgba(100,112,132,0.22)";
      mc.beginPath(); mc.arc(x, y, r * 0.82, 0, Math.PI * 2); mc.fill();
    }
    const moonTexture = new T.CanvasTexture(moonCanvas);
    moonTexture.colorSpace = T.SRGBColorSpace;
    moonTexture.anisotropy = 8;
    this.moon = new T.Mesh(
      new T.SphereGeometry(120, 48, 32),
      new T.MeshBasicMaterial({
        map: moonTexture,
        color: 0xe8eef7,
        transparent: true,
        opacity: 0,
        fog: false,
        toneMapped: false,
      }),
    );
    this.moonGlow = new T.Mesh(
      new T.SphereGeometry(210, 24, 18),
      new T.MeshBasicMaterial({
        color: 0x8fb4e0,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
        blending: 2, // AdditiveBlending
        toneMapped: false,
      }),
    );
    this.nightSky = new T.Group();
    this.nightSky.add(this.nightStars, this.moon, this.moonGlow);
    this.nightSky.visible = false;
    this.owner.scene.add(this.nightSky);
  }
  // Apply a time-of-day preset to lights/exposure/city/cockpit/clouds.
  // Space mode passes null and keeps its orbital lighting untouched.
  applyTimeOfDay(preset) {
    this.timePreset = preset;
    const r = this.owner;
    if (!preset || this.space) {
      if (this.nightSky) this.nightSky.visible = false;
      return;
    }
    if (!this.nightSky && (preset.starOpacity > 0.01 || preset.moonOpacity > 0.01))
      this.buildNightSky();
    this.shadowSun.intensity = preset.shadowIntensity;
    r.hemisphere.intensity = preset.hemisphereIntensity;
    r.hemisphere.color.setHex(preset.hemisphereSky);
    r.hemisphere.groundColor.setHex(preset.hemisphereGround);
    r.scene.environmentIntensity = preset.environmentIntensity;
    r.sunLight.intensity = 0.12 + preset.sunIntensity * 0.08;
    r.renderer.toneMappingExposure = preset.exposure;
    if (r.sky?.material?.uniforms?.starAmount)
      r.sky.material.uniforms.starAmount.value = preset.starOpacity;
    this.city?.setTimeOfDay(preset);
    this.cockpit?.setTimeOfDay(preset);
    this.cinematic?.setTimeOfDay(preset);
    if (this.nightSky) {
      this.nightSky.visible = preset.starOpacity > 0.01 || preset.moonOpacity > 0.01;
      this.nightStars.material.opacity = preset.starOpacity;
      this.moon.material.opacity = preset.moonOpacity;
      this.moonGlow.material.opacity = preset.moonOpacity * 0.16;
      const dir = new T.Vector3(...preset.sunDirection).normalize();
      this.moon.position.copy(dir).multiplyScalar(4400);
      this.moonGlow.position.copy(this.moon.position);
    }
    r.needsRender = true;
  }
  enhanceTerrain() {
    const r = this.owner;
    if (r.terrain === this.lastTerrain) return;
    this.lastTerrain = r.terrain;
    const previous = r.terrain.material;
    const material = terrainMaterial(previous, r.worldDistance, r.mapId);
    r.terrain.material = material;
    r.terrain.receiveShadow = true;
    r.terrain.castShadow = true;
    const depth = new T.MeshDepthMaterial({ depthPacking: 3201 });
    depth.onBeforeCompile = (shader) => {
      shader.uniforms.worldDistance = r.worldDistance;
      shader.vertexShader =
        "uniform float worldDistance;attribute float islandZ;\n" +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ntransformed.z+=mod(mod(islandZ+worldDistance+3400.,3900.)+3900.,3900.)-3400.;",
      );
    };
    depth.customProgramCacheKey = () => "wrapped-terrain-shadow-v3";
    r.terrain.customDepthMaterial = depth;
    previous.dispose();
    this.cinematic?.invalidateMaterials();
  }
  configure(settings) {
    this.settings = settings;
    this.city?.setQuality(this.effectiveCityQuality(settings.quality));
    this.cinematic?.configure(settings);
    this.reflection?.configure(settings.quality, this.owner.perf?.reflection ?? 1);
    const r = this.owner,
      preset = qualityPreset(settings.quality),
      high = isHighEndQuality(settings.quality);
    const segments = preset.waterSegments;
    if (segments !== this.waterSegments) {
      r.ocean.geometry.dispose();
      // v3.9.0 concentrated grid: vertices cluster near the flight
      // corridor (x=0; plane-y=-3000 is world z at the camera, since
      // the ocean sits at camera.z-3000) so geometric waves resolve
      // where the player flies instead of aliasing on a uniform
      // 25-unit Ultra grid. Horizon stays covered to +-8000.
      const geometry = new T.PlaneGeometry(16000, 16000, segments, segments);
      const pos = geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setX(i, waterGridCoordinate(pos.getX(i), 0));
        pos.setY(i, waterGridCoordinate(pos.getY(i), -3000));
      }
      pos.needsUpdate = true;
      r.ocean.geometry = geometry;
      this.waterSegments = segments;
    }
    r.sky.material.uniforms.detail.value = settings.quality === "low" ? 0 : 1;
    // Round 9 terrain tiers: Low 0 (stochastic albedo), Balanced 0.5
    // (+ stochastic normal), High 0.75 (+ stochastic ORM), Ultra 1.
    terrainQuality.value =
      settings.quality === "ultra" ? 1 : settings.quality === "high" ? 0.75 : settings.quality === "balanced" ? 0.5 : 0;
    if (this.spaceBuilt) {
      this.planetClouds.visible = settings.quality !== "low";
      this.stars.count = preset.stars;
    }
    const shadowsWanted = settings.quality !== "low";
    if (r.renderer.shadowMap.enabled !== shadowsWanted) {
      r.renderer.shadowMap.enabled = shadowsWanted;
      // Three.js does not recompile materials for this toggle on its
      // own: without needsUpdate, Low->High keeps shadow-less
      // programs and High->Low keeps sampling a frozen shadow map.
      const refresh = (scene) =>
        scene?.traverse((o) => {
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => (m.needsUpdate = true));
          }
        });
      refresh(r.scene);
      refresh(r.hangar?.scene);
    }
    const size = Math.min(r.renderer.capabilities.maxTextureSize || 8192, Math.round((preset.shadowSize || 2048) * (this.owner.perf?.shadow ?? 1)));
    if (this.shadowSun.shadow.mapSize.x !== size) {
      this.shadowSun.shadow.mapSize.set(size, size);
      this.shadowSun.shadow.map?.dispose();
      this.shadowSun.shadow.map = null;
    }
    // v3.9.0: wider shadow box on High/Ultra (fewer pop-in shadow
    // boundaries crossing islands) and normalBias scaled to the
    // shadow texel size so Balanced doesn't peter-pan tree shadows.
    const extent = isHighEndQuality(settings.quality) ? 520 : 360;
    const shadowCam = this.shadowSun.shadow.camera;
    if (shadowCam.right !== extent) {
      shadowCam.left = shadowCam.bottom = -extent;
      shadowCam.right = shadowCam.top = extent;
      shadowCam.updateProjectionMatrix();
    }
    this.shadowSun.shadow.normalBias = shadowNormalBias(extent, size);
    this.setVehicle(
      this.space
        ? settings.spacecraft || "xwing"
        : settings.aircraft || "spectre",
    );
  }
  // City detail strides follow the adaptive level: at level >=2 the
  // prop/traffic density drops one tier (buildings/collision geometry
  // always render in full).
  effectiveCityQuality(quality) {
    const level = this.owner.perfLevel || 0;
    if (level < 2) return quality;
    return { ultra: "high", high: "balanced", balanced: "low", low: "low" }[
      quality
    ] || quality;
  }
  // v3.10.0: apply adaptive scales that need renderer work (shadow
  // map size, reflection target, city density, detail count).
  // Resolution/cloud-step scales are read per frame elsewhere.
  applyPerf() {
    if (!this.settings) return;
    const preset = qualityPreset(this.settings.quality);
    const size = Math.min(
      this.owner.renderer.capabilities.maxTextureSize || 8192,
      Math.round((preset.shadowSize || 2048) * (this.owner.perf?.shadow ?? 1)),
    );
    if (this.shadowSun.shadow.mapSize.x !== size) {
      this.shadowSun.shadow.mapSize.set(size, size);
      this.shadowSun.shadow.map?.dispose();
      this.shadowSun.shadow.map = null;
    }
    if (isHighEndQuality(this.settings.quality))
      this.shadowSun.shadow.normalBias = shadowNormalBias(520, size);
    this.reflection?.configure(
      this.settings.quality,
      this.owner.perf?.reflection ?? 1,
    );
    this.city?.setQuality(this.effectiveCityQuality(this.settings.quality));
    this.cinematic?.invalidateMaterials();
  }
  setVehicle(id) {
    if (id === this.id) return;
    this.id = id;
    const r = this.owner,
      old = r.jet,
      jet = createVehicle(
        id,
        this.paintFor(this.settings.finish),
        this.textures,
      );
    r.scene.remove(old);
    r.jet = jet;
    r.scene.add(jet);
    for (const child of [...r.hangar.jet.children])
      if (child !== r.hangar.gear) r.hangar.jet.remove(child);
    for (const child of jet.children) {
      const clone = child.clone();
      // Fresh vehicle is already neutral; keep authored surface cant.
      if (["flame", "innerFlame", "vapour"].includes(clone.name))
        clone.visible = false;
      r.hangar.jet.add(clone);
    }
    r.hangar.gear.visible = !["xwing", "tie"].includes(id);
    r.flames = jet.children.filter((o) =>
      ["flame", "innerFlame"].includes(o.name),
    );
    r.ailerons = jet.children.filter((o) => o.name === "aileron");
    r.elevators = jet.children.filter((o) => o.name === "elevator");
    r.rudders = jet.children.filter((o) => o.name === "rudder");
    r.flaps = jet.children.filter((o) => o.name === "flap");
    r.vapour = jet.children.filter((o) => o.name === "vapour");
    r.airbrake = jet.children.find((o) => o.name === "airbrake");
    disposeVehicle(old);
    this.cinematic?.invalidateMaterials();
    this.cockpit.setVehicle(id);
    r.needsRender = true;
    for (const enemy of this.enemyModels) {
      r.scene.remove(enemy);
      disposeVehicle(enemy);
    }
    this.enemyModels = [];
    this.shadowFocus = new T.Vector3();
    for (let i = 0; i < 4; i++) {
      const enemyId = this.space
        ? id === "tie"
          ? "xwing"
          : "tie"
        : AIRCRAFT[(i + 1) % AIRCRAFT.length].id;
      const enemy = createVehicle(
        enemyId,
        { body: this.space ? "#aeb6bd" : "#697a87", accent: "#c96743" },
        this.textures,
      );
      enemy.visible = false;
      enemy.userData.basePaint = {
        metal: enemy.userData.metal.color.getHex(),
        accent: enemy.userData.accent.color.getHex(),
      };
      enemy.userData.paintedAce = false;
      // Cache moving surfaces for per-frame animation in update(); the
      // enemy cycle walks AIRCRAFT, so the F-31 Vandal appears naturally.
      enemy.userData.surfaces = {
        ailerons: enemy.children.filter((o) => o.name === "aileron"),
        elevators: enemy.children.filter((o) => o.name === "elevator"),
        rudders: enemy.children.filter((o) => o.name === "rudder"),
        flaps: enemy.children.filter((o) => o.name === "flap"),
        airbrake: enemy.children.find((o) => o.name === "airbrake"),
        flames: enemy.children.filter((o) =>
          ["flame", "innerFlame"].includes(o.name),
        ),
        vapour: enemy.children.filter((o) => o.name === "vapour"),
      };
      enemy.userData.anim = null;
      this.enemyModels.push(enemy);
      r.scene.add(enemy);
    }
  }
  setOperation(space) {
    const changed = this.space !== space;
    this.space = space;
    if (space && !this.spaceBuilt) {
      this.buildSpace();
      this.spaceBuilt = true;
      if (this.settings) this.configure(this.settings);
      this.cinematic?.invalidateMaterials();
    }
    if (changed)
      this.setVehicle(
        space
          ? this.settings.spacecraft || "xwing"
          : this.settings.aircraft || "spectre",
      );
    const r = this.owner;
    if (changed) {
      for (const object of [
        r.sky,
        r.ocean,
        r.terrain,
        r.peaks,
        r.shoreline,
        r.detailMesh,
        r.cloudMesh,
      ])
        object.visible = !space;
    }
    r.cloudMesh.visible = !space && !this.cinematic?.enabled;
    this.spaceGroup.visible = space;
    r.scene.background = space ? this.spaceBackground : null;
    // v3.11.5: never stomp the authored palette/preset density
    // (this ran every frame and pinned fog at 0.00075 forever).
    if (space) r.scene.fog.density = 0;
    else if (!(r.scene.fog.density > 0)) r.scene.fog.density = this.fogDensity || 0.00075;
    // v3.9.0 bug fix: prepare() calls setOperation() every frame, and
    // these assignments used to stomp the time-of-day preset one frame
    // after it was applied (night got a 2.0-intensity "moon" and dawn
    // HDR reflections). Atmospheric lighting is owned by
    // applyTimeOfDay(); only Space gets legacy values here, and the
    // per-palette PMREM environment set by setPalette() is never
    // overwritten with the generic dawn HDR.
    if (space) {
      this.shadowSun.intensity = 2.2;
      r.hemisphere.intensity = 0.12;
      r.scene.environmentIntensity = 0.18;
      r.sunLight.intensity = 1.8;
    } else if (!this.timePreset) {
      this.shadowSun.intensity = 2.0;
      r.hemisphere.intensity = 0.35;
      r.scene.environmentIntensity =
        this.settings?.quality === "ultra" ? 0.5 : 0.38;
      r.sunLight.intensity = 0.2;
      if (this.lighting?.outdoor && !r.scene.environment)
        r.scene.environment = this.lighting.outdoor.texture;
    }
    if (space) {
      r.sunLight.position.set(-0.8, 0.45, 0.25).normalize();
      r.sunLight.color.setHex(0xffecd5);
    }
    if (changed && space) {
      if (this.nightSky) this.nightSky.visible = false;
      r.renderer.toneMappingExposure = 1;
    } else if (changed && !space && this.timePreset) {
      this.applyTimeOfDay(this.timePreset);
    }
    r.projectileBatches[0].material.color.set(
      space ? (this.id === "tie" ? 0x63ff84 : 0xff6555) : 0xbeffff,
    );
    r.projectileBatches[2].material.color.set(
      space ? (this.id === "tie" ? 0xff6555 : 0x63ff84) : 0xff706f,
    );
    if (changed)
      r.renderer.domElement.setAttribute(
        "aria-label",
        space
          ? "3D space combat with X-wings and TIE fighters"
          : `3D flight over ${r.mapId}`,
      );
  }
  buildSpace() {
    const dummy = new T.Object3D();
    this.stars = new T.InstancedMesh(
      new T.SphereGeometry(1, 4, 3),
      new T.MeshBasicMaterial({
        color: 0xd8eaff,
        fog: false,
        toneMapped: false,
      }),
      4000,
    );
    for (let i = 0; i < 4000; i++) {
      const theta = hash(i, 1) * Math.PI * 2,
        u = hash(i, 2) * 2 - 1,
        r = 2800;
      dummy.position.set(
        Math.sqrt(1 - u * u) * Math.cos(theta) * r,
        u * r,
        Math.sqrt(1 - u * u) * Math.sin(theta) * r,
      );
      dummy.scale.setScalar(0.45 + Math.pow(hash(i, 3), 2.2) * 2.6);
      dummy.updateMatrix();
      this.stars.setMatrixAt(i, dummy.matrix);
    }
    this.stars.frustumCulled = false;
    this.spaceGroup.add(this.stars);
    const maps = planetTextures(2048, 1024);
    this.planetCloudOffset = { value: 0 };
    this.planet = new T.Mesh(
      new T.SphereGeometry(850, 160, 112),
      new T.MeshStandardMaterial({
        map: maps.map,
        bumpMap: maps.bumpMap,
        bumpScale: 7,
        envMapIntensity: 0.55,
        roughnessMap: maps.roughnessMap,
        roughness: 1,
        metalness: 0.06,
        emissiveMap: maps.cities,
        emissive: 0xffb65d,
        emissiveIntensity: 0.5,
      }),
    );
    this.planet.material.onBeforeCompile = (shader) => {
      shader.uniforms.planetSun = { value: this.owner.sunLight.position };
      shader.uniforms.orbitalCloudMap = { value: maps.clouds };
      shader.uniforms.orbitalCloudOffset = this.planetCloudOffset;
      shader.vertexShader =
        "varying vec3 planetNormal;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nplanetNormal = mat3(modelMatrix) * normal;",
      );
      shader.fragmentShader =
        "varying vec3 planetNormal;uniform vec3 planetSun;uniform sampler2D orbitalCloudMap;uniform float orbitalCloudOffset;\n" +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        "#include <lights_fragment_end>\nfloat cloudShadow=texture2D(orbitalCloudMap,vMapUv+vec2(orbitalCloudOffset,.004)).a;reflectedLight.directDiffuse*=1.-cloudShadow*.58;",
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1. - smoothstep(-.15,.12,dot(normalize(planetNormal),planetSun));",
      );
      // Fresnel atmosphere rim + terminator warmth on the planet itself.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        "float planetFresnel=pow(max(0.,1.-abs(dot(normalize(normal),normalize(vViewPosition)))),3.);float planetDay=smoothstep(-.35,.45,dot(normalize(planetNormal),planetSun));outgoingLight+=vec3(.16,.38,.85)*planetFresnel*(.12+planetDay*.75);outgoingLight+=vec3(.5,.2,.06)*pow(max(0.,1.-abs(dot(normalize(planetNormal),planetSun))),8.)*.35;\n#include <opaque_fragment>",
      );
    };
    this.planet.material.customProgramCacheKey = () =>
      "orbital-cloud-shadows-v3.3";
    this.planet.position.set(1050, -280, -2500);
    this.planet.rotation.z = 0.28;
    this.spaceGroup.add(this.planet);
    this.planetClouds = new T.Mesh(
      new T.SphereGeometry(857, 128, 88),
      new T.MeshStandardMaterial({
        map: maps.clouds,
        transparent: true,
        depthWrite: false,
        roughness: 1,
        opacity: 0.9,
      }),
    );
    this.planetClouds.position.copy(this.planet.position);
    this.planetClouds.rotation.z = 0.28;
    this.spaceGroup.add(this.planetClouds);
    const atmosphere = new T.Mesh(
      new T.SphereGeometry(868, 112, 80),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.BackSide,
        uniforms: { sun: { value: this.owner.sunLight.position } },
        vertexShader:
          "varying vec3 n;varying vec3 v;varying vec3 wn;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);wn=mat3(modelMatrix)*normal;v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
        fragmentShader:
          "varying vec3 n;varying vec3 v;varying vec3 wn;uniform vec3 sun;vec3 displayColor(vec3 c){c=max(c,vec3(0.));c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return sqrt(clamp(c,0.,1.));}void main(){float rim=pow(max(0.,1.-abs(dot(normalize(n),normalize(v)))),3.5);float daylight=smoothstep(-.4,.5,dot(normalize(wn),sun));gl_FragColor=vec4(displayColor(mix(vec3(.07,.16,.4),vec3(.22,.56,1.),daylight)),rim*(.15+daylight*.65));}",
      }),
    );
    atmosphere.position.copy(this.planet.position);
    this.spaceGroup.add(atmosphere);
    this.nebula = new T.Mesh(
      new T.SphereGeometry(5000, 80, 40),
      new T.MeshBasicMaterial({
        map: nebulaTexture(),
        side: T.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    this.nebula.renderOrder = -10;
    this.spaceGroup.add(this.nebula);
    const rockGeometry = new T.IcosahedronGeometry(1, 4),
      positions = rockGeometry.attributes.position;
    for (let j = 0; j < positions.count; j++) {
      // Hash coordinates, not vertex indices: coincident vertices must stay
      // coincident so the deformed rock has no cracks between triangles.
      const scale =
        0.88 +
        hash(
          Math.round(positions.getX(j) * 700),
          Math.round(positions.getY(j) * 700),
          Math.round(positions.getZ(j) * 700),
        ) *
          0.2;
      positions.setXYZ(
        j,
        positions.getX(j) * scale,
        positions.getY(j) * scale,
        positions.getZ(j) * scale,
      );
    }
    rockGeometry.computeVertexNormals();
    // Borrow only the generated rock PBR set; ORM green is roughness
    // (MeshStandardMaterial roughnessMap samples green). No aoMap:
    // its UV-channel behaviour is not relied on here.
    const rockSet = photographicTerrain("caldera", false).rock;
    this.rocks = new T.InstancedMesh(
      rockGeometry,
      new T.MeshStandardMaterial({
        color: 0x817b73,
        map: rockSet.albedo,
        normalMap: rockSet.normal,
        normalScale: new T.Vector2(0.85, 0.85),
        roughnessMap: rockSet.orm,
        roughness: 0.94,
      }),
      140,
    );
    this.rocks.frustumCulled = false;
    this.spaceGroup.add(this.rocks);
    this.dummy = dummy;
    // Very distant sun and orbital station are scenery outside the combat corridor.
    const sun = new T.Mesh(
      new T.SphereGeometry(45, 40, 28),
      new T.MeshBasicMaterial({ color: 0xffe5bc, toneMapped: false }),
    );
    sun.position.set(-2400, 1500, 2600);
    this.spaceGroup.add(sun);
    this.spaceGroup.add(orbitalStation());
  }
  prepare(state, deck) {
    const r = this.owner;
    this.enhanceTerrain();
    this.setOperation(state.mission.mode === "space");
    // Capture after setOperation so leaving Space records the restored
    // atmospheric density, not the stale pre-Space value.
    if (!this.space && r.scene.fog.density > 0)
      this.fogDensity = r.scene.fog.density;
    // v3.6.0 Neon Canyon: the city replaces the island terrain/detail
    // (sky, sea, clouds and lighting stay), and only shows in city mode.
    this.cityMode = state.mission.mode === "city";
    if (this.cityMode && !this.city) {
      this.city = new CityRenderer(r.scene);
      this.city.setQuality(this.effectiveCityQuality(this.settings?.quality));
      if (this.timePreset) this.city.setTimeOfDay(this.timePreset);
      this.cinematic?.invalidateMaterials();
    }
    if (this.city) this.city.group.visible = this.cityMode && !deck;
    // v3.11.5: unconditional, or City -> same-map flight left the
    // terrain invisible (only a Space toggle restored it).
    const showTerrain = !this.cityMode && !this.space;
    r.terrain.visible = showTerrain;
    r.peaks.visible = showTerrain;
    r.shoreline.visible = showTerrain;
    r.detailMesh.visible = showTerrain;
    this.cockpit.group.visible = !deck && this.cockpit.group.visible;
  }
  update(state, cockpit, time) {
    const r = this.owner,
      p = state.player;
    if (this.cityMode && this.city) this.city.update(state, time);
    // v3.9.0 water shallows/surf: refresh island coast data (wrapped
    // z follows the same 3900-unit cycle as the terrain shader).
    // v3.11.5: exact 1000-unit sea distance reduction + CPU
    // Gerstner phases (game.js wrote the raw endless distance).
    const sea = seaDistanceState(state.distance);
    r.ocean.material.uniforms.distance.value = sea.reduced;
    r.ocean.material.uniforms.seaPhase?.value.set(...sea.phases);
    const islandUniform = r.ocean.material.uniforms.islands;
    if (islandUniform) {
      const list = this.cityMode ? EMPTY_ISLANDS : islandsForMap(r.mapId);
      for (let i = 0; i < islandUniform.value.length; i++) {
        const isl = list[i];
        if (isl)
          islandUniform.value[i].set(
            isl.x,
            wrapIslandZ(isl.z, state.distance),
            isl.size,
            isl.angle,
          );
        else islandUniform.value[i].set(0, -99999, 1, 0);
      }
    }
    if (this.nightSky?.visible) this.nightSky.position.copy(r.camera.position);
    // Sky sphere follows the camera: fixed at origin it gave up to
    // ~6 degrees of sun/horizon parallax at the corridor edges.
    r.sky.position.copy(r.camera.position);
    r.sky.material.uniforms.time.value = time;
    this.cockpit.update(state, cockpit);
    r.enemies.visible = false;
    this.enemyModels.forEach((model, i) => {
      const e = state.enemies[i];
      model.visible = !!e;
      if (!e) return;
      // Marked aces are gold on the visible model, not only the
      // hidden legacy instanced mesh.
      if (model.userData.paintedAce !== !!e.ace) {
        model.userData.paintedAce = !!e.ace;
        model.userData.metal.color.setHex(e.ace ? 16765329 : model.userData.basePaint.metal);
        model.userData.accent.color.setHex(e.ace ? 16765329 : model.userData.basePaint.accent);
      }
      model.position.set(e.x, e.y, e.z);
      model.rotation.set(e.pitch || 0, e.yaw ?? Math.PI, e.bank || 0);
      this.animateEnemy(model, e, time);
    });
    this.shadowSun.position
      .copy(r.sunLight.position)
      .multiplyScalar(900)
      .add(this.shadowFocus.set(p.x, 0, 0));
    this.shadowSun.target.position.set(p.x, 0, 0);
    this.shadowSun.target.updateMatrixWorld();
    this.shadowSun.color.copy(r.sunLight.color);
    if (this.space) {
      r.effects.shadow.visible = false;
      r.effects.trails.visible = false;
      this.stars.position.copy(r.camera.position);
      this.nebula.position.copy(r.camera.position);
      this.planetClouds.rotation.y = time * 0.0055 + 0.04;
      this.planet.rotation.y = time * 0.004;
      this.planetCloudOffset.value =
        (this.planet.rotation.y - this.planetClouds.rotation.y) / (Math.PI * 2);
      for (let i = 0; i < 140; i++) {
        this.dummy.position.set(
          (i % 2 ? -1 : 1) * (680 + hash(i, 4) * 1000),
          -200 + hash(i, 5) * 900,
          ((hash(i, 6) * 4000 + state.distance * 0.55) % 4400) - 3700,
        );
        this.dummy.rotation.set(i * 0.3, i * 0.7 + time * 0.015, i * 0.8);
        this.dummy.scale.setScalar(4 + hash(i, 9) * 25);
        this.dummy.updateMatrix();
        this.rocks.setMatrixAt(i, this.dummy.matrix);
      }
      this.rocks.instanceMatrix.needsUpdate = true;
    }
  }
  // Animate an enemy model's control surfaces, flames and vapour from its
  // attitude/velocity changes: rates are derived from the previous frame's
  // bank/pitch/yaw/vz stored on the model, then smoothed so deflections
  // look like real surface movement rather than frame-to-frame jitter.
  animateEnemy(model, e, time) {
    const surfaces = model.userData.surfaces;
    if (!surfaces) return;
    const bank = e.bank || 0,
      pitch = e.pitch || 0,
      yaw = e.yaw ?? Math.PI,
      vz = Math.abs(e.vz || 0);
    let anim = model.userData.anim;
    if (!anim || anim.enemyId !== e.id) {
      anim = model.userData.anim = {
        enemyId: e.id,
        time,
        bank,
        pitch,
        yaw,
        vz,
        bankRate: 0,
        pitchRate: 0,
        yawRate: 0,
        brake: 0,
        flap: 0,
      };
    }
    const dt = Math.min(0.1, Math.max(0.001, time - anim.time));
    const blend = 1 - Math.exp(-8 * dt);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    anim.bankRate += (wrap(bank - anim.bank) / dt - anim.bankRate) * blend;
    anim.pitchRate += ((pitch - anim.pitch) / dt - anim.pitchRate) * blend;
    anim.yawRate += (wrap(yaw - anim.yaw) / dt - anim.yawRate) * blend;
    const closing = (vz - anim.vz) / dt;
    anim.time = time;
    anim.bank = bank;
    anim.pitch = pitch;
    anim.yaw = yaw;
    anim.vz = vz;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    // Airbrake pops when the enemy is decelerating hard; flaps droop at
    // low speed. Both travel slowly, like the real mechanisms.
    anim.brake +=
      (clamp(-closing / 60, 0, 1) - anim.brake) * (1 - Math.exp(-4 * dt));
    anim.flap +=
      (clamp((78 - vz) / 30, 0, 1) - anim.flap) * (1 - Math.exp(-1.8 * dt));
    for (const m of surfaces.ailerons)
      m.rotation.x =
        (m.userData.side || 1) *
          clamp(anim.bankRate * 0.35 + bank * 0.3, -0.55, 0.55) +
        anim.flap * 0.18;
    for (const m of surfaces.elevators)
      m.rotation.x = clamp(-anim.pitchRate * 0.8 - pitch * 0.4, -0.6, 0.6);
    for (const m of surfaces.rudders)
      m.rotation.y = clamp(anim.yawRate * 0.6 - bank * 0.15, -0.5, 0.5);
    for (const m of surfaces.flaps) m.rotation.x = anim.flap * 0.62;
    if (surfaces.airbrake)
      surfaces.airbrake.rotation.x = -anim.brake * 0.95;
    // Flame length follows enemy speed with a flicker; vapour condenses
    // over the wings in hard-banked turns.
    const burner = clamp((vz - 85) / 80, 0, 1);
    for (const m of surfaces.flames) {
      m.scale.y =
        (0.55 + burner * 2.1) * (1 + Math.sin(time * 53 + model.id) * 0.06);
      m.material.opacity = 0.2 + burner * 0.45;
    }
    const vapour = clamp(
      (Math.abs(bank) - 0.55) * 0.55 + Math.abs(anim.bankRate) * 0.06,
      0,
      0.42,
    );
    for (const m of surfaces.vapour) {
      if (m.material) m.material.opacity = vapour;
      m.visible = vapour > 0.01;
    }
  }
  draw(scene, camera, state, hangar = false) {
    if (!this.cinematic.enabled) this.reflection.render(false);
    this.cinematic.draw(scene, camera, {
      space: this.space,
      hangar,
      time: state.time,
      distance: state.distance,
      beforeScene: () =>
        this.reflection.render(
          !hangar &&
            !this.space &&
            (this.owner.perf?.reflection ?? 1) > 0 &&
            qualityPreset(this.settings.quality).reflectionWidth > 0,
          state,
        ),
    });
  }
}
