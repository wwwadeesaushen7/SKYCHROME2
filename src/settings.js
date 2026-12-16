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

// Cross-tab: overlay only fields this tab changed since its last persist
// onto the newest stored settings, so a stale tab's slider tick cannot
// revert another tab's quality tier or key bindings.
export function mergeSettings(baseline, current, stored, forced = []) {
  const out = { ...stored }, force = new Set(forced);
  for (const key of new Set([...Object.keys(current), ...Object.keys(baseline), ...force])) {
    if (force.has(key)) { out[key] = current[key]; continue; }
    // Key bindings are independent actions: a whole-object win would
    // revert another tab's remap. Reset Keys passes keys as forced.
    if (key === "keys" && baseline.keys && current.keys && stored.keys) {
      out.keys = { ...stored.keys };
      for (const action of new Set([...Object.keys(current.keys), ...Object.keys(baseline.keys)]))
        if (current.keys[action] !== baseline.keys[action])
          out.keys[action] = current.keys[action];
      continue;
    }
    if (JSON.stringify(current[key]) !== JSON.stringify(baseline[key]))
      out[key] = current[key];
  }
  return out;
}
