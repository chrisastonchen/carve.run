// What a review is made of and how it's said, as the app's ReviewFlowView,
// RouteReview, ReviewRoads and DriveReviewWords (iOS 2.0). Nothing here
// touches a page (scripts/plan-tests/app-review-words.test.mjs).
import { REASONS } from "/assets/app-cards.js?v=2c6cf1135a";
import { inMiles, line, shortDay } from "/assets/app-data.js?v=e7a0bda6f4";
import { APPS_2_0 } from "/plan/club-flags.js?v=8";
import { roadName } from "/assets/road-names.js?v=40bfb5a67b";

export const RATINGS = ["love", "like", "dislike"];
export const TITLE = { love: "Loved it", like: "Liked it", dislike: "Didn’t like it" };
export const PAST = { love: "Loved", like: "Liked", dislike: "Didn’t like" };
export const VERB = { love: "loved", like: "liked", dislike: "didn’t like" };

// ── The pills ──
/// Kept with the day, not the road (RouteReview.Reason.aboutTheDay).
const DAY = new Set(["light_traffic", "lots_of_cyclists", "heavy_traffic", "slow_drivers", "police_activity", "great_weather"]);
export const listOf = (reason) => (DAY.has(reason) ? "day_reasons" : "road_reasons");
const GREAT = ["great_curves", "great_views", "smooth_pavement", "good_stops", "right_length", "light_traffic", "great_weather"];
const NOT_GREAT = ["rough_pavement", "boring_stretches", "confusing_turns", "too_narrow", "unmarked", "heavy_traffic", "lots_of_cyclists", "slow_drivers", "police_activity"];
/// Step 2's two groups: what went wrong leads for a drive they didn't like.
export const groups = (rating) => (rating === "dislike"
  ? [["WHAT WENT WRONG", NOT_GREAT], ["ANYTHING GOOD?", GREAT]] : [["WHAT WAS GREAT", GREAT], ["ANYTHING NOT GREAT?", NOT_GREAT]]);
/// A road's pills, by its verdict.
export const FOR_ROAD = {
  good: ["great_curves", "great_views", "smooth_pavement", "light_traffic"],
  bad: ["rough_pavement", "too_narrow", "unmarked", "lots_of_cyclists", "heavy_traffic", "police_activity", "boring_stretches"],
};
export const roadLabel = (reason, verdict) => (reason === "boring_stretches" && verdict === "bad" ? "Boring" : REASONS[reason]);
export const toggled = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

// ── The words ──
export const ORGANIZERS = (hasFirstName) => `This club drive’s organizers see your review with your ${hasFirstName ? "first name and last initial" : "display name or username"}.`;
/// Said after it until the 2.0 apps are out: nobody else does yet.
export const LATER = "Everyone can from Carve 2.0.";
export const organizersLine = (hasFirstName, rating, apps = APPS_2_0) => (apps || rating === "dislike" ? ORGANIZERS(hasFirstName) : `${ORGANIZERS(hasFirstName)} ${LATER}`);
export const ONLY_YOU = "Only you and organizers can see this review.";
/// Who sees it, when it isn't of one of the club drive's own days.
export const shownLine = (rating, apps = APPS_2_0) => (rating === "dislike" ? ONLY_YOU : !apps ? `${ONLY_YOU} ${rating ? LATER : "Everyone can see Loved it and Liked it from Carve 2.0."}`
  : rating ? "Anyone who opens this drive will see your review."
  : "Anyone who opens this drive sees Loved it and Liked it reviews. Only you and organizers see Didn’t like.");
/// In the reviews' place while only organizers read them.
export const NOT_YET = "Only the club’s organizers can see everyone’s reviews for now.";

const inZone = (options, zone, at) => { try { return new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone || undefined }).format(at); } catch { return new Intl.DateTimeFormat("en-US", options).format(at); } };
/// "Saturday morning", where the drive was.
export function dayAndPart(iso, zone) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const h = +inZone({ hour: "numeric", hourCycle: "h23" }, zone, at);
  return `${inZone({ weekday: "long" }, zone, at)} ${h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night"}`;
}
/// "8.4 mi" under ten, "28 mi" over (the app's Units.distance).
export function driven(meters, miles = inMiles()) {
  const n = Math.max(0, Number(meters) || 0) / (miles ? 1609.344 : 1000);
  return `${n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString("en-US")} ${miles ? "mi" : "km"}`;
}
const sentence = (reasons) => reasons.map((r) => REASONS[r]).filter(Boolean).map((w, i) => (i ? w[0].toLowerCase() + w.slice(1) : w)).join(", ");
/// "Great curves, great views · Lots of cyclists · 1 road good, 1 bad".
export function summary(review) {
  const count = (v) => review.roads.filter((r) => r.verdict === v).length;
  const [good, bad] = [count("good"), count("bad")];
  return line(sentence(review.road_reasons), sentence(review.day_reasons), [good && `${good} road${good === 1 ? "" : "s"} good`, bad && `${bad} bad`].filter(Boolean).join(", "));
}

// ── The drive ──
/// A drive_activity row (or its record alone) as the review needs it.
export function driveOf(row) {
  const r = row?.record || row;
  if (!r) return null;
  const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  return { route_id: String(row.route_id || r.routeId || "").toLowerCase(), ended_at: row.ended_at || r.endedAt, covered: Math.min(1, n(r.covered)), from: n(r.joinedMeters), to: n(r.furthestMeters), completed: r.completed === true, name: r.routeName || "" };
}
/// Half the route driven, or finished (DriveRecord.isReviewable).
export const reviewable = (drive) => !!drive && (drive.completed || drive.covered >= 0.5);
/// Of an account's drives of a route and its copies, newest first: the one to
/// review. Each copy goes by its latest drive (ReviewStore.reviewableDrive).
export function driveToReview(rows) {
  const seen = new Set();
  return rows.map(driveOf).filter((d) => !seen.has(d.route_id) && seen.add(d.route_id)).find(reviewable) || null;
}
/// Driven on one of the club drive's days, so its organizers read the review.
export function onADay(drive, days, zone) {
  const at = Date.parse(drive?.ended_at);
  if (!Number.isFinite(at)) return false;
  const [y, m, d] = ["year", "month", "day"].map((k) => inZone({ [k]: "numeric" }, zone, at).padStart(2, "0"));
  return (days || []).some((x) => (x?.date || x) === `${y}-${m}-${d}`);
}

// ── The roads (ReviewRoads.swift) ──
const TWO_MILES = 3218.7;
function highway(name) {
  const n = name.toLowerCase();
  return /^(i[- ]|us[- ]|u\.s\.)/.test(n) || ["interstate", "freeway", "fwy", "expressway", "expy", "turnpike", "tollway", "motorway"].some((w) => n.includes(w));
}
const arrival = (turn) => !!turn.arrives || /you have arrived|your destination/i.test(turn.text || "");
/// The main roads driven between `from` and `to` (meters along the route), in
/// order: [{ name, meters }]. A road left and rejoined is one; a turn that
/// names no road stays on the last.
export function roadsDriven(turns, from = 0, to = Infinity) {
  const runs = [];
  let at = 0, name = null;
  for (const turn of turns || []) {
    if (arrival(turn)) continue;
    name = roadName(turn.text) || name;
    const end = at + Math.max(0, Number(turn.distanceMeters) || 0);
    const last = runs.at(-1);
    if (name && last?.name === name) last.end = end;
    else if (name) runs.push({ name, start: at, end });
    at = end;
  }
  const roads = new Map();
  for (const r of runs) if (!highway(r.name)) roads.set(r.name, (roads.get(r.name) || 0) + Math.max(0, Math.min(r.end, to) - Math.max(r.start, from)));
  return [...roads].map(([n, meters]) => ({ name: n, meters })).filter((r) => r.meters >= TWO_MILES);
}

// ── The row route_reviews keeps (0025, 0028, 0187) ──
/// Exactly what the web knows: a column it hasn't loaded isn't sent, so the
/// save leaves it as it is. `notice`: the organizers' line was showing.
export function reviewRow(review, drive, notice) {
  return {
    route_id: review.route_id, rating: review.rating, road_reasons: review.road_reasons, day_reasons: review.day_reasons,
    note: review.note.trim(), roads: review.roads.slice(0, 12), driven_at: review.driven_at,
    ...(drive ? { drive_covered: Math.round(drive.covered * 100) / 100, drive_completed: drive.completed } : {}),
    ...(notice || review.shown_notice ? { shown_notice: true } : {}),
  };
}

// ── Everyone's reviews (DriveReviews.swift) ──
const GOOD_BARS = ["great_curves", "great_views", "smooth_pavement", "good_stops", "right_length"];
const WATCH_BARS = ["rough_pavement", "boring_stretches", "confusing_turns", "too_narrow", "unmarked"];
/// { liked, watch }: [label, percent] each, the largest first; none under three reviews.
export function bars(s) {
  const of = (keys) => (s?.liked_pct == null || !s.reviews ? [] : keys.filter((k) => s.reasons?.[k] > 0).map((k) => [REASONS[k], Math.round((s.reasons[k] * 100) / s.reviews)]).sort((a, b) => b[1] - a[1]));
  return { liked: of(GOOD_BARS), watch: of(WATCH_BARS) };
}
export const reviewCount = (n) => (n === 1 ? "1 review" : `${n} reviews`);
/// A review's words: its note, else what stood out.
export const wordsOf = (r) => (r.note || "").trim() || (r.road_reasons || []).map((k) => REASONS[k]).filter(Boolean).join(" · ");
/// "Fall Preview Drive · Nov 22"; signed out, the month ("Nov 2026").
export function whenOf(r) {
  const day = r.drive?.date ? shortDay(r.drive.date) : r.driven_at ? inZone({ month: "short", day: "numeric" }, null, Date.parse(r.driven_at)) : "";
  if (day) return line(r.drive?.name, day);
  const m = /^(\d{4})-(\d{2})$/.exec(r.driven_month || "");
  return m ? `${shortDay(`${m[1]}-${m[2]}-01`).split(" ")[0]} ${m[1]}` : "";
}
/// Under a Didn't like review: who sees it.
export const seenBy = (r) => (r.rating !== "dislike" ? "" : r.mine ? ONLY_YOU : "Only organizers can see negative reviews");
