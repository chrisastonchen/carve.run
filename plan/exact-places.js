// The planner's exact places (Chris, 12/21): a start, a finish and a stop show
// a place's name or its street address, never only a town, with the address or
// the town on the line under it. Pure, so node can check it
// (scripts/plan-tests/exact-places.test.mjs); plan.js asks and draws.
//
// A place on the plan: { label, town?, address?, exact?, moved? }.
//   label    its name: the place's own, "809 Center St", or "Highway 9, Saratoga"
//   town     for the drive's own name ("Saratoga to Santa Cruz") and the line under
//   address  the line under a place's own name: "20764 4th St, Saratoga"
//   exact    looked up already, so it isn't asked again
//   moved    dropped somewhere else on the map: its old name isn't true there

const text = (v) => (typeof v === "string" ? v.trim() : "");
const same = (a, b) => !!text(a) && text(a).toLowerCase() === text(b).toLowerCase();

/// Starts with a house number: "809 Center St", "12B Main St", "20-22 High St".
export const isHouse = (v) => /^\d+[A-Za-z]?(?:[-–/]\d+[A-Za-z]?)?\s+\S/.test(text(v));

/// The street address in a `reverse` answer, "" on open road or from a planner
/// function that doesn't send it yet. The function's field is `street_address`;
/// `address` is read too, but only when it is one: today it's the place's line
/// ("Ramona, California 92065, United States"), never a name to show.
export function streetOf(answer) {
  const own = text(answer?.street_address);
  if (own) return own;
  const line = text(answer?.address);
  return isHouse(line) && !line.includes(",") ? line : "";
}

/// "Highway 9, Saratoga" where there's no address: the road and town.
const roadOf = (answer) => text(answer?.name);

/// An address as the planner's lines have it: the street and the town, without
/// the state, the ZIP and the country ("101 N Big Trees Park Rd, Felton,
/// California 95018, United States" is "101 N Big Trees Park Rd, Felton").
/// The place's own name, when it opens the address, is left off; with no
/// street or town ("California, United States"), "".
export function shortAddress(address, name = "") {
  let parts = text(address).split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && same(parts[0], name)) parts = parts.slice(1);
  if (parts.length === 2 && !/\d/.test(parts[0])) return "";
  if (parts.length > 1) parts = parts.slice(0, -1);
  const state = /^(?:[A-Z]{2}|[A-Za-z][A-Za-z .]+)(?:\s+\d{5}(?:-\d{4})?)$|^\d{5}(?:-\d{4})?$/;
  while (parts.length && state.test(parts[parts.length - 1])) parts.pop();
  return parts.slice(0, 2).join(", ");
}

/// A name that's only the town it's in ("Saratoga", "Saratoga, CA"), which
/// says nothing about where: looked up, and named by what's there.
export function isOnlyTown(label, answer) {
  const first = text(label).split(",")[0];
  if (!first) return false;
  const towns = [answer?.town, roadOf(answer).split(",").slice(1).join(",")];
  // Where the lookup knows no road, its name is the town itself.
  const line = text(answer?.address);
  if (line.includes(",") && !isHouse(line)) towns.push(line.split(",")[0]);
  return towns.some((t) => same(first, t));
}

/// Whether a place still has to be looked up: it has no name, no town, or
/// only its town for a name.
export function wantsLookup(point) {
  if (!point || point.exact) return false;
  return !text(point.label) || !text(point.town) || isOnlyTown(point.label, point) || !!point.moved;
}

/// A `reverse` answer on a place: what changes on it, or null for nothing.
/// A name someone typed, or a place's own, is never replaced; it gets its
/// address under it.
export function placed(point, answer) {
  const street = streetOf(answer), road = roadOf(answer), town = text(answer?.town);
  if (!point || (!street && !road && !town)) return null;
  const next = { exact: true, moved: undefined, town: town || (point.moved ? undefined : point.town) };
  if (point.moved || !text(point.label) || isOnlyTown(point.label, answer)) {
    const name = street || road || text(point.label) || town;
    return { ...next, label: name, address: undefined };
  }
  if (street && !isHouse(point.label) && !isHouse(point.address)) next.address = [street, town].filter(Boolean).join(", ");
  return next;
}

/// The words a road's name ends with, and one that goes by a number ("Highway 9", "CA 9").
const ROAD = /\b(?:road|rd|street|st|avenue|ave|highway|hwy|route|drive|dr|lane|ln|boulevard|blvd|way|parkway|pkwy|freeway|fwy|expressway|court|ct|circle|terrace|grade|turnpike|pike)\.?$/i;
const NUMBERED = /\b(?:Highway|Hwy|Route|Rte|Road|[A-Z]{1,3})[ -]?\d+[A-Z]?$/;

/// A street in a house's address that no such word ends: "1200 5th Ave NW", "55 Broadway", "31 Camino Real".
const STREET = /\b(?:broadway|loop|trail|trl|cir|place|pl|plaza|square|sq|cutoff|esplanade)\.?$|^(?:el |la )?(?:camino|calle|avenida|paseo|via|rue|chemin)\b/i;
const TOWARD = /\s+(?:[NSEW]|N[EW]|S[EW]|North|South|East|West)\.?$/i;

/// Whether a place goes by where it is and not by a name of its own: a street
/// address, or a road and its town, as a lookup names one. A place with an
/// address under it has its own name, and so has "76 Gas Station" without one
/// (a saved route keeps the name alone).
function namedByWhere(point) {
  const label = text(point.label);
  if (isHouse(label)) {
    const street = label.split(",")[0].replace(/^\S+\s+/, "").replace(TOWARD, "");
    return !isHouse(point.address) && (ROAD.test(street) || NUMBERED.test(street) || STREET.test(street));
  }
  const cut = label.lastIndexOf(","), road = label.slice(0, cut);
  return cut > 0 && same(label.slice(cut + 1), point.town) && (ROAD.test(road) || NUMBERED.test(road));
}

/// What a stop is called once it's moved onto `road` (Move Stop): its own name
/// stays, with the road and town for its address; one that only said where it
/// was is named by where it is now.
export function movedOnto(point, road) {
  const where = [road, text(point.town)].filter(Boolean).join(", ");
  return namedByWhere(point) ? { label: where, address: undefined } : { address: where };
}

/// The line under a place: "Start · 20764 4th St, Saratoga", "Finish · Santa
/// Cruz". Nothing its name says already is said again.
export function underLine(word, point) {
  const label = text(point?.label);
  const more = [point?.address, point?.town].map(text).find(Boolean) || "";
  const said = !more || same(label, more) || label.toLowerCase().endsWith(`, ${more.toLowerCase()}`);
  return said ? word : `${word} · ${more}`;
}

/// How far a road climbs, in metres, from its heights: the apps' way (a rise
/// counts from 3 m), as a drive's page has it (assets/drive-words.js). Null
/// with none.
export function climbOf(heights) {
  const all = (heights || []).filter((h) => typeof h === "number");
  if (all.length < 2) return null;
  let anchor = all[0], up = 0;
  for (const h of all.slice(1)) {
    if (h - anchor >= 3) { up += h - anchor; anchor = h; } else if (h - anchor <= -3) anchor = h;
  }
  return up;
}

/// A place's town, for the drive's own name: the one it was found in, or
/// (until that's known) its name up to the first comma. Never a street
/// address: a drive is "Saratoga to Santa Cruz", not "809 Center St to …".
export function townOf(point) {
  if (text(point?.town)) return text(point.town);
  const first = text(point?.label).split(",")[0].trim();
  return first && !isHouse(first) ? first : null;
}
