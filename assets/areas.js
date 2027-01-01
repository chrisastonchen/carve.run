// A state, city, county or region searched for opens Explore's map on all of
// it (Chris, 2027-01-01), where an address, a business or a point still opens
// the planner. Which one it is comes from the place search's own `kind`
// (Mapbox's feature_type, passed on by the planner function), never from the
// name; without a kind nothing is an area. The area is in Explore's address,
// so a link to it opens the same thing. Node-safe
// (scripts/plan-tests/areas.test.mjs).

const KINDS = new Set(["region", "district", "place", "locality"]); // the Android app's isArea()
const fold = (text) => String(text ?? "").normalize("NFKD").replace(/[\p{M}'’]/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ");
export const same = (a, b) => fold(a) === fold(b);

export const isArea = (place) => KINDS.has(place?.kind);
/// A state or province: its routes are the ones in it. Anything smaller has the ones nearby.
export const isState = (area) => area?.kind === "region";
/// Somewhere to drive to. The middle of a state isn't.
export const isTown = (area) => area?.kind === "place" || area?.kind === "locality";

// Islands far out to sea are in these ones' boxes (Midway, Macquarie, Lord Howe): the part with the roads.
const TRIMMED = { "new south wales": [140.9, -37.6, 153.7, -28.1], hawaii: [-160.3, 18.8, -154.7, 22.3], tasmania: [143.7, -43.8, 148.6, -39.5] };

const isAt = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;
const isBox = (b) => Array.isArray(b) && b.length === 4 && isAt(b[1], b[0]) && isAt(b[3], b[2]) && b[0] < b[2] && b[1] < b[3];

// ── In the address ──
/// Explore on a place the search found; "" when it isn't an area, or where it is isn't known yet.
export function areaHref(place) {
  if (!isArea(place) || !isAt(place.lat, place.lon)) return "";
  const within = String(place.address || "").split(",")[0].trim();
  const q = new URLSearchParams({ area: place.name, kind: place.kind, at: `${place.lat},${place.lon}` });
  if (place.kind !== "region" && within && !same(within, place.name)) q.set("in", within);
  if (isBox(place.box)) q.set("box", place.box.join(","));
  return `/drives/?${q}`.replaceAll("%2C", ",");
}
/// The area an address names: { name, kind, lat, lon, in, box }, or null for anything that isn't one.
export function areaFrom(search) {
  const q = new URLSearchParams(search);
  const numbers = (key) => (q.get(key) || "").split(",").map((n) => (n.trim() ? Number(n) : NaN));
  const name = (q.get("area") || "").trim().slice(0, 80);
  const [lat, lon] = numbers("at");
  const area = { name, kind: q.get("kind"), lat, lon, in: (q.get("in") || "").trim().slice(0, 80), box: null };
  if (!name || !isArea(area) || !isAt(lat, lon)) return null;
  const box = numbers("box");
  if (isBox(box)) area.box = (isState(area) && TRIMMED[fold(name)]) || box;
  return area;
}
/// "Portland, Maine": what the search field says.
export const fullName = (area) => [area.name, area.in].filter(Boolean).join(", ");

// ── What's in it ──
export const NEAR_KM = 64; // 40 miles, about an hour's drive: what /search/ calls near a town
const ABBR = Object.fromEntries("Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY"
  .split(",").map((s) => [fold(s.slice(0, -3)), s.slice(-2)]));
const last = (text) => String(text || "").split(",").at(-1).trim();
/// The states a route's place names: "Blue Ridge, Virginia and West Virginia" is in both, "Southern Vermont" and "Florida Keys" in Vermont and Florida.
/// Never a plain "West": West Virginia isn't Virginia.
const PART = /^((north|south)(ern|east|west)|eastern|western|central|south) | (gulf )?coast$| keys$/g;
const states = (place) => [last(place), ...last(place).split(" and ")].flatMap((s) => [fold(s), fold(s).replace(PART, "")]);

/// Kilometres from { lat, lon } to the nearest point of a line of [lon, lat]s, on a flat map around it.
export function lineKm(line, at) {
  const k = Math.cos(at.lat * Math.PI / 180) * 111.32;
  const flat = line.map(([x, y]) => [(((x - at.lon + 540) % 360) - 180) * k, (y - at.lat) * 110.54]);
  let best = flat.length ? Math.hypot(...flat[0]) : Infinity;
  for (let i = 1; i < flat.length; i++) {
    const [[ax, ay], [bx, by]] = [flat[i - 1], flat[i]];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
const inBox = (b, lon, lat) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

/// A route is in a state its place names; in a county it touches; near a town it comes
/// within 40 miles of (the search has "Bay Area" as a town: one in its box counts too).
export function hasRoute(area, { place, line }) {
  if (isState(area)) return states(place).includes(fold(area.name));
  const touches = !!area.box && line.some(([x, y]) => inBox(area.box, x, y));
  return touches || (!(area.kind === "district" && area.box) && lineKm(line, area) <= NEAR_KM);
}
/// An event, by its "Lafayette, CO" in a US state; by where it is otherwise.
export function hasEvent(area, event) {
  const code = isState(area) && ABBR[fold(area.name)];
  if (code && /^[A-Z]{2}$/.test(last(event.locality))) return last(event.locality) === code;
  if (area.box && (!isTown(area) || inBox(area.box, event.lon, event.lat))) return inBox(area.box, event.lon, event.lat);
  return lineKm([[event.lon, event.lat]], area) <= NEAR_KM;
}
/// What the map shows: all of a state or county; a town with the hour around it.
export function frameOf(area) {
  if (!isTown(area) && area.box) return area.box;
  const up = NEAR_KM / 110.54, across = NEAR_KM / (111.32 * Math.cos(area.lat * Math.PI / 180));
  const b = area.box || [180, 90, -180, -90];
  return [Math.min(b[0], area.lon - across), Math.min(b[1], area.lat - up), Math.max(b[2], area.lon + across), Math.max(b[3], area.lat + up)];
}

// ── What it's called ──
export const where = (area) => `${isState(area) ? "in" : "near"} ${area.name}`;
/// The list's heading: "41 Routes in Colorado", "No routes near Dodge City yet", "Nothing near Dodge City yet".
export const heading = (area, routes, events) => (routes ? `${routes} ${routes === 1 ? "Route" : "Routes"} ${where(area)}` : `${events ? "No routes" : "Nothing"} ${where(area)} yet`);
