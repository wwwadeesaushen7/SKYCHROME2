// Account-load decision, separated so the ordering is testable.
// Local profile/meta are read only AFTER the cloud fetch settles:
// another tab may progress, sync, or start ranked during the network
// round trip, and a pre-fetch copy must never overwrite that.
export async function fetchThenPlanAccountLoad(fetchRow, readState) {
  let data = null, error = null;
  try {
    ({ data = null, error = null } = (await fetchRow()) || {});
  } catch (e) {
    error = e;
  }
  const { meta, local } = readState();
  const revision = Number.isFinite(meta?.revision) ? meta.revision : 0;
  const base = { meta, local, cloud: data || null, revision };
  if (error) return { ...base, kind: "offline", error };
  if (data && revision > data.revision)
    // Another tab synced (and may have progressed again) after this
    // tab's server snapshot; the device copy is strictly newer.
    return { ...base, kind: "local" };
  if (data && meta?.dirty && data.revision !== revision)
    return { ...base, kind: "conflict" };
  if (data && !meta?.dirty)
    return { ...base, kind: "cloud", revision: data.revision };
  return { ...base, kind: "local", revision: data?.revision || 0 };
}
