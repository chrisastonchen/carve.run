// Moving a stop (Chris, 12/24; the "Moving a stop" boards): after Edit Here on
// a stop the route turns round for, a spot on the road they're already driving
// that needs no U-turn. plan.js loads it then, asks the road for it, and shows
// what's found; nothing moves until Move Stop is pressed.
// Pure but for ghostPin (scripts/plan-tests/move-stop.test.mjs).
import { Road, roadOnto } from "/assets/spoken-turns.js?v=1250fdb9f3";

/// Each spot tried is a planner call: at most this many for a stop.
export const MOST_TRIES = 3;
/// Metres. REACH: how far from its pin a stop may go and still be the same
/// stop. CLEAR: a spot's room from a turn and from the point before it. APART:
/// between two spots tried. SAME_PLACE: closer to the pin, it hasn't moved.
const REACH = 250, CLEAR = 40, APART = 60, SAME_PLACE = 10;
/// SAME_ROAD: two passes on one side of a road. HALVES: a divided road's two
/// sides (spoken-turns.js TIE and HALVES).
const SAME_ROAD = 10, HALVES = 45;
/// The new route keeps to the old one's road within OFF, may be LONGER by a
/// little (it's measured afresh), sets off again within AT_STOP of the spot,
/// and has a flag it had before within SAME_FLAG.
const OFF = 30, LONGER = 100, AT_STOP = 30, SAME_FLAG = 60;
const STEP = 2;

const lonLat = (p) => [p.lon, p.lat];
/// Metres east and north from `a` to `b`, both [lon, lat].
const between = (a, b) => [(b[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 110540];
const apart = (a, b) => Math.hypot(...between(a, b));
/// The cosine of how far the way of travel at `m` is from the one at `n`.
function alike(road, m, n) {
  const way = (at) => { const [x, y] = between(road.at(at - 5), road.at(at + 5)), d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
  const a = way(m), b = way(n);
  return a[0] * b[0] + a[1] * b[1];
}

/// Whether the road at `m` is only driven back the other way between `from` and
/// `to`: a stop there would still need the U-turn. Passed again the same way,
/// or not at all, it's driven straight on from.
function drivenBack(road, m, from, to) {
  const again = road.near(road.at(m), from, to).filter((c) => c.off <= HALVES && Math.abs(c.m - m) > SAME_ROAD);
  return again.some((c) => alike(road, m, c.m) < -0.7) && !again.some((c) => c.off <= SAME_ROAD && alike(road, m, c.m) > 0.7);
}

/// Whether a step says its road's name: in a field of its own, or in its words
/// alone ("Drive south on CA 9.": a highway with a number and no name).
const hasName = (step) => !!step?.road || /\b(?:onto|on) (?!the (?:left|right))\S/i.test(step?.text || "");

/// Where the stop at `index` of `points` could go, the nearest to its pin
/// first: on a road with a name, driven between the point before it and the
/// U-turn (`turn`, metres along).
/// → [{ lat, lon }, …], MOST_TRIES at most.
export function spotsFor({ line, instructions = [], points, index, turn }) {
  const road = new Road(line), pin = lonLat(points[index]);
  let m = 0;
  const placed = points.map((p) => (m = road.waypoint(lonLat(p), m)));
  const before = index ? placed[index - 1] : 0, next = placed[index + 1] > turn ? placed[index + 1] : road.length;
  m = 0;
  const steps = instructions.map((step) => ({ step, m: (m = road.step([step.location.longitude, step.location.latitude], m)) }));
  const turns = steps.filter((s) => s.step.maneuverType !== "depart").map((s) => s.m);

  const near = [];
  for (let i = road.index(before); i < line.length - 1 && road.along[i] < turn; i++) {
    const size = road.along[i + 1] - road.along[i];
    if (Math.min(apart(pin, line[i]), apart(pin, line[i + 1])) - size > REACH) continue;
    for (let at = road.along[i]; at < road.along[i + 1]; at += STEP) {
      const off = apart(pin, road.at(at));
      if (at < before + CLEAR || at > turn - CLEAR || off > REACH || off < SAME_PLACE) continue;
      if (turns.some((t) => Math.abs(t - at) < CLEAR)) continue;
      if (hasName(steps.findLast((s) => s.m <= at)?.step)) near.push({ at, off });
    }
  }
  near.sort((a, b) => a.off - b.off);
  const spots = [];
  for (const { at } of near) {
    const place = road.at(at);
    if (spots.some((s) => apart(s, place) < APART) || drivenBack(road, at, turn, next)) continue;
    spots.push(place);
    if (spots.length === MOST_TRIES) break;
  }
  return spots.map(([lon, lat]) => ({ lat: +lat.toFixed(6), lon: +lon.toFixed(6) }));
}

/// Whether `line` only drives roads that `was` does, in the same order.
function keepsTo(was, line) {
  const road = new Road(line);
  let i = 0;
  const off = (p, a, b) => {
    const [x, y] = between(p, a), [dx, dy] = between(a, b), sq = dx * dx + dy * dy, t = sq ? Math.min(1, Math.max(0, -(x * dx + y * dy) / sq)) : 0;
    return Math.hypot(x + t * dx, y + t * dy);
  };
  for (let m = 0; m <= road.length; m += 50) {
    const p = road.at(m);
    while (i < was.length - 1 && off(p, was[i], was[i + 1]) > OFF) i++;
    if (i === was.length - 1) return false;
  }
  return true;
}

const isRound = (card) => /U-turn/.test(card.issue.why);

/// The route as the planner has it with the stop at `spot`, looked over: no
/// U-turn for it any more, no flag that wasn't there, no other road and no
/// further. → the name of the road it's on then, by that route's own step
/// setting off from it; null when any of it doesn't hold.
/// `was` and `now`: { path, issues }, `issues` spoken-turns.js's.
export function roadAt({ was, now, points, index, spot }) {
  const id = points[index].id;
  if (!(now.path?.geometry?.length > 1) || now.path.distanceMeters > was.path.distanceMeters + LONGER) return null;
  // Each flag left was there before, and isn't one of this stop's U-turns.
  const known = was.issues.filter((c) => !(isRound(c) && c.issue.pointId === id));
  for (const c of now.issues) {
    const same = known.findIndex((k) => k.issue.kind === c.issue.kind && k.issue.pointId === c.issue.pointId && apart(k.at, c.at) <= SAME_FLAG);
    if (same < 0) return null;
    known.splice(same, 1);
  }
  if (!keepsTo(was.path.geometry, now.path.geometry)) return null;
  // Turned round where it stops, with no step to say so: the road up to it is driven back.
  const road = new Road(now.path.geometry);
  let m = 0;
  const placed = points.map((p, i) => (m = road.waypoint(lonLat(i === index ? spot : p), m)));
  if (drivenBack(road, placed[index] - AT_STOP, placed[index], placed[index + 1] ?? road.length)) return null;
  const off = (step) => apart(lonLat(spot), [step.location.longitude, step.location.latitude]);
  const away = (now.path.instructions || []).filter((s, i) => i && s.maneuverType === "depart" && off(s) <= AT_STOP).sort((a, b) => off(a) - off(b))[0];
  return away?.road?.trim() || roadOnto(away?.text || "")?.split("/")[0].trim() || null;
}

/// The first of its spots that holds up → { lat, lon, road }, or null.
/// `ask(spot)`: the planner's route with the stop there; `hear(path, spot)`: its
/// possible issues; `still()`: the route's as it was and they're still at it;
/// `tried`: this route's verdicts so far (Map), so none is asked for twice; one
/// that failed can be asked again.
export async function findSpot({ path, points, index, turn, ask, hear, still, tried }) {
  const was = { path, issues: hear(path) };
  for (const spot of spotsFor({ line: path.geometry, instructions: path.instructions, points, index, turn })) {
    const key = `${spot.lat},${spot.lon}`;
    if (!tried.has(key)) {
      const verdict = ask(spot).then((got) => (got ? roadAt({ was, now: { path: got, issues: hear(got, spot) }, points, index, spot }) : null));
      verdict.catch(() => tried.delete(key));
      tried.set(key, verdict);
    }
    const road = await tried.get(key);
    if (!still()) return null;
    if (road) return { ...spot, road };
  }
  return null;
}

/// The spot on the map: a faint pin in a dashed ring, joined to the stop
/// (`from`). → takes it off again.
export function ghostPin(map, from, spot) {
  const node = document.createElement("div");
  node.className = "ghost-pin";
  node.setAttribute("aria-hidden", "true");
  const draw = () => {
    const a = map.project(lonLat(from)), b = map.project(lonLat(spot)), x = a.x - b.x, y = a.y - b.y, far = Math.hypot(x, y) || 1;
    const on = (d) => `${((x / far) * d).toFixed(1)} ${((y / far) * d).toFixed(1)}`;
    node.innerHTML = `<svg width="44" height="44" viewBox="-22 -22 44 44"><g fill="none" stroke="#C77700" stroke-width="2" stroke-dasharray="5 4">${far > 35 ? `<path d="M${on(far - 15)}L${on(20)}"/>` : ""}<circle r="20"/></g><circle r="12" fill="#fff"/><circle class="ghost-dot" r="10"/></svg>`;
  };
  draw();
  const marker = new maplibregl.Marker({ element: node }).setLngLat(lonLat(spot)).addTo(map);
  map.on("zoom", draw);
  map.on("rotate", draw);
  return () => {
    map.off("zoom", draw);
    map.off("rotate", draw);
    marker.remove();
  };
}
