// Central graphics tiers for SKYCHROME v3.10.0.
//
// "ultra" is the new realism-first top tier: Adeesa explicitly asked for
// maximum graphical fidelity without designing around performance. The
// existing low/balanced/high presets keep their previous budgets so saved
// settings behave exactly as before; only the new tier pushes resolution,
// shadows, water, clouds, reflections and particle density further.
export const QUALITY_ORDER = Object.freeze([
  "low",
  "balanced",
  "high",
  "ultra",
]);

export const GRAPHICS_QUALITY = Object.freeze({
  low: Object.freeze({
    pixels: 720000,
    dpr: 1.25,
    cloudScale: 0.5,
    detail: 0.25,
    clouds: 6,
    particles: 35,
    shadowSize: 0,
    waterSegments: 128,
    detailCount: 0,
    cloudSteps: 0,
    reflectionWidth: 0,
    reflectionHeight: 0,
    msaaSamples: 0,
    anisotropy: 4,
    stars: 700,
  }),
  balanced: Object.freeze({
    pixels: 2073600,
    dpr: 2,
    cloudScale: 0.75,
    detail: 0.5,
    clouds: 14,
    particles: 60,
    shadowSize: 2048,
    waterSegments: 256,
    detailCount: 420,
    cloudSteps: 28,
    reflectionWidth: 1280,
    reflectionHeight: 720,
    msaaSamples: 4,
    anisotropy: 8,
    stars: 1100,
  }),
  high: Object.freeze({
    pixels: 3840000,
    dpr: 2,
    cloudScale: 1,
    detail: 0.75,
    clouds: 24,
    particles: 90,
    shadowSize: 4096,
    waterSegments: 448,
    detailCount: 1400,
    cloudSteps: 48,
    reflectionWidth: 1920,
    reflectionHeight: 1080,
    msaaSamples: 4,
    anisotropy: 16,
    stars: 2200,
  }),
  ultra: Object.freeze({
    // ~4K worth of pixels, native DPR up to 3, 8K shadow map, dense water
    // mesh, full scenery detail, deep volumetric cloud march and a
    // near-full-resolution planar water reflection every frame.
    // v3.10.0 keeps every one of these values identical to v3.9.0:
    // optimization removes wasted work only, never quality.
    pixels: 8294400,
    dpr: 3,
    cloudScale: 1,
    detail: 1,
    clouds: 24,
    particles: 512,
    shadowSize: 8192,
    waterSegments: 640,
    detailCount: 2800,
    cloudSteps: 96,
    reflectionWidth: 2560,
    reflectionHeight: 1440,
    msaaSamples: 8,
    anisotropy: 16,
    stars: 4000,
  }),
});

export function normalizeQuality(value, fallback = "balanced") {
  return QUALITY_ORDER.includes(value) ? value : fallback;
}

export function qualityPreset(value) {
  return GRAPHICS_QUALITY[normalizeQuality(value)];
}

export function qualityRank(value) {
  return QUALITY_ORDER.indexOf(normalizeQuality(value));
}

export function qualityAtLeast(value, minimum) {
  return qualityRank(value) >= qualityRank(minimum);
}

export function isHighEndQuality(value) {
  return qualityAtLeast(value, "high");
}

// --- v3.10.0: performance without quality loss ------------------------
// Adeesa reported lag on a 16 GB RAM machine and asked for the exact
// same game without lag: no quality drop at any tier. Every tier
// parameter below is identical to v3.9.0. Optimization removes wasted
// work only (redundant passes/traversals/uploads, per-frame matrix
// rewrites, eager generation). classifyGpu is retained for reporting;
// it does not change anyone's tier.

export function classifyGpu(renderer = "") {
  const r = String(renderer).toLowerCase();
  if (!r) return "unknown";
  if (/swiftshader|llvmpipe|software|microsoft basic/.test(r)) return "software";
  // Very strong discrete GPUs: Ultra is genuinely for these.
  if (
    /rtx ?(3080|3090|4070|4080|4090|5070|5080|5090)|rx ?(6800|6900|7800|7900|9070)|radeon pro w|quadro rtx|apple m[34] (pro|max|ultra)/.test(
      r,
    )
  )
    return "ultra";
  // Ordinary discrete GPUs.
  if (
    /rtx|gtx ?(1060|1070|1080|1650|1660)|radeon rx|rx ?[456][0-9]{3}|arc a|apple m[1234]/.test(
      r,
    )
  )
    return "discrete";
  // Integrated / mobile GPUs (the common 16 GB laptop case).
  if (
    /intel|iris|uhd|hd graphics|radeon graphics|vega|adreno|mali|powervr|apple gpu|snapdragon|xclipse/.test(
      r,
    )
  )
    return /hd graphics (2|3|4|5|6)000|gma/.test(r) ? "weak" : "integrated";
  return "unknown";
}

// Default for a fresh install: unchanged from v3.9.0. v3.10.0 does
// not lower anyone's tier or re-seed saved quality downward —
// Adeesa asked for the exact same game, just faster. Speed comes
// from eliminating wasted work; the only quality-vs-speed trade is
// the opt-in Auto quality toggle (off by default).
export function defaultQuality({ deviceMemory, hardwareConcurrency } = {}) {
  if (deviceMemory && deviceMemory <= 4) return "low";
  if (
    (deviceMemory === undefined || deviceMemory >= 8) &&
    (hardwareConcurrency === undefined || hardwareConcurrency >= 8)
  )
    return "ultra";
  return "balanced";
}

export const QUALITY_SETTINGS_VERSION = 2;

// One-time migration for settings saved before v3.3.0 introduced Ultra
// (no qualityVersion stamp): if the saved tier is only the old default
// (balanced/low), re-seed from current hardware capability once. A tier
// the player explicitly chose is never rewritten, and Auto quality is
// never switched on by migration (opt-in only, off by default).
export function migrateQuality(saved, hardware = {}) {
  const quality = normalizeQuality(saved?.quality, defaultQuality(hardware));
  const adaptiveResolution = saved?.adaptiveResolution === true;
  if (saved?.qualityVersion >= QUALITY_SETTINGS_VERSION)
    return {
      quality,
      qualityVersion: saved.qualityVersion,
      adaptiveResolution,
      migrated: false,
    };
  const reseeded =
    saved?.qualityExplicit === true
      ? quality
      : quality === "balanced" || quality === "low"
        ? defaultQuality(hardware)
        : quality;
  return {
    quality: reseeded,
    qualityVersion: QUALITY_SETTINGS_VERSION,
    adaptiveResolution,
    migrated: reseeded !== quality,
  };
}

// OPT-IN Auto quality levels (off by default; a player-chosen
// quality-vs-speed trade). Applied inside the selected tier so no
// geometry/textures rebuild: resolution scale, cloud march steps,
// reflection resolution and shadow resolution step together.
// Level 0 is the full tier exactly as selected. The floor keeps
// resolution >= 60% linear so the sky/image never turns to mush;
// Auto state is shown in settings and the quality badge.
export const ADAPTIVE_LEVELS = Object.freeze([
  Object.freeze({ resolution: 1, cloudSteps: 1, reflection: 1, shadow: 1, detail: 1 }),
  Object.freeze({ resolution: 0.85, cloudSteps: 0.75, reflection: 0.75, shadow: 1, detail: 0.8 }),
  Object.freeze({ resolution: 0.75, cloudSteps: 0.55, reflection: 0.5, shadow: 0.5, detail: 0.6 }),
  Object.freeze({ resolution: 0.65, cloudSteps: 0.4, reflection: 0.5, shadow: 0.5, detail: 0.45 }),
  Object.freeze({ resolution: 0.6, cloudSteps: 0.3, reflection: 0, shadow: 0.5, detail: 0.35 }),
]);

// Pure frame-time controller with hysteresis: step down quickly when
// frames are slow, step up only after sustained headroom, and never
// change more than once per cooldown. Feed it rendered-frame ms.
export function createAdaptiveController({ targetMs = 16.7 } = {}) {
  return {
    level: 0,
    emaMs: targetMs,
    sinceChangeMs: 0,
    headroomMs: 0,
    samples: 0,
    reset() {
      this.level = 0;
      this.emaMs = targetMs;
      this.sinceChangeMs = 0;
      this.headroomMs = 0;
      this.samples = 0;
    },
    // Returns the (possibly new) level.
    update(frameMs) {
      if (!Number.isFinite(frameMs) || frameMs <= 0) return this.level;
      const clamped = Math.min(frameMs, 100);
      this.emaMs += (clamped - this.emaMs) * 0.08;
      this.sinceChangeMs += clamped;
      this.samples++;
      if (this.samples < 20 || this.sinceChangeMs < 600) return this.level;
      if (this.emaMs > targetMs * 1.18 && this.level < ADAPTIVE_LEVELS.length - 1) {
        // Big misses skip a level so a laggy Ultra settles in ~1 s.
        this.level = Math.min(
          ADAPTIVE_LEVELS.length - 1,
          this.level + (this.emaMs > targetMs * 2 ? 2 : 1),
        );
        this.sinceChangeMs = 0;
        this.headroomMs = 0;
      } else if (this.emaMs < targetMs * 0.78 && this.level > 0) {
        this.headroomMs += clamped;
        if (this.headroomMs >= 4000) {
          this.level--;
          this.sinceChangeMs = 0;
          this.headroomMs = 0;
        }
      } else {
        this.headroomMs = 0;
      }
      return this.level;
    },
  };
}

// Per-tier GPU work estimate (megapixels touched per frame, rough):
// main HDR pass + cloud march step-pixels + reflection scene +
// reflected clouds + shadow map + bloom chain. For README/tests.
export function tierCost(quality) {
  const p = qualityPreset(quality);
  const main = p.pixels / 1e6;
  const cloud = (p.pixels * p.cloudScale ** 2 * p.cloudSteps) / 1e6;
  const reflection = (p.reflectionWidth * p.reflectionHeight) / 1e6;
  const reflectionClouds = reflection * 0.5625 * Math.min(48, Math.ceil(p.cloudSteps / 2));
  const shadow = (p.shadowSize ** 2) / 1e6;
  const bloom = (main / 16) * (quality === "high" || quality === "ultra" ? 5 : 3);
  return {
    main,
    cloudStepMpx: cloud,
    reflection,
    reflectionCloudStepMpx: reflectionClouds,
    shadow,
    bloom,
    waterVertices: (p.waterSegments + 1) ** 2,
  };
}
