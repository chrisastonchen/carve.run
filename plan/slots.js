// Where a new stop or waypoint goes in a route (plan.js): the gap between
// two of its points it lengthens least. A tie goes to the later gap, as the
// apps do (DevOps, 11/16): on an out-and-back or round trip a place on the
// way is as close to the leg out as the leg back, and a new stop shouldn't
// jump ahead of one already added. Then the words for the place it gets.

import { sideAt } from "./route-direction.js?v=1";

/// Metres between two {lat, lon} points (haversine).
export function meters(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/// The index in `waypoints` for `p`, given the route's ends: `start`, and
/// `end` (the start again on a round trip or out-and-back). With no start
/// or no end yet, places go on in the order they're picked.
export function bestSlot({ start, waypoints, end }, p) {
  if (!start || !end) return waypoints.length;
  const chain = [start, ...waypoints, end];
  let best = waypoints.length;
  let cost = Infinity;
  for (let i = 0; i < chain.length - 1; i++) {
    const added = meters(chain[i], p) + meters(p, chain[i + 1]) - meters(chain[i], chain[i + 1]);
    if (added <= cost) {
      cost = added;
      best = i;
    }
  }
  return best;
}

// ── Where it falls along the drawn route (Product's E3-6, Chris's E2E 11/30;
// the apps' BreakStop/AlongRoute.insertionIndex) ──

/// Within this of the route line a new point goes by its place along it.
export const NEAR_LINE = 500;

/// Metres. SAME: how far apart two passes are still one strip of road. TIP: two
/// sides of a U-turn within this along are one pass, unless a waypoint is
/// between them. REACH: how much further
/// off than the nearest pass another may be. BEND: this close along, the nearer
/// of two places is a waypoint's, whichever is first.
const SAME = 8, TIP = 80, REACH = 60, BEND = 200;
/// Metres either side a heading is taken over, and a step when following two
/// passes side by side.
const HEADING = 20, STEP = 10;
/// Within 30° of the same way, or of the opposite way.
const ALIKE = 0.87;
/// Two passes are one road when they stay `apart` for `least` metres: on the
/// same strip; or, driven the other way, a divided road's other half: over on
/// the oncoming side, and `along` far enough not to be a hairpin's other leg.
const TOGETHER = [
  { apart: SAME, least: 60, along: 0 },
  { apart: 25, least: 150, along: 300 },
  { apart: 60, least: 400, along: 2000 },
];

const DEGREE = (6371000 * Math.PI) / 180;
const cosOf = (p) => Math.cos((p.lat * Math.PI) / 180);

/// A line measured once and kept as long as the line is: the pointer asks on
/// every move. X and Y are in metres, X still to be narrowed by the latitude's
/// cosine; `along` is metres to each point.
const measured = new WeakMap();
function roadOf(line) {
  if (!Array.isArray(line) || line.length < 2) return null;
  let road = measured.get(line);
  if (road?.X.length === line.length) return road;
  const n = line.length, X = new Float64Array(n), Y = new Float64Array(n), along = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [lon, lat] = line[i];
    X[i] = lon * DEGREE;
    Y[i] = lat * DEGREE;
    if (i) along[i] = along[i - 1] + meters({ lon: line[i - 1][0], lat: line[i - 1][1] }, { lon, lat });
  }
  road = { X, Y, along, length: along[n - 1], off: new Float64Array(n - 1), share: new Float64Array(n - 1), places: new Map() };
  measured.set(line, road);
  return road;
}

/// How far along segment `s` (0 to 1) is nearest to [px, py].
function shareOf({ X, Y }, cos, s, px, py) {
  const ax = X[s] * cos, dx = X[s + 1] * cos - ax, dy = Y[s + 1] - Y[s], len2 = dx * dx + dy * dy;
  return len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - Y[s]) * dy) / len2)) : 0;
}
const offOf = ({ X, Y }, cos, s, t, px, py) => {
  const x = (X[s] + t * (X[s + 1] - X[s])) * cos - px, y = Y[s] + t * (Y[s + 1] - Y[s]) - py;
  return Math.sqrt(x * x + y * y);
};
const metresAt = ({ along }, s, t) => along[s] + t * (along[s + 1] - along[s]);

/// Each segment's nearest place to `p` into road.off and road.share. → the least off.
function measure(road, p) {
  const cos = cosOf(p), px = p.lon * DEGREE * cos, py = p.lat * DEGREE;
  let least = Infinity;
  for (let s = 0; s < road.off.length; s++) {
    const t = shareOf(road, cos, s, px, py), off = offOf(road, cos, s, t, px, py);
    road.share[s] = t;
    road.off[s] = off;
    if (off < least) least = off;
  }
  return least;
}

/// Where `p` is along `line` ([[lon, lat], …], the drawn route): metres along
/// to the nearest point on it (the first, driven twice), and metres off it.
export function alongLine(line, p) {
  const road = roadOf(line);
  if (!road) return { along: 0, off: Infinity };
  const least = measure(road, p), s = road.off.findIndex((off) => off <= least + 0.01);
  return { along: metresAt(road, s, road.share[s]), off: road.off[s] };
}

/// How far along `line` each of `points` is, in the order they're driven: the
/// places, none before the last, that are nearest to them all together. Of two
/// passes as near (a road driven twice), the first that leaves the rest right.
export function inOrder(line, points) {
  const road = roadOf(line);
  if (!road) return points.map(() => 0);
  const key = points.map((p) => `${p.lat},${p.lon}`).join(" ");
  if (!road.places.has(key)) {
    // Out and back asks for two orders; an older one is a route since changed.
    if (road.places.size > 3) road.places.clear();
    road.places.set(key, placesOf(road, points));
  }
  return [...road.places.get(key)];
}

function placesOf(road, points) {
  const n = road.off.length;
  const flat = points.map((p) => { const cos = cosOf(p); return [cos, p.lon * DEGREE * cos, p.lat * DEGREE]; });
  const long = (s) => road.along[s + 1] - road.along[s];
  // costs[i][s]: metres off, for point i on segment s and the best the ones after it can do from there.
  const costs = [];
  let next = null, nextShare = null;
  for (let i = points.length - 1; i >= 0; i--) {
    const [cos, px, py] = flat[i], cost = new Float64Array(n), share = new Float64Array(n);
    let later = Infinity;
    for (let s = n - 1; s >= 0; s--) {
      const t = shareOf(road, cos, s, px, py);
      let rest = 0;
      if (next) {
        // On the same segment the next can't be behind this one.
        rest = Math.min(later, next[s] + Math.max(0, t - nextShare[s]) * long(s));
        if (next[s] < later) later = next[s];
      }
      share[s] = t;
      cost[s] = offOf(road, cos, s, t, px, py) + rest;
    }
    costs[i] = next = cost;
    nextShare = share;
  }
  let from = 0, least = 0; // the segment, and how far along it, of the point before
  return flat.map(([cos, px, py], i) => {
    const cost = costs[i], first = shareOf(road, cos, from, px, py);
    cost[from] += Math.max(0, least - first) * long(from);
    let best = Infinity;
    for (let s = from; s < n; s++) if (cost[s] < best) best = cost[s];
    let s = from;
    while (cost[s] > best + SAME) s++;
    // The nearest on that pass, or on its way round a tight bend.
    const bend = road.along[s] + BEND;
    for (let k = s + 1, on = true; k < n && ((on &&= cost[k] <= best + SAME) || road.along[k] <= bend); k++) if (cost[k] < cost[s] - 0.01) s = k;
    const t = shareOf(road, cos, s, px, py);
    least = s === from ? Math.max(least, t) : t;
    from = s;
    return metresAt(road, s, least);
  });
}

/// The gap a place `along` the line is in, as an index in `waypoints`.
function gapAt({ waypoints, line, trip }, along) {
  const n = waypoints.length, before = (places) => places.filter((m) => m <= along + 0.01).length;
  if (trip !== "outAndBack" || !n) return before(inOrder(line, waypoints));
  // Back the same way through the same points: a place on the way back is in
  // the gap it's in on the way out. After the last would be a new far end.
  const places = inOrder(line, [...waypoints, ...waypoints.slice(0, -1).reverse()]);
  return along <= places[n - 1] + 0.01 ? before(places.slice(0, n)) : n - 1 - before(places.slice(n));
}

/// Where a point put in `index` at `p`, `along` the line, will be along it: there;
/// but out and back lists it on the way out, so as far along as that is.
function listedAt(route, road, cos, p, index, along) {
  const { waypoints, line, trip } = route, n = waypoints.length;
  if (trip !== "outAndBack" || !n) return along;
  const places = inOrder(line, [...waypoints, ...waypoints.slice(0, -1).reverse()]);
  if (along <= places[n - 1] + 0.01) return along;
  return nearestIn(road, cos, [p.lon * DEGREE * cos, p.lat * DEGREE], index ? places[index - 1] : 0, places[index])?.m ?? along;
}

/// The place `along` the line at `at` ([lon, lat] on it) as slotsFor has one:
/// { index, along, listed, at, guess }.
export function slotAt(route, along, at) {
  const p = { lon: at[0], lat: at[1] }, index = gapAt(route, along);
  return { index, along, listed: listedAt(route, roadOf(route.line), cosOf(p), p, index, along), at, guess: false };
}

/// The segment `m` metres along is on.
function segmentAt({ along }, m) {
  let lo = 0, hi = along.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (along[mid] <= m) lo = mid; else hi = mid - 1;
  }
  return lo;
}
function pointAt(road, cos, m) {
  const want = Math.max(0, Math.min(road.length, m)), s = segmentAt(road, want), long = road.along[s + 1] - road.along[s];
  const t = long ? (want - road.along[s]) / long : 0;
  return [(road.X[s] + t * (road.X[s + 1] - road.X[s])) * cos, road.Y[s] + t * (road.Y[s + 1] - road.Y[s])];
}
/// The way the road runs from `a` to `b` metres along: [east, north], 1 long.
function wayFrom(road, cos, a, b) {
  const [ax, ay] = pointAt(road, cos, a), [bx, by] = pointAt(road, cos, b), d = Math.hypot(bx - ax, by - ay) || 1;
  return [(bx - ax) / d, (by - ay) / d];
}
/// The nearest place to [x, y] between `from` and `to` metres along: { m, dx, dy }.
function nearestIn(road, cos, [x, y], from, to) {
  let best = null, least = Infinity;
  for (let s = segmentAt(road, Math.max(0, from)); s < road.off.length && road.along[s] <= to; s++) {
    const m = Math.max(from, Math.min(to, metresAt(road, s, shareOf(road, cos, s, x, y))));
    const [bx, by] = pointAt(road, cos, m), d = Math.hypot(bx - x, by - y);
    if (d < least) { least = d; best = { m, dx: bx - x, dy: by - y }; }
  }
  return best;
}

/// Whether the passes at `a` and `b` metres along are one road driven twice:
/// 1 the same way, -1 the other way, 0 not (a crossing, a hairpin's other leg,
/// a road that only touches this one).
function sameRoad(road, cos, side, a, b) {
  // Alike on one side of here is enough: by a junction they may part on the other.
  const alike = (turn) => [1, -1].some((on) => {
    const u = wayFrom(road, cos, a, a + on * STEP * 2), v = wayFrom(road, cos, b, b + on * turn * STEP * 2);
    return u[0] * v[0] + u[1] * v[1] > ALIKE;
  });
  const turn = alike(1) ? 1 : alike(-1) ? -1 : 0;
  if (!turn) return 0;
  const alongside = ({ apart, least }) => {
    // Metres they stay together, going on (1) or back (-1) from here.
    const run = (on) => {
      let at = b;
      for (let d = 0; ; d += STEP) {
        const m = a + on * d;
        // The end of the line, or the two meet at the U-turn.
        if (d >= least || m < 0 || m > road.length || (d && Math.abs(m - at) < STEP * 2)) return Math.max(0, d - STEP);
        const here = pointAt(road, cos, m), want = d ? at + on * turn * STEP : b, there = nearestIn(road, cos, here, want - STEP * 1.5, want + STEP * 1.5);
        const off = there ? Math.hypot(there.dx, there.dy) : Infinity;
        if (off > apart) return d ? d - STEP : -1;
        if (off > SAME) {
          const w = wayFrom(road, cos, m - STEP, m + STEP);
          if (side * (w[0] * there.dy - w[1] * there.dx) <= 0) return d ? d - STEP : -1;
        }
        at = there.m;
      }
    };
    const on = run(1);
    return on >= 0 && on + run(-1) >= least - STEP;
  };
  return TOGETHER.some((rule) => (rule.apart === SAME || (turn < 0 && Math.abs(a - b) > rule.along)) && alongside(rule)) ? turn : 0;
}

/// Every pass of the drawn line at `p`, in the order they're driven; one
/// unless the road there is driven more than once. `route`: { start,
/// waypoints, end, line, trip }, `end` the start again when it loops.
/// → [{ index, in `waypoints`; along, metres; listed, how far along its row will
/// say (listedAt); heading, degrees; off, metres; beside, metres `p` is to the
/// side of the road they drive on; at, [lon, lat] on the line; guess }]. More
/// than NEAR_LINE off, or with no line: one, by least added distance, `guess`
/// true and the rest null. `on`: metres along the pass that's pointed at, where
/// another road crosses it.
export function slotsFor(route, p, on = null) {
  const road = roadOf(route.line), least = road ? measure(road, p) : Infinity;
  if (!(least <= NEAR_LINE)) return [{ index: bestSlot(route, p), along: null, listed: null, heading: null, off: null, beside: null, at: null, guess: true }];
  const cos = cosOf(p), side = sideAt([p.lon, p.lat]), { off, share } = road, n = off.length;
  // Where the line comes nearest, each time it does.
  const near = [];
  for (let s = 0; s < n; s++) {
    if (off[s] > least + REACH || (s && off[s - 1] < off[s]) || (s < n - 1 && off[s + 1] < off[s])) continue;
    near.push({ along: metresAt(road, s, share[s]), off: off[s] });
  }
  // The nearest (the first of two the same), then the other passes of its road.
  const first = on === null ? near.find((c) => c.off <= least + 0.5) : near.reduce((a, b) => (Math.abs(b.along - on) < Math.abs(a.along - on) ? b : a));
  const passes = [{ ...first, turn: 1 }];
  for (const c of near.sort((a, b) => a.off - b.off || a.along - b.along)) {
    if (passes.some((q) => Math.abs(q.along - c.along) < TIP && gapAt(route, q.along) === gapAt(route, c.along))) continue;
    const turn = sameRoad(road, cos, side, first.along, c.along);
    if (turn) passes.push({ ...c, turn });
  }
  const [east, north] = wayFrom(road, cos, first.along - HEADING, first.along + HEADING), px = p.lon * DEGREE * cos, py = p.lat * DEGREE;
  return passes.sort((a, b) => a.along - b.along).map(({ along, off, turn }) => {
    const [x, y] = pointAt(road, cos, along);
    const index = gapAt(route, along);
    return {
      index, along, listed: listedAt(route, road, cos, p, index, along), off,
      heading: ((Math.atan2(east * turn, north * turn) * 180) / Math.PI + 360) % 360,
      beside: side * turn * ((px - x) * north - (py - y) * east),
      at: [x / cos / DEGREE, y / DEGREE], guess: false,
    };
  });
}

/// Which of `slots` a click meant: the one whose line is nearest as drawn,
/// `aside` metres to the side where a road driven both ways is two lines
/// (route-direction.js asideAt); the first of two the same.
export function likeliest(slots, aside = 0) {
  // Twice the same way (laps) is one line, in the middle.
  const pair = slots.some((s) => Math.cos(((s.heading - slots[0].heading) * Math.PI) / 180) < 0) ? aside : 0;
  const far = slots.map((s) => (s.off === null ? 0 : Math.sqrt(Math.max(0, s.off ** 2 - s.beside ** 2) + (s.beside - pair) ** 2)));
  const least = Math.min(...far);
  return far.findIndex((d) => d <= least + 0.5);
}

/// The choices to ask about: one for each different gap (two passes with
/// nothing between them make the same route), and which is the likeliest.
/// → { ways: [slot…], on }
export function waysToAdd(slots, aside = 0) {
  const ways = slots.filter((s, i) => slots.findIndex((q) => q.index === s.index) === i).sort((a, b) => a.index - b.index);
  const { index } = slots[likeliest(slots, aside)];
  return { ways, on: ways.findIndex((w) => w.index === index) };
}

/// The index in `waypoints` for `p`: within NEAR_LINE of the drawn `line`,
/// after every point before it along the route; further off, or with no
/// line yet, the least added distance (bestSlot). → { index, guess }: guess
/// when it went by distance (the order tip's cue).
export function insertionIndex(route, p) {
  const slots = slotsFor(route, p), { index, guess } = slots[likeliest(slots)];
  return { index, guess };
}

// ── its words ────────────────────────────────────────────────────────

/// The most of a name a menu or toast shows.
const MOST = 40;
/// A long name cut: an address's last parts first, else at a word.
export function shortName(name, most = MOST) {
  let short = String(name || "").trim();
  while (short.length > most && short.includes(",")) short = short.slice(0, short.lastIndexOf(",")).trim();
  if (short.length <= most) return short;
  const cut = short.slice(0, most), space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > most / 2 ? space : most - 1).replace(/[\s,·&-]+$/, "")}…`;
}

const nth = (n) => `${n}${(n % 100 > 10 && n % 100 < 14 ? "" : ["", "st", "nd", "rd"][n % 10]) || "th"}`;

/// What a point is called mid-sentence: 0 the start, then the waypoints, then
/// the finish. The name its row shows (plan.js rowName); without one "waypoint
/// 3" or "stop B" where `marks` show (route-wire.js markerLabels), else "the
/// waypoint", "the 2nd stop".
function pointWords({ start, waypoints, end }, i, marks) {
  if (i <= 0) return shortName(start?.label) || "the start";
  const w = waypoints[i - 1];
  if (!w) return shortName(end?.label) || "the finish";
  const kind = w.type === "stop" ? "stop" : "waypoint", name = shortName(w.label || (kind === "waypoint" && w.road));
  if (name) return name;
  if (marks) return `${kind} ${marks[i - 1]}`;
  const alike = waypoints.filter((o) => (o.type === "stop") === (w.type === "stop"));
  return alike.length > 1 ? `the ${nth(alike.indexOf(w) + 1)} ${kind}` : `the ${kind}`;
}

/// "Mile 18" ("Km 29"), whole as in the rows, or to `digits`: "Mile 27.9".
export function mileWords(along, miles, digits = 0) {
  const far = (along / (miles ? 1609.344 : 1000)).toFixed(digits);
  return `${miles ? "Mile" : "Km"} ${Number(far) ? far : "0"}`;
}

const COMPASS = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"];
export const compass = (heading) => COMPASS[Math.round((((heading % 360) + 360) % 360) / 45) % 8];

/// "After Waterman Gap · mile 18"; no mile without `along`. `before`: by the
/// point it goes before.
export function placeWords({ route, index, along = null, miles = true, marks = null, before = false }) {
  const place = before ? `Before ${pointWords(route, index + 1, marks)}` : `After ${pointWords(route, index, marks)}`;
  return along === null ? place : `${place} · ${mileWords(along, miles).toLowerCase()}`;
}

/// A road driven twice, waysToAdd's `ways` in words: { way: "Southwest",
/// mile: "Mile 27.9", place: "Before Henry Cowell Redwoods State Park" }. The
/// first by what it goes before and the rest by what they go after, so no two
/// read the same; the mile too where they still would (laps past one place).
export function waysWords({ route, ways, miles = true, marks = null }) {
  const places = ways.map(({ index }, i) => placeWords({ route, index, marks, before: i === 0 && ways.length > 1 }));
  return ways.map(({ heading, listed }, i) => {
    const mile = mileWords(listed, miles, 1), again = places.indexOf(places[i]) !== places.lastIndexOf(places[i]);
    return { way: compass(heading), mile, place: again ? `${places[i]} · ${mile.toLowerCase()}` : places[i] };
  });
}

/// The toast: "Added after Waterman Gap".
export const addedWords = ({ route, index, marks = null }) => `Added after ${pointWords(route, index, marks)}`;

/// A gap's field, for screen readers: "Goes between Waterman Gap and Henry
/// Cowell Redwoods State Park"; with no finish yet, "Goes after Waterman Gap".
export function gapWords({ route, index, marks = null }) {
  const after = pointWords(route, index, marks);
  return index < route.waypoints.length || route.end ? `Goes between ${after} and ${pointWords(route, index + 1, marks)}` : `Goes after ${after}`;
}
