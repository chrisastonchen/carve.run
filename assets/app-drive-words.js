// A club drive's day in words and figures, as the mockups (Drive page) and the
// 2.0 app say them (Clubs/ClubRoutePage.swift, DrivePageParts.swift,
// AlongTheWayNotes). Nothing here touches a page
// (scripts/plan-tests/app-drive-words.test.mjs).
import { clock, dayWords, distance, inMiles, isoToday, line, othersShown } from "/assets/app-data.js?v=e7a0bda6f4";
import { dayShareLabel } from "/assets/drive-words.js?v=3e0361e00e";

const text = (v) => String(v ?? "").trim();
const same = (a, b) => text(a).toLowerCase() === text(b).toLowerCase();

// ── Who and which day ──
export const isOrganizer = (rd, view) => rd?.role?.kind === "organizer" || ["owner", "admin", "organizer"].includes(view?.role);
export const isMember = (rd, view) => isOrganizer(rd, view) || !!view?.role || view?.album === true;

/// The days with their links: { n, date, token, meet, leave, place, here }.
export function daysOf(rd, view, { token = "", day = 0 } = {}) {
  const from = view?.days?.length ? view.days : rd?.days || [];
  const days = from.map((d, i) => {
    const routes = (d.routes || []).map((r) => r.share_token);
    const own = rd?.days?.[i]?.share_token || null;
    return { n: i + 1, id: d.id || null, date: d.date, token: routes.includes(token) ? token : routes[0] || own, meet: d.meet || "", leave: d.leave || "", place: d.place || null };
  });
  let at = days.findIndex((d) => token && d.token === token);
  if (at < 0) at = (view?.day || day || 0) - 1; // a retired link, or a day with no route yet
  if (at < 0) at = days.findIndex((d) => d.date === rd?.day_date);
  if (at < 0 || at >= days.length) at = 0;
  return days.map((d, i) => ({ ...d, here: i === at }));
}

// ── The head ──
/// "Los Altos Hills to Pescadero", "Loop from Saratoga", or where it meets.
export function between(from, to, place) {
  const [a, b] = [text(from), text(to)];
  if (a && b) return same(a, b) ? `Loop from ${a}` : `${a} to ${b}`;
  return a || text(place) ? `From ${a || text(place)}` : "";
}
export const awayWords = (meters, miles = inMiles()) => (Number.isFinite(meters) ? `${distance(meters, miles)} away` : "");
/// "Meet 8:00 AM · Leave 8:30 AM", in parts: [["Meet", "8:00 AM"], …].
export const times = (day) => [["Meet", clock(day?.meet)], ["Leave", clock(day?.leave)]].filter(([, t]) => t);
export const droveOn = (date) => (date ? `Drove ${dayWords(date)}` : "");
/// "28" over "Miles": distance() without its unit.
export function lengthOf(meters, miles = inMiles()) {
  return Number(meters) > 0 ? [distance(meters, miles).replace(/ \w+$/, ""), miles ? "Miles" : "Kilometers"] : null;
}

/// About this drive, shortened at a word near 125 characters: { short, full };
/// short is empty when it's all there already.
export function aboutWords(value) {
  const full = text(value);
  const flat = full.replace(/\s+/g, " ");
  if (flat.length <= 170 && full.split("\n").length <= 3) return { short: "", full };
  const cut = flat.slice(0, 126);
  return { short: `${cut.slice(0, cut.lastIndexOf(" ") > 60 ? cut.lastIndexOf(" ") : 125).replace(/[\s.,;:!?]+$/, "")}…`, full };
}

// ── A route that isn't shown ──
/// What stands on the locked map: { say: [lines] } or { until }; `foot`: Remind
/// Me has a use. As ClubRouteGate.swift.
export function lockOf(access, club, now = Date.now()) {
  const until = Date.parse(access?.unlocks_at || "");
  switch (access?.state) {
    case "open": return null;
    case "locked": return Number.isFinite(until) && until > now ? { until: access.unlocks_at, foot: true } : { say: ["Route unlocks soon"], foot: true };
    case "hidden": return { say: ["Route Hidden"], sub: "The organizer hides routes once the event ends." };
    case "members_only": return { say: [`Join ${club || "the club"}`, "to see the route"], join: true };
    case "organizers_only": return { say: ["The organizers will", "share the route."], foot: true };
    case "none": return { say: ["No route yet"], sub: "The organizers haven’t added this day’s route." };
    default: return { say: ["The route isn’t available to you yet."] };
  }
}
/// Over the map while drivers can't see the route: an organizer's, or a lead's
/// and sweep's (they see it early). `until` ticks.
export function heldBack(access, role, now = Date.now()) {
  const unlocks = Date.parse(access?.unlocks_at || ""), locks = Date.parse(access?.locks_at || "");
  const waiting = Number.isFinite(unlocks) && now < unlocks;
  const held = waiting || (Number.isFinite(locks) && now >= locks) || access?.audience === "organizers";
  if (!held && !access?.early) return null;
  if (role?.kind === "organizer") return { words: "Hidden from drivers", until: waiting && access.audience !== "organizers" ? access.unlocks_at : "" };
  if (!["lead", "sweep"].includes(role?.kind)) return null;
  return { words: `Early access · you’re ${role.group ? `Group ${role.group}’s` : "a"} ${role.kind}`, until: "" };
}

/// Whether some of its drivers can't open the route now, though whoever is looking may.
export const shutToDrivers = (access, role, now = Date.now()) => !!access?.audience || !!heldBack(access, role, now);

// ── The road (RoadCurvature, CurvesSection.summary) ──
/// Its curves in words, in parts so "twisty" takes the bar's pink. The mockup
/// says "sweeping" where the app says "moderate", and counts in figures.
export function roadWords({ curves, stretches = [] } = {}) {
  if (!curves) return null;
  const sharp = (curves.e || 0) + (curves.f || 0), gentle = (curves.a || 0) + (curves.b || 0);
  const mostly = gentle >= 70 ? "Mostly gentle" : "Mostly sweeping";
  if (stretches.length) {
    if (stretches.reduce((n, [a, b]) => n + b - a, 0) >= 0.6) return ["", "Twisty", " most of the way"];
    return [`${mostly}, with ${stretches.length} `, "twisty", ` stretch${stretches.length === 1 ? "" : "es"}`];
  }
  return [sharp >= 10 ? `Sharp curves on ${sharp}% of it` : `${mostly} curves`, "", ""];
}
/// The bar's 24 shades, 1 to 10, from the measured profile.
export function shades(profile, count = 24) {
  const length = Math.min(count, profile?.length || 0);
  return Array.from({ length }, (_, i) => {
    const piece = profile.slice(Math.floor((i * profile.length) / length), Math.floor(((i + 1) * profile.length) / length));
    return Math.max(1, Math.min(10, Math.round((piece.reduce((a, b) => a + b, 0) / piece.length) * 10)));
  });
}

// ── The forecast ──
/// "Clear, 44–58°" from the hours along the way ({ condition,
/// temperatureCelsius }): the condition most of it has, its coldest and warmest.
export function forecastWords(hours, label, degrees) {
  const good = (hours || []).filter((h) => h && Number.isFinite(h.temperatureCelsius));
  if (!good.length) return null;
  const count = new Map();
  for (const h of good) count.set(h.condition, (count.get(h.condition) || 0) + 1);
  const condition = [...count].sort((a, b) => b[1] - a[1])[0][0];
  const all = good.map((h) => h.temperatureCelsius);
  const [low, high] = [degrees(Math.min(...all)), degrees(Math.max(...all))];
  return { condition, words: `${label(condition)}, ${low === high ? high : `${low.replace("°", "")}–${high}`}` };
}
/// Which of the page's small pictures a condition takes.
export function skyOf(condition) {
  const c = String(condition || "").toLowerCase();
  if (/thunder|storm|hurricane/.test(c)) return "storm";
  if (/snow|flurr|sleet|ice|wintry|blizzard|hail|frigid/.test(c)) return "snow";
  if (/rain|drizzle|shower/.test(c)) return "rain";
  if (/fog|haze|smok|dust/.test(c)) return "fog";
  if (/wind|breez/.test(c)) return "wind";
  return /cloud/.test(c) ? "cloud" : "sun";
}

// ── Along the way ──
const R = 6371008.8, RAD = Math.PI / 180;
export function metersBetween(a, b) {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/// The route's line: { points: [[lon, lat]], along: [meters], total, at(lat, lon) }.
export function lineOf(payload) {
  const points = (payload?.pathGeometry || []).filter((c) => Number.isFinite(c?.latitude) && Number.isFinite(c?.longitude)).map((c) => [c.longitude, c.latitude]);
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + metersBetween({ lon: points[i - 1][0], lat: points[i - 1][1] }, { lon: points[i][0], lat: points[i][1] }));
  const at = (lat, lon) => {
    let best = Infinity, meters = 0;
    points.forEach(([x, y], i) => { const d = metersBetween({ lat: y, lon: x }, { lat, lon }); if (d < best) { best = d; meters = along[i]; } });
    return meters;
  };
  return { points, along, total: along.at(-1) || 0, at };
}
/// "Mile 17" ("Km 27").
export const mileWords = (meters, miles = inMiles()) => (miles ? `Mile ${Math.round(meters / 1609.344)}` : `Km ${Math.round(meters / 1000)}`);
export const lettered = (n) => { let out = ""; for (let i = n; i >= 0; i = Math.floor(i / 26) - 1) out = String.fromCharCode(65 + (i % 26)) + out; return out; };
const at = (p) => ({ lat: Number(p?.location?.latitude ?? p?.latitude ?? p?.lat), lon: Number(p?.location?.longitude ?? p?.longitude ?? p?.lon) });
/// "Mia R. · Sat, Dec 19", for organizers: the server sends them who and when.
/// A note typed on the planner's marker is the route's own and has neither.
export function byline(note) {
  if (note.source === "marker" || !note.created_at) return "";
  const when = new Date(note.created_at);
  return line(text(note.author_name) || "A driver", Number.isNaN(when.getTime()) ? "" : dayWords(isoToday(undefined, when.getTime())));
}

/// The rows, in route order: start, named stops and finish always; a waypoint
/// only with a note, by its mile; a note left between them on its own.
/// { key, kind: start|stop|mile|finish, badge, title, minutes, lat, lon, meters, note }
export function alongRows(payload, notes, { miles = inMiles(), startName, endName } = {}) {
  if (!payload) return [];
  const road = lineOf(payload);
  const measured = road.points.length > 1;
  const start = at(payload.start), end = at(payload.end);
  const loops = payload.tripType === "roundtrip";
  const from = text(payload.startName) || text(startName) || "Start";
  const places = [{ key: "start", kind: "start", badge: "S", title: from, ...start, meters: 0 }];
  let stops = 0;
  const waypoints = [...(payload.allWaypoints || payload.waypoints || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  let last = 0;
  for (const w of waypoints) {
    const p = at(w);
    const meters = measured ? road.at(p.lat, p.lon) : last;
    last = Math.max(last, meters);
    const stop = w.type === "stop";
    const letter = stop ? lettered(stops++) : "";
    places.push({ key: String(w.id || "").toLowerCase(), kind: stop ? "stop" : "mile", badge: letter, title: stop ? text(w.label) || `Stop ${letter}` : measured ? mileWords(meters, miles) : text(w.label) || "Waypoint", minutes: stop ? Number(w.stayMinutes) || 0 : 0, ...p, meters });
  }
  places.push({ key: "end", kind: "finish", badge: "F", title: loops ? `Back to ${from}` : text(payload.endName) || text(endName) || "Finish", ...end, meters: road.total });

  const under = new Map();
  const loose = [];
  for (const n of notes || []) {
    if (n.hidden_for_me) continue;
    const key = String(n.marker_id || n.joined_marker_id || "").toLowerCase();
    const place = key && places.find((p) => p.key === key);
    if (place && !under.has(key)) under.set(key, n);
    else loose.push({ key: n.id, kind: "mile", badge: "", title: mileWords(place ? place.meters : n.meters_along || 0, miles), minutes: 0, lat: n.lat ?? place?.lat, lon: n.lon ?? place?.lon, meters: place ? place.meters : n.meters_along || 0, note: n });
  }
  const rows = places.map((p) => ({ ...p, note: under.get(p.key) || null })).filter((p) => p.kind !== "mile" || p.note);
  for (const n of loose.sort((a, b) => a.meters - b.meters)) {
    // After the last row it isn't before, and never after the finish.
    let i = rows.length - 1;
    while (i > 1 && rows[i - 1].meters > n.meters) i--;
    rows.splice(i, 0, n);
  }
  return rows;
}

/// The notes someone sees: a review's own ones as the review is.
export const notesShown = (notes, organizer, apps) => notes.filter((n) => n.source !== "review" || n.is_mine || othersShown(organizer, apps));

// ── Sharing ──
/// What app-share.js's window is given: the day's route (each day's, with
/// more than one), or the club's page while drivers can't open the route: a
/// route's link opens the app, which then says it may have been removed.
/// `open`: it's open to whoever shares it. Hidden after the drive, that page
/// leaves the drive out for anyone not in the club.
export function shareOf({ name, dates = [], photo, token, driveToken, days = [], open, access, role, club, now = Date.now() }) {
  const link = club?.share_token ? `https://carve.run/club/${club.share_token}` : "";
  const shut = !open || shutToDrivers(access, role, now);
  const hidden = access?.state === "hidden" || Date.parse(access?.locks_at || "") <= now;
  const known = dates.filter(Boolean);
  const line = [...new Set([known[0], known.at(-1)])].filter(Boolean).map((d) => dayWords(d)).join(" – ");
  const routed = days.filter((d) => d.token).map((d) => ({ label: dayShareLabel(d.n, d.date), token: d.token }));
  if (!shut) return { name, line, photo, ...(token ? { token } : { link: `https://carve.run/drive/${driveToken}` }), ...(routed.length > 1 ? { days: routed } : {}) };
  return !link ? { name, line, link: `https://carve.run/drive/${driveToken}` } : { name, line, locked: true, ...(hidden ? { listed: false } : {}), link, color: club.color };
}
