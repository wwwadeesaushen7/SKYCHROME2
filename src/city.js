// v3.6.0 "Neon Canyon" city checkpoint mode; v3.7.0 adds hostile city
// patrols, building-aware enemy routing helpers and kill scoring.
//
// Pure, deterministic course/city logic (no Three.js, no DOM) so it is
// unit-testable in Node. The game world is forward-scrolling: the player
// stays at z = 0 and moves laterally/vertically while `distance` advances,
// so course features are described by their distance along the course and
// rendered/collided at z = -(featureDistance - distance).
//
// Adeesa asked for "another mode fly through buildings in a city. make it
// more with turns like things with catchpoints" — catchpoints are the
// checkpoints below: a 24-gate slalom that keeps forcing banked left/right
// turns, climbs and dives between towers.

export const CITY_CHECKPOINTS = Object.freeze(
  [
    // [x, y] per checkpoint; spacing is added cumulatively below.
    // A true slalom: the lateral target reverses at almost every
    // checkpoint, so the pilot is always banking into the next turn.
    [0, 46], [-75, 36], [55, 64], [-70, 92], [60, 70], [-60, 44],
    [70, 78], [-85, 112], [40, 88], [120, 52], [25, 34], [-85, 66],
    [-140, 98], [-30, 124], [85, 90], [145, 48], [35, 36], [-75, 72],
    [-130, 108], [-25, 130], [80, 96], [135, 58], [30, 84], [-60, 66],
  ].map(([x, y], index) => {
    // Varied spacing keeps the rhythm from feeling metronomic: tighter
    // gaps on the low street runs, longer breathers before big climbs.
    const spacing = [520, 430, 460, 470, 440, 450, 420, 480, 460, 450, 430, 440,
      450, 430, 460, 480, 470, 450, 440, 430, 450, 460, 470, 480][index];
    return { index, x, y, spacing };
  }),
);

// Cumulative distance of each checkpoint, plus start/finish anchors used
// for the flyable-corridor calculation.
let cumulative = 0;
for (const checkpoint of CITY_CHECKPOINTS) {
  cumulative += checkpoint.spacing;
  checkpoint.distance = cumulative;
  Object.freeze(checkpoint);
}
export const CITY_COURSE_LENGTH = cumulative + 520;
export const CITY_FINISH = Object.freeze({
  x: -60,
  y: 66,
  distance: CITY_COURSE_LENGTH,
});
export const CITY_GATE_RADIUS = 17;
export const CITY_MISS_PENALTY_SECONDS = 4;
export const CITY_MEDALS = Object.freeze([
  { id: "gold", name: "Gold", seconds: 125 },
  { id: "silver", name: "Silver", seconds: 145 },
  { id: "bronze", name: "Bronze", seconds: 170 },
]);

export const CITY_MISSION = Object.freeze({
  id: "city-run",
  mode: "city",
  mapId: "azure",
  name: "Neon Canyon",
  region: "NEON CITY · DOWNTOWN",
  type: "City checkpoint run",
  description:
    "Thread 24 checkpoints through a downtown canyon of towers while hostile city patrols hunt you between the rooftops. Bank left and right down the avenues, dive to street level, climb over the rooftops and cross the river bridge. Buildings are solid — a missed checkpoint costs +4 seconds, and being shot down ends the run. Shoot patrols down for +650 each. Beat the medal times: gold 2:05, silver 2:25, bronze 2:50.",
  rings: CITY_CHECKPOINTS.length,
  kills: 8,
  duration: 300,
  expectedSeconds: 150,
  gateSpacing: 450,
  gateRadius: CITY_GATE_RADIUS,
  routeSpread: 150,
  enemyInterval: 1 / 0,
  enemyHP: 18,
  enemyDamage: 8,
  enemyAccuracy: 0.34,
  enemyAgility: 0.92,
  fireInterval: 2.6,
  difficulty: "VETERAN",
  palette: "sunset",
  seed: 3606,
});

// Interpolated course centre-line position at a given distance. Used to
// keep a flyable corridor clear of buildings and by tests to prove the
// route is reachable.
const COURSE_POINTS = Object.freeze([
  Object.freeze({ x: 0, y: 42, distance: 0 }),
  ...CITY_CHECKPOINTS,
  CITY_FINISH,
]);

export function cityCoursePoint(distance) {
  const points = COURSE_POINTS;
  if (distance <= 0) return { x: points[0].x, y: points[0].y };
  for (let i = 1; i < points.length; i++) {
    if (distance <= points[i].distance) {
      const a = points[i - 1];
      const b = points[i];
      const t = (distance - a.distance) / Math.max(1, b.distance - a.distance);
      // Smoothstep eases the centre-line into each turn like a flown line.
      const s = t * t * (3 - 2 * t);
      return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
    }
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y };
}

function hash(a, b, c = 0) {
  let t = Math.imul(a + c * 13, 374761393) ^ Math.imul(b + c * 7, 668265263);
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967295;
}

export const CITY_STYLES = Object.freeze([
  "glass",
  "concrete",
  "brick",
  "dark",
  "sandstone",
]);
// A river crosses the course roughly two thirds through; buildings keep
// out of the band and a bridge spans it (rendered in city-render.js).
export const CITY_RIVER = Object.freeze({ distance: 7350, width: 300 });

let cachedBuildings = null;

// Deterministic downtown: avenues every 64 units, block rows every 72
// units of course distance, from before the start to past the finish.
// Buildings near the course centre-line are skipped or height-capped so
// the checkpoint line is always flyable, while towers crowd close enough
// on both sides to make the turns feel like a canyon.
export function generateCityBuildings() {
  if (cachedBuildings) return cachedBuildings;
  const buildings = [];
  const avenues = [];
  for (let x = -320; x <= 320; x += 64) avenues.push(x);
  for (let row = 0, distance = -360; distance < CITY_COURSE_LENGTH + 1400; row++, distance += 72) {
    for (let col = 0; col < avenues.length; col++) {
      const r = (salt) => hash(row * 31 + col, salt, 3606);
      if (r(1) < 0.08) continue; // occasional plaza / empty lot
      const x = avenues[col] + (r(2) - 0.5) * 6; // v3.9.0: keep street faces clear of traffic/lamps
      const centreDist = Math.abs(x) / 320;
      // Downtown core is tallest; edges step down.
      let height = 26 + Math.pow(r(3), 1.6) * 105 * (1.15 - centreDist * 0.55);
      const width = 30 + r(4) * 14;
      const depth = 36 + r(5) * 22;
      const path = cityCoursePoint(distance);
      const lateral = Math.abs(x - path.x);
      // Keep the flown line clear: cap or skip anything that would block
      // the corridor around the centre-line at this distance.
      // Fixed clearance (not width-derived): narrowing buildings in
      // v3.9 must not shrink the flyable corridor.
      if (lateral < 58 && height > path.y - 26) {
        if (lateral < 40) continue;
        height = Math.max(14, path.y - 30 - r(6) * 12);
      }
      // Never block a checkpoint itself.
      let blocksCheckpoint = false;
      for (const cp of CITY_CHECKPOINTS) {
        if (
          Math.abs(cp.distance - distance) < depth / 2 + 26 &&
          Math.abs(cp.x - x) < 52 &&
          height > cp.y - CITY_GATE_RADIUS
        ) {
          blocksCheckpoint = true;
          break;
        }
      }
      if (blocksCheckpoint) continue;
      // River band stays open (bridge is rendered separately).
      if (Math.abs(distance - CITY_RIVER.distance) < CITY_RIVER.width / 2 + depth / 2)
        continue;
      const style = Math.floor(r(7) * CITY_STYLES.length) % CITY_STYLES.length;
      const stepped = r(8) < 0.34 && height > 45;
      const building = {
        x,
        distance,
        width,
        depth,
        height,
        style,
        tint: 0.82 + r(9) * 0.36,
        antenna: height > 88 && r(10) < 0.55,
        // Stepped crown: a smaller upper box; collision checks it too.
        crown: stepped
          ? {
              width: width * (0.52 + r(11) * 0.2),
              depth: depth * (0.52 + r(12) * 0.2),
              height: 9 + r(13) * 15,
            }
          : null,
      };
      buildings.push(building);
    }
  }
  // Bridge towers/deck are solid too (collision-only entries, not
  // rendered as buildings): flying through a tower was possible.
  const bridgeX = cityCoursePoint(CITY_RIVER.distance).x;
  for (const side of [-1, 1])
    buildings.push({
      x: bridgeX + side * 30,
      distance: CITY_RIVER.distance,
      width: 7,
      depth: 7,
      height: 86,
      style: 0,
      tint: 1,
      antenna: false,
      crown: null,
      collisionOnly: true,
    });
  buildings.push({
    x: bridgeX,
    distance: CITY_RIVER.distance,
    width: 64,
    depth: CITY_RIVER.width + 160,
    height: 8.5,
    style: 0,
    tint: 1,
    antenna: false,
    crown: null,
    collisionOnly: true,
  });
  buildings.sort((a, b) => a.distance - b.distance);
  cachedBuildings = buildings;
  return buildings;
}

// Efficient collision: buildings are sorted by distance, so a binary
// search finds the handful whose depth range overlaps the swept player
// segment; only those get an AABB test. The player is treated as a small
// box (wingspan-aware laterally when banked is overkill here; a 4-unit
// half-extent matches the jet body and keeps street gaps fair).
export function cityBuildingHit(buildings, from, to) {
  const hit = citySegmentHit(buildings, from, to);
  return hit ? hit.building : null;
}

// Earliest intersection fraction (0..1) of a swept segment with any
// building, or null. Bullets/missiles use this so towers give real cover:
// a shot that reaches a facade before its target stops at the facade.
export function citySegmentHit(buildings, from, to, extents = { x: 3.2, y: 1.6 }) {
  // Bridge deck half-depth is 230; a 60-unit window missed its ends.
  const lo = Math.min(from.distance, to.distance) - 240;
  const hi = Math.max(from.distance, to.distance) + 240;
  let start = 0;
  let end = buildings.length;
  while (start < end) {
    const mid = (start + end) >> 1;
    if (buildings[mid].distance < lo) start = mid + 1;
    else end = mid;
  }
  let best = null;
  for (let i = start; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.distance > hi) break;
    const fraction = segmentBuildingFraction(from, to, b, extents);
    if (fraction !== null && (!best || fraction < best.fraction))
      best = { building: b, fraction };
  }
  return best;
}

export function cityBuildingTop(building) {
  return building.height + (building.crown ? building.crown.height : 0);
}

// Highest rooftop an aircraft at lateral x must clear over the next
// `lookahead` units of course distance. Enemy routing uses this as an
// altitude floor so patrols climb over towers instead of through them.
function buildingStart(buildings, distance) {
  let lo = 0, hi = buildings.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (buildings[mid].distance < distance) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function cityClearanceHeight(buildings, x, distance, lookahead = 170) {
  let top = 0;
  for (let i = buildingStart(buildings, distance - 240); i < buildings.length; i++) {
    const b = buildings[i];
    if (b.distance > distance + lookahead) break;
    if (Math.abs(b.x - x) < b.width / 2 + 30)
      top = Math.max(top, cityBuildingTop(b));
  }
  return top;
}

// Nearest tower directly ahead that an enemy must steer around, or null.
export function cityTowerAhead(buildings, x, y, distance, lookahead = 170) {
  let best = null;
  for (let i = buildingStart(buildings, distance - 30); i < buildings.length; i++) {
    const b = buildings[i];
    if (b.distance > distance + lookahead) break;
    const top = cityBuildingTop(b);
    if (Math.abs(b.x - x) < b.width / 2 + 26 && top > y - 6) {
      if (!best || b.distance < best.distance) best = b;
    }
  }
  return best;
}

function segmentBoxFraction(from, to, cx, cy, cd, hx, hy, hd, extents = { x: 3.2, y: 1.6 }) {
  // Slab test, unrolled (v3.10.0: was allocating an axes array per
  // building per bullet per frame; identical math/output).
  const px = extents.x;
  const py = extents.y;
  let t0 = 0;
  let t1 = 1;
  // x axis
  let delta = to.x - from.x;
  if (Math.abs(delta) < 1e-9) {
    if (from.x < cx - hx - px || from.x > cx + hx + px) return null;
  } else {
    let a = (cx - hx - px - from.x) / delta;
    let c = (cx + hx + px - from.x) / delta;
    if (a > c) { const tmp = a; a = c; c = tmp; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return null;
  }
  // y axis
  delta = to.y - from.y;
  if (Math.abs(delta) < 1e-9) {
    if (from.y < cy - hy - py || from.y > cy + hy + py) return null;
  } else {
    let a = (cy - hy - py - from.y) / delta;
    let c = (cy + hy + py - from.y) / delta;
    if (a > c) { const tmp = a; a = c; c = tmp; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return null;
  }
  // distance axis
  delta = to.distance - from.distance;
  if (Math.abs(delta) < 1e-9) {
    if (from.distance < cd - hd || from.distance > cd + hd) return null;
  } else {
    let a = (cd - hd - from.distance) / delta;
    let c = (cd + hd - from.distance) / delta;
    if (a > c) { const tmp = a; a = c; c = tmp; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return null;
  }
  return t0;
}

function segmentBuildingFraction(from, to, b, extents) {
  const main = segmentBoxFraction(
    from,
    to,
    b.x,
    b.height / 2,
    b.distance,
    b.width / 2,
    b.height / 2,
    b.depth / 2,
    extents,
  );
  let best = main;
  if (b.crown) {
    const crownHeight = b.crown.height;
    const crownHit = segmentBoxFraction(
      from,
      to,
      b.x,
      b.height + crownHeight / 2,
      b.distance,
      b.crown.width / 2,
      crownHeight / 2,
      b.crown.depth / 2,
      extents,
    );
    if (crownHit !== null && (best === null || crownHit < best)) best = crownHit;
  }
  if (b.antenna) {
    const top = b.height + (b.crown ? b.crown.height : 0);
    const antennaHit = segmentBoxFraction(
      from,
      to,
      b.x,
      top + 9,
      b.distance,
      0.6,
      9,
      0.6,
      // Thin mast: small extents so it is solid without becoming an
      // invisible 7-unit-wide wall over the roof.
      { x: Math.min(extents.x, 0.8), y: Math.min(extents.y, 0.8) },
    );
    if (antennaHit !== null && (best === null || antennaHit < best)) best = antennaHit;
  }
  return best;
}

// ---- v3.7.0 hostile city patrols -------------------------------------
// Six waves along the course, eight jets total, never more than two
// active at once: a meaningful threat that still leaves the checkpoint
// race readable. Waves trigger on player course distance; jets spawn
// ahead on the course corridor, offset from the centre-line so they
// never sit inside a checkpoint ring.
export const CITY_ENEMY_WAVES = Object.freeze([
  Object.freeze({ atDistance: 650, count: 1 }),
  Object.freeze({ atDistance: 2350, count: 1 }),
  Object.freeze({ atDistance: 4050, count: 2 }),
  Object.freeze({ atDistance: 5750, count: 1 }),
  Object.freeze({ atDistance: 7450, count: 2 }),
  Object.freeze({ atDistance: 9150, count: 1 }),
]);
export const CITY_ENEMY_TOTAL = CITY_ENEMY_WAVES.reduce(
  (sum, wave) => sum + wave.count,
  0,
);
export const CITY_ENEMY_MAX_ACTIVE = 2;
export const CITY_KILL_SCORE = 650;
export const CITY_SPAWN_AHEAD = 520;

// Deterministic spawn point for a patrol jet: on the course corridor
// CITY_SPAWN_AHEAD ahead of the player, offset laterally, above the
// local rooftops, and clear of the next checkpoint.
export function cityEnemySpawn(buildings, playerDistance, side = 1, slot = 0) {
  const distance = Math.min(
    playerDistance + CITY_SPAWN_AHEAD + slot * 90,
    CITY_COURSE_LENGTH - 320,
  );
  const course = cityCoursePoint(distance);
  let x = course.x + side * (58 + slot * 34);
  let y = Math.max(course.y + 30, 62);
  // Stay out of the next checkpoint ring.
  for (const cp of CITY_CHECKPOINTS) {
    if (Math.abs(cp.distance - distance) < 260 &&
        Math.abs(x - cp.x) < 48 && Math.abs(y - cp.y) < 48)
      x = cp.x + side * 72;
  }
  const clearance = cityClearanceHeight(buildings, x, distance, 60);
  y = Math.min(172, Math.max(y, clearance + 18));
  // Final guarantee: the spawn point itself is not inside a tower.
  const hit = cityBuildingHit(
    buildings,
    { x, y, distance: distance - 4 },
    { x, y, distance: distance + 4 },
  );
  if (hit) y = Math.min(185, cityBuildingTop(hit) + 20);
  return { x, y, distance, z: -(distance - playerDistance) };
}

// Canonical whole-second city time: medal, score, display and the saved
// best must all use this, or 125.4s stored silver against a 125s best.
export function cityEffectiveSeconds(time, penalty = 0) {
  return Math.round(time + penalty);
}

export function cityMedal(effectiveSeconds) {
  for (const medal of CITY_MEDALS)
    if (effectiveSeconds <= medal.seconds) return medal;
  return null;
}

export function cityScore({ checkpointsHit, centreBonus, effectiveSeconds, finished, kills = 0 }) {
  let score =
    checkpointsHit * 300 +
    Math.round(centreBonus || 0) +
    Math.max(0, kills || 0) * CITY_KILL_SCORE;
  if (finished) {
    const medal = cityMedal(effectiveSeconds);
    score += 1500;
    score += Math.max(0, Math.round((180 - effectiveSeconds) * 12));
    if (medal?.id === "gold") score += 1500;
    else if (medal?.id === "silver") score += 900;
    else if (medal?.id === "bronze") score += 450;
  }
  return score;
}
