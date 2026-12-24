// What a club's page says and sorts (app-club.js), as the mockups and the
// app 2.0 do. Pure, for the tests (scripts/plan-tests/app-club-words.test.mjs).
import { climb, clock, dayWords, daySpan, distance, duration, inMiles, isoToday, line, shortDay } from "/assets/app-data.js?v=e7a0bda6f4";

export const CLUB = {
  menu: "Club menu", customize: "Customize", settings: "Club settings", share: "Share club", leave: (club) => `Leave ${club}`,
  join: "Join", joined: "Joined", joining: "Joining…", ask: "Request to Join", requested: "Requested", cancel: "Cancel Request", accept: "Accept invite",
  open: "Open club. Anyone can join. Its members and organizers will see your name.",
  approval: "Its members and organizers will see your name.",
  waiting: "The club’s organizers have your request. We’ll let you know when they answer.",
  invited: (club) => `${club} invited you to join.`,
  again: (day) => `You can ask again after ${day}.`,
  tooMany: "You’ve asked to join 10 clubs today. Try again tomorrow.",
  askFailed: "Couldn’t send your request. Try again.", joinFailed: "Couldn’t join. Try again.", cancelFailed: "Couldn’t cancel it. Try again.",
  noSignIn: "Signing in isn’t available here. Try again in a moment.",
  newDrive: "New Drive", upcoming: "Upcoming drives", past: "Past drives", drafts: "Drafts",
  none: (club) => `${club} hasn’t shared any drives yet.`,
  noUpcoming: "No upcoming drives",
  first: { title: "Plan your club’s first drive", line: "Pick a route, set the day and meet time, then share the link with your members." },
  badLink: "This link isn’t a club’s. Check it and try again.",
  gone: "This club isn’t on Carve any more.",
  failed: "The club couldn’t be loaded. Check the connection and try again.",
  noPerson: "This profile isn’t available.", nothingYet: "No reviews or photos yet.", noPhotos: "No photos yet.",
  peopleFailed: "Couldn’t load the members. Try again.", requestsFailed: "Couldn’t load the requests. Try again.",
  noRequests: "No requests waiting.",
  draftGone: { title: "Delete this draft?", action: "Delete", failed: "Couldn’t delete it. Try again." },
  noMap: "The map couldn’t be loaded. Try again.",
};
/// Leaving, asked once. An organizer needs another's invitation to come back as one.
export const leaveWords = (club, organizer) => ({
  title: `Leave ${club}?`,
  line: organizer ? "You’ll stop organizing its drives and seeing its albums. To organize again, another organizer has to invite you."
    : "You’ll stop seeing its upcoming drives and albums. You can join again from any of its links.",
  action: "Leave", failed: "Couldn’t leave. Try again.",
});

const count = (n) => Number(n).toLocaleString("en-US");
/// "Woodside, CA · 84 members".
export const underName = ({ place, member_count: n } = {}) => line(place, Number(n) > 0 && `${count(n)} ${Number(n) === 1 ? "member" : "members"}`);

// ── Where in the club's page an address is ──
/// { view: page|map|members|person|requests, person } from its query and fragment.
export function viewOf(search = "", hash = "") {
  const q = new URLSearchParams(search);
  if (q.get("person")) return { view: "person", person: q.get("person") };
  if (q.has("members")) return { view: "members" };
  if (q.has("map")) return { view: "map" };
  // Join request emails and the app's bell (#requests, ?section=requests).
  if (q.has("requests") || hash === "#requests" || q.get("section") === "requests") return { view: "requests" };
  return { view: "page" };
}
/// The same address with another part of the club open; what else it says stays.
export function addressOf(path, search, part = "", person = "") {
  const q = new URLSearchParams(search);
  for (const k of ["person", "members", "map", "requests", "section", "customize"]) q.delete(k);
  const mine = part === "person" ? `person=${encodeURIComponent(person)}` : part;
  const all = [q.toString(), mine].filter(Boolean).join("&");
  return path + (all ? `?${all}` : "");
}

// ── Drives ──
/// The day an upcoming drive's card is about, from either answer: a member's
/// (days, all of them) or a visitor's (the next one's date, given).
export function nextDay(d, now = Date.now()) {
  const days = (d.days || []).slice().sort((a, b) => String(a.date || "9").localeCompare(String(b.date || "9")));
  if (!days.length) return { date: d.date || d.first_day || "", meet: d.meet || "", routed: true, n: 1 };
  const today = isoToday(d.time_zone, now);
  const day = days.find((x) => x.date >= today) || days.at(-1);
  return { date: day.date || "", meet: day.meet || "", routed: day.routed !== false, n: days.indexOf(day) + 1 };
}
/// Upcoming drives by day, then meeting time (none yet: after those that have one), then their link: the same at every opening.
export function inOrder(drives, now = Date.now()) {
  const key = (d) => { const day = nextDay(d, now); return [day.date || "9", day.meet || "9", String(d.share_token || d.token || d.id || "")].join(" "); };
  return drives.map((d) => [key(d), d]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, d]) => d);
}
/// What an upcoming drive's card needs. `organizer`: a day without a route is said to them, and opens the planner.
export function upcomingCard(d, { club = "", role = null, now = Date.now() } = {}) {
  const day = nextDay(d, now);
  const token = d.route?.token || d.route_token || "";
  const why = d.access?.state === "members_only" ? `Join ${club} to see the route` : d.access ? "The organizers will share the route." : "";
  // An organizer sees a route before the members do (0263: members_unlock_at, when they will): no heart, and the club's page is what's shared.
  const early = !!d.route && Date.parse(d.members_unlock_at || "") > now;
  const plan = role === "organizer" && !d.route && !day.routed && d.id;
  return {
    name: d.name || "A club drive", day: day.date, route: d.route || null, early,
    href: plan ? `/plan/?drive=${encodeURIComponent(d.id)}&day=${day.n}` : token ? `/${encodeURIComponent(token)}` : `/drive/${encodeURIComponent(d.share_token || d.token || "")}`,
    facts: line(!early && d.route?.distance_meters > 0 && distance(d.route.distance_meters), dayWords(day.date), day.meet && `Meet ${clock(day.meet)}`, plan && `Day ${day.n} needs a route`),
    unlocks: !d.route && !why && !plan ? d.unlocks_at || "" : "",
    locked: d.route || plan ? "" : why || (d.unlocks_at ? "" : "The route isn’t out yet."),
  };
}
const firstDay = (d) => d.first_day || (d.days || []).map((x) => x.date).filter(Boolean).sort()[0] || "";
const lastDay = (d) => d.last_day || (d.days || []).map((x) => x.date).filter(Boolean).sort().at(-1) || firstDay(d);
/// "Sun, Nov 8", with the year once it isn't this one.
export function pastDay(d, now = Date.now()) {
  const from = firstDay(d);
  if (!from) return "";
  const year = from.slice(0, 4);
  return daySpan(from, lastDay(d)) + (year === isoToday(d.time_zone, now).slice(0, 4) ? "" : `, ${year}`);
}
/// Past drives and the club's routes on no drive, newest first. A drive's
/// miles are its routes': those the club's list puts on it, else (one day)
/// the one its picture's map is of.
export function pastCards(drives, routes, now = Date.now()) {
  const all = routes || [];
  const out = (drives || []).map((d, i) => {
    const token = d.share_token || d.token || "";
    const day1 = d.picture?.map_token || "";
    const one = firstDay(d) === lastDay(d);
    let mine = all.filter((r) => r.drive?.token && r.drive.token === token);
    if (!mine.length && one && day1) mine = all.filter((r) => r.share_token === day1).slice(0, 1);
    const meters = mine.reduce((sum, r) => sum + (Number(r.distance_meters) || 0), 0);
    const first = firstDay(d);
    return { kind: "drive", name: d.name || "A club drive", token, route: day1, drive: d, line: pastDay(d, now),
      href: day1 ? `/${encodeURIComponent(day1)}` : `/drive/${encodeURIComponent(token)}`,
      facts: line(meters > 0 && distance(meters), pastDay(d, now)),
      road: all.find((r) => r.share_token === day1 && r.path_polyline)?.path_polyline || "", at: first ? Date.parse(`${first}T12:00:00Z`) : -Infinity, i };
  });
  all.filter((r) => !r.drive && r.added !== "drive" && r.share_token).forEach((r, i) => out.push({
    kind: "route", name: r.name || "A route", token: r.share_token, route: r.share_token, line: "", href: `/${encodeURIComponent(r.share_token)}`, picture: r.photo?.url || "",
    facts: line(r.distance_meters > 0 && distance(r.distance_meters), r.duration_seconds > 0 && duration(r.duration_seconds)),
    road: r.path_polyline || "", at: r.added_at ? Date.parse(r.added_at) : -Infinity, i: 1000 + i }));
  return out.sort((a, b) => (a.at === b.at ? a.i - b.i : b.at - a.at));
}
/// The drafts of this club's drives, the last changed first.
export function draftCards(list, org) {
  return (Array.isArray(list) ? list : []).filter((d) => d.org_id === org).sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || ""))).map((d) => {
    const days = Array.isArray(d.plan?.days) ? d.plan.days : [];
    return { id: d.id, name: String(d.name || d.plan?.name || "").trim() || "Untitled drive", day: dayWords(days.map((x) => x?.date).filter(Boolean).sort()[0]), routes: days.map((x) => x?.route_id).filter(Boolean) };
  });
}

// ── People ──
/// The owner among the organizers: the server says which (0263), or before it, the first (club_people's order).
export const ownerOf = (organizers) => organizers.find((p) => p.owner) || organizers[0];
/// "Skyline Drivers · Member since Mar 2026".
export function memberLine(club, since) {
  const m = /^(\d{4})-(\d{2})/.exec(since || "");
  return line(club, m && `Member since ${new Date(Date.UTC(+m[1], m[2] - 1, 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" })}`);
}
/// The four figures: drives, miles, climb ("148K ft" from 100,000 up), and reviews when theirs are shown.
export function figures(stats = {}, miles = inMiles(), shown = true) {
  const m = Math.max(0, Number(stats?.climb_meters) || 0);
  const up = miles ? m * 3.28084 : m;
  const n = (v) => count(Math.max(0, Number(v) || 0));
  const drives = Number(stats?.drives) || 0, reviews = Number(stats?.reviews) || 0;
  return [[n(drives), drives === 1 ? "Drive" : "Drives"], [distance(stats?.meters || 0, miles), "Driven"],
    [up >= 100000 ? `${count(Math.round(up / 1000))}K ${miles ? "ft" : "m"}` : climb(m * 3.28084, miles), "Climbed"], ...(shown ? [[n(reviews), reviews === 1 ? "Review" : "Reviews"]] : [])];
}
export const carName = (c) => [c.make, c.model, c.trim].filter(Boolean).join(" ") || "A car";
/// Under a review on someone's profile: "Fall Colors Run · Nov 8", its day here (the server's times are UTC).
export const reviewLine = (r) => line(r.drive?.name, shortDay(isoToday(undefined, Date.parse(r.driven_at || r.created_at))));

// ── The club's map ──
/// One row a link, for routes this person may open (the others come without a line).
export function mapRows(routes) {
  const seen = new Set();
  return (routes || []).filter((r) => r.share_token && r.path_polyline && !seen.has(r.share_token) && seen.add(r.share_token)).map((r) => ({
    token: r.share_token, name: r.name || "A route", drive: r.drive?.name || "", photo: r.photo?.url || "", road: r.path_polyline,
    facts: line(r.distance_meters > 0 && distance(r.distance_meters), r.duration_seconds > 0 && duration(r.duration_seconds)) }));
}
const rad = (d) => (d * Math.PI) / 180;
/// How much a road bends, in degrees a kilometer (the app's RoadCurvature):
/// a turn of over 75° at one point is a corner, not a bend.
export function bends(points) {
  let length = 0, turned = 0, before = null;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const dy = rad(by - ay), dx = rad(bx - ax);
    const h = Math.sin(dy / 2) ** 2 + Math.cos(rad(ay)) * Math.cos(rad(by)) * Math.sin(dx / 2) ** 2;
    const step = 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
    length += step;
    if (step <= 1) continue;
    const way = (Math.atan2(Math.sin(dx) * Math.cos(rad(by)), Math.cos(rad(ay)) * Math.sin(rad(by)) - Math.sin(rad(ay)) * Math.cos(rad(by)) * Math.cos(dx)) * 180) / Math.PI;
    if (before != null) { const d = Math.abs(way - before) % 360; const turn = d > 180 ? 360 - d : d; if (turn <= 75) turned += turn; }
    before = way;
  }
  return length > 1 ? turned / (length / 1000) : 0;
}
/// Its badge's color, gentle to twisty (the app's four levels, the mockups' colors).
export const badgeColor = (points) => { const b = Math.round(bends(points)); return b < 90 ? "#1D7A4A" : b < 180 ? "#A16207" : b < 300 ? "#C2410C" : "#9B1C1C"; };

const RADIUS = 34; // a badge's width: closer than this, they share one
/// Badges that would cover each other, as one with their number. `at`: [{ key, x, y }].
export function clusters(at, near = RADIUS) {
  const out = [];
  for (const p of at) {
    const c = out.find((o) => Math.hypot(o.x - p.x, o.y - p.y) < near);
    if (c) { c.keys.push(p.key); c.x += (p.x - c.x) / c.keys.length; c.y += (p.y - c.y) / c.keys.length; } else out.push({ keys: [p.key], x: p.x, y: p.y });
  }
  return out;
}
/// [west, south, east, north] of some lines.
export function boundsOf(lines) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of lines) for (const [x, y] of l) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  return b;
}
/// The lines a phone's map opens on: the first and those near it, no wider
/// than reads (about 21 miles), so a club with roads far apart doesn't open
/// on specks. Nearest first, by where their badges stand.
export function phoneFrame(lines, wide = 0.38) {
  if (!lines.length) return [];
  const mid = (l) => l[l.length >> 1];
  const from = mid(lines[0]);
  const far = (l) => { const [x, y] = mid(l); return Math.hypot((x - from[0]) * Math.cos(rad(from[1])), y - from[1]); };
  const picked = [lines[0]];
  for (const l of lines.slice(1).sort((a, b) => far(a) - far(b))) {
    const [w, s, e, n] = boundsOf([...picked, l]);
    if ((e - w) * Math.cos(rad(from[1])) <= wide * Math.cos(rad(37.2)) && n - s <= wide * 1.6) picked.push(l);
  }
  return picked;
}
