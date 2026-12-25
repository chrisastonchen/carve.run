// New Drive, Edit Details and Duplicate's words and pure parts (mockups
// NewDrive, NewDriveFilled, ChooseRoute, RouteVisibility; the apps'
// NewDrivePageWords, NewDriveDays, DriveVisibilityWords, DriveRouteNames).
// app-new-drive.js draws them; drafts-list.js and /plan/plan.js use a few.
// Pure, for node: scripts/plan-tests/new-drive-words.test.mjs.
import { climb, climbOf, clock, dayWords, distance, duration, inMiles, line } from "/assets/app-data.js?v=e7a0bda6f4";
import { addDays, dayWhenProblem } from "/assets/club-words.js?v=e72691bedb";
import { APPS_2_0 } from "/plan/club-flags.js?v=8";

export const WORDS = {
  title: { new: "New Drive", edit: "Edit Details", copy: "Duplicate Drive" },
  addRoute: "Add a route",
  addRouteLine: "From your saved routes, or plan a new one",
  coverChecking: "Checking the photo…",
  coverFailed: "Couldn’t upload the photo. Try again.",
  coverRefused: "Couldn’t use the cover photo. Choose it again, or create the drive without it.",
  createDrive: "Create Drive",
  creating: "Creating…",
  saveDraft: "Save Draft",
  save: "Save",
  saving: "Saving…",
  // The draft alert (Cancel with edits).
  saveAsDraft: "Save this drive as a draft?",
  discard: "Discard",
  discardFailed: "Couldn’t discard the drive. Try again.",
  tryAgain: "Try Again",
  // Edit Details: the planner works on the drive as it's saved.
  saveFirst: "Save your changes first?",
  saveFirstLine: "Planning a new route leaves this page.",
  // Duplicate, left before it's made (the apps' words).
  leaveCopy: "Leave without creating this drive?",
  leaveEdit: "Leave without saving your changes?",
  leave: "Leave",
  keepEditing: "Keep Editing",
  // Choose a route.
  gettingRoutes: "Getting your routes…",
  noRoutes: "You haven’t saved a route yet.",
  noMatch: "No routes by that name.",
  routesFailed: "Couldn’t get your routes. Try again.",
  onAnotherDrive: "On another drive, so it’s copied.",
  savedFromLink: "Saved from a link, so it’s copied.",
  unusable: "From another club · can’t be used for a drive",
  // Failures.
  openFailed: "Couldn’t open this. Check your connection and try again.",
  signInAgain: "Please sign in again.",
  signInBtn: "Sign in",
  makeFailed: "Couldn’t create the drive. Try again.",
  saveFailed: "Couldn’t save your changes. Try again.",
  draftFailed: "Couldn’t save the draft. Try again.",
  draftFull: "Your drafts are full. Delete one to save this.",
  notOrganizer: "Only the club’s organizers can make its drives.",
  notYourClub: "This club isn’t one you organize.",
  notYourDrive: "This drive isn’t one you organize.",
  routeGone: "That route isn’t there any more. Choose another route.",
  noRoad: "That route has no road to drive yet. Open it in the planner first.",
  draftGone: "That draft isn’t there any more.",
  dateTaken: "That day has a drive already.",
  signIn: "Sign in to plan a drive.",
};

/// Under "Add a route": which day it's for, on a drive of more than one.
export const addRouteLine = (day, count) => (count > 1 ? `For Day ${day + 1}: from your saved routes, or plan a new one` : WORDS.addRouteLine);

/// Create Drive refused for one route: the page stays, every edit kept, the route named.
export const refusedRoute = (name) => `“${(name || "").trim() || "That route"}” is from another club, so it can’t be used for a drive. Choose another route.`;

// ── Route Visibility, the drive's own (0251: drives.route_audience, route_unlock_hours, route_lock_hours) ──

export const HOURS = [null, 1, 6, 12, 24, 48, 72, 96, 120, 144, 168];
export const AUDIENCES = [
  ["link", "Anyone with the link", "Everyone who opens this drive can see the route."],
  ["members", "Club members", "Only members of your club can see the route."],
  ["organizers", "Organizers only", "Only you and your co-organizers can see the route."],
];
/// { who, unlock, lock }: the hours are null for Don't Lock and Keep Unlocked.
export const visibilityOf = (v = {}) => ({
  who: AUDIENCES.some(([k]) => k === v?.who) ? v.who : "link",
  unlock: HOURS.includes(v?.unlock ?? null) ? v?.unlock ?? null : null,
  lock: HOURS.includes(v?.lock ?? null) ? v?.lock ?? null : null,
});
/// From drive_get's route_visibility, and from a draft's plan.
export const visibilityOfDrive = (r) => visibilityOf({ who: r?.audience, unlock: r?.unlock_hours, lock: r?.lock_hours });
const visibilityOfPlan = (p) => visibilityOf({ who: p?.route_audience, unlock: p?.route_unlock_hours, lock: p?.route_lock_hours });
/// The server's three keys. Organizers only has no hours.
export const visibilityBody = (v) => ({ route_audience: v.who, route_unlock_hours: v.who === "organizers" ? null : v.unlock, route_lock_hours: v.who === "organizers" ? null : v.lock });
const sameVisibility = (a, b) => JSON.stringify(visibilityBody(a)) === JSON.stringify(visibilityBody(b));
const plainVisibility = (v) => sameVisibility(v, visibilityOf());

/// Said once the route is closed to anyone at any time, until the 2.0 apps are out: what today's app says then.
export const appSays = (v, apps = APPS_2_0) => (apps || plainVisibility(v) ? "" : "Until Carve 2.0 is out, the app says a closed route may have been removed.");

/// "2 days", "1 day", "6 hours", "1 hour".
export const spanText = (h) => (h % 24 === 0 ? (h === 24 ? "1 day" : `${h / 24} days`) : h === 1 ? "1 hour" : `${h} hours`);
export const unlockOption = (h) => (h ? `Unlock ${spanText(h)} before` : "Don’t Lock (Default)");
export const lockOption = (h) => (h ? `Lock ${spanText(h)} after` : "Keep Unlocked (Default)");
/// The row's line: "Club members · Unlocks 2 days before".
export function visibilityLine(v) {
  const name = AUDIENCES.find(([k]) => k === v.who)[1];
  return v.who === "organizers" ? name : `${name} · ${v.unlock ? `Unlocks ${spanText(v.unlock)} before` : "Don’t Lock"}`;
}

/// A day's time in a zone as milliseconds.
function at(date, time, zone) {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wanted)) return NaN;
  const shown = (ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone || undefined, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ms).map((x) => [x.type, x.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  };
  // Twice: the first guess can sit on the other side of a clock change.
  let ms = wanted - (shown(wanted) - wanted);
  ms -= shown(ms) - wanted;
  return ms;
}
const dayAt = (ms, zone) => new Date(ms).toLocaleDateString("en-US", { timeZone: zone || undefined, weekday: "short", month: "short", day: "numeric" });
const dayTimeAt = (ms, zone) => `${dayAt(ms, zone)}, ${new Date(ms).toLocaleTimeString("en-US", { timeZone: zone || undefined, hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ")}`;
const HOUR = 3600e3;
/// Under When: the real dates where the drive has them (Day 1's meet, the last day).
export function visibilityHelp(v, days = [], zone) {
  if (!v.unlock && !v.lock) return "Drivers see it as soon as it’s shared, and it stays visible after the drive.";
  const who = v.who === "members" ? "Members" : "Drivers";
  const [first, last] = [days[0], days.at(-1)];
  let from = "", until = "";
  if (v.unlock) {
    const ms = first?.date && first.meet ? at(first.date, first.meet, zone) - v.unlock * HOUR : NaN;
    from = Number.isFinite(ms) ? `from ${dayTimeAt(ms, zone)} (${spanText(v.unlock)} before Day 1’s meet)` : `from ${spanText(v.unlock)} before Day 1’s meet`;
  }
  if (v.lock) {
    const end = last?.date ? at(addDays(last.date, 1), "00:00", zone) + v.lock * HOUR : NaN;
    until = Number.isFinite(end) ? `until ${v.lock % 24 ? dayTimeAt(end, zone) : `the end of ${dayAt(end - 1, zone)}`} (${spanText(v.lock)} after the last day)` : `until ${spanText(v.lock)} after the last day`;
  }
  return from ? `${who} see it ${from}${until ? ` ${until}` : ""}. Before then, they see a countdown.` : `${who} see it as soon as it’s shared, ${until}.`;
}

// ── The route: its ends and figures ──

/// A place's town, as the drafts list names one: its label or name, up to the first comma.
export const townOf = (p) => String(p?.label || p?.name || p?.town || "").split(",")[0].trim();

/// "Temecula to Julian"; the same at both ends, "Loop from San Mateo"; one end, that one.
export function endsText(start, end) {
  const a = (start || "").trim(), b = (end || "").trim();
  if (!a) return b || null;
  if (!b) return a;
  return a.toLowerCase() === b.toLowerCase() ? `Loop from ${a}` : `${a} to ${b}`;
}

/// Leave half an hour after meet ("08:00" → "08:30"), as the forms default it.
export function leaveAfter(meet, minutes = 30) {
  const m = /^(\d{1,2}):(\d{2})/.exec(meet || "");
  if (!m) return "";
  const t = Math.min(Number(m[1]) * 60 + Number(m[2]) + minutes, 23 * 60 + 59);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/// A route's line as [lon, lat] pairs (its pathGeometry), or [].
export function lineOf(payload) {
  return (payload?.pathGeometry || []).map((p) => [Number(p.longitude ?? p.lon), Number(p.latitude ?? p.lat)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
}

/// The route's climb in feet: its own figure, else its profile's, as its drive's page counts it; null without either.
export function climbFeet(payload) {
  const own = Number(payload?.climbMeters);
  if (Number.isFinite(own) && own > 0) return own * 3.28084;
  return payload?.elevationProfile?.metersAboveSea?.length > 1 ? climbOf(payload) : null;
}

/// The day's route in figures: Drive Time, Miles, Climb.
export function statsOf(payload, miles = true) {
  const meters = Number(payload?.pathDistanceMeters) || 0;
  const feet = climbFeet(payload);
  return [
    [Number(payload?.pathDurationSeconds) > 0 ? duration(payload.pathDurationSeconds) : "—", "Drive Time"],
    [meters ? Math.round(meters / (miles ? 1609.344 : 1000)).toLocaleString("en-US") : "—", miles ? "Miles" : "Kilometers"],
    [feet == null ? "—" : climb(feet, miles), "Climb"],
  ];
}

/// Why a picked route goes on the drive as a copy (the apps' ClubRouteCopy):
/// it's on another drive, or saved from someone's link.
export function copyReason(row, onDrives) {
  if (onDrives?.has(String(row?.id || "").toLowerCase())) return "drive";
  if (row?.origin_route_id) return "link";
  return null;
}

export const copyWords = (reason) => (reason === "drive" ? WORDS.onAnotherDrive : reason === "link" ? WORDS.savedFromLink : "");
/// A saved route's facts: "33 mi · 1h 8m · Saved Dec 14".
export const routeFacts = (r, miles = inMiles()) => line(distance(r.distance_meters, miles), Number(r.duration_seconds) > 0 && duration(r.duration_seconds), r.created_at && `Saved ${new Date(r.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`);
/// The saved routes a drive can have, the newest saved first, by name.
export function savedRoutes(rows = [], typed = "") {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return (rows || []).filter((r) => r?.id && Number(r.distance_meters) > 0 && words.every((w) => String(r.name || "").toLowerCase().includes(w)))
    .sort((a, b) => (Date.parse(b.created_at || "") || 0) - (Date.parse(a.created_at || "") || 0));
}

// ── The names of routes planned for a drive (the apps' DriveRouteNames) ──

/// "<drive>", or "<drive> · Day N" on a drive of several days.
export function routeNameFor(drive, day, count) {
  const name = (drive || "").trim() || "Untitled drive";
  return count > 1 ? `${name} · Day ${day + 1}` : name;
}
/// Which of the days' routes a save renames: still the name Carve gave it
/// (payload.autoName), their own, not following someone's link, not the drive
/// being duplicated's, and on no other drive or draft (`elsewhere`). → [{ day, id, name }]
export function renames(drive, elsewhere = new Set()) {
  const out = [], seen = new Set();
  drive.days.forEach((d, i) => {
    const r = d.route, p = r?.payload;
    if (!p?.autoName || p.autoName !== (r.name || p.name) || p.followsShareToken || r.from || r.yours === false || seen.has(r.id) || elsewhere.has(r.id)) return;
    seen.add(r.id);
    const name = routeNameFor(drive.name, i, drive.days.length);
    if (name !== p.autoName) out.push({ day: i, id: r.id, name });
  });
  return out;
}

// ── The days ──

const blankDay = () => ({ date: "", meet: "", leave: "", route: null });
/// "+ Add a day": the day after the last, with its meet and leave (`copied`:
/// those aren't anything set on it), and no route.
export function addDay(drive) {
  const last = drive.days.at(-1);
  const day = { date: last?.date ? addDays(last.date, 1) : "", meet: last?.meet || "", leave: last?.leave || "", leaveSet: !!last?.leaveSet, route: null };
  drive.days.push({ ...day, copied: [day.date, day.meet, day.leave].join() });
  return drive.days.length - 1;
}
/// A day goes at once unless it has a route, or a date or times of its own.
export const goesAtOnce = (d) => !d.route && !d.id && [d.date, d.meet, d.leave].join() === (d.copied ?? ",,");
/// Day `i` (Day 2 on) comes off; → the day then shown.
export function removeDay(drive, i, shown) {
  if (i < 1 || i >= drive.days.length) return shown;
  drive.days.splice(i, 1);
  return shown === i ? i - 1 : shown > i ? shown - 1 : shown;
}
/// A date changed: later days move on to stay a day apart.
export function setDate(drive, i, date) {
  drive.days[i].date = date;
  for (let k = i + 1, before = date; before && k < drive.days.length && drive.days[k].date; k++) {
    if (drive.days[k].date <= before) drive.days[k].date = addDays(before, 1);
    before = drive.days[k].date;
  }
}
/// Meet changed: leave follows it until it's set, and is pushed on when meet passes it.
export function setMeet(d, meet) {
  d.meet = meet;
  if (meet && (!d.leaveSet || !d.leave || d.leave < meet)) d.leave = leaveAfter(meet);
}
/// Leave set with no meet yet: meet is 8:00 AM, as the apps start it.
export function setLeave(d, leave) {
  d.leave = leave;
  d.leaveSet = !!leave;
  if (leave && !d.meet) d.meet = leave < "08:00" ? leave : "08:00";
}
/// The three fields' words, and whether each is set.
export const whenWords = (d) => [
  [d.date ? dayWords(d.date) : "Pick a date", !!d.date],
  [d.meet ? `Meet ${clock(d.meet)}` : "Meet time", !!d.meet],
  [d.leave ? `Leave ${clock(d.leave)}` : "Leave time", !!d.leave],
];

// ── The drive in progress, and its draft (the apps' plan shape, 0229) ──

/// A new drive: one day, no date or times, no route.
export const blankDrive = () => ({ name: "", about: "", days: [blankDay()], groups: 0, cover: null, photoUrl: null, link: "", vis: visibilityOf() });

const coverBody = (c) => ({ path: c.path, ...(c.width > 0 && c.height > 0 ? { width: c.width, height: c.height } : {}) });

/// The plan draft_save keeps (iOS and Android write it): {v, kind, name, days:
/// [{date, meet, leave, place?, route_id}], choosing_day, about?, cover?
/// {path, width, height} | photo_url?, groups?, registration_url?, and Route
/// Visibility's three keys when it isn't the default}. Never a top-level note
/// or notes (route_drafts' trigger strips them).
export function planOf(drive, choosingDay = 0) {
  const plan = { v: 1, kind: "club_drive", name: (drive.name || "").trim(), choosing_day: choosingDay };
  plan.days = drive.days.map((d) => {
    const o = {};
    if (d.date) o.date = d.date;
    if (d.meet) o.meet = d.meet;
    if (d.leave) o.leave = d.leave;
    if (d.place) o.place = d.place;
    if (d.route?.id) o.route_id = String(d.route.id).toLowerCase();
    return o;
  });
  if ((drive.about || "").trim()) plan.about = drive.about.trim();
  if (drive.cover?.path) plan.cover = coverBody(drive.cover);
  else if (drive.photoUrl) plan.photo_url = drive.photoUrl;
  if (drive.groups >= 2) plan.groups = drive.groups;
  if ((drive.link || "").trim()) plan.registration_url = drive.link.trim();
  if (drive.vis && !plainVisibility(drive.vis)) Object.assign(plan, visibilityBody(drive.vis));
  return plan;
}

/// draft_save's p_roads: the picked route ids, lower case, in day order (days with none skipped).
export const roadsOf = (drive) => drive.days.map((d) => d.route?.id && String(d.route.id).toLowerCase()).filter(Boolean);

const textOf = (v) => (typeof v === "string" ? v : "");
/// A drive in progress from a saved draft's plan; null for anything else.
/// Each day's route is { id } until the page reads it.
export function driveOfPlan(plan) {
  if (!plan || plan.kind !== "club_drive") return null;
  const days = (Array.isArray(plan.days) ? plan.days : []).map((d) => ({
    date: textOf(d?.date), meet: textOf(d?.meet), leave: textOf(d?.leave), leaveSet: !!textOf(d?.leave),
    ...(d?.place && typeof d.place === "object" ? { place: d.place } : {}),
    route: textOf(d?.route_id) ? { id: d.route_id.toLowerCase() } : null,
  }));
  const c = plan.cover;
  const cover = c && typeof c.path === "string" && c.path.startsWith("album-photos/")
    ? { path: c.path, width: Number(c.width) || null, height: Number(c.height) || null } : null;
  const groups = Number.isInteger(plan.groups) && plan.groups >= 2 && plan.groups <= 15 ? plan.groups : 0;
  return {
    name: textOf(plan.name), about: textOf(plan.about),
    days: days.length ? days : blankDrive().days,
    groups, cover, link: textOf(plan.registration_url), vis: visibilityOfPlan(plan),
    photoUrl: !cover && typeof plan.photo_url === "string" ? plan.photo_url : null,
    choosingDay: Number.isInteger(plan.choosing_day) ? Math.max(0, Math.min(plan.choosing_day, Math.max(0, days.length - 1))) : 0,
  };
}

/// A draft's first missing thing, in the page's order, day by day: its
/// route, then its date, then its meet and leave (Product S3 12/15; the
/// apps' ClubDriveDraftMissing). A route in `unusable` counts as missing.
export function firstMissing(plan, unusable = new Set()) {
  const days = Array.isArray(plan?.days) && plan.days.length ? plan.days : [{}];
  for (let i = 0; i < days.length; i++) {
    const d = days[i] || {};
    if (!d.route_id || unusable.has(String(d.route_id).toLowerCase())) return { what: "route", day: i + 1 };
    if (!d.date) return { what: "date", day: i + 1 };
    if (!d.meet || !d.leave) return { what: "times", day: i + 1 };
  }
  return { what: "nothing" };
}
export function needsText(m) {
  if (m.what === "route") return `Day ${m.day} needs a route`;
  if (m.what === "date") return `Day ${m.day} needs a date`;
  if (m.what === "times") return `Day ${m.day} needs meet and leave times`;
  return "Ready to create";
}

/// Create Drive's rule: a name, and every day dated, timed and routed.
/// Save's (a drive that exists): the same, a day's route aside.
export const ready = (drive, { routes = true } = {}) => !!(drive.name || "").trim() && drive.days.every((d) => d.date && d.meet && d.leave && (!routes || d.route?.id));

/// Edited since it opened: anything typed or picked.
export const sameDrive = (a, b) => JSON.stringify(planOf(a)) === JSON.stringify(planOf(b));

/// The first thing in the way of a ready drive: → { text, day? } or null.
/// `saved`: a drive's days as they are on the server, which may be in the past.
export function problemOf(drive, { zone, now = Date.now(), saved = [] } = {}) {
  const many = drive.days.length > 1;
  for (let i = 0; i < drive.days.length; i++) {
    const d = drive.days[i], label = many ? `Day ${i + 1}` : "The drive";
    if (i && d.date <= drive.days[i - 1].date) return { text: `Day ${i + 1} has to be after Day ${i}.`, day: i };
    if (d.leave < d.meet) return { text: `${label} leaves before it meets. Check the times.`, day: i };
  }
  for (let i = 0; i < drive.days.length; i++) {
    const d = drive.days[i];
    const w = dayWhenProblem(d, { zone, now, was: d.id ? saved.find((s) => s.id === d.id) : null });
    if (w) return { text: w.text, day: i };
  }
  return null;
}

/// drive_create_with_routes' p_drive: the name, the time zone, each day's
/// date and times, About, the uploaded cover (0235) or an older draft's
/// photo, and Route Visibility when it isn't the default.
export function driveBody(drive, timeZone) {
  const body = { name: drive.name.trim(), time_zone: timeZone, days: drive.days.map((d) => ({ date: d.date, meet: d.meet, leave: d.leave, ...(d.place?.name ? { place: d.place } : {}) })) };
  if ((drive.about || "").trim()) body.description = drive.about.trim();
  if (drive.cover?.path) body.cover = coverBody(drive.cover);
  else if (drive.photoUrl) body.photo_url = drive.photoUrl;
  if ((drive.link || "").trim()) body.registration_url = drive.link.trim();
  if (drive.vis && !plainVisibility(drive.vis)) Object.assign(body, visibilityBody(drive.vis));
  return body;
}

// ── A drive that exists (Edit Details), and one duplicated ──

const routeOf = (routes, day) => {
  const [r, ...rest] = (routes || []).filter((x) => x.day_id === day.id).sort((a, b) => (a.position || 0) - (b.position || 0));
  return r ? { id: String(r.route_id).toLowerCase(), name: r.payload?.name || "", token: r.share_token || "", yours: r.yours !== false, payload: r.payload || null,
    rest: rest.map((x) => ({ route_id: x.route_id, share_token: x.share_token, ...(x.label ? { label: x.label } : {}) })) } : null;
};
const inOrder = (days) => [...(days || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.date || "").localeCompare(String(b.date || "")));
const hm = (t) => String(t || "").slice(0, 5);
/// drive_get's drive and drive_routes' rows as the form has them. `cover`:
/// its album cover (drive_album), { id, path } or { id, url }.
export function driveOfSaved(d, routes, cover = null) {
  const days = inOrder(d.days).map((x) => ({ id: x.id, date: x.date || "", meet: hm(x.meet), leave: hm(x.leave), leaveSet: true, ...(x.place ? { place: x.place } : {}), route: routeOf(routes, x) }));
  return {
    name: d.name || "", about: d.description || "", groups: 0, link: d.registration_url || "", vis: visibilityOfDrive(d.route_visibility),
    days: days.length ? days : blankDrive().days,
    cover: cover?.path ? { path: `album-photos/${cover.path}` } : null, photoUrl: cover?.url || (cover ? null : d.photo_url || null),
    // What its picture is now, for a save: an album photo, or an older drive's photo_url.
    coverId: cover?.id || null, legacy: d.photo_url || null,
  };
}
/// Duplicate Drive: "<name> (copy)", the same days with their times and
/// routes and no dates, About, the photo and Route Visibility (0254), and its
/// number of driving groups.
export function copyOfSaved(d, routes, groups = 0) {
  const was = driveOfSaved({ ...d, registration_url: null }, routes);
  return { ...was, groups: groups || 0, coverId: null, legacy: null, name: `${was.name.slice(0, 73)} (copy)`, days: was.days.map(({ id, ...x }) => ({ ...x, date: "", route: x.route ? { ...x.route, from: true } : null })) };
}
/// drive_update's patch: what the form changed, or null.
export function patchOf(was, drive) {
  const patch = {};
  if (drive.name.trim() !== was.name) patch.name = drive.name.trim();
  if (drive.about.trim() !== was.about.trim()) patch.description = drive.about.trim();
  if ((drive.link || "").trim() !== was.link) patch.registration_url = drive.link.trim() || null;
  // photo_url is only ever cleared: a new picture is an album photo.
  if (was.legacy && !drive.cover && !drive.photoUrl) patch.photo_url = null;
  if (!sameVisibility(was.vis, drive.vis)) Object.assign(patch, visibilityBody(drive.vis));
  return Object.keys(patch).length ? patch : null;
}
/// Its days: which come off, and which are put (new, or their date or times changed).
export function dayChanges(was, drive) {
  const gone = was.days.filter((d) => d.id && !drive.days.some((x) => x.id === d.id)).map((d) => d.id);
  const put = drive.days.filter((d) => {
    const old = d.id && was.days.find((x) => x.id === d.id);
    return !old || old.date !== d.date || old.meet !== d.meet || old.leave !== d.leave;
  });
  return { gone, put };
}

// ── The club's color ──

/// A picked row's ground on a light page: the club's color, very pale.
export function tintOf(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || "")) return "";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const most = Math.max(r, g, b), d = most - Math.min(r, g, b);
  const hue = !d ? 0 : most === r ? 60 * (((g - b) / d + 6) % 6) : most === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return `hsl(${Math.round(hue)} ${d < 12 ? 0 : 100}% 96.7%)`;
}

/// The page's address: a club, a draft to open, and the drive it duplicates.
export const newDriveHref = (org, draft = null, copy = null) => `/club/new/?org=${encodeURIComponent(org)}${draft ? `&draft=${encodeURIComponent(draft)}` : ""}${copy ? `&copy=${encodeURIComponent(copy)}` : ""}`;
