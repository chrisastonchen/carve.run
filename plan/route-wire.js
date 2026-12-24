// The route as the apps store it, made in the browser: the `routes` row
// and its payload (the app's Codable `Route`, field for field), the share
// token, and the files and links a planner brings in. No DOM and no
// network here, so scripts/plan-tests can run it under node.
//
// The payload has to read in every live build. Builds up to 1.3.2 stop on
// a route with more than 30 waypoints, so `waypoints` keeps at most 30
// (every stop, markers spread between) and the full list rides beside it
// as `allWaypoints`, which those builds skip (docs/Share-Links.md, "More
// than 30 waypoints"; iOS RouteWire, Android WireRoute).

/// Route.maxIntermediateWaypoints.
export const MAX_WAYPOINTS = 100;
/// Route.olderBuildsWaypointLimit.
export const OLDER_BUILDS_WAYPOINT_LIMIT = 30;
/// Route.maxStops.
export const MAX_STOPS = 10;
/// Route.mostNameCharacters, Waypoint.mostLabelCharacters.
export const MOST_NAME_CHARACTERS = 120;
/// A route's note, as the app's Route.mostNoteCharacters.
export const MOST_NOTE_CHARACTERS = 280;
export const MOST_LABEL_CHARACTERS = 80;

/// RouteShareCodec.tokenAlphabet: no 0/O or 1/l/I, so a link read aloud or
/// typed from paper survives.
export const TOKEN_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
export const TOKEN_LENGTH = 10;

/// Seconds between 1970 and 2001: Swift's JSONEncoder writes a Date as
/// seconds since 2001-01-01, and the apps read nothing else.
const APPLE_EPOCH_OFFSET = 978307200;

export function appleDate(ms = Date.now()) {
  return ms / 1000 - APPLE_EPOCH_OFFSET;
}

/// A share token as the apps mint one: ten characters, uniform over the
/// alphabet (bytes past the last whole multiple are drawn again).
export function newShareToken(randomBytes) {
  const n = TOKEN_ALPHABET.length;
  const ceiling = 256 - (256 % n);
  let token = "";
  while (token.length < TOKEN_LENGTH) {
    for (const byte of randomBytes(16)) {
      if (byte < ceiling && token.length < TOKEN_LENGTH) token += TOKEN_ALPHABET[byte % n];
    }
  }
  return token;
}

/// An uppercase UUID, as Swift's UUID encodes.
export function newUUID(randomUUID) {
  return randomUUID().toUpperCase();
}

export function clip(text, most) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  return trimmed ? Array.from(trimmed).slice(0, most).join("") : null;
}

/// Route.thinned: every stop kept (up to the limit), markers picked evenly
/// for the slots left, order renumbered from 0.
export function thinned(waypoints, limit) {
  if (waypoints.length <= limit) return waypoints;
  const stops = waypoints.map((w, i) => (w.type === "stop" ? i : -1)).filter((i) => i >= 0).slice(0, limit);
  const markers = waypoints.map((w, i) => (w.type !== "stop" ? i : -1)).filter((i) => i >= 0);
  const slots = limit - stops.length;
  const picked = [];
  for (let k = 0; k < slots; k++) picked.push(markers[Math.floor(((k + 0.5) * markers.length) / slots)]);
  const kept = new Set([...stops, ...picked]);
  return waypoints.filter((_, i) => kept.has(i)).map((w, order) => ({ ...w, order }));
}

const coordinate = (p) => ({ latitude: p.lat, longitude: p.lon });

/// The waypoint as Waypoint encodes: no nil keys.
function wireWaypoint(w, order) {
  const out = { id: w.id, order, location: coordinate(w), type: w.type === "stop" ? "stop" : "marker" };
  const label = clip(w.label, MOST_LABEL_CHARACTERS);
  if (label) out.label = label;
  if (w.type === "stop" && Number.isInteger(w.stayMinutes) && w.stayMinutes > 0) out.stayMinutes = w.stayMinutes;
  return out;
}

/// The road style as Route stores it: Balanced is its own key so builds
/// up to 15 read it as Scenic instead of failing to decode the route.
function styleKeys(style) {
  if (style === "balanced") return { balancesRoads: true };
  if (style === "shortest") return { routingPreference: "shortest" };
  if (style === "scenic") return { routingPreference: "scenic" };
  return {};
}

/// Metres between two [lon, lat] points (haversine).
function metresBetween([lon1, lat1], [lon2, lat2]) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/// Each leg's planned drive time in seconds, for the pre-run report (App
/// Dev's, 11/9): legs run from the start through each stop (not markers),
/// in order, to the end (the start again on a loop), as
/// drive_prerun_timings counts them. The route's time is shared out by
/// distance along its road; time at stops isn't in it. Null without a road
/// or a time.
export function legDurationsSeconds(plan) {
  const line = plan?.path?.geometry;
  const total = plan?.path?.durationSeconds;
  if (!Array.isArray(line) || line.length < 2 || !(total > 0)) return null;
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + metresBetween(line[i - 1], line[i]));
  const length = along[along.length - 1];
  if (!(length > 0)) return null;
  // Each stop at its nearest point on the road after the one before: the
  // first pass within 150 m, else the nearest of what's left.
  const cuts = [0];
  let from = 0;
  for (const s of (plan.waypoints || []).filter((w) => w.type === "stop")) {
    let best = -1, bestD = Infinity;
    for (let i = from; i < line.length; i++) {
      const d = metresBetween(line[i], [s.lon, s.lat]);
      if (d < bestD) { best = i; bestD = d; }
      if (bestD <= 150 && d > 400) break;
    }
    if (best < 0) continue;
    cuts.push(along[best]);
    from = best;
  }
  cuts.push(length);
  const legs = [];
  for (let i = 1; i < cuts.length; i++) legs.push(Math.round(((cuts[i] - cuts[i - 1]) / length) * total));
  return legs;
}

/// PolylineSimplifier's limit: of a longer line, both apps keep only every
/// Nth point before they draw it, and cut its corners.
export const MOST_LINE_POINTS = 2048;
/// How far off the full line, in metres, the saved one may be.
const MOST_OFF = 3;
/// A straight needs no points between its ends, but readers go by a line's
/// nearest point, and the apps take 1,000 m without one for a jump: that many
/// metres without a point count as one metre off.
const GAP_AS_OFF = 100;
/// All of the road this near (metres) a turn, a stop or a waypoint is kept,
/// and at the line's ends: what's said is worked out from it.
const KEEP_NEAR = 45, KEEP_ENDS = 60;

/// The line a route is saved with: `line` itself up to MOST_LINE_POINTS,
/// else about that many of its own points, the ones that hold its shape
/// (Douglas-Peucker, the furthest off first), with all of it near `places`
/// ([lon, lat]). `line` itself too when those can't stay within MOST_OFF.
export function savedLine(line, places = []) {
  const n = line.length;
  if (n <= MOST_LINE_POINTS) return line;
  // The apps know a line they've drawn by its route and its number of points,
  // so that still has to change when the line does: up to 255 fewer, by what's
  // in the line. The same line always gets the same number.
  const most = MOST_LINE_POINTS - (hashOf(line) % 256);
  const along = new Float64Array(n);
  for (let i = 1; i < n; i++) along[i] = along[i - 1] + metresBetween(line[i - 1], line[i]);
  // A road driven again keeps the same points each time: what's on it is found
  // on the first pass, as on the full line, not on whichever has a point nearer.
  const passes = new Map();
  line.forEach((p, i) => { const key = `${p}`, there = passes.get(key); if (there) there.push(i); else passes.set(key, [i]); });
  const passesOf = (i) => passes.get(`${line[i]}`);
  const keep = new Uint8Array(n);
  for (const i of nearPlaces(line, along, places)) for (const j of passesOf(i)) keep[j] = 1;
  const open = [];
  const add = (a, b) => { if (b - a > 1) open.push(stretch(line, along, a, b)); };
  let kept = 1;
  for (let a = 0, b = 1; b < n; b++) if (keep[b]) { add(a, b); a = b; kept++; }
  while (open.length) {
    const worst = open.reduce((x, y) => (y.need > x.need ? y : x)), next = passesOf(worst.at).filter((i) => !keep[i]);
    // A line that needs those points for its shape has them.
    if (kept + next.length > (worst.off > MOST_OFF ? MOST_LINE_POINTS : most)) break;
    for (const i of next) {
      const k = open.findIndex((s) => s.a < i && i < s.b), [{ a, b }] = open.splice(k, 1);
      keep[i] = 1;
      kept++;
      add(a, i);
      add(i, b);
    }
  }
  if (kept > MOST_LINE_POINTS || open.some((s) => s.off > MOST_OFF)) return line;
  return line.filter((_, i) => keep[i]);
}

/// A number for what's in a line: any point moved, added or gone changes it (FNV-1a).
function hashOf(line) {
  let h = 2166136261;
  for (const p of line) for (const v of p) h = Math.imul(h ^ Math.round(v * 1e6), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

const METRES_A_DEGREE = (Math.PI / 180) * 6371008.8;
const metresEast = (lat) => METRES_A_DEGREE * Math.cos((lat * Math.PI) / 180);

/// The points of a line kept whatever its shape: its ends' and its places'.
function nearPlaces(line, along, places) {
  const near = [], length = along[line.length - 1];
  for (let i = 0; i < line.length; i++) if (along[i] <= KEEP_ENDS || length - along[i] <= KEEP_ENDS) near.push(i);
  for (const [lon, lat] of places) {
    const k = metresEast(lat);
    // A place off the road has no points that near: the nearest, each time the road goes by.
    let best = -1, bestD = Infinity;
    for (let i = 0; i < line.length; i++) {
      const x = (line[i][0] - lon) * k, y = (line[i][1] - lat) * METRES_A_DEGREE, d = Math.sqrt(x * x + y * y);
      if (d <= KEEP_NEAR) near.push(i);
      if (d < bestD) { best = i; bestD = d; }
      else if (d > 400 && bestD <= 150) { near.push(best); best = -1; bestD = Infinity; }
    }
    if (best >= 0) near.push(best);
  }
  return near;
}

/// The points between a and b of a line against the straight from one to the
/// other: how far `off` it they get, and `at` which the next point goes: that
/// one, or the one halfway when the gap is worse (`need`; a corner more than
/// MOST_OFF off comes before any gap).
function stretch(line, along, a, b) {
  const [ax, ay] = line[a], k = metresEast(ay), bx = (line[b][0] - ax) * k, by = (line[b][1] - ay) * METRES_A_DEGREE, long = bx * bx + by * by;
  const half = (along[a] + along[b]) / 2;
  let worst = -1, corner = a, middle = a + 1;
  for (let i = a + 1; i < b; i++) {
    const x = (line[i][0] - ax) * k, y = (line[i][1] - ay) * METRES_A_DEGREE, t = long ? Math.max(0, Math.min(1, (x * bx + y * by) / long)) : 0;
    const d = (x - t * bx) ** 2 + (y - t * by) ** 2;
    if (d > worst) { worst = d; corner = i; }
    if (Math.abs(along[i] - half) < Math.abs(along[middle] - half)) middle = i;
  }
  const off = Math.sqrt(worst), gap = Math.min(MOST_OFF, (along[b] - along[a]) / GAP_AS_OFF);
  return { a, b, off, need: Math.max(off, gap), at: gap > off ? middle : corner };
}

/// Where a plan's saved line is kept whole: its turns, stops and waypoints.
const linePlaces = (plan) => [
  ...(plan.path.instructions || []).map((t) => [t.location?.longitude, t.location?.latitude]),
  ...[plan.start, plan.end, ...plan.waypoints].map((p) => [p?.lon, p?.lat]),
].filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat));

const sameId = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();

/// A place's plain name for "meet at" (DevOps, 11/9): the label's first
/// part, without the address after it or a search's lead-in ("Pet
/// Friendly", "Budget"…). "" when there's none.
export function plainName(label) {
  const first = String(label || "").split(",")[0].trim();
  return clip(first.replace(/^(?:(?:pet|dog|kid|family)[- ]friendly|budget|luxury)\s+/i, "").trim(), MOST_LABEL_CHARACTERS) || "";
}

/// The Route payload. `plan` is the page's own state:
///   { id, token, createdAt, name, start, end, waypoints:[{id,lat,lon,type,label,stayMinutes}],
///     trip: "oneWay"|"roundTrip"|"outAndBack", style, path:{geometry:[[lon,lat]],instructions,distanceMeters,durationSeconds,savedAs?},
///     elevationProfile?, blurb? }
export function routePayload(plan, now = appleDate()) {
  const all = plan.waypoints.slice(0, MAX_WAYPOINTS).map(wireWaypoint);
  const loops = plan.trip === "roundTrip" || plan.trip === "outAndBack";
  const end = loops ? plan.start : plan.end;
  const payload = {
    // What the planner doesn't make but a route it edits had: its photo, its maker.
    ...(plan.kept && typeof plan.kept === "object" ? plan.kept : {}),
    id: plan.id,
    name: clip(plan.name, MOST_NAME_CHARACTERS) || "Untitled drive",
    start: coordinate(plan.start),
    end: coordinate(end),
    waypoints: thinned(all, OLDER_BUILDS_WAYPOINT_LIMIT),
    // Everything else here is worked out from the full line. A route's own line
    // from its last save goes back as it was: another, however near, tells a
    // club drive's drivers "The route changed." (0060).
    pathGeometry: (sameId(plan.path.savedAs, plan.id) ? plan.path.geometry : savedLine(plan.path.geometry, linePlaces(plan))).map(([lon, lat]) => ({ latitude: lat, longitude: lon })),
    turnInstructions: plan.path.instructions,
    pathDistanceMeters: plan.path.distanceMeters,
    pathDurationSeconds: plan.path.durationSeconds,
    createdAt: plan.createdAt,
    updatedAt: now,
    shareToken: plan.token,
    ...styleKeys(plan.style),
  };
  // No route note any more (Chris, 11/30: deleted, and stripped from every
  // save; the server's routes_strip_note too). The planner's leave time is
  // private (the user, 11/8: Free doesn't schedule drives), so it never
  // goes in the route; a Route.leaveAt the app set comes through untouched
  // with the rest of `kept`.
  delete payload.note;
  delete payload.notes;
  // Roads it keeps off, in the app's RouteAvoid order; none is no key (Route.avoids nil).
  const avoids = ["tolls", "unpaved", "ferries"].filter((a) => (plan.avoids || []).includes(a));
  if (avoids.length) payload.avoids = avoids;
  else delete payload.avoids;
  if (loops) payload.tripType = "roundtrip";
  if (plan.trip === "outAndBack" && all.length > 0) payload.returnsSameWay = true;
  if (plan.elevationProfile) payload.elevationProfile = plan.elevationProfile;
  if (plan.blurb) payload.blurb = plan.blurb;
  if (all.length > OLDER_BUILDS_WAYPOINT_LIMIT) payload.allWaypoints = all;
  // The planned time of each leg (DevOps, 11/9), for the pre-run report;
  // the apps skip keys they don't know.
  // The start's plain name: route_drive's "meet at" on the drive's link.
  const startName = plainName(plan.start?.label);
  if (startName) payload.startName = startName;
  else delete payload.startName;
  // And the end's: a drive day's title on Share, "Clayton → Bridgeport" (Chris, 11/10).
  const endName = plan.end ? plainName(plan.end.label) : "";
  if (endName) payload.endName = endName;
  else delete payload.endName;
  const legs = legDurationsSeconds(plan);
  if (legs) payload.legDurationsSeconds = legs;
  else delete payload.legDurationsSeconds;
  return payload;
}

/// A drive day's route copied for a duplicated drive (Chris, 11/10): the
/// same route, a new one owned by `ownerId`, with its own id and link, so
/// the original drive's links never change. → { row, payload }, or null
/// when the payload hasn't what a saved route needs. `copiedFrom`: the
/// source's id, kept on the row (0154) so Saved folds the copy into it.
export function routeCopy(source, { id, token, ownerId, copiedFrom = null, now = Date.now() }) {
  if (!source?.start || !source?.end || !Array.isArray(source.pathGeometry) || source.pathGeometry.length < 2) return null;
  const payload = JSON.parse(JSON.stringify(source));
  // No route note travels (Chris, 11/30).
  delete payload.note;
  delete payload.notes;
  payload.id = id.toUpperCase();
  payload.shareToken = token;
  payload.createdAt = payload.updatedAt = appleDate(now);
  payload.waypoints ||= [];
  const row = routeRow({ id }, ownerId, payload);
  if (copiedFrom) row.copied_from = String(copiedFrom).toLowerCase();
  return { row, payload };
}

/// The `routes` row the app pushes (SupabaseRoutes.swift RemoteRoutePush):
/// the bbox covers the chain and the frozen road, ids are lowercase.
export function routeRow(plan, ownerId, payload) {
  const points = [payload.start, ...payload.waypoints.map((w) => w.location), payload.end, ...payload.pathGeometry];
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  return {
    id: plan.id.toLowerCase(),
    owner_id: ownerId.toLowerCase(),
    name: payload.name,
    visibility: "private",
    start_lat: payload.start.latitude,
    start_lon: payload.start.longitude,
    end_lat: payload.end.latitude,
    end_lon: payload.end.longitude,
    min_lat: Math.min(...lats),
    min_lon: Math.min(...lons),
    max_lat: Math.max(...lats),
    max_lon: Math.max(...lons),
    distance_meters: payload.pathDistanceMeters,
    duration_seconds: payload.pathDurationSeconds,
    stop_count: (payload.allWaypoints || payload.waypoints).filter((w) => w.type === "stop").length,
    origin_route_id: null,
    payload,
  };
}

/// Letters for stops (A, B, … Z, AA), numbers for waypoints, in route
/// order: the app's own labels.
export function markerLabels(waypoints) {
  let stops = 0;
  let markers = 0;
  return waypoints.map((w) => {
    if (w.type === "stop") {
      let n = stops++;
      let label = "";
      do {
        label = String.fromCharCode(65 + (n % 26)) + label;
        n = Math.floor(n / 26) - 1;
      } while (n >= 0);
      return label;
    }
    markers += 1;
    return String(markers);
  });
}

/// Miles where people drive in miles; kilometres everywhere else.
const MILES_REGIONS = new Set(["US", "GB", "LR", "MM"]);
export function usesMiles(locale) {
  const region = (locale || "").split(/[-_]/)[1]?.toUpperCase();
  return region ? MILES_REGIONS.has(region) : (locale || "").toLowerCase().startsWith("en");
}

export function formatDistance(meters, miles) {
  const value = miles ? meters / 1609.344 : meters / 1000;
  return { value: value >= 100 ? value.toFixed(0) : value.toFixed(1), unit: miles ? "miles" : "km" };
}

/// A route's time (Product's E6-4): "42 min" under an hour, "9h 24m" / "1h" from one.
export function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/// A stop's stay, as the stop's timer lists it (unchanged by E6-4): "2 hr", "1 hr 30".
export function stayDuration(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return minutes < 60 ? `${minutes} min` : m ? `${h} hr ${m}` : `${h} hr`;
}

/// Where a link points, read the way the apps' importer reads it.
export function linkKind(text) {
  const raw = (text || "").trim();
  if (!raw) return null;
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const is = (domain) => host === domain || host.endsWith(`.${domain}`);
  if (is("ridewithgps.com") || is("rwgps.com")) {
    const parts = url.pathname.split("/").filter(Boolean);
    const at = parts.findIndex((p) => p === "routes" || p === "trips");
    const id = at >= 0 ? parseInt((parts[at + 1] || "").split(".")[0], 10) : NaN;
    if (!(id > 0)) return { kind: "unknown" };
    return { kind: "rwgps", ref: { kind: parts[at], id, privacyCode: url.searchParams.get("privacy_code") || undefined } };
  }
  if (is("carve.run")) {
    const parts = url.pathname.split("/").filter(Boolean);
    const token = parts[0] === "r" ? parts[1] : parts[0];
    if (token && /^[A-Za-z0-9]{10}$|^[0-9a-f]{32}$/.test(token)) return { kind: "carve", token, data: url.searchParams.get("d") };
    return { kind: "unknown" };
  }
  if (is("google.com") || is("goo.gl") || host === "maps.app.goo.gl") return { kind: "google", url: url.href };
  return { kind: "unknown" };
}

/// A GPX file (1.0 and 1.1), as GPXFile.read: its tracks end to end, or
/// failing those its route points; named waypoints as places. `doc` is a
/// parsed XML Document (DOMParser in the page).
export function readGPX(doc) {
  const root = doc?.documentElement;
  if (!root || root.localName !== "gpx") throw new Error("not-gpx");
  const all = (name) => Array.from(doc.getElementsByTagNameNS("*", name));
  const point = (el) => {
    const lat = parseFloat(el.getAttribute("lat"));
    const lon = parseFloat(el.getAttribute("lon"));
    return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
  };
  const nameOf = (el) => {
    const child = Array.from(el.children).find((c) => c.localName === "name");
    return clip(child?.textContent, MOST_LABEL_CHARACTERS);
  };
  const trackPoints = all("trkpt").map(point).filter(Boolean);
  const routePoints = all("rtept").map((el) => ({ at: point(el), name: nameOf(el) })).filter((p) => p.at);
  const line = trackPoints.length >= 2 ? trackPoints : routePoints.map((p) => p.at);
  if (line.length < 2) throw new Error("no-track");
  const places = all("wpt").map((el) => ({ at: point(el), name: nameOf(el) })).filter((p) => p.at);
  if (trackPoints.length < 2) places.push(...routePoints.filter((p) => p.name));
  const topName = (tag) => {
    const el = all(tag)[0];
    return el ? nameOf(el) : null;
  };
  return {
    name: topName("metadata") || topName("trk") || topName("rte"),
    track: line,
    places: places.map((p) => ({ lon: p.at[0], lat: p.at[1], name: p.name })),
  };
}

/// What a turn's arrow is, from its words: the printed directions and the
/// list draw one per turn.
export function turnKind(text) {
  const t = (text || "").toLowerCase();
  if (/arrive|destination/.test(t)) return "arrive";
  if (/u-turn|turn around|make a u/.test(t)) return "uturn";
  if (/roundabout|rotary/.test(t)) return "roundabout";
  if (/slight left|bear left|keep left/.test(t)) return "keepleft";
  if (/slight right|bear right|keep right/.test(t)) return "keepright";
  if (/sharp left|turn left|\bleft\b/.test(t)) return "left";
  if (/sharp right|turn right|\bright\b/.test(t)) return "right";
  if (/^(head|drive|start)/.test(t)) return "start";
  return "straight";
}
