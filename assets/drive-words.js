/// A route's time (Product's E6-4; as time-words.js driveTime): "42 min",
/// from an hour "9h 24m" / "1h".
const driveTime = (minutes) => { const m = Math.max(0, Math.round(Number(minutes) || 0)); return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`; };
// A club drive's words and links (the drive page they began on is gone,
// Chris 12/08: a drive's link is its days' club route pages). Pure, for the
// tests (scripts/plan-tests/drive-words.test.mjs).

/// A club's link, as shared.
export const clubLink = (token) => `https://carve.run/club/${token}`;
/// A day's route link, as a club drive shares it again (Chris, 12/05): the route page's own.
export const routeLink = (dayToken) => `https://carve.run/${dayToken}`;
export const routeLinkText = (dayToken) => `carve.run/${dayToken}`;
/// A multi-day drive's share, one per day: "Day 1 · Sat, Jan 9".
export const dayShareLabel = (n, iso) => (dayLabel(iso) ? `Day ${n} · ${dayLabel(iso)}` : `Day ${n}`);

/// A club's page and its ··· (Product's Final words, 11/30).
export const CLUB_WORDS = {
  join: (club) => `Sign up or log in to join ${club} and see each drive's route, meet time and album.`,
  button: "Sign up or Log in",
  joining: (club) => `Signing up joins ${club}. Its members and organizers will see your name.`,
  // Signed in already, not a member (QA S3, 11/30: they were asked to sign up).
  joinIn: (club) => `Join ${club} to see each drive's route, meet time and album.`,
  buttonIn: "Join Club",
  joiningIn: "Its members and organizers will see your name.",
  share: "Share club",
  shareTitle: (club) => `Share ${club}`,
  shareLine: "Anyone with this link can join your club, and see past drives.",
  leave: (club) => `Leave ${club}`,
};

/// The route page's one join control (Product 12/11, Chris on the app: "keep it to the small one only"; Club-Drawer-
/// Join §2): the pill at the club row's end, and the one line under the row for non-members (Legal: ML-1 to ML-3).
export const PILL_WORDS = {
  join: "+ Join",
  // ML-1: an Open club, signed in.
  openIn: "Joining shows your name to the club's members and organizers.",
  // ML-2: an Approval club, signed in or not.
  approval: "Only members can see this drive's album. Asking to join shows your name to the club's members and organizers.",
  // ML-3: an Open club, signed out.
  openGuest: "Sign in to see this drive's album.",
};

/// Request to Join (1.7.10; Club-Search-Join §2–§3, Product's pre-approved
/// drafts and 12/08 lines): the club page opened from search (club_page).
export const REQUEST_WORDS = {
  line: "Members see the club's photo albums.",
  button: "Request to Join",
  fine: "Its members and organizers will see your name.",
  // JM-6 (§8b): signed out, on an Approval club (signing up sends the request).
  askingUp: (club) => `Signing up asks to join ${club}. Its members and organizers will see your name.`,
  requested: "Requested",
  requestedLine: "The club's organizers have your request. We'll let you know when they answer.",
  cancel: "Cancel Request",
  again: (date) => `You can ask again after ${date}.`,
  none: (club) => `${club} hasn't shared any drives yet.`,
  invite: "Accept invite",
  inviteLine: (club) => `${club} invited you to join.`,
  sending: "Sending…",
  tooMany: "You've asked to join 10 clubs today. Try again tomorrow.",
  failed: "Couldn't send it. Try again.",
  verified: "Verified",
};

/// Share club's sheet, for the club page and Club home.
export const clubShare = (club, token) => ({ title: CLUB_WORDS.shareTitle(club), line: CLUB_WORDS.shareLine, link: clubLink(token), label: "The club's link", name: club });

/// A day's route: its club route page, carve.run/<code> (the drive page and
/// its &route=1 view are gone, Chris 12/08); `print` opens Print directions.
export const routePage = (dayToken, print = false) => `/${encodeURIComponent(dayToken)}${print ? "?print" : ""}`;

/// Which kind of device: "ios" (iPhone, iPad, an iPad saying it's a Mac),
/// "android", or "computer".
export function deviceOf(ua = "", touchPoints = 0) {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touchPoints > 1)) return "ios";
  return "computer";
}

/// A day's Open in Carve (App Dev, 11/30, from the store builds): iOS has
/// claimed open.carve.run since 10/31; Android's store build doesn't claim
/// it, so an intent, back to this page if Carve isn't there. A computer:
/// none (the QR code is for the phone).
export function openInCarve(device, dayToken, back) {
  if (device === "ios") return `https://open.carve.run/${encodeURIComponent(dayToken)}`;
  if (device === "android") return `intent://route?t=${encodeURIComponent(dayToken)}#Intent;scheme=carve;package=run.carve.app;S.browser_fallback_url=${encodeURIComponent(back)};end`;
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const parse = (iso) => { const [y, m, d] = String(iso || "").split("-").map(Number); return y ? new Date(Date.UTC(y, m - 1, d)) : null; };
/// "Sat, Dec 12".
export function dayLabel(iso) {
  const d = parse(iso);
  return d ? `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}` : "";
}

/// The drive page's day card (Chris's E6-12, option A): "<start> → <end>"
/// (else the route's name) and its figures, "291 mi · 9h 24m · 15.4K ft · 5 stops", from drive_view's
/// route and, once read, the route's own payload (its end, climb and stops).
/// Climb the apps' way (ascent with a 3 m hysteresis), rounded down from
/// 1,000 (E6-4). → { way, figures: [] }
export function dayCardFacts(route, payload = null, miles = true) {
  // "<start> → <end>" when the route has both names, else its own name
  // (from E6-8 "<start town> to <end town>"); never the start alone, and no
  // lookups here (Product, 11/30).
  const from = String(route?.start_name || payload?.startName || "").trim();
  const to = String(route?.end_name || payload?.endName || "").trim(); // end_name: drive_view's (0180)
  const way = from && to ? `${from} → ${to}` : String(route?.label || route?.name || payload?.name || "").trim();
  const figures = [];
  const m = Number(route?.distance_meters ?? payload?.pathDistanceMeters) || 0;
  if (m) figures.push(miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`);
  const s = Number(route?.duration_seconds ?? payload?.pathDurationSeconds) || 0;
  if (s) figures.push(dayTime(s / 60));
  const heights = (payload?.elevationProfile?.metersAboveSea || []).filter((h) => typeof h === "number");
  if (heights.length > 1) {
    let anchor = heights[0], up = 0;
    for (const h of heights.slice(1)) {
      if (h - anchor >= 3) { up += h - anchor; anchor = h; } else if (h - anchor <= -3) anchor = h;
    }
    const n = Math.round(miles ? up * 3.28084 : up), unit = miles ? "ft" : "m";
    if (n) figures.push(n < 1000 ? `${n.toLocaleString("en-US")} ${unit}` : `${(Math.floor(n / 100) / 10).toFixed(Math.floor(n / 100) % 10 ? 1 : 0)}K ${unit}`);
  }
  if (payload) {
    const stops = (payload.allWaypoints || payload.waypoints || []).filter((w) => w?.type === "stop").length;
    figures.push(`${stops} ${stops === 1 ? "stop" : "stops"}`);
  }
  return { way, figures };
}
const dayTime = (minutes) => { const m = Math.max(0, Math.round(minutes)); return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`; };

/// Under the title, as the app: "Sat, Dec 12" or "Sat, Dec 12 – Sun, Dec 13 · 2 days".
export function datesLine(days = []) {
  const dates = days.map((d) => d?.date).filter(Boolean).sort();
  if (!dates.length) return "";
  if (dates.length === 1) return dayLabel(dates[0]);
  return `${dayLabel(dates[0])} – ${dayLabel(dates[dates.length - 1])} · ${dates.length} days`;
}

/// A route card's facts: "33 mi · 53 min" (km where the browser says so).
export function factsLine(route, miles = true) {
  const m = Number(route?.distance_meters) || 0;
  const s = Number(route?.duration_seconds) || 0;
  const min = Math.round(s / 60);
  return [
    m ? (miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`) : "",
    s ? driveTime(min) : "", // E6-4
  ].filter(Boolean).join(" · ");
}

/// "8:00 AM" from "08:00".
export function clockText(hhmm) {
  const x = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  if (!x) return "";
  const h = Number(x[1]);
  return `${h % 12 || 12}:${x[2]} ${h < 12 ? "AM" : "PM"}`;
}

/// The day to show first: the link's day, else the first day not past
/// (in the drive's zone), else the first. 1-based.
export function firstDay(days = [], linkDay = null, today = "") {
  if (Number.isInteger(linkDay) && linkDay >= 1 && linkDay <= days.length) return linkDay;
  const i = days.findIndex((d) => d?.date && d.date >= today);
  return i >= 0 ? i + 1 : 1;
}

// ── words (Product's Final copy, 11/30; Chris reviews it all before 1.7.9) ──
export const WORDS = {
  shareTitle: "Share the drive",
  noRouteYet: "Plan a route to get its link and QR code.",
  // Signed out and signed in alike (Product's E6-1).
  coverLine: (club) => `Join ${club} for its photo albums, past drives and upcoming drives.`,
  join: "Sign up or Log in",
  /** Not in the club: the album's place, locked (Chris's app change, 12/01). */
  albumMembers: "You need to be a member to view and add photos to this drive.",
  guest: "Continue as Guest",
  joining: (club) => `Signing up joins ${club}. Its members and organizers will see your name.`,
  // Signed in already, not a member (QA S3, 11/30: they were asked to sign up).
  // (Product's Final words, 11/30: "Not Now", they're no guest.)
  coverLineIn: (club) => `Join ${club} for its photo albums, past drives and upcoming drives.`,
  joinIn: "Join Club",
  notNow: "Not Now",
  joiningIn: "Its members and organizers will see your name.",
  joinFailed: "Couldn't join. Try again.",
  // JM-10 (§8b): a signed-in non-member on an Open club who hasn't driven enough of the route, in Add Photos' place.
  addOrJoin: "Drive this route or join the club to add photos.",
  // The same while the route is held back: nobody can drive it.
  joinToAdd: "Join the club to add photos.",
  // Not in Product's list: the organizer's way to the drive's tools page.
  tools: "Groups and pre-drive",
};

/// The share card's line (Product's Final, 11/30; QA W6): "the drive's
/// routes", or "the drive's route" with one; the Apex window when there is
/// one ("Nov 5 to Dec 6"), else ending there. `routes`: how many the drive has.
export function shareApexLine(apex, routes) {
  const what = routes === 1 ? "the drive's route" : "the drive's routes";
  return `Drivers open the link on their phone or scan the code. They get Carve Apex free on ${what}${apex ? ` from ${apex}` : ""}.`;
}

