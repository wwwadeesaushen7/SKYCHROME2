// Existing v1 save schema, campaign progression and rank rewards retained.
import {
  re,
  le,
  dt,
  Pi,
  Oi,
  Fi,
  Di,
  be,
  ae,
  ee,
  ue,
  Gi,
  Ni,
  Bi,
  Os,
  ji,
  Et,
  Fs,
  Fe,
  ps,
  fs,
  Hi,
  ms,
  Ui,
  Lt,
  qi,
  et,
  Ki,
  Vi,
  Rt,
  ce,
  Yi,
  Wi,
  _i,
  Xi,
  Zi,
  Ji,
  gs,
  vs,
  as,
  Ae,
  ys,
  Ot,
  Ds,
  Qi,
  it,
  ea,
  Ve,
  Ye,
  ta,
} from "./simulation.js";
import { cityMedal } from "./city.js";
const Ge = [
    { id: "cadet", name: "Cadet", points: 0, color: "#9aaca7" },
    { id: "bronze", name: "Bronze", points: 300, color: "#d6a17d" },
    { id: "silver", name: "Silver", points: 750, color: "#cedfe9" },
    { id: "gold", name: "Gold", points: 1400, color: "#f6cf67" },
    { id: "platinum", name: "Platinum", points: 2300, color: "#8ce7ce" },
    { id: "diamond", name: "Diamond", points: 3500, color: "#92cfff" },
    { id: "ace", name: "Ace", points: 5e3, color: "#c5a3ff" },
    { id: "legend", name: "Legend", points: 7e3, color: "#ff9fb6" },
  ],
  W = [
    { id: "arctic", name: "Arctic chrome", body: "#c8ced0", accent: "#557c8b" },
    {
      id: "graphite",
      name: "Midnight graphite",
      body: "#394b5d",
      accent: "#9dcaff",
    },
    {
      id: "copper",
      name: "Burnished copper",
      body: "#a56d4f",
      accent: "#ffe1a3",
    },
    {
      id: "lagoon",
      name: "Lagoon runner",
      body: "#239f95",
      accent: "#baffd8",
      level: 5,
    },
    {
      id: "cobalt",
      name: "Cobalt streak",
      body: "#315bbf",
      accent: "#68edff",
      level: 10,
    },
    {
      id: "jade",
      name: "Jade tempest",
      body: "#1f7a5c",
      accent: "#d8ffe9",
      level: 15,
    },
    {
      id: "ember",
      name: "Ember wing",
      body: "#c74c32",
      accent: "#ffc066",
      level: 20,
    },
    {
      id: "orchid",
      name: "Orchid pulse",
      body: "#824ab8",
      accent: "#ffa6eb",
      level: 30,
    },
    {
      id: "glacier",
      name: "Glacier glass",
      body: "#89c6d8",
      accent: "#ffffff",
      level: 40,
    },
    {
      id: "ultraviolet",
      name: "Ultraviolet dusk",
      body: "#3b2a6d",
      accent: "#ff7ae0",
      level: 45,
    },
    {
      id: "toxic",
      name: "Neon viper",
      body: "#253e2d",
      accent: "#bfff35",
      level: 50,
    },
    {
      id: "rose",
      name: "Rose titanium",
      body: "#bb6a89",
      accent: "#ffe0d3",
      level: 60,
    },
    {
      id: "inferno",
      name: "Inferno carbon",
      body: "#37232d",
      accent: "#ff6c24",
      level: 70,
    },
    {
      id: "monarch",
      name: "Crimson monarch",
      body: "#7d1f2d",
      accent: "#ffd166",
      level: 75,
    },
    {
      id: "aurora",
      name: "Aurora shift",
      body: "#396693",
      accent: "#d08eff",
      level: 80,
    },
    {
      id: "solar",
      name: "Solar flare",
      body: "#edc965",
      accent: "#ff8457",
      level: 90,
    },
    {
      id: "centurion",
      name: "Centurion chrome",
      body: "#f3e8c8",
      accent: "#ffce4f",
      level: 100,
    },
    // v3.4.0 realistic pattern liveries: the pattern field drives a real
    // procedural camo/marking texture (src/skin-patterns.js), not a tint.
    {
      id: "superiority",
      name: "Air-superiority grey",
      body: "#8d99a3",
      accent: "#3c4a55",
      level: 8,
      pattern: { type: "camo", colors: ["#9aa7b0", "#7d8b95", "#5d6d78", "#aeb9bf"] },
    },
    {
      id: "desert-storm",
      name: "Desert storm camo",
      body: "#c2a06b",
      accent: "#6e5638",
      level: 18,
      pattern: { type: "desert-camo", colors: ["#cdb07c", "#b28d55", "#8a6a3e", "#e0c896"] },
    },
    {
      id: "arctic-splinter",
      name: "Arctic splinter",
      body: "#dfe7ea",
      accent: "#5b7d8f",
      level: 25,
      pattern: { type: "arctic-camo", colors: ["#eef3f5", "#c3d2d9", "#8fa9b5", "#5b7d8f"] },
    },
    {
      id: "naval-strike",
      name: "Naval strike",
      body: "#6f8291",
      accent: "#22384a",
      level: 35,
      pattern: { type: "naval", colors: ["#7e93a3", "#5d7282", "#33475a", "#c8d4da"] },
    },
    {
      id: "aggressor",
      name: "Aggressor splinter",
      body: "#7a6a4f",
      accent: "#2e2a22",
      level: 55,
      pattern: { type: "aggressor", colors: ["#8a7a56", "#5d5138", "#33302a", "#b3a37e"] },
    },
    {
      id: "stealth-black",
      name: "Stealth black",
      body: "#17191c",
      accent: "#3a4148",
      level: 65,
      pattern: { type: "stealth", colors: ["#1b1e22", "#23272d", "#101215", "#2e343c"] },
    },
    {
      id: "polished",
      name: "Polished aluminium",
      body: "#c9ced2",
      accent: "#7d1f2d",
      level: 85,
      pattern: { type: "polished", colors: ["#d6dade", "#bcc2c8", "#9fa7ae", "#e8ecee"] },
    },
    {
      id: "tiger-meet",
      name: "Tiger meet",
      body: "#3d4348",
      accent: "#f59b23",
      level: 95,
      pattern: { type: "tiger", colors: ["#434a50", "#22262a", "#f59b23", "#15181b"] },
    },
    {
      id: "bronze",
      name: "Bronze talon",
      body: "#b17a50",
      accent: "#f7d6a2",
      rank: "bronze",
    },
    {
      id: "silver",
      name: "Silver phantom",
      body: "#bccbd9",
      accent: "#c3f2ff",
      rank: "silver",
    },
    {
      id: "gold",
      name: "Golden eagle",
      body: "#d4a136",
      accent: "#fff0ab",
      rank: "gold",
    },
    {
      id: "platinum",
      name: "Platinum ghost",
      body: "#507e80",
      accent: "#90ffdc",
      rank: "platinum",
    },
    {
      id: "diamond",
      name: "Diamond edge",
      body: "#4d8cb8",
      accent: "#d6f5ff",
      rank: "diamond",
    },
    {
      id: "ace",
      name: "Ace eclipse",
      body: "#292842",
      accent: "#c39aff",
      rank: "ace",
    },
    {
      id: "legend",
      name: "Legend nova",
      body: "#702b4e",
      accent: "#ffcadf",
      rank: "legend",
    },
  ],
  Gs = [
    "First light",
    "Coastal wings",
    "Blue frontier",
    "Ember patrol",
    "Deep horizon",
    "Storm runners",
    "Nightfall squadron",
    "Skyward elite",
    "Edge of glory",
    "The final ascent",
  ],
  Ct = Array.from({ length: 100 }, (i, e) => {
    const s = e + 1,
      t = Math.floor(e / 10),
      n = e / 99,
      o = qi(s),
      r = Lt(6 + Math.floor(e * 0.38), 5 + Math.floor(e * 0.2), o, e),
      a = r.reduce((p, v) => p + v.kills, 0),
      c = r.reduce((p, v) => p + v.rings, 0),
      h = ta(s),
      l = 650 + e * 3,
      d = 8 - n * 2,
      u = 1;
    return Object.freeze({
      id: `campaign-${s}`,
      mode: "campaign",
      level: s,
      seed: 127 + s * 997,
      name: `Level ${String(s).padStart(2, "0")} · ${Gs[t]}`,
      mapId: h.id,
      region: h.region,
      type: "Campaign · Mixed objectives",
      description: `${o} ${o === 1 ? "stage" : "stages"} in ${h.name}: ${r.map((p) => p.name.toLowerCase()).join(" → ")}. Clear each stage’s combat and route goals plus any scan or marked ace. Optional contracts award bonus points.`,
      kills: a,
      rings: c,
      stages: r,
      ...Rt(a, c, l, d, o, u),
      gateSpacing: l,
      gateRadius: 12.8 - n * 3.3,
      routeSpread: 28 + n * 30,
      enemyInterval: d,
      squadSize: u,
      enemyHP: 16 + Math.floor(n * 12),
      enemyAgility: 1 + n * 0.35,
      enemyAimSpread: 9 - n * 4,
      fireInterval: 3 - n * 1.75,
      enemyDamage: 12 + Math.floor(n * 6),
      enemyAccuracy: 0.15 + n * 0.55,
      enemyWeave: 6 + n * 7,
      enemyFrequency: 1 + n * 0.5,
      difficulty: t < 3 ? "ROOKIE" : t < 7 ? "VETERAN" : "ELITE",
      palette: t % 2 ? "sunset" : "day",
    });
  }),
  De = (i) => Ge.findLast((e) => e.points <= i) || Ge[0],
  Ns = (i) => Ge.find((e) => e.points > i) || null;
function Bs(i) {
  const e = De(i),
    s = Ge.indexOf(e),
    t = 3 + Math.floor(s / 3),
    n = Lt(36 + s * 10, 24 + s * 5, t, 0),
    o = n.reduce((d, u) => d + u.kills, 0),
    r = n.reduce((d, u) => d + u.rings, 0),
    a = Ve[s % 4],
    c = 1080 + s * 20,
    h = 6.5 - s * 0.2,
    l = 1;
  return {
    id: "ranked",
    mode: "ranked",
    seed: 1709 + s * 131,
    name: `${e.name} · Ranked sortie`,
    mapId: a.id,
    region: a.region,
    type: "Ranked · Mixed AI operation",
    description: `Finish ${t} varied stages in ${a.name}: ${o} hostiles, ${r} gates and special objectives. Win for 150 RP; defeat or leaving costs up to 45 RP. Higher ranks add stronger attacks and tighter routes.`,
    kills: o,
    rings: r,
    stages: n,
    ...Rt(o, r, c, h, t, l),
    gateSpacing: c,
    gateRadius: 11 - s * 0.3,
    routeSpread: 48 + s * 2,
    enemyInterval: h,
    squadSize: l,
    enemyHP: 20 + s * 2,
    enemyAgility: 1.15 + s * 0.055,
    enemyAimSpread: 7 - s * 0.45,
    fireInterval: 1.8 - s * 0.13,
    enemyDamage: 15 + s,
    enemyAccuracy: 0.55 + s * 0.04,
    enemyWeave: 12 + s * 1.5,
    enemyFrequency: 1.3 + s * 0.08,
    difficulty: e.name.toUpperCase(),
    palette: "sunset",
  };
}
const N = (i, e = 1e9) =>
    Number.isFinite(i) ? Math.max(0, Math.min(e, Math.floor(i))) : 0,
  js = () =>
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
function os() {
  return {
    schema: 1,
    name: "Spectre",
    levels: {},
    rankPoints: 0,
    peakRankPoints: 0,
    xp: 0,
    equipped: "arctic",
    stats: { flights: 0, wins: 0, kills: 0, gates: 0, seconds: 0 },
    history: [],
    processed: [],
    activeRanked: null,
    // v3.6.0 Neon Canyon best run (null until first completion; old
    // saves without the field load with the default).
    cityBest: null,
    bestScore: 0,
    updatedAt: new Date().toISOString(),
  };
}
function Q(i) {
  if (!i || typeof i != "object" || i.schema !== 1)
    throw new Error("This is not a supported Skychrome player save.");
  const e = os();
  e.name =
    (typeof i.name == "string" && i.name.trim().slice(0, 24)) || "Spectre";
  for (let t = 1; t <= 100; t++) {
    const n = i.levels?.[t];
    n &&
      typeof n == "object" &&
      (e.levels[t] = {
        stars: Math.max(1, N(n.stars, 3)),
        score: N(n.score),
        time: N(n.time, 3600),
      });
  }
  let s = !1;
  for (let t = 1; t <= 100; t++)
    e.levels[t] ? s && delete e.levels[t] : (s = !0);
  ((e.rankPoints = N(i.rankPoints, 1e6)),
    (e.peakRankPoints = Math.max(e.rankPoints, N(i.peakRankPoints, 1e6))),
    (e.xp = N(i.xp)));
  for (const t of Object.keys(e.stats)) e.stats[t] = N(i.stats?.[t]);
  return (
    (e.processed = Array.isArray(i.processed)
      ? i.processed
          .filter((t) => typeof t == "string" && t.length < 100)
          .slice(-512)
      : []),
    (e.history = Array.isArray(i.history)
      ? i.history
          .filter((t) => t && typeof t.mission == "string")
          .slice(0, 30)
          .map((t) => ({
            mission: t.mission.slice(0, 100),
            score: N(t.score),
            kills: N(t.kills),
            rings: N(t.rings),
            time: N(t.time, 86400),
            result: ["complete", "lost", "practice"].includes(t.result)
              ? t.result
              : "practice",
            date: Number.isFinite(Date.parse(t.date))
              ? new Date(t.date).toISOString()
              : new Date().toISOString(),
          }))
      : []),
    (e.activeRanked =
      typeof i.activeRanked == "string" && i.activeRanked.length < 100
        ? i.activeRanked
        : null),
    (e.cityBest =
      i.cityBest &&
      typeof i.cityBest == "object" &&
      Number.isFinite(i.cityBest.time) &&
      Math.round(i.cityBest.time) > 0
        ? {
            time: Math.min(3600, Math.round(i.cityBest.time)),
            score: N(i.cityBest.score),
            // Medal is derived from the stored whole seconds; this also
            // repairs legacy raw-time medals (only keep/upgrade if earned).
            medal:
              cityMedal(Math.min(3600, Math.round(i.cityBest.time)))?.id ||
              null,
          }
        : null),
    // Personal best is stored, not derived from the 30-flight history;
    // legacy saves seed it from everything still on record.
    (e.bestScore = Math.max(
      N(i.bestScore),
      0,
      ...e.history.map((t) => t.score),
      ...Object.values(e.levels).map((t) => t.score),
      e.cityBest?.score || 0,
    )),
    (e.updatedAt = Number.isFinite(Date.parse(i.updatedAt))
      ? new Date(i.updatedAt).toISOString()
      : e.updatedAt),
    (e.equipped = W.some((t) => t.id === i.equipped && xe(e, t))
      ? i.equipped
      : "arctic"),
    e
  );
}
function we(i) {
  for (let e = 1; e <= 100; e++) if (!i.levels[e]) return e;
  return 100;
}
function xe(i, e) {
  return (
    (!e.level || !!i.levels[e.level]) &&
    (!e.rank || i.peakRankPoints >= Ge.find((s) => s.id === e.rank).points)
  );
}
const fa = (i) =>
  i.level
    ? `Complete level ${i.level}`
    : i.rank
      ? `Reach ${Ge.find((e) => e.id === i.rank).name}`
      : "Starter finish";
function ma(i, e) {
  const s = Q(i);
  if (!e.id || s.processed.includes(e.id))
    return { profile: s, rewards: [], rp: 0, stars: 0, duplicate: !0 };
  const t = new Set(W.filter((a) => xe(s, a)).map((a) => a.id)),
    n = e.result === "complete";
  let o = 0,
    r = 0;
  if (
    e.mode === "campaign" &&
    n &&
    Number.isInteger(e.level) &&
    e.level >= 1 &&
    e.level <= we(s)
  ) {
    o =
      1 +
      (e.health >= 50 ? 1 : 0) +
      (e.time <= Ct[e.level - 1].duration * 0.65 ? 1 : 0);
    const a = s.levels[e.level];
    s.levels[e.level] = {
      stars: Math.max(o, a?.stars || 0),
      score: Math.max(N(e.score), a?.score || 0),
      time: a ? Math.min(N(e.time), a.time) : N(e.time),
    };
  }
  if (e.mode === "city" && n) {
    const time = N(e.time, 3600);
    if (
      time > 0 &&
      (!s.cityBest ||
        time < s.cityBest.time ||
        (time === s.cityBest.time && N(e.score) > s.cityBest.score))
    )
      s.cityBest = {
        time,
        score: N(e.score),
        medal: cityMedal(time)?.id || null,
      };
  }
  return (
    e.mode === "ranked" &&
      ((r = n
        ? Math.min(
            120 + Math.min(30, Math.floor(N(e.score) / 500)),
            1e6 - s.rankPoints,
          )
        : -Math.min(45, s.rankPoints)),
      (s.rankPoints += r),
      (s.peakRankPoints = Math.max(s.peakRankPoints, s.rankPoints)),
      (s.activeRanked === e.id && (s.activeRanked = null))),
    (s.bestScore = Math.max(s.bestScore || 0, N(e.score))),
    s.stats.flights++,
    (s.stats.wins += n ? 1 : 0),
    (s.stats.kills += N(e.kills)),
    (s.stats.gates += N(e.rings)),
    (s.stats.seconds += N(e.time)),
    (s.xp += Math.min(5e3, N(e.score)) + (n ? 500 : 0)),
    s.history.unshift({
      mission: String(e.mission || "Sortie").slice(0, 100),
      score: N(e.score),
      kills: N(e.kills),
      rings: N(e.rings),
      time: N(e.time),
      result: e.result,
      date: new Date().toISOString(),
    }),
    (s.history = s.history.slice(0, 30)),
    s.processed.push(e.id),
    (s.processed = s.processed.slice(-512)),
    (s.updatedAt = new Date().toISOString()),
    {
      profile: s,
      rewards: W.filter((a) => xe(s, a) && !t.has(a.id)),
      rp: r,
      stars: o,
      duplicate: !1,
    }
  );
}

export { Ge, W, Gs, Ct, De, Ns, Bs, N, js, os, Q, we, xe, fa, ma };

const RANKED_LEASE_MS = 90_000;
const RANKED_HEARTBEAT_MS = 5_000;

class Ga {
  constructor(e = globalThis.localStorage, locks = globalThis.navigator?.locks) {
    this.storage = e;
    this.locks = locks;
    this.owner = "guest";
    this.dirty = !1;
    this.onchange = () => {};
    this.error = "";
    // Random per page instance, deliberately not sessionStorage:
    // duplicated tabs can copy sessionStorage and would look alike.
    this.session = js();
    this.leaseTimer = null;
    this.recoveryTimer = null;
    this.applyRead(this.readResult("guest"));
    this.recoverRanked();
  }
  key(e = this.owner) {
    return `skychrome-player-v1:${e}`;
  }
  leaseKey(e = this.owner) {
    return `skychrome-ranked-lease-v1:${e}`;
  }
  // Pure read: corrupt flags are returned, never written onto the
  // currently active profile. Dormant account/guest reads therefore
  // cannot make a healthy current save look corrupt, or clear the
  // protection on a corrupt one.
  readResult(e) {
    let raw = null;
    try {
      raw = this.storage.getItem(this.key(e));
      if (raw)
        return {
          profile: Q(JSON.parse(raw)),
          readFailed: false,
          corruptRaw: null,
          error: "",
        };
    } catch {
      return {
        profile: os(),
        readFailed: true,
        corruptRaw: raw,
        error:
          "Your saved profile could not be read. Import a backup to recover it.",
      };
    }
    const s = os();
    if (e === "guest")
      try {
        const t = JSON.parse(this.storage.getItem("skychrome-records") || "[]");
        Array.isArray(t) && (s.history = t);
        const n = JSON.parse(
          this.storage.getItem("skychrome-settings") || "{}",
        );
        ["arctic", "graphite", "copper"].includes(n?.finish) &&
          (s.equipped = n.finish);
        return {
          profile: Q(s),
          readFailed: false,
          corruptRaw: null,
          error: "",
        };
      } catch {}
    return { profile: Q(s), readFailed: false, corruptRaw: null, error: "" };
  }
  read(e) {
    return this.readResult(e).profile;
  }
  applyRead(e) {
    this.profile = e.profile;
    this.readFailed = !!e.readFailed;
    this.corruptRaw = e.corruptRaw || null;
    this.error = e.error || "";
    this.persistFailed = false;
  }
  preserveCorrupt(e = this.owner, s = this.corruptRaw) {
    if (!s) return;
    try {
      const backupKey = `${this.key(e)}:corrupt-backup`;
      if (!this.storage.getItem(backupKey))
        this.storage.setItem(backupKey, s);
    } catch {}
  }
  persist() {
    if (this.readFailed) return false;
    try {
      return (
        this.storage.setItem(this.key(), JSON.stringify(this.profile)),
        (this.error = ""),
        (this.persistFailed = false),
        !0
      );
    } catch {
      return (
        (this.error =
          "Browser storage is full or blocked. Export a backup to keep your progress."),
        (this.persistFailed = true),
        !1
      );
    }
  }
  // Re-read before mutating so an idle tab cannot overwrite another
  // tab's newer progress with its whole stale in-memory profile.
  refresh() {
    if (this.readFailed || this.persistFailed) return;
    let raw = null;
    try {
      raw = this.storage.getItem(this.key());
      if (raw) this.profile = Q(JSON.parse(raw));
    } catch {
      if (raw) {
        this.readFailed = true;
        this.corruptRaw = raw;
        this.error =
          "Your saved profile could not be read. Import a backup to recover it.";
      }
    }
  }
  update(e) {
    this.refresh();
    this.change(e(this.profile));
  }
  change(e) {
    ((this.profile = Q(e)),
      (this.profile.updatedAt = new Date().toISOString()),
      (this.dirty = !0),
      this.persist(),
      this.onchange());
  }
  readLease() {
    try {
      const e = JSON.parse(this.storage.getItem(this.leaseKey()) || "null");
      return e &&
        typeof e.id == "string" &&
        e.id.length < 100 &&
        typeof e.session == "string" &&
        Number.isFinite(e.expires)
        ? e
        : null;
    } catch {
      return null;
    }
  }
  rankedLease(e = this.profile.activeRanked, s = Date.now()) {
    const t = this.readLease();
    return t && e && t.id === e && t.expires > s ? t : null;
  }
  unexpiredLease() {
    const e = this.readLease();
    return e && e.expires > Date.now() ? e : null;
  }
  guardWholeProfileReplacement() {
    if (this.unexpiredLease())
      throw new Error("A ranked sortie is active in another tab. Finish it before replacing this save.");
  }
  activeRankedLease() {
    this.refresh();
    return this.rankedLease();
  }
  otherRankedLease() {
    const e = this.activeRankedLease();
    return e && e.session !== this.session ? e : null;
  }
  removeStored(e) {
    try {
      this.storage.removeItem ? this.storage.removeItem(e) : this.storage.setItem(e, "");
    } catch {}
  }
  stopLeaseTimers() {
    clearInterval(this.leaseTimer);
    clearTimeout(this.recoveryTimer);
    this.leaseTimer = null;
    this.recoveryTimer = null;
  }
  writeLease(e) {
    try {
      this.storage.setItem(
        this.leaseKey(),
        JSON.stringify({
          id: e,
          session: this.session,
          expires: Date.now() + RANKED_LEASE_MS,
        }),
      );
    } catch {
      return false;
    }
    clearInterval(this.leaseTimer);
    // 90 s expiry with a 5 s heartbeat survives ordinary background
    // timer throttling; an actually closed/crashed tab is recovered
    // by the deferred check in any tab that saw the lease.
    this.leaseTimer = setInterval(() => {
      const s = this.readLease();
      if (!s || s.id !== e || s.session !== this.session) {
        clearInterval(this.leaseTimer);
        this.leaseTimer = null;
        return;
      }
      try {
        this.storage.setItem(
          this.leaseKey(),
          JSON.stringify({ ...s, expires: Date.now() + RANKED_LEASE_MS }),
        );
      } catch {}
    }, RANKED_HEARTBEAT_MS);
    this.leaseTimer?.unref?.();
    return true;
  }
  clearLease(e) {
    const s = this.readLease();
    if (s?.id === e && (s.session === this.session || s.expires <= Date.now()))
      this.removeStored(this.leaseKey());
    if (!s || s.id === e) {
      clearInterval(this.leaseTimer);
      this.leaseTimer = null;
    }
  }
  recoverRanked() {
    if (this.readFailed || !this.profile.activeRanked) return;
    const e = this.profile.activeRanked,
      s = this.rankedLease(e);
    if (s) {
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = setTimeout(
        () => {
          this.recoveryTimer = null;
          this.refresh();
          this.recoverRanked();
        },
        Math.max(50, s.expires - Date.now() + 50),
      );
      this.recoveryTimer?.unref?.();
      return;
    }
    this.record({
      id: e,
      mode: "ranked",
      result: "lost",
      mission: "Ranked · interrupted sortie",
      score: 0,
      kills: 0,
      rings: 0,
      time: 0,
    });
  }
  switchOwner(e, s) {
    if (e === this.owner && this.readFailed && s && !("readFailed" in s))
      this.preserveCorrupt();
    this.stopLeaseTimers();
    this.owner = e || "guest";
    if (s && typeof s == "object" && "readFailed" in s && "profile" in s)
      this.applyRead(s);
    else if (s)
      this.applyRead({
        profile: Q(s),
        readFailed: false,
        corruptRaw: null,
        error: "",
      });
    else this.applyRead(this.readResult(this.owner));
    this.dirty = !1;
    this.persist();
    this.recoverRanked();
    this.onchange();
  }
  beginRankedNow(e = js()) {
    this.refresh();
    // v3.11.5: ranked fails closed — no durable lease/marker, no
    // sortie (corrupt or full storage previously launched anyway).
    if (this.readFailed || this.unexpiredLease()) return null;
    if (this.profile.activeRanked) this.recoverRanked();
    if (this.unexpiredLease() || !this.writeLease(e)) return null;
    this.update((p) => ({ ...p, activeRanked: e }));
    if (this.persistFailed) {
      this.profile = { ...this.profile, activeRanked: null };
      this.clearLease(e);
      return null;
    }
    return e;
  }
  // v3.11.6: serialize only the short check-then-set acquisition
  // across tabs with Web Locks; the localStorage lease/heartbeat
  // still owns the sortie. No lock (insecure context/old browser)
  // falls back to exactly the previous behaviour.
  async beginRanked(e = js()) {
    const owner = this.owner;
    if (!this.locks?.request) return this.beginRankedNow(e);
    let entered = false;
    try {
      return await this.locks.request(
        `skychrome-ranked-acquire-v1:${owner}`,
        { mode: "exclusive" },
        () => {
          entered = true;
          return this.owner === owner ? this.beginRankedNow(e) : null;
        },
      );
    } catch (err) {
      if (entered) throw err; // never rerun a partly-executed acquisition
      return this.owner === owner ? this.beginRankedNow(e) : null;
    }
  }
  cancelRanked(e) {
    // Refresh first: a frozen tab must not erase a newer tab's marker.
    this.refresh();
    if (this.profile.activeRanked === e)
      this.update((p) => (p.activeRanked === e ? { ...p, activeRanked: null } : p));
    this.clearLease(e);
  }
  record(e) {
    this.refresh();
    const s = ma(this.profile, e);
    s.duplicate || this.change(s.profile);
    if (e.mode === "ranked") this.clearLease(e.id);
    return s;
  }
  export() {
    this.refresh();
    return JSON.stringify(
      {
        game: "SKYCHROME",
        exportedAt: new Date().toISOString(),
        profile: this.profile,
      },
      null,
      2,
    );
  }
  import(e) {
    this.guardWholeProfileReplacement();
    const s = JSON.parse(e);
    if (s.game !== "SKYCHROME")
      throw new Error("Choose a Skychrome player backup.");
    if (this.readFailed) this.preserveCorrupt();
    this.readFailed = false;
    this.corruptRaw = null;
    this.change(Q(s.profile));
  }
}
export { Ga };
