// Where a new stop or waypoint goes in a route (plan.js): the gap between
// two of its points it lengthens least. A tie goes to the later gap, as the
// apps do (DevOps, 11/16): on an out-and-back or round trip a place on the
// way is as close to the leg out as the leg back, and a new stop shouldn't
// jump ahead of one already added.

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

/// Where `p` is along `line` ([[lon, lat], …], the drawn route): metres along
/// to the nearest point on it, and metres off it. Flat-earth per segment,
/// fine at these sizes.
export function alongLine(line, p) {
  const rad = Math.PI / 180, k = 6371000 * rad, cos = Math.cos(p.lat * rad);
  const xy = ([lon, lat]) => [lon * k * cos, lat * k];
  const [px, py] = xy([p.lon, p.lat]);
  let walked = 0, best = { along: 0, off: Infinity };
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = xy(line[i]), [bx, by] = xy(line[i + 1]);
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy, len = Math.sqrt(len2);
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const off = Math.hypot(ax + t * dx - px, ay + t * dy - py);
    if (off < best.off) best = { along: walked + t * len, off };
    walked += len;
  }
  return best;
}

/// The index in `waypoints` for `p`: within NEAR_LINE of the drawn `line`,
/// after every point before it along the route; further off, or with no
/// line yet, the least added distance (bestSlot). → { index, guess }: guess
/// when it went by distance (the order tip's cue).
export function insertionIndex({ start, waypoints, end, line }, p) {
  if (Array.isArray(line) && line.length >= 2) {
    const at = alongLine(line, p);
    if (at.off <= NEAR_LINE) {
      let index = 0;
      waypoints.forEach((w, k) => { if (alongLine(line, w).along <= at.along) index = k + 1; });
      return { index, guess: false };
    }
  }
  return { index: bestSlot({ start, waypoints, end }, p), guess: true };
}
