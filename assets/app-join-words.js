// Join a Club's chips, words and links (board JoinClub). No page here:
// scripts/plan-tests/app-join-words.test.mjs.
import { clubLine } from "/assets/app-home-words.js?v=115ffc6480";
import { line } from "/assets/app-data.js?v=e7a0bda6f4";

export const JOIN = {
  title: "Join a Club", search: "Club name or city", near: "Near you", popular: "Popular", onCarve: "On Carve", notYet: "Not on Carve yet",
  none: (q) => `No clubs match “${q}”.`, noneHere: "No clubs here yet.", cant: "Can’t find your club?", start: "Start a Club",
  failed: "Couldn’t load clubs. Check your connection and try again.", again: "Try Again",
};
/// The board's chips. `make`: Carve's name for it (club_make_list). Motorcycle
/// clubs have no make there, so that one is a word searched for; Any make is
/// the clubs with none.
export const CHIPS = [
  { key: "", label: "All" }, { key: "porsche", label: "Porsche", make: "Porsche" }, { key: "bmw", label: "BMW", make: "BMW" },
  { key: "mercedes-benz", label: "Mercedes-Benz", make: "Mercedes-Benz" }, { key: "audi", label: "Audi", make: "Audi" },
  { key: "mazda-miata", label: "Mazda", make: "Mazda Miata" }, { key: "motorcycles", label: "Motorcycles", word: "motorcycle" }, { key: "any-make", label: "Any make", open: true },
];
/// "Alfa Romeo" → "alfa-romeo", as ?make= has it.
export const slug = (make) => String(make || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/// The chip ?make= asks for: one of the board's, or a make Carve knows
/// (club_makes) in a chip of its own; null for neither.
export function chipFor(key, makes = []) {
  const known = CHIPS.find((c) => c.key === key);
  if (known) return known;
  const make = makes.find((m) => slug(m) === key);
  return make ? { key, label: make, make } : null;
}
/// What's shown: the board's, and the one picked from an address after All.
export const chipsWith = (picked) => (CHIPS.some((c) => c.key === picked.key) ? CHIPS : [CHIPS[0], picked, ...CHIPS.slice(1)]);

/// A place to 0.1° (about 11 km), as Home and the apps send it.
const tenth = (n) => Math.round(n * 10) / 10;
export const at = (place) => ({ p_lat: place ? tenth(place.lat) : null, p_lon: place ? tenth(place.lon) : null });
/// club_search's question for what's typed and picked.
export function question(query, chip, place) {
  const words = [String(query || "").trim(), chip.word].filter(Boolean).join(" ").slice(0, 80);
  return { p_query: words || null, p_make: chip.make || null, ...at(place), p_limit: 50 };
}
export const kept = (results, chip) => (chip.open ? results.filter((r) => !r.makes?.length) : results);

export function heading(near, chip) {
  if (chip.word) return "Motorcycle clubs";
  if (!chip.make) return near ? JOIN.near : JOIN.popular;
  return near ? `${chip.label} clubs near you` : `Popular ${chip.label} clubs`;
}
/// club_search has a club's link and its drives coming up from 0263; before it, home_page has them for the clubs near you.
export const uncounted = (results) => results.some((r) => r.on_carve && r.upcoming_drive_count == null);
/// "San Mateo, CA · 4 drives coming up". `counts`: org id → drives coming up,
/// from home_page. In a group that says where its clubs stand, only what the
/// group doesn't.
export function rowLine(r, counts = new Map(), grouped = false) {
  const where = r.kind === "region" ? r.club_name || r.place : r.place || r.club_name;
  const stands = clubLine({ kind: r.on_carve ? "carve" : r.kind, upcoming_drive_count: r.upcoming_drive_count ?? counts.get(r.org_id) ?? 0 });
  return line(where, grouped && (stands === JOIN.onCarve || stands === JOIN.notYet) ? "" : stands);
}
/// The club's page on Carve, or its page in the list of clubs that aren't.
export function rowHref(r, tokens = new Map()) {
  if (!r.on_carve) return r.slug ? `/clubs/club/?s=${encodeURIComponent(r.slug)}` : "";
  const token = r.share_token || tokens.get(r.org_id);
  return token ? `/club/${encodeURIComponent(token)}` : `/club/?org=${encodeURIComponent(r.org_id)}`;
}
/// The list's parts: one while browsing; typed, On Carve then the rest.
export function parts(results, { query, near, chip }) {
  if (!String(query || "").trim()) return results.length ? [{ title: heading(near, chip), rows: results }] : [];
  return [{ title: JOIN.onCarve, rows: results.filter((r) => r.on_carve), grouped: true }, { title: JOIN.notYet, rows: results.filter((r) => !r.on_carve), grouped: true }].filter((p) => p.rows.length);
}
