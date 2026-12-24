// Me's words and numbers (mockups Me, PhoneMe; the apps' ActivityStats).
// No page here: scripts/plan-tests/app-me-words.test.mjs.
import { dayWords, distance, inMiles, isoToday, line, othersShown, shortDay } from "/assets/app-data.js?v=e7a0bda6f4";

export const ME = {
  title: "Me", saved: "Saved drives", garage: "Garage", clubs: "Clubs", activity: "Your activity", theirs: "Activity", ahead: "Coming up", all: "See all",
  signIn: { title: "Sign in to see your profile", line: "Your drives, garage and clubs, and the roads you saved." },
  signInOther: { title: "Sign in to see this profile" },
  failed: "Couldn’t load the profile. Check your connection and try again.", again: "Try Again",
  hidden: "This profile is only visible to people who’ve been on a drive with them.",
  noSaved: ["Nothing saved yet", "Tap the heart on a road you like."],
  noClubs: ["Join a Club", "Find one near you, or by name"],
  noActivity: "Your drives and reviews show up here after your first drive.", nothing: "Nothing here yet.",
};
/// "Chris C.": the first name and the last one's initial, else what they're called.
export function nameOf(p) {
  const first = String(p?.first_name || "").trim(), last = String(p?.last_name || "").trim();
  if (first) return last ? `${first} ${[...last][0].toUpperCase()}.` : first;
  return String(p?.display_name || "").trim() || p?.username || "";
}
/// "Member since Mar 2026".
export function since(iso) {
  const d = new Date(iso || "");
  return Number.isNaN(d.getTime()) ? "" : `Member since ${d.toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
}
/// Drives that got at least 5% of the way, each one's share of its route's
/// distance and climb, in metres. A row: [when, covered, route, climb, driven].
export function tallied(rows) {
  let drives = 0, meters = 0, climb = 0;
  for (const row of rows || []) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const covered = Math.min(1, Math.max(0, Number(row[1]) || 0));
    if (covered < 0.05) continue;
    drives += 1;
    if (Number.isFinite(row[2])) {
      meters += Math.min(row[2], 2_000_000) * covered;
      climb += Math.min(row[3] || 0, 100_000) * covered;
    } else meters += Math.min(Math.max(0, row[4] || 0), 2_000_000);
  }
  return { drives, meters, climb };
}
/// "212K ft"; under ten thousand, all of it.
export function climbed(meters, miles = inMiles()) {
  const v = Math.round(miles ? meters * 3.28084 : meters);
  return `${v >= 10_000 ? `${Math.round(v / 1000).toLocaleString("en-US")}K` : v.toLocaleString("en-US")} ${miles ? "ft" : "m"}`;
}
/// The four cards: [figure, its word]. `reviews` null: not said of someone else.
export function figures(tally, reviews, miles = inMiles()) {
  const t = tallied(tally);
  const count = (n) => Number(n || 0).toLocaleString("en-US");
  return [[count(t.drives), t.drives === 1 ? "Drive" : "Drives"], [distance(t.meters, miles), "Driven"], [climbed(t.climb, miles), "Climbed"], ...(reviews == null ? [] : [[count(reviews), reviews === 1 ? "Review" : "Reviews"]])];
}

const TOKEN = /^[0-9A-Za-z]{10}$/;
const RATED = { love: "Loved", like: "Liked", dislike: "Didn’t like" };
/// Someone else's drives, reviews (`shown`: once they are) and events, newest first (profile_view's).
export function theirs(p, { now = Date.now(), zone, shown = othersShown() } = {}) {
  const today = isoToday(zone, now);
  const day = (iso, words = dayWords) => { const d = isoToday(zone, Date.parse(iso)); return words(d) + (d.slice(0, 4) === today.slice(0, 4) ? "" : `, ${d.slice(0, 4)}`); };
  const to = (token) => (TOKEN.test(token || "") ? `/${token}` : "");
  return [
    ...(p.drives || []).map((d) => ({ at: d.ended_at, icon: "car", href: to(d.route_link), title: `Drove ${d.route_name || "a route"}`, sub: () => line(day(d.ended_at), d.route_meters ? distance(d.route_meters * Math.min(1, d.covered || 0)) : "", d.vehicle) })),
    ...(shown ? p.reviews || [] : []).map((r) => ({ at: r.driven_at, icon: r.rating === "love" ? "heartf" : "upf", down: r.rating === "dislike", href: to(r.route_link), title: `${RATED[r.rating] || "Reviewed"} ${r.route_name || "a route"}`, sub: () => (r.note ? line(`“${String(r.note).trim()}”`, day(r.driven_at, shortDay)) : day(r.driven_at)) })),
    ...(p.events_past || []).map((e) => ({ at: e.starts_at, icon: "cal", href: "", title: `Went to ${e.name}`, sub: () => line(day(e.starts_at), e.place) })),
  ].filter((x) => Number.isFinite(Date.parse(x.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 40).map((x) => ({ ...x, sub: x.sub() }));
}
