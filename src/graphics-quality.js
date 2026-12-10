// Central graphics tiers for SKYCHROME v3.4.0.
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
    pixels: 480000,
    dpr: 1,
    clouds: 6,
    particles: 35,
    shadowSize: 0,
    waterSegments: 80,
    detailCount: 0,
    cloudSteps: 0,
    reflectionWidth: 0,
    reflectionHeight: 0,
    msaaSamples: 0,
    anisotropy: 4,
    stars: 700,
  }),
  balanced: Object.freeze({
    pixels: 1440000,
    dpr: 1.5,
    clouds: 14,
    particles: 60,
    shadowSize: 2048,
    waterSegments: 192,
    detailCount: 420,
    cloudSteps: 28,
    reflectionWidth: 0,
    reflectionHeight: 0,
    msaaSamples: 4,
    anisotropy: 8,
    stars: 1100,
  }),
  high: Object.freeze({
    pixels: 3840000,
    dpr: 2,
    clouds: 24,
    particles: 90,
    shadowSize: 4096,
    waterSegments: 384,
    detailCount: 1400,
    cloudSteps: 48,
    reflectionWidth: 1280,
    reflectionHeight: 768,
    msaaSamples: 4,
    anisotropy: 16,
    stars: 2200,
  }),
  ultra: Object.freeze({
    // ~4K worth of pixels, native DPR up to 3, 8K shadow map, dense water
    // mesh, full scenery detail, deep volumetric cloud march and a
    // near-full-resolution planar water reflection every frame.
    pixels: 8294400,
    dpr: 3,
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

// Default for a fresh install (no saved setting): Ultra on capable
// hardware, Low on very low-memory devices, Balanced otherwise. Existing
// saved settings are never rewritten by this — it only seeds the default.
export function defaultQuality({ deviceMemory, hardwareConcurrency } = {}) {
  if (deviceMemory && deviceMemory <= 4) return "low";
  if (
    (deviceMemory === undefined || deviceMemory >= 8) &&
    (hardwareConcurrency === undefined || hardwareConcurrency >= 8)
  )
    return "ultra";
  return "balanced";
}
