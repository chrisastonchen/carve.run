// Activity's list from the account's own rows (board Activity; the apps'
// ActivityItem.feed). No page here: scripts/plan-tests/app-activity-words.test.mjs.
import { dayWords, distance, isoToday, line, shortDay } from "/assets/app-data.js?v=e7a0bda6f4";
import { pictureOf } from "/assets/saved-words.js?v=051c975fdd";

export const ACTIVITY = {
  title: "Activity", more: "Show earlier", planFirst: "Plan your first route", plan: "Plan a Route",
  empty: "Your drives and reviews show up here after your first drive.", drives: "No drives yet.", reviews: "No reviews yet. Rate a drive after you take it.",
  failed: "Couldn’t load your activity. Check your connection and try again.", again: "Try Again",
  signIn: { title: "Sign in to see your activity", line: "Your drives and the reviews you left." },
};
export const PICKS = [["all", "All"], ["drives", "Drives"], ["reviews", "Reviews"]];
const RATED = { love: "loved", like: "liked", dislike: "didn’t like" };
/// Less of a route than this isn't a drive (ActivityStats.countedFraction).
const COUNTED = 0.05;
const number = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, n) : 0; };

/// How far it was, in metres: the drive's share of its route as it was then,
/// else from where it joined to the furthest it got.
export function driven(d) {
  const share = Math.min(1, number(d.covered));
  return d.meters != null && Number.isFinite(Number(d.meters)) ? Math.min(3e6, number(d.meters)) * share : Math.min(3e6, Math.max(0, number(d.furthest) - number(d.joined)));
}
const year = (day, today) => (day.slice(0, 4) === today.slice(0, 4) ? "" : `, ${day.slice(0, 4)}`);
const clip = (text, most = 140) => { const t = String(text || "").trim().replace(/\s+/g, " "); return [...t].length > most ? `${[...t].slice(0, most).join("").replace(/\s+\S*$/, "")}…` : t; };

/// Newest first, a drive before the review left for it. `drives`: { id,
/// route_id, ended_at, covered, meters, joined, furthest, name }; `reviews`:
/// { route_id, rating, note, driven_at }; `routes`: route id → { name, photo,
/// token, road }; `on`: route id → its club drives (routes_drives); `closed`:
/// route id → { drive, words, href } for one that's closed to them (known's).
export function feed({ drives = [], reviews = [], routes = new Map(), on = new Map(), closed = new Map(), now = Date.now(), zone } = {}) {
  const today = isoToday(zone, now);
  const at = (iso) => Math.min(Date.parse(iso) || 0, now);
  const dayOf = (iso) => isoToday(zone, at(iso));
  const about = (id, day, fallback) => {
    const r = routes.get(id) || {};
    const h = closed.get(id);
    const club = (on.get(id) || []).find((x) => (x.day_date ? x.day_date === day : x.drive?.first_day <= day && day <= x.drive?.last_day));
    if (h) return { name: h.drive || (h.words ? "a club drive" : "a drive"), drive: "", photo: "", hidden: !!h.words, href: h.href || "" };
    return {
      name: r.name || r.road?.name || fallback || "a drive", drive: club?.drive?.name || "", photo: r.road?.photo || r.photo || "", hidden: false,
      href: r.token && club ? `/${encodeURIComponent(r.token)}` : r.road ? `/drives/${encodeURIComponent(r.road.slug)}/` : r.token ? `/${encodeURIComponent(r.token)}` : r.mine ? `/plan/?route=${encodeURIComponent(id)}` : "",
    };
  };
  const names = new Map();
  const out = drives.filter((d) => number(d.covered) >= COUNTED).map((d) => {
    const day = dayOf(d.ended_at), a = about(d.route_id, day, d.name);
    if (d.name && !names.has(d.route_id)) names.set(d.route_id, d.name);
    const far = driven(d);
    return { kind: "drives", route: d.route_id, day, at: at(d.ended_at), ...a, title: `You drove ${a.name}`, sub: line(a.drive !== a.name && a.drive, dayWords(day) + year(day, today), far >= 50 ? distance(far) : "") };
  });
  for (const r of reviews) {
    if (!RATED[r.rating]) continue;
    const day = dayOf(r.driven_at), a = about(r.route_id, day, names.get(r.route_id)), note = clip(r.note);
    const drive = out.find((x) => x.kind === "drives" && x.route === r.route_id && x.day === day);
    out.push({ kind: "reviews", route: r.route_id, day, rating: r.rating, ...a, at: drive ? drive.at - 1 : at(r.driven_at), title: `You ${RATED[r.rating]} ${a.name}`, sub: note ? line(`“${note}”`, shortDay(day) + year(day, today)) : dayWords(day) + year(day, today) });
  }
  return out.sort((a, b) => b.at - a.at);
}
export const picked = (items, key) => (key === "all" ? items : items.filter((i) => i.kind === key));
/// A `routes` row for the list: its name, picture, link and Carve's own road.
export function routeOf(r, byToken = new Map()) {
  const token = r.follows || r.opened || "";
  return { name: r.name || "", token, mine: true, road: byToken.get(r.follows) || byToken.get(r.opened) || null, photo: pictureOf(r) || "" };
}
/// feed's `routes` and `closed`. `rows`: this account's own `routes`, and `shut`, closedOf's answer for them; `view`:
/// its own profile_view, for one never saved; `gone`: activity_hidden's, null when it failed: then only its own
/// routes and Carve's roads keep their names.
export function known({ drives, reviews, rows, shut, view, gone, byToken }) {
  const routes = new Map((rows || []).map((r) => [r.id, routeOf(r, byToken)])), closed = new Map(shut);
  const routeOfDrive = new Map(drives.map((d) => [d.id, d.route_id]));
  const hide = (id, drive) => { const was = closed.get(id); if (id && !was?.words) closed.set(id, { drive: drive || was?.drive || "", words: "Route Hidden", href: was?.href || "" }); };
  for (const h of gone || []) hide(routeOfDrive.get(h.id), h.drive?.name);
  for (const x of [...(view?.drives || []).map((d) => ({ ...d, route: routeOfDrive.get(d.id) })), ...(view?.reviews || []).map((r) => ({ ...r, route: r.route_id }))]) {
    if (x.hidden) hide(x.route, x.route_name);
    else if (x.route && !routes.has(x.route)) routes.set(x.route, { name: x.route_name || "", token: x.route_link || "", mine: false, road: byToken.get(x.route_link) || null, photo: "" });
  }
  if (!gone) for (const { route_id: id } of [...drives, ...reviews]) if (!closed.has(id) && !routes.get(id)?.mine && !routes.get(id)?.road) closed.set(id, { drive: "", words: "", href: "" });
  return { routes, closed };
}
