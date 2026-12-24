// A club drive's route timed again when its day moves (Chris, 12/23): the
// planner times a day's route at the day's leave (v49), so a new date or
// leave time makes its time an old one. The road never changes here: the
// planner is asked for the time along the line the route has, and its answer
// counts only when it's that road. Pure; app-new-drive-routes.js saves it.
import { appleDate } from "/plan/route-wire.js?v=11";

const R = 6371008.8, RAD = Math.PI / 180;
const metres = (a, b) => Math.hypot((b.latitude - a.latitude) * RAD, (b.longitude - a.longitude) * RAD * Math.cos(((a.latitude + b.latitude) / 2) * RAD)) * R;
/// How far along the line each of its points is.
function along(line) {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + metres(line[i - 1], line[i]));
  return out;
}

/// Points on the line, evenly spread by distance: `count` of them between its ends. `own`: only the line's own points
/// (one between two of them can be off the road on a bend).
function spread(line, count, own = false) {
  const at = along(line), length = at.at(-1), out = [];
  let i = 0;
  for (let k = 1; k <= count; k++) {
    const want = (length * k) / (count + 1);
    while (i < line.length - 2 && at[i + 1] < want) i++;
    const part = at[i + 1] > at[i] ? (want - at[i]) / (at[i + 1] - at[i]) : 0, mix = (key) => line[i][key] + (line[i + 1][key] - line[i][key]) * part;
    out.push(own ? line[part < 0.5 ? i : i + 1] : { latitude: mix("latitude"), longitude: mix("longitude") });
  }
  return out;
}

/// How far a point is from the line.
function off(p, line) {
  const kx = RAD * R * Math.cos(p.latitude * RAD), ky = RAD * R;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1].longitude - p.longitude) * kx, ay = (line[i - 1].latitude - p.latitude) * ky;
    const dx = (line[i].longitude - line[i - 1].longitude) * kx, dy = (line[i].latitude - line[i - 1].latitude) * ky;
    const part = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + part * dx, ay + part * dy));
  }
  return best;
}

const at = (p) => ({ lat: p.latitude, lon: p.longitude });
/// What the planner's asked for a route's time at `leave` ({ date, time, zone }), one try after another until a road
/// comes back that is the route's (sameRoad). First as the route was planned; then along its own line, through points
/// of it close enough that the road between them is the same one, twice, with other points. None without a line.
/// Each is made when it's asked for.
export function* timeAsks(payload, leave) {
  const line = payload?.pathGeometry;
  if (!Array.isArray(line) || line.length < 2) return;
  const avoids = Array.isArray(payload.avoids) ? payload.avoids : [];
  const held = (count) => {
    const waypoints = spread(line, count, true).map(at);
    return { start: at(line[0]), end: at(line.at(-1)), waypoints, waypointTypes: waypoints.map(() => "marker"), style: "shortest", trip: "oneWay", avoids, leave };
  };
  const count = Math.min(44, Math.max(4, Math.ceil((payload.pathDistanceMeters || 0) / 4000)));
  const all = payload.allWaypoints?.length > (payload.waypoints?.length || 0) ? payload.allWaypoints : payload.waypoints || [], loops = payload.tripType === "roundtrip";
  if (payload.start && payload.end && (!loops || all.length)) yield {
    start: at(payload.start), end: at(loops ? payload.start : payload.end), waypoints: all.map((w) => at(w.location)), waypointTypes: all.map((w) => (w.type === "stop" ? "stop" : "marker")),
    style: payload.balancesRoads ? "balanced" : payload.routingPreference || "scenic", trip: !loops ? "oneWay" : payload.returnsSameWay ? "outAndBack" : "roundTrip", avoids, leave,
  };
  yield held(count);
  yield held(count + 5);
}

/// The planner's road is the route's own: as long (within 1%), and along its line all the way.
export function sameRoad(payload, path) {
  const line = payload?.pathGeometry, length = payload?.pathDistanceMeters;
  if (!(length > 0) || !(path?.durationSeconds > 0) || !(path.geometry?.length > 1) || Math.abs(path.distanceMeters - length) > Math.max(100, length * 0.01)) return false;
  const other = path.geometry.map(([longitude, latitude]) => ({ latitude, longitude }));
  return spread(other, 40).every((p) => off(p, line) <= 200);
}

/// The route with its new time, its stops' shares of it (legDurationsSeconds) in step; null when it's the same within a minute.
export function withTime(payload, seconds, now = appleDate()) {
  const old = payload.pathDurationSeconds;
  if (!(seconds > 0) || Math.abs(seconds - (old || 0)) < 60) return null;
  const next = { ...payload, pathDurationSeconds: seconds, updatedAt: now };
  if (old > 0 && Array.isArray(payload.legDurationsSeconds)) next.legDurationsSeconds = payload.legDurationsSeconds.map((s) => Math.round((s * seconds) / old));
  else delete next.legDurationsSeconds;
  return next;
}
