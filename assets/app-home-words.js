// Home's order and words (the app's HomeRows.rows and HomeFrontWords; the
// mockups' words where they differ). No page here: app-home-words.test.mjs.
import { countdown, clock, dayWords, decode, distance, drivenDay, isoToday, line, othersShown } from "/assets/app-data.js?v=e7a0bda6f4";
import { km } from "/assets/where.js?v=4f0d709413";

export const HOME = {
  today: "Happening today", nearToday: "Near you today", upcoming: "Upcoming drives", clubs: "From your clubs", drives: "From your drives",
  region: "Clubs in your region", roads: "Great roads nearby", events: "Nearby events", further: "A little further", recent: "Recently viewed",
  notOnCarve: "Not on Carve yet",
};
/// The activity someone sees: others' reviews once they're shown, before that
/// only of the clubs they organize (`mine`: clubs_mine's).
export const activityFor = (items, mine, apps) => (items || []).filter((i) => i.type === "photos" || othersShown((mine || []).some((c) => c.id === i.club?.org_id && c.role === "organizer"), apps));
/// What Home shows, top to bottom. `home`: home_page's answer; `roads`: home_roads' list; `near`: home_near_drive's item;
/// `place`: whether we know where they are (a named place or the browser's own).
export function order({ home, roads = [], near = null, events = [], place = false, apex = true, now = Date.now() }) {
  const out = [];
  const up = home?.upcoming || [];
  const isToday = (d) => d.drive.date === isoToday(d.drive.time_zone, now);
  const today = up.filter(isToday), later = up.filter((d) => !isToday(d));
  const groups = up.find((d) => d.setup_groups?.drivers > 0);
  const prompt = home?.prompt || null;
  const activity = home?.activity?.items || [];
  const clubs = home?.clubs?.list || [];
  if (!place) out.push({ kind: "location" });
  if (prompt && prompt.placement !== "after_upcoming") out.push({ kind: "prompt", prompt });
  if (groups) out.push({ kind: "groups", item: groups });
  if (today.length) out.push({ kind: "drives", title: HOME.today, items: today, today: true });
  else if (near) out.push({ kind: "drives", title: HOME.nearToday, items: [near], today: true });
  const clubsFirst = !home?.in_club && !activity.length;
  if (clubsFirst && clubs.length) out.push({ kind: "clubs", items: clubs });
  if (later.length) out.push({ kind: "drives", title: HOME.upcoming, items: later });
  if (prompt?.placement === "after_upcoming") out.push({ kind: "prompt", prompt });
  if (activity.length) out.push({ kind: "activity", title: home.activity.heading === "drives" ? HOME.drives : HOME.clubs, items: activity });
  if (!clubsFirst && clubs.length) out.push({ kind: "clubs", items: clubs });
  const nearby = roads.filter((r) => r.section !== "further"), further = roads.filter((r) => r.section === "further");
  // Events after the 2nd road, Apex after the 3rd, then "A little further".
  if (nearby.length || further.length) {
    const all = [...nearby, ...further];
    const more = nearby.length; // where "A little further" goes
    const run = (from, to, title = "") => {
      const near_ = all.slice(from, Math.min(to, more)), far = all.slice(Math.max(from, more), to);
      if (near_.length) out.push({ kind: "roads", title, items: near_ });
      if (far.length) { if (from <= more) out.push({ kind: "further" }); out.push({ kind: "roads", title: "", items: far }); }
    };
    run(0, 2, HOME.roads);
    if (events.length) out.push({ kind: "events", items: events });
    if (all.length > 2) run(2, 3);
    if (apex) out.push({ kind: "apex" });
    if (all.length > 3) run(3, all.length);
  }
  return out;
}

/// A new account, in no club yet (`clubs`: clubs_mine's, null when it didn't come): Home starts with a call with Chris,
/// Import and Plan (Chris, 12/27). For their first 30 days.
export const isNewcomer = (user, clubs, now = Date.now()) => Array.isArray(clubs) && !clubs.length && now - Date.parse(user?.created_at || "") < 30 * 864e5;
/// The first opening on each of the next three days with one, in this browser's own time. `days`: Cal.com's /v2/slots, day → [{ start }].
export function openTimes(days, { now = Date.now(), zone } = {}) {
  const day = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
  const first = new Map();
  for (const at of Object.values(days || {}).flat().map((s) => Date.parse(s?.start)).filter((t) => t > now).sort((a, b) => a - b)) if (!first.has(day(at))) first.set(day(at), at);
  return [...first].slice(0, 3).map(([date, at]) => ({
    at: new Date(at).toISOString(),
    day: `${date === day(now) ? "Today" : new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" }).format(at)}, ${new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "short", day: "numeric" }).format(at)}`,
    time: new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(at).replace(/\s/g, " "),
  }));
}

/// The roads after home_roads' last (it stops 30 past the radius): the catalog's (`list`), nearest first, so the feed
/// keeps going (Chris 12/24). `roads`: those shown; `at`: where from; `radius`: the server's, in miles; `cut`: its pages
/// broke off, so roads nearby may be missing. Only past those shown: the ones it left out (driven, saved) stay out.
export function onward(list, { roads, at, radius, cut = false }) {
  if (!roads.length || !at) return []; // none within reach: no list from another continent
  const near = (radius || 50) * 1.609344, had = new Set(roads.map((r) => r.route.token));
  const far = roads.filter((r) => r.section === "further").map((r) => r.route.km || 0);
  const past = far.length ? Math.max(near, ...far) - 1 : cut ? -1 : near; // the server's are whole kilometers
  return list.filter((r) => r.token && r.road && !had.has(r.token))
    .map((r) => ({ r, away: km([at.lon, at.lat], decode(r.road.slice(0, 12))[0]) }))
    .filter((x) => x.away > past).sort((a, b) => a.away - b.away)
    .map(({ r, away }) => ({ key: `road:${r.token}`, section: away > near ? "further" : "nearby", route: { token: r.token, name: r.name, km: Math.round(away) } }));
}

/// "28 mi · Sat, Dec 26 · Meet 8:00 AM"; on the day "28 mi · Today · Meet 8:00 AM".
export const driveFacts = (d, today) => line(d.route?.distance_meters ? distance(d.route.distance_meters) : "", today ? "Today" : dayWords(d.drive.date), d.drive.meet ? `Meet ${clock(d.drive.meet)}` : "");
export const going = (n) => (n === 1 ? "1 driver is going" : `${n} drivers are going`);
export const liked = (route) => (route.reviews >= 3 && Number.isFinite(route.liked_pct) ? `${Math.round(route.liked_pct)}% liked it` : "");
export function promptWords(p, today = isoToday()) {
  if (p.kind === "review") { const day = drivenDay(p.drive.date, today); return { title: `How was ${p.drive.name}?`, line: line(p.club?.name, day && `You drove it ${day}`) }; }
  return { title: "Add your photos", line: line(p.drive.name, p.album_count > 0 && `${p.album_count} in the club album so far`) };
}
/// A club card's line: "4 drives coming up", or where it stands.
export function clubLine(c) {
  if (c.kind !== "carve") return HOME.notOnCarve;
  const n = c.upcoming_drive_count || 0;
  return n ? `${n} ${n === 1 ? "drive" : "drives"} coming up` : "On Carve";
}
/// An event's day and hour, "Sun, Dec 27 · 8:00 AM", where it is; the day alone when the hour isn't known.
export function eventWhen(ev, start) {
  if (!start) return "No dates listed";
  const f = (o) => new Intl.DateTimeFormat("en-US", { timeZone: ev.timeZone || undefined, ...o }).format(start);
  return line(f({ weekday: "short", month: "short", day: "numeric" }), !ev.timeUnknown && f({ hour: "numeric", minute: "2-digit" }));
}
/// Who an item is from: "Priya added 4 photos"; "Mia R. and 2 others reviewed Fall Colors Run".
export const firstName = (name) => String(name || "Someone").trim().split(/\s+/)[0];
export function others(group) {
  const n = (group?.count || 1) - 1;
  return n > 0 ? ` and ${n} ${n === 1 ? "other" : "others"}` : "";
}
export { countdown };
