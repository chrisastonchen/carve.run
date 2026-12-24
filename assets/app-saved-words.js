// Saved's cards from the account's own rows (board Saved). No page here:
// scripts/plan-tests/app-saved-words.test.mjs.
import { climb, climbOf, distance, duration, line } from "/assets/app-data.js?v=e7a0bda6f4";
import { partOf, pictureOf } from "/assets/saved-words.js?v=051c975fdd";

export const SAVED = {
  title: "Saved", plan: "Plan a Route", search: "Search your saved routes", events: "Events with reminders", none: "Nothing in Saved matches.", more: "Show more",
  emptyTitle: "Your drives will live here", empty: "Plan a drive of your own, or tap the heart on one you like.",
  failed: "Couldn’t load what you saved. Check your connection and try again.", again: "Try Again",
  signIn: { title: "Sign in to see what you saved", line: "Your routes, your club’s routes, the Carve routes you saved, and events you set reminders for." },
};
/// A saved profile's climb in feet, as every page counts it; 0 without one.
export const climbFeet = (heights) => climbOf({ elevationProfile: { metersAboveSea: heights } });
/// A `routes` row as a card. `road`: Carve's own road, when it's one of
/// those; `drive`: the club drive it's on, `day`: on which of its days. A heart only on what was kept from
/// a link (hearts.js knows those); a route of your own has none.
export function cardOf(r, road = null, drive = null, day = null) {
  const name = r.name || road?.name || "Untitled route";
  const link = r.follows || r.opened || "";
  const feet = climbFeet(r.heights);
  const figures = line(r.distance_meters ? distance(r.distance_meters) : "", r.duration_seconds ? duration(r.duration_seconds) : "", feet > 0 ? climb(feet) : "");
  return {
    name, road, drive, link, figures, id: r.id,
    save: r.follows && r.origin ? r.follows : "",
    place: road?.place || "", part: drive ? partOf(drive, undefined, day) : "",
    photo: road?.photo || pictureOf(r) || "", drawn: !road?.photo && (pictureOf(r) || "").startsWith("/map/"), // the link's own map as its picture
    href: road ? `/drives/${encodeURIComponent(road.slug)}/` : r.follows ? `/${encodeURIComponent(r.follows)}` : `/plan/?route=${encodeURIComponent(r.id)}`,
  };
}
/// What a card's Share is given, null without a link. For a route on a club's
/// drive (`on`: routes_drives' list for it), the drive's club and link too, so
/// Share gives every day's link, or the club's page while the route is closed,
/// as the drive's own page does (app-share.js shareCard).
export function shareFor(card, on = []) {
  if (!card.link) return null;
  const x = (on || []).find((d) => d.via !== "copy" && d.club);
  return {
    kind: "road", name: card.name, line: card.place, photo: card.photo, token: card.link,
    ...(x ? { club: x.club, driveToken: x.drive.token } : {}),
  };
}
/// Everything typed is in the name or the place.
export function matches(card, query) {
  const text = `${card.name} ${card.place} ${card.part}`.toLowerCase();
  return String(query || "").toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}
