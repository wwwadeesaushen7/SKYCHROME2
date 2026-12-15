// v3.7.0 time of day: Morning / Day / Night for every atmospheric mode
// (Campaign, Ranked, Quick flight and City). Space mode is deliberately
// excluded — it keeps its orbital look untouched.
//
// Pure data + helpers (no Three.js, no DOM) so presets, persistence
// normalisation and the Space exclusion are unit-testable in Node. The
// renderer (src/game.js + src/world.js) blends each theatre palette toward
// these presets: sun/moon direction and colour, sky gradient, fog,
// hemisphere light, exposure, environment intensity, cloud tint, water
// tint, star/moon visibility and city artificial-light strength. Each
// preset is a full lighting change, not a screen tint.

export const TIME_OF_DAY_ORDER = Object.freeze(["morning", "day", "night"]);
export const DEFAULT_TIME_OF_DAY = "day";

export const TIME_OF_DAY = Object.freeze({
  morning: Object.freeze({
    id: "morning",
    label: "Morning",
    // Low warm sun in the east: long shadows, golden horizon, cool zenith.
    sunDirection: Object.freeze([-0.74, 0.2, -0.64]),
    sunColor: 0xffb36b,
    sunIntensity: 2.15,
    shadowIntensity: 2.0,
    skyTop: 0x2c4a6e,
    horizon: 0xffb37a,
    fogColor: 0xd9a37e,
    fogDensityScale: 1.12,
    hemisphereSky: 0x8fb4d8,
    hemisphereGround: 0x6b5540,
    hemisphereIntensity: 0.62,
    exposure: 1.0,
    environmentIntensity: 0.55,
    waterTint: 0x1d4a55,
    cloudTint: 0xffd9b8,
    cloudAmbientTop: [0.42, 0.5, 0.62],
    cloudAmbientBottom: [0.55, 0.42, 0.34],
    starOpacity: 0.12,
    moonOpacity: 0, // was 0.25: pale disc sat on top of the morning sun
    cityEmissive: 0.85,
    streetLight: 0.75,
    cockpitLight: 0.45,
    // How strongly the preset overrides the theatre palette colours.
    paletteBlend: 0.62,
  }),
  day: Object.freeze({
    id: "day",
    label: "Day",
    // High sun, blue sky, short shadows, bright neutral exposure.
    sunDirection: Object.freeze([-0.42, 0.78, -0.46]),
    sunColor: 0xfff2d8,
    sunIntensity: 2.9,
    shadowIntensity: 2.5,
    skyTop: 0x1f5fa8,
    horizon: 0xa9cfe8,
    fogColor: 0xa8c8dc,
    fogDensityScale: 0.68,
    hemisphereSky: 0xbfe0f5,
    hemisphereGround: 0x5d6b52,
    hemisphereIntensity: 0.95,
    exposure: 0.95,
    environmentIntensity: 0.85,
    waterTint: 0x0b5a72,
    cloudTint: 0xffffff,
    cloudAmbientTop: [0.62, 0.72, 0.85],
    cloudAmbientBottom: [0.45, 0.5, 0.55],
    starOpacity: 0,
    moonOpacity: 0,
    cityEmissive: 0.3,
    streetLight: 0.25,
    cockpitLight: 0.12,
    paletteBlend: 0.5,
  }),
  night: Object.freeze({
    id: "night",
    label: "Night",
    // The "sun" light becomes pale moonlight from a high angle; the scene
    // is carried by hemisphere fill, lit windows, street lights, beacons,
    // nav lights and cockpit backlighting.
    sunDirection: Object.freeze([0.38, 0.72, -0.58]),
    sunColor: 0xa9c4e8,
    sunIntensity: 0.55,
    shadowIntensity: 0.5,
    skyTop: 0x050a18,
    horizon: 0x16263f,
    fogColor: 0x0d1828,
    fogDensityScale: 0.95,
    hemisphereSky: 0x2c4468,
    hemisphereGround: 0x10151d,
    hemisphereIntensity: 0.38,
    exposure: 1.08,
    environmentIntensity: 0.22,
    waterTint: 0x06222f,
    cloudTint: 0x5a6d8c,
    cloudAmbientTop: [0.1, 0.14, 0.22],
    cloudAmbientBottom: [0.05, 0.07, 0.11],
    starOpacity: 1,
    moonOpacity: 1,
    cityEmissive: 1.8,
    streetLight: 1.6,
    cockpitLight: 1,
    paletteBlend: 0.8,
  }),
});

export function normalizeTimeOfDay(value, fallback = DEFAULT_TIME_OF_DAY) {
  return TIME_OF_DAY_ORDER.includes(value) ? value : fallback;
}

export function timeOfDayPreset(value) {
  return TIME_OF_DAY[normalizeTimeOfDay(value)];
}

// Space keeps its orbital lighting: no preset applies there.
export function effectiveTimeOfDay(mode, selected) {
  if (mode === "space") return null;
  return timeOfDayPreset(selected);
}

export function timeOfDayAppliesToMode(mode) {
  return mode !== "space";
}

// Blend two 0xRRGGBB colours; used by the renderer to merge theatre
// palettes with time-of-day presets without allocating THREE.Color
// objects in pure code paths.
export function blendHex(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}
