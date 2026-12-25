/// A route's time (Product's E6-4; as time-words.js driveTime): "42 min",
/// from an hour "9h 24m" / "1h".
const driveTime = (minutes) => { const m = Math.max(0, Math.round(Number(minutes) || 0)); return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`; };
// Club v2's words and rules (Club-v2-Requirements-2026-11-09.md), with no
// DOM and no network so scripts/plan-tests can run them under node.

const DAY = 86400000;

/// "2026-12-12" as a local date (never shifted by the time zone).
export function parseDay(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

/// A local date as "2026-12-12".
export function isoDay(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/// "2026-12-12" → "2026-12-13" (or -1 for the day before).
export function addDays(iso, n) {
  const d = parseDay(iso);
  return d ? isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)) : "";
}

/// "Sat, Dec 12".
export function dayText(iso) {
  const d = parseDay(iso);
  return d ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
}

/// "Sat, Dec 12 – Sun, Dec 13", one date for one day, "No date yet" for none.
export function datesText(days = []) {
  const dates = days.map((d) => d.date).filter(Boolean).sort();
  if (!dates.length) return "No date yet";
  const first = dayText(dates[0]);
  const last = dayText(dates[dates.length - 1]);
  return first === last ? first : `${first} – ${last}`;
}

/// "08:00" → "8:00 AM"; "" for none.
export function timeText(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ""));
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

// ── The free first drive (Chris 11/30; Product's spec, Final; 0156) ──

/// A club with no plan has one free drive: everything in the plan on it,
/// up to 4 days, the first within 180 days of when it's made. org_json's
/// free_drive_state: "open" (to make), "planned", "done"; "plan" or "none"
/// otherwise.
export const FREE_DRIVE = { days: 4, leadDays: 180 };
export const FREE_DRIVE_WORDS = {
  eyebrow: "Free drive",
  open: "Your first drive is free. No card needed.",
  planned: (name, dates) => `Free drive: ${name}, ${dates}. No card needed.`,
  done: (name) => `${name} was your free drive. Upgrade to plan your next one.`,
  next: (price) => `Your first drive is free. To plan another, upgrade to Club: ${price} a year.`,
  limits: "Your free drive can be up to 4 days, starting within 180 days. For more, upgrade to Club.",
  startClub: "Start Club",
  // Start a club, no card: the line in the trial chip's place, and the button.
  startLine: "Your club's first drive is free. No card needed.",
  startGo: "Start your club",
  // A new club with none to have (its organizers had one, or a plan): above Start Club's terms.
  none: "You've used your free drive on another club already.",
  // The notice (0156's free_drive_ended), to the owner and organizers.
  endedTitle: "Your free drive is done",
  endedLine: "Upgrade on your club's page to plan the next drive.",
};

/// The club's home is its own while its free drive can be made, is ahead or is done.
export const onFreeDrive = (org) => !!org && ["open", "planned", "done"].includes(org.free_drive_state);

/// Club home's panel for a club with no plan: { label, text } (no meter), and
/// the line above First steps once its free drive is done.
export function freeDrivePanel(org) {
  const f = org?.free_drive;
  const state = org?.free_drive_state;
  const dates = f ? datesText([{ date: f.first_day }, { date: f.last_day }]) : "";
  return {
    label: FREE_DRIVE_WORDS.eyebrow,
    text: state === "planned" && f ? FREE_DRIVE_WORDS.planned(f.name, dates) : state === "open" ? FREE_DRIVE_WORDS.open : "",
    done: state === "done" && f ? FREE_DRIVE_WORDS.done(f.name) : "",
  };
}

/// The card step (Legal 2a, with Chris's 14-day refund), as org-billing's
/// clubTerms says it on Checkout: for the first paint, and again once a
/// promo code changes the price. today: what's charged today, when it's
/// known and differs (tax).
export function clubTerms(priceCents, todayCents = priceCents) {
  const price = priceText(priceCents / 100), today = priceText(todayCents / 100);
  return `Club is US ${price} a year. You'll be charged ${today} today, and again each year on this date at the current price, ` +
    `until the club's owner cancels. Cancel any time in the club's settings; the club keeps Club until the end of the period ` +
    `it has paid for. If you change your mind within 14 days of paying, write to support@carve.run for a full refund. ` +
    `We'll email a receipt and a reminder 30 days before each renewal.`;
}
export const clubPayButton = (cents) => `Pay ${priceText(cents / 100)} and start Club`;

/// A plan's trial in days, from plans.js's "14 days free" (Individual); 0 for none (Club since 12/01).
export const trialDays = (plan) => Number(/(\d+) days/.exec(plan?.trial || "")?.[1]) || 0;

/// "$499", "$49.99".
export const priceText = (dollars) => `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;

/// The line above a club day link's route name (Chris, 11/11): "Golden Gate
/// Run · Day 2 · Sat, Nov 22 · meet at 8:00 AM", from route_drive. "Day N"
/// only on a drive of more than one day, found by the day's date (a link can
/// follow its day to another route, 0091). Null without a name or a date.
export function dayHeadline(drive) {
  const name = String(drive?.drive_name || "").trim();
  const when = dayText(drive?.day_date);
  if (!name || !when) return null;
  const days = drive.days || [];
  const i = days.findIndex((d) => d?.date === drive.day_date);
  const meet = timeText(drive.meet);
  return [name, days.length > 1 && i >= 0 ? `Day ${i + 1}` : null, when, meet ? `meet at ${meet}` : null].filter(Boolean).join(" · ");
}

/// A drive's status on Club home (Chris, 11/9): Completed after its last
/// day, else Ready once every day has a route, else Draft. A day is
/// routed when the server says so (`routed`) or has a route.
export function stageOf(drive, today = isoDay(new Date())) {
  const days = drive?.days || [];
  const dates = days.map((d) => d.date).filter(Boolean).sort();
  if (dates.length && dates[dates.length - 1] < today) return "completed";
  return days.length && days.every(dayRouted) ? "ready" : "draft";
}
export const dayRouted = (d) => !!(d?.routed ?? d?.routes?.length);
export const STAGE_WORDS = { draft: "Draft", ready: "Ready", completed: "Completed" };

/// Club home's two lists: Upcoming (soonest first, undated drafts on top)
/// and Past (latest first). Cancelled drives show in neither.
export function splitHome(drives = [], today = isoDay(new Date())) {
  const live = drives.filter((d) => d.status !== "cancelled");
  const first = (d) => (d.days || []).map((x) => x.date).filter(Boolean).sort()[0] || "";
  const last = (d) => (d.days || []).map((x) => x.date).filter(Boolean).sort().pop() || "";
  const upcoming = live.filter((d) => stageOf(d, today) !== "completed").sort((a, b) => first(a).localeCompare(first(b)));
  const past = live.filter((d) => stageOf(d, today) === "completed").sort((a, b) => last(b).localeCompare(last(a)));
  return { upcoming, past };
}

/// "1 of 2 days planned".
export function plannedLine(days = []) {
  const done = days.filter(dayRouted).length;
  return days.length === 1 ? (done ? "Route planned" : "No route yet") : `${done} of ${days.length} days planned`;
}

/// Day labels: "Day 1 · Sat, Dec 12" once there are two days or more,
/// just the date for one (the wires: "Day N" only after + Add a day).
export function dayLabel(days, i) {
  const date = dayText(days[i]?.date) || "No date yet";
  return days.length > 1 ? `Day ${i + 1} · ${date}` : date;
}

/// Club home's eyebrow: "Club plan · trial, 24 days left", "Club plan",
/// "No plan yet". `status` is org-billing's (the owner's only).
export function planEyebrow(planName, status, now = Date.now()) {
  if (!planName) return "No plan yet";
  const ends = status?.trial_ends_at ? Date.parse(status.trial_ends_at) : NaN;
  if (Number.isFinite(ends) && ends > now) {
    const left = Math.max(1, Math.ceil((ends - now) / DAY));
    return `${planName} plan · trial, ${left} ${left === 1 ? "day" : "days"} left`;
  }
  return `${planName} plan`;
}

/// The plan card on Start a club (O1, board v41): Club alone, from
/// plans.js (one plan, Chris 11/10 afternoon). No drive pass line while
/// passes are paused.
export function planCards(plans) {
  return plans.filter((p) => p.for === "organizers").map((p) => ({
    plan: p.plan,
    name: p.name,
    price: p.price,
    lines: ["Multi-day drives", "Pre-drives with your crew", "Route Visibility: choose who sees each drive's route, and when", `${p.organizers} organizers`],
  }));
}

/// "Free trial ends Dec 3. First charge Dec 3." and the like (O2c).
export function billingLine(status) {
  const when = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  if (status?.trial_ends_at) return status.cancel_at_period_end ? `Free trial ends ${when(status.trial_ends_at)}. Nothing will be charged.` : `Free trial ends ${when(status.trial_ends_at)}. First charge ${when(status.trial_ends_at)}.`;
  if (status?.renews_at) return status.cancel_at_period_end ? `Ends ${when(status.renews_at)}.` : `Renews ${when(status.renews_at)}.`;
  return "";
}

/// The pre-run view's crew line (O6). No Note button: Mark and Note are
/// removed (Chris, 11/10 night); the crew leave the usual review.
export function crewLine(prerunDate) {
  return prerunDate ? "Send your crew these links, the same ones drivers get later." : "";
}

/// The title on a drive day's Share, pre-drive and route pages (Chris,
/// 11/10): with several days, this day's route from its start to its end
/// ("Clayton → Bridgeport"), else "Day N"; one day, the drive's name.
export function shareTitle({ dayCount, n, payload, driveName }) {
  if (dayCount <= 1) return driveName || payload?.name || "";
  const from = String(payload?.startName || "").trim(), to = String(payload?.endName || "").trim();
  return from && to ? `${from} → ${to}` : `Day ${n}`;
}

/// The club's trial from orgs_mine, for when billing has no subscription to
/// say (a trial set without Stripe, as on the test branch): what
/// planEyebrow and billingLine take.
export const trialStatus = (org) => (org?.trial_ends_at ? { trial_ends_at: org.trial_ends_at } : null);

/// The new-drive form's days, checked: each needs a date, each later day
/// after the one before, the pre-run (if on) before the first day.
/// → null, or what to fix.
export function formProblem(form) {
  return formProblemAt(form)?.text ?? null;
}

/// formProblem, with where to say it: { text, at } where at is "name",
/// "prerun", or { day, field: "date" | "leave" } (Chris, 11/14: the
/// message on the field and in the top line, in red).
export function formProblemAt({ name, days, prerun, prerunWas = null, today = isoDay(new Date()) }) {
  if (!String(name || "").trim()) return { text: "Add the drive's name.", at: "name" };
  for (let i = 0; i < days.length; i++) {
    const label = days.length > 1 ? `Day ${i + 1}` : "The drive";
    if (!days[i].date) return { text: `${label} needs a date.`, at: { day: i, field: "date" } };
    if (i && days[i].date <= days[i - 1].date) return { text: `Day ${i + 1} has to be after Day ${i}.`, at: { day: i, field: "date" } };
    if (days[i].meet && days[i].leave && days[i].leave < days[i].meet) return { text: `${label} leaves before it meets. Check the times.`, at: { day: i, field: "leave" } };
  }
  if (prerun?.on) {
    if (!prerun.date) return { text: "Pick the pre-drive's date, or choose No.", at: "prerun" };
    // Never a new date already gone (a saved one that has passed may stay).
    if (prerun.date < today && prerun.date !== prerunWas) return { text: "Pick a pre-drive date from today on.", at: "prerun" };
    if (prerun.date >= days[0].date) return { text: "The pre-drive has to be before the drive.", at: "prerun" };
  }
  return null;
}

/// An empty date's stand-in, in the locale's order: "mm / dd / yy" in the
/// US, "dd / mm / yy" in Britain, "yy / mm / dd" in Sweden.
export function blankPattern(locale = undefined) {
  try {
    const parts = new Intl.DateTimeFormat(locale, { year: "2-digit", month: "2-digit", day: "2-digit" }).formatToParts(new Date(2033, 10, 22));
    const order = parts.filter((p) => ["year", "month", "day"].includes(p.type)).map((p) => ({ year: "yy", month: "mm", day: "dd" })[p.type]);
    if (order.length === 3) return order.join(" / ");
  } catch {}
  return "mm / dd / yy";
}

/// A day card's thumbnail (board O4): the route's line fitted into a
/// `w`×`h` box with `pad` around it, north up, longitude scaled by the
/// latitude so shapes keep their proportions; at most `most` points.
/// → { d, start: [x, y], end: [x, y] } or null without a line.
export function thumbPath(payload, w = 150, h = 90, { pad = 10, most = 120 } = {}) {
  const geo = (payload?.pathGeometry || []).filter((p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude));
  if (geo.length < 2) return null;
  const step = Math.max(1, Math.ceil(geo.length / most));
  const pts = geo.filter((_, i) => i % step === 0 || i === geo.length - 1);
  const k = Math.cos((pts.reduce((a, p) => a + p.latitude, 0) / pts.length) * Math.PI / 180);
  const xs = pts.map((p) => p.longitude * k), ys = pts.map((p) => p.latitude);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-9), (h - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const ox = (w - (x1 - x0) * scale) / 2, oy = (h - (y1 - y0) * scale) / 2;
  const at = (i) => [Math.round((ox + (xs[i] - x0) * scale) * 10) / 10, Math.round((oy + (y1 - ys[i]) * scale) * 10) / 10];
  const xy = pts.map((_, i) => at(i));
  return { d: xy.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" "), start: xy[0], end: xy[xy.length - 1] };
}

/// A route's shape as SVG markup (club flow mock v11): the real line, the
/// start, the stops and the end on plain ground, no tiles. Numbers and our
/// own colours only, so it's safe as markup. "" without a line.
/// pins: false for a list's small thumbnail (the line alone, muted when past).
export function shapeSvg(payload, { w = 540, h = 300, pad = 34, pins = true, muted = false } = {}) {
  const geo = (payload?.pathGeometry || []).filter((p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude));
  if (geo.length < 2) return "";
  const step = Math.max(1, Math.ceil(geo.length / 240));
  const pts = geo.filter((_, i) => i % step === 0 || i === geo.length - 1);
  const k = Math.cos((pts.reduce((a, p) => a + p.latitude, 0) / pts.length) * Math.PI / 180);
  const xs = pts.map((p) => p.longitude * k), ys = pts.map((p) => p.latitude);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-9), (h - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const ox = (w - (x1 - x0) * scale) / 2, oy = (h - (y1 - y0) * scale) / 2;
  const r1 = (n) => Math.round(n * 10) / 10;
  const at = (lat, lon) => [r1(ox + (lon * k - x0) * scale), r1(oy + (y1 - lat) * scale)];
  const xy = pts.map((p) => at(p.latitude, p.longitude));
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  if (!pins) return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="${muted ? "#7D857F" : "#6FD39A"}" stroke-width="${r1(w / 45)}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const stops = (payload.allWaypoints || payload.waypoints || [])
    .filter((p) => p?.type === "stop" && Number.isFinite(p.location?.latitude) && Number.isFinite(p.location?.longitude))
    .map((p) => at(p.location.latitude, p.location.longitude));
  const dot = ([x, y], r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#0E1210" stroke-width="3"/>`;
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">`
    + `<path d="${d}" fill="none" stroke="#0E1210" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="${d}" fill="none" stroke="#6FD39A" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
    + dot(xy[0], 9, "#2DA160") + stops.map((s) => dot(s, 8, "#E07B39")).join("") + dot(xy[xy.length - 1], 9, "#EEF1EE")
    + "</svg>";
}

/// A day's route on its card: "Coastal Run · 182 mi · 3 stops" (the
/// route's name from its saved payload).
export function routeLine(payload, miles = true) {
  if (!payload) return "";
  const m = Number(payload.pathDistanceMeters) || 0;
  const distance = m ? (miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`) : "";
  const stops = (payload.allWaypoints || payload.waypoints || []).filter((w) => w.type === "stop").length;
  return [payload.name || "Untitled route", distance, stops ? `${stops} ${stops === 1 ? "stop" : "stops"}` : ""].filter(Boolean).join(" · ");
}

/// The drive page's header line: "Sat, Dec 12 – Sun, Dec 13 · meet 8:00 AM".
export function driveLine(days = [], drivers = "") {
  const meet = timeText(days[0]?.meet);
  return [datesText(days), meet ? `meet ${meet}` : "", drivers].filter(Boolean).join(" · ");
}

/// The pre-run's first date: a week before Day 1, never before today.
export function prerunDefault(day1, today = isoDay(new Date())) {
  if (!day1) return "";
  const week = addDays(day1, -7);
  return week < today ? today : week;
}

/// A new day's times, real values and never placeholders (Chris, 11/10:
/// a grey "12:30 PM" read as set, and the branch refuses a day without
/// both times): meet 8:00 AM, leave half an hour later.
export const DEFAULT_MEET = "08:00";
export const LEAVE_AFTER_MINUTES = 30;

/// Leave, half an hour after `meet` ("HH:MM"); past midnight it stops at 23:59.
export function leaveAfter(meet) {
  const m = /^(\d{1,2}):(\d{2})/.exec(meet || "");
  if (!m) return "";
  const t = Math.min(Number(m[1]) * 60 + Number(m[2]) + LEAVE_AFTER_MINUTES, 23 * 60 + 59);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/// What an emptied time says on its field: both are needed.
export const TIME_MISSING = { meet: "Add a meet time", leave: "Add a leave time" };

/// No drive in the past (Chris, 11/10; 0061's day_past and meet_soon): what
/// the date or the meet time says on its field.
export const DAY_WHEN = { past: "Pick a date from today on.", soon: "Meet at least 30 minutes from now." };
export const MEET_AHEAD_MINUTES = 30;

/// Today and the minute of the day now, in `zone` (the drive's): { date, minutes }.
export function zoneNow(now = Date.now(), zone = undefined) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...(zone ? { timeZone: zone } : {}) })
    .formatToParts(new Date(now)).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/// A day's date and meet time against now, as the server checks them: a
/// saved day left as it was is never refused (a completed drive keeps its
/// date); otherwise no date before today, and today's meet 30 minutes out.
/// `was`: the saved day, if any. → { field: "date" | "meet", text } or null.
export function dayWhenProblem(day, { was = null, now = Date.now(), zone = undefined } = {}) {
  const hm = (t) => (t || "").slice(0, 5);
  if (was && was.date === day.date && hm(was.meet) === hm(day.meet) && hm(was.leave) === hm(day.leave)) return null;
  if (!day.date) return null;
  const at = zoneNow(now, zone);
  if (day.date < at.date) return { field: "date", text: DAY_WHEN.past };
  const m = /^(\d{1,2}):(\d{2})/.exec(day.meet || "");
  if (day.date === at.date && m && Number(m[1]) * 60 + Number(m[2]) < at.minutes + MEET_AHEAD_MINUTES) return { field: "meet", text: DAY_WHEN.soon };
  return null;
}

/// The pre-run card's line: before its date, what to do; on or after it,
/// when it was (a past date said "before" it, 11/10). No report in Step 1.
export function prerunLine(iso, today = isoDay(new Date())) {
  const day = dayText(iso).replace(/^\w+, /, "");
  if (iso > today) return `Send your crew the route links before ${day}.`;
  return iso === today ? "The pre-drive is today." : `The pre-drive was ${day}.`;
}

/// The drive's drivers for its header (Chris, 11/10; 0087's `drivers`,
/// signed in through the links, organizers not counted): "4 drivers",
/// never "of" a cap (one plan, no cap: board O4, v41). A number only; ""
/// while the field isn't there.
export function driversText(drive) {
  const n = drive?.drivers;
  if (!Number.isInteger(n) || n < 0) return "";
  return n === 1 ? "1 driver" : `${n} drivers`;
}

// ── Club home's next-drive card and lists (club flow mock v11, Chris 11/13) ──

/// A drive's status chip, saying what to do: "1 of 2 days planned" (or
/// "No route yet" for one day), "Ready to share", "Done". tone: warn, ok, done.
export function statusChip(drive, today = isoDay(new Date())) {
  const stage = stageOf(drive, today);
  if (stage === "completed") return { text: "Done", tone: "done" };
  if (stage === "ready") return { text: "Ready to share", tone: "ok" };
  return { text: plannedLine(drive?.days || []), tone: "warn" };
}

/// Whole days from today to the drive's first date; null with no date.
export function daysToGo(days = [], today = isoDay(new Date())) {
  const first = days.map((d) => d.date).filter(Boolean).sort()[0];
  const a = parseDay(first), b = parseDay(today);
  return a && b ? Math.max(0, Math.round((a - b) / DAY)) : null;
}

/// The next drive's card: chip, the "when" line, the stat strip, the
/// progress bar and its two buttons. `routes`: drive_routes (each day's
/// first route, with its payload). miles: true for mi, false for km.
export function nextCard(drive, routes = [], { today = isoDay(new Date()), miles = true } = {}) {
  const days = drive?.days || [];
  const byDay = new Map();
  for (const r of routes) if (!byDay.has(r.day_id) || r.position < byDay.get(r.day_id).position) byDay.set(r.day_id, r);
  const ds = days.map((d) => ({ ...d, routed: d.routed ?? byDay.has(d.id), route: byDay.get(d.id) || null }));
  const several = ds.length > 1;
  const dayName = (i) => (several ? `Day ${i + 1}` : "");
  const meet = timeText(ds[0]?.meet);
  const when = [datesText(ds), meet ? `meet ${meet}` : ""].filter(Boolean).join(" · ");
  const count = [];
  const go = daysToGo(ds, today);
  if (go !== null) count.push(go === 0 ? { n: "Today", label: "drive day" } : { n: String(go), label: go === 1 ? "day to go" : "days to go" });
  const firstRouted = ds.findIndex((d) => d.route?.payload);
  if (firstRouted >= 0) {
    const p = ds[firstRouted].route.payload;
    const m = Number(p.pathDistanceMeters) || 0;
    if (m) count.push({ n: String(Math.round(miles ? m / 1609.344 : m / 1000)), label: `${miles ? "miles" : "km"}${several ? ` · Day ${firstRouted + 1}` : ""}` });
    const stops = (p.allWaypoints || p.waypoints || []).filter((w) => w.type === "stop").length;
    count.push({ n: String(stops), label: stops === 1 ? "stop" : "stops" });
  }
  const done = ds.filter((d) => d.routed).length;
  const open = ds.findIndex((d) => !d.routed);
  // Chris, 12/01: no pill and no bar on the card; a day still without a
  // route said in one plain line, nothing when every day has one.
  const progress = { pct: ds.length ? Math.round((done / ds.length) * 100) : 0,
    text: open >= 0 ? (several ? `Day ${open + 1} needs a route` : "Needs a route") : "" };
  // One link covers every day: Open, the drive's page (not Share Day N).
  const acts = [];
  if (open >= 0) acts.push({ kind: "plan", day: open + 1, text: several ? `Plan Day ${open + 1}` : "Plan route", primary: true });
  acts.push({ kind: "open", text: "Open", primary: open < 0 });
  return { chip: statusChip({ days: ds }, today), when, count, progress, acts, shapeDay: firstRouted, dayName };
}

/// A list row's line: "Mon, Jan 11 · 52 mi" (the first routed day's
/// distance when its route is at hand).
export function rowLine(days = [], routes = [], miles = true) {
  const r = [...routes].sort((a, b) => a.position - b.position).find((x) => x.payload?.pathDistanceMeters);
  const m = Number(r?.payload?.pathDistanceMeters) || 0;
  return [datesText(days), m ? (miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`) : ""].filter(Boolean).join(" · ");
}

/// Two letters for an organizer's circle, from their email: dana.moore@ → DM, sam@ → SA.
export function initials(email = "") {
  const local = String(email).split("@")[0].replace(/[0-9]+/g, " ");
  const parts = local.split(/[._\-+ ]+/).filter(Boolean);
  const two = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || "?").slice(0, 2);
  return two.toUpperCase();
}

/// A name's initials (QA W7), as the server gives the name (account_name:
/// first and last, else the display name, else the username); "" with no
/// name, the server's "A Carve driver" for an account with none (0153)
/// included. organizerInitials falls back to the address.
export const NO_NAME = "A Carve driver";
export function nameInitials(name = "") {
  const parts = String(name === NO_NAME ? "" : name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}

/// An organizer's circle (Chris's E2E 11/30, E1-10): their name's initials;
/// with no name (an account that never set one, which the server sends as
/// "A Carve driver") or an invite not yet taken, their address's first
/// letter, as the site's bar shows that account.
export function organizerInitials(m) {
  return nameInitials(m?.joined ? m.name : "") || String(m?.email || "").trim().charAt(0).toUpperCase();
}

/// The trial's quiet meter: { label, used (0–100), text } or, on a paid
/// plan, no meter. status: org-billing's or orgs_mine's trial_ends_at.
export function trialMeter(plan, status, now = Date.now()) {
  const ends = status?.trial_ends_at ? Date.parse(status.trial_ends_at) : NaN;
  const total = trialDays(plan) || 30;
  const price = Number.isFinite(plan?.year) ? `${priceText(plan.year)} a year` : "";
  if (Number.isFinite(ends) && ends > now) {
    const left = Math.max(1, Math.ceil((ends - now) / DAY));
    return { label: `${plan?.name || "Club"} plan · free trial`, used: Math.round(Math.min(1, Math.max(0, (total - left) / total)) * 100),
      text: `${left} ${left === 1 ? "day" : "days"} left.${price ? ` Then ${price}.` : ""}` };
  }
  const renews = status?.renews_at ? Date.parse(status.renews_at) : NaN;
  return { label: `${plan?.name || "Club"} plan`, used: null,
    text: Number.isFinite(renews) ? `Renews ${new Date(renews).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}.` : "" };
}

// ── The drive page (club flow mock v11, screen 5) ──

/// "in 24 days", "tomorrow", "today"; "" once it's begun or with no date.
export function inDays(days = [], today = isoDay(new Date())) {
  const n = daysToGo(days, today);
  const first = days.map((d) => d.date).filter(Boolean).sort()[0];
  if (n === null || first < today) return "";
  return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
}

/// "1h 5m" or "52 min" from seconds (E6-4).
export function durationText(seconds) {
  return driveTime((Number(seconds) || 0) / 60);
}

/// A routed day's facts: [{ b, rest }]: "84 mi", "2 h 50 min driving", "3 stops".
export function routeFacts(payload, miles = true) {
  if (!payload) return [];
  const out = [];
  const m = Number(payload.pathDistanceMeters) || 0;
  if (m) out.push({ b: miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`, rest: "" });
  if (Number(payload.pathDurationSeconds) > 0) out.push({ b: durationText(payload.pathDurationSeconds), rest: "driving" });
  const stops = (payload.allWaypoints || payload.waypoints || []).filter((w) => w.type === "stop").length;
  out.push({ b: String(stops), rest: stops === 1 ? "stop" : "stops" });
  return out;
}

/// A day's meet and leave: ["Meet 8:00 AM at Vasona Lake Park", "Leave 8:30 AM"].
export function meetLeave(day) {
  const meet = timeText(day?.meet), leave = timeText(day?.leave);
  const place = day?.place?.label || day?.place_name || "";
  return [meet ? `Meet ${meet}${place ? ` at ${place}` : ""}` : "", leave ? `Leave ${leave}` : ""].filter(Boolean);
}

/// When drivers get Apex free on the drive's routes (0093, 0113): 30 days before
/// the first day to the day after the last. "Nov 12 to Dec 14"; "" with no dates.
export function apexWindow(days = []) {
  const dates = days.map((d) => d.date).filter(Boolean).sort();
  if (!dates.length) return "";
  const short = (iso) => dayText(iso).replace(/^\w+, /, "");
  return `${short(addDays(dates[0], -30))} to ${short(addDays(dates[dates.length - 1], 1))}`;
}

/// Choose from your routes (Chris, 11/25): the organizer's saved routes with
/// a road, newest edit first, those whose name has every word typed.
/// `rows`: routes rows { id, name, distance_meters, updated_at }; `except`: a
/// route id to leave out (the day's own).
export function libraryRows(rows = [], query = "", except = "") {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  return (rows || [])
    .filter((r) => r?.id && Number(r.distance_meters) > 0 && r.id !== except)
    .filter((r) => { const name = String(r.name || "").toLowerCase(); return words.every((w) => name.includes(w)); })
    .sort((a, b) => (Date.parse(b.updated_at || "") || 0) - (Date.parse(a.updated_at || "") || 0));
}

/// A saved route's line in the picker, in its parts: { far: "84 mi", ago: "edited Nov 12" }.
export function libraryParts(row, miles = true, now = Date.now()) {
  const m = Number(row?.distance_meters) || 0;
  const far = m ? (miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`) : "";
  const ago = updatedAgo(row?.updated_at, now).replace(/^Route updated /, "edited ").replace(/\.$/, "");
  return { far, ago };
}

/// …and as one line: "84 mi · edited Nov 12", "edited 2 h ago".
export function libraryLine(row, miles = true, now = Date.now()) {
  const { far, ago } = libraryParts(row, miles, now);
  return [far, ago].filter(Boolean).join(" · ");
}

/// "Route updated 2 min ago." from the route's last save; "" without one.
export function updatedAgo(iso, now = Date.now()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return "Route updated just now.";
  if (min < 60) return `Route updated ${min} min ago.`;
  const h = Math.round(min / 60);
  if (h < 24) return `Route updated ${h} h ago.`;
  return `Route updated ${new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.`;
}

// ── Club home's words (Product's E1 spec, Chris's E2E 11/30) ──

/// The guides behind "Show me how": organize-a-drive's steps.
export const GUIDE_PLAN = "/car-clubs/organize-a-drive/#step-2";
export const GUIDE_ORGANIZERS = "/car-clubs/organize-a-drive/#step-6";

/// The Organizers card while you're the club's only organizer (First steps'
/// Add organizers words, Final 11/30, moved there): how many more it has
/// room for; a full club says so (QA, 11/13: never "Invite up to 0 more.").
export function organizersLine(organizers = 1, cap = 5) {
  const seats = Number(cap) || 5;
  const more = Math.max(0, seats - (Number(organizers) || 1));
  return more > 0
    ? `Give your volunteers their own login to plan and change the club's drives. Invite up to ${more} more.`
    : `All ${seats} organizer seats are filled.`;
}

/// Start a club's header (E1-1): one paragraph, `lead` in bold. The free
/// first drive leads; the price is what the club pays next (plans.js's, or
/// org-billing's when it says).
export function startHead(isFree, price) {
  const apex = "Every driver on your drives gets Carve Apex at no cost.";
  return isFree
    // Chris's line (12/01, as the live site): the price in the lead, so the rest is Apex only.
    ? { lead: price ? `Your first club drive is free. Then, ${price} a year. No card needed today.` : "Your first club drive is free. No card needed today.", rest: apex }
    : { lead: price ? `Carve Club is ${price} a year.` : "Carve Club.", rest: `${apex} ${FREE_DRIVE_WORDS.none}` };
}

/// Delete this club, asked twice (Chris, 11/25 night: a club left at
/// Checkout had no way out). Only a club that never had a plan, by its
/// owner (0140's org_delete). The second step says what goes with it: its
/// drives (DevOps, 11/25: option b; no line with none) and, when it has
/// any, its other organizers' access.
export function clubDeleteWords(name, drives = 0, others = 0) {
  const what = name ? name : "this club";
  const lines = [];
  if (drives > 0) lines.push(`Its ${drives === 1 ? "drive" : `${drives} drives`}, ${drives === 1 ? "its" : "their"} days, sign-ins and notes go too. Drivers' links still open the routes.`);
  if (others > 0) lines.push(`${others === 1 ? "Its other organizer loses" : `Its ${others} other organizers lose`} it, and invites stop working.`);
  return {
    first: { h: "Delete this club?", p: "It isn't set up yet, so nothing is billed. You can't get it back.", go: "Delete club" },
    second: { h: `Delete ${what} for good?`, p: lines.length ? lines.join(" ") : "Nothing else goes with it.", go: "Yes, delete it" },
  };
}

// ── A club's look (Chris via Product, 11/25-26: the club pages refresh) ──

/// Carve green, the swatch that keeps today's header; then four more and a
/// pale grey (the mock's v13 swatches). The list's own color goes first.
export const CARVE_GREEN = "#6FD39A";
/// Twelve (Chris, 11/27: more than five): Carve green, then the families of
/// the clubs on Carve's list (blues and navies, reds, gold, racing green,
/// orange, slate), and the earlier four.
export const SWATCHES = [CARVE_GREEN, "#2F6FD6", "#1E3A8A", "#B3162B", "#8F0E1E", "#E2561B", "#E0A12E", "#9C7A1C", "#0B5D1E", "#8C6BD8", "#5C5C62", "#D8DDE0"];
/// Carve's stock covers (coast is today's band, the default).
// The stored address of a stock cover, never stamped (stamp-site.py
// versions the paths it finds; a club keeps the plain one).
const STOCK = (file) => ["https://carve.run", "assets", "club", file].join("/");
export const STOCK_COVERS = [
  { key: "coast", name: "Coast", url: STOCK("band-coast.jpg") },
  { key: "desert", name: "Desert", url: STOCK("desert.jpg") },
  { key: "forest", name: "Forest", url: STOCK("forest.jpg") },
];
export const DEFAULT_COVER = STOCK_COVERS[0].url;

const hex6 = (c) => (/^#[0-9a-f]{6}$/i.test(String(c || "")) ? String(c).toUpperCase() : null);
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/// WCAG relative luminance, 0 (black) to 1 (white).
export function luminance(color) {
  const h = hex6(color);
  if (!h) return null;
  const [r, g, b] = channels(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/// `color` mixed toward white by `t` (0 to 1).
export function lighten(color, t) {
  const h = hex6(color);
  if (!h) return null;
  return "#" + channels(h).map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/// What a club color paints: `club` (buttons, header), `ink` (text on it:
/// dark on a light color), `text` (the color as text on the dark page,
/// lightened when it's too dark to read: the mock's #B3162B reads #F08A8F),
/// and whether the header keeps Carve's own (no color, or Carve green).
export function lookColors(color) {
  const club = hex6(color);
  if (!club || club === CARVE_GREEN) return { club: null, ink: null, text: null, textLight: null, carve: true, light: false };
  const lum = luminance(club);
  const light = lum > 0.4;
  let text = club;
  for (let t = 0.15; luminance(text) < 0.3 && t <= 0.75; t += 0.15) text = lighten(club, t);
  // The color as text on a light page (Chris 12/11: Add Photos read as disabled in its pale dark-page tint): itself,
  // darkened only until it reads at 4.5:1 on white.
  let textLight = club;
  for (let t = 0.1; luminance(textLight) > 0.183 && t <= 0.9; t += 0.1) textLight = darken(club, t);
  return { club, ink: light ? "#0E1210" : "#FFFFFF", text, textLight, carve: false, light };
}

/// `color` mixed with black by `t` (0–1).
export function darken(color, t) {
  const h = hex6(color);
  if (!h) return null;
  return "#" + channels(h).map((v) => Math.round(v * (1 - t)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/// The stock covers as the site shows them, 2,400 px wide (Chris, 12/24: the
/// JPEGs behind desert and forest are 768 and 540, a blur across a page).
/// Same framing, so a club's cover_y still fits. Clubs store, and the apps
/// load, the JPEG.
const SHARP = {
  "band-coast": "/assets/club/band-coast.w2400.avif?v=33daca3744",
  desert: "/assets/club/desert.w2400.avif?v=4b3f3509eb",
  forest: "/assets/club/forest.w2400.avif?v=677f49ce05",
};
/// A stored picture as the page loads it: carve.run's own by its path (so a
/// local preview shows them too) and a stock cover sharp, anything else as it is.
export function lookSrc(url) {
  const src = typeof url === "string" ? url.replace(/^https:\/\/carve\.run(?=\/)/, "") : "";
  return SHARP[/^\/assets\/club\/([\w-]+)\.jpg$/.exec(src)?.[1]] || src;
}

/// The club's line over its name: the parent club when it's on the list and
/// a region is linked; the name large: the region's, else the club's own.
export function clubTitle(org) {
  const region = org?.region_name || "";
  return region && org?.club_name ? { kicker: org.club_name, name: region } : { kicker: "", name: org?.name || "Your club" };
}

/// The album's words (drive_album, 0142: anyone signed in with the drive's
/// link adds, any time; Chris's E2E 11/30, E2-6): `line` under the header in
/// every state, `empty` with no photos (none when you can add: the button
/// says it), `note` over the photos.
// The album's line under its header (S6) is gone from every album (Chris 12/09: in the Terms, and
// clutter; Product gate 2, as the apps' ff4565b49a). Nothing in its place: Legal's N-8 waits on Chris.
export function albumWords(album) {
  switch (album?.refusal) {
    case "sign_in": return { empty: "Sign in to add yours.", note: "" };
    case "full": return { empty: "", note: `You've added ${album.most || 20} photos, the most for one driver.` };
    default: return { empty: "", note: "" };
  }
}

/// Keep the notes?'s count, for one route or a drive's several (QA S3,
/// 11/30: a two-day drive's said "This route has 4 notes").
export const keepNotesLine = (n, routes) => routes > 1
  ? `This drive's routes have ${n} ${n === 1 ? "note" : "notes"} tied to places on them.`
  : `This route has ${n} ${n === 1 ? "note" : "notes"} tied to places on it.`;

// ── Past Drives (Chris via DevOps, 12/01; past-drives.js draws the cards) ──

/// A climb as the planner says it (as time-words.js climbText): "820 ft", "3.2K ft".
const climbText = (amount, unit) => {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (n < 1000) return `${n.toLocaleString("en-US")} ${unit}`;
  const k = Math.floor(n / 100) / 10;
  return `${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}K ${unit}`;
};

/// A drive's first day: its own first_day, else its earliest day's date.
export const firstDay = (d) => d?.first_day || (d?.days || []).map((x) => x.date).filter(Boolean).sort()[0] || null;

/// "December 2026" from a drive's first day ("2026-12-21").
export function monthYear(iso) {
  const m = /^(\d{4})-(\d{2})-\d{2}/.exec(iso || "");
  if (!m) return "";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/// Routes' figures summed: meters, seconds, climb (null where none says one).
export function totals(routes) {
  const sum = (k) => {
    const xs = (routes || []).map((r) => Number(r?.[k])).filter((n) => Number.isFinite(n) && n > 0);
    return xs.length ? xs.reduce((a, b) => a + b, 0) : null;
  };
  const climbs = (routes || []).map((r) => r?.climb_meters).filter((n) => Number.isFinite(n));
  return { meters: sum("distance_meters"), seconds: sum("duration_seconds"), climb: climbs.length ? climbs.reduce((a, b) => a + b, 0) : null };
}

/// "84 mi · 2h 50m · 3.2K ft" (km and m outside the US and the UK).
export function statsLine({ meters, seconds, climb }, miles = true) {
  const parts = [];
  if (meters > 0) parts.push(miles ? `${Math.round(meters / 1609.344)} mi` : `${Math.round(meters / 1000)} km`);
  if (seconds > 0) parts.push(driveTime(seconds / 60));
  if (Number.isFinite(climb)) parts.push(miles ? climbText(climb * 3.28084, "ft") : climbText(climb, "m"));
  return parts.join(" · ");
}

/// The section's items, newest first: past drives by their first day, routes
/// on no drive by when they were added (club_routes' added_at, 0184),
/// interleaved; a route without a date after the dated ones, in the server's order.
export function pastItems(drives, routes) {
  const items = (drives || []).map((d, i) => { const first = firstDay(d); return { kind: "drive", drive: { ...d, first_day: first }, at: first ? Date.parse(`${first}T12:00:00Z`) : null, i }; });
  (routes || []).filter((r) => !r.drive && r.added !== "drive").forEach((r, i) => items.push({ kind: "route", route: r, at: r.added_at ? Date.parse(r.added_at) : null, i: 1000 + i }));
  return items.sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity) || a.i - b.i);
}

// ── Keep planning drives: the second drive's upgrade (Chris 12/01, option B) ──
export const UPGRADE_WORDS = {
  eyebrow: "Carve Club",
  heading: "Keep planning drives",
  perYear: "a year",
  /// Under the price (Legal 2H.2: the checkout's Legal 2a sentence).
  renews: "Renews each year until the club's owner cancels.",
  body: "To continue planning drives, upgrade to Carve Club. Here's what you get:",
  // Chris's words for Club's six, the same wherever Club is listed (12/01, via Product).
  features: [
    "Advanced route planner",
    "Multi-day drives",
    "Pre-drives with your crew",
    "Offline routing, free for your drivers",
    "Run groups and photo albums",
    "Up to 10 co-organizers",
  ],
  go: "Upgrade",
  /// An organizer who isn't the owner, in Upgrade's place (Chris 12/01, via Product).
  askOwner: "Ask your club's owner to upgrade.",
  /// The checkout switched off in the app (0188; Chris 12/01, via Product): in Upgrade's place, no price, no link.
  needsClub: "Upgrade to plan your next drive.",
  needsClubAsk: "Ask your club's owner to upgrade so you can plan your next drive.",
  later: "Not now",
};
