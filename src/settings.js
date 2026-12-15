// Saved settings are user-controlled JSON: a string/array, NaN-like
// volume or wrong-typed toggle must not reach audio gains, range
// inputs or the renderer. Valid values are preserved exactly.
export function sanitizeSettings(saved, defaults) {
  const source =
    saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  const out = { ...defaults, ...source };
  for (const key of ["volume", "sfxVolume", "musicVolume"])
    out[key] = Number.isFinite(source[key])
      ? Math.max(0, Math.min(1, source[key]))
      : defaults[key];
  for (const key of [
    "muted",
    "musicEnabled",
    "reduceMotion",
    "assist",
    "adaptiveResolution",
    "fpvRoll",
    "qualityExplicit",
  ])
    if (key in out)
      out[key] = typeof source[key] === "boolean" ? source[key] : defaults[key];
  for (const key of ["quality", "timeOfDay", "finish", "aircraft", "spacecraft"])
    if (typeof source[key] !== "string") out[key] = defaults[key];
  for (const key of ["qualityVersion", "controlsVersion"])
    if (key in out && !Number.isFinite(source[key])) delete out[key];
  out.keys =
    source.keys && typeof source.keys === "object" && !Array.isArray(source.keys)
      ? source.keys
      : { ...defaults.keys };
  return out;
}
