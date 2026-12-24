/// A route's time (Product's E6-4; as time-words.js driveTime): "42 min",
/// from an hour "9h 24m" / "1h".
const driveTime = (minutes) => { const m = Math.max(0, Math.round(Number(minutes) || 0)); return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`; };
// carve.run/saved/'s words (Chris, 11/13): the routes this account made or
// saved, grouped, and the events it set reminders for. Pure, for the tests
// (scripts/plan-tests/saved-words.test.mjs).

/// The groups, in order, with their headings.
export const GROUPS = [
  { key: "club", title: "For your club" },
  { key: "mine", title: "Your routes" },
  { key: "carve", title: "From Carve" },
  { key: "links", title: "Saved from links" },
];

/// Which group a route is in. `route`: a routes row as /saved/ reads it
/// ({ id, opened: payload.shareToken, follows: payload.followsShareToken }).
/// `club`: the ids of the routes on this account's clubs' drives.
/// `catalog`: Carve's guides by share token (drives/tokens.json).
export function groupOf(route, club = new Set(), catalog = {}) {
  if (club.has(route.id)) return "club";
  if ([route.opened, route.follows].some((t) => t && catalog[t])) return "carve";
  if (route.follows) return "links";
  return "mine";
}

/// The routes in their groups, each group newest first as they came:
/// [{ key, title, routes }], empty groups left out.
export function savedGroups(routes = [], club = new Set(), catalog = {}) {
  const by = new Map(GROUPS.map((g) => [g.key, []]));
  for (const r of routes) by.get(groupOf(r, club, catalog)).push(r);
  return GROUPS.map((g) => ({ ...g, routes: by.get(g.key) })).filter((g) => g.routes.length);
}

// ── club drives (Chris via DevOps, 11/29: Saved showed a drive's copy of a
// route beside the route it was copied from, both "PCH Fun Run") ──

/// The day ("YYYY-MM-DD") `at` is, on this device.
export const dayOf = (at = new Date()) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

/// The rows with each club drive's copy folded into the route it was copied
/// from, when both are this account's. `onDrives`: routes_drives() (0154),
/// [{ route_id, via, copy_id, drive, club }]. → { routes, drives }, drives:
/// route id → its drives, the drive it's next on first (the soonest not
/// over), then the latest gone. A copy whose source isn't listed keeps its row.
export function foldCopies(routes = [], onDrives = [], today = dayOf()) {
  const ids = new Set(routes.map((r) => r.id));
  const folded = new Set(onDrives.filter((x) => x.via === "copy" && ids.has(x.route_id) && x.copy_id !== x.route_id).map((x) => x.copy_id));
  const drives = new Map();
  for (const x of onDrives) {
    if (!x?.drive?.id || !ids.has(x.route_id)) continue;
    const list = drives.get(x.route_id) || [];
    if (!list.some((d) => d.drive.id === x.drive.id)) list.push(x);
    drives.set(x.route_id, list);
  }
  const ahead = (x) => (x.drive.last_day || x.drive.first_day || "") >= today;
  for (const list of drives.values()) {
    list.sort((a, b) => (ahead(b) - ahead(a)) || (ahead(a)
      ? String(a.drive.first_day).localeCompare(String(b.drive.first_day))
      : String(b.drive.first_day).localeCompare(String(a.drive.first_day))));
  }
  return { routes: routes.filter((r) => !folded.has(r.id)), drives };
}

/// "Part of PCH Fun Run · Dec 12" (Chris, 11/30: these words); the year
/// when it isn't this one. `day`: the drive's day this route is (day_date).
export function partOf(drive, today = dayOf(), day = null) {
  const [y, m, d] = String(day || drive?.first_day || "").split("-").map(Number);
  if (!drive?.name) return "";
  if (!y) return `Part of ${drive.name}`;
  const date = new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(String(y) === today.slice(0, 4) ? {} : { year: "numeric" }) });
  return `Part of ${drive.name} · ${date}`;
}

/// A route's line: "98 mi · 2 h 03 min · 2 stops".
export function routeLine(route, miles = true) {
  const m = Number(route?.distance_meters) || 0;
  const s = Number(route?.duration_seconds) || 0;
  const stops = Number(route?.stop_count) || 0;
  const min = Math.round(s / 60);
  return [
    m ? (miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`) : "",
    s ? driveTime(min) : "", // E6-4
    stops ? `${stops} ${stops === 1 ? "stop" : "stops"}` : "",
  ].filter(Boolean).join(" · ");
}

// ── the map (Chris, 11/25: Saved laid out as Explore) ──

/// Where a route's picture comes from, as My Drives shows it: its photo
/// (on Carve's own hosts), else its link's map (the Worker draws it), else
/// none (Explore's sketch stands in).
const PHOTO_HOSTS = ["carve.run", "uvaabajzkzupecemzsug.supabase.co"];
export function pictureOf(route) {
  try {
    const url = new URL(route?.photo?.url);
    if (url.protocol === "https:" && PHOTO_HOSTS.includes(url.hostname)) return url.href;
  } catch {}
  return route?.opened ? `/map/${encodeURIComponent(route.opened)}.png` : null;
}

/// A route's box as [west, south, east, north], from its row's bounds.
export function boxOf(route) {
  const raw = [route?.min_lon, route?.min_lat, route?.max_lon, route?.max_lat];
  if (raw.some((v) => v == null || v === "")) return null;
  const b = raw.map(Number);
  return b.every(Number.isFinite) ? b : null;
}

/// A stored line ({latitude, longitude} points) as at most `most` [lon, lat]
/// points, every nth kept and the last one always.
export function thinLine(points, most = 300) {
  const pts = (Array.isArray(points) ? points : []).filter((p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude));
  const step = Math.max(1, Math.ceil(pts.length / most));
  const out = pts.filter((_, i) => i % step === 0).map((p) => [p.longitude, p.latitude]);
  const last = pts.at(-1);
  if (last && step > 1) out.push([last.longitude, last.latitude]);
  return out;
}

/// The routes whose names have every word typed.
export function matching(routes, query) {
  const words = String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? routes.filter((r) => words.every((w) => String(r.name || "").toLowerCase().includes(w))) : routes;
}
