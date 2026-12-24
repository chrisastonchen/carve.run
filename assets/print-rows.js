// The rows of a printed sheet of turns: every turn, and each stop where the
// drive gets to it. For the three pages that print one: the planner's saved
// card (plan.js), a route's page (route-view.js) and a drive's
// (app-drive-print.js). Pure: scripts/plan-tests/print-rows.test.mjs.

/// The step that sets off from a stop: said by its kind, or in a route from
/// before the kinds were stored, by its words ("Drive southeast on Highway 9").
/// (The same words as spoken-turns.js's isDeparture, which these pages don't load.)
const setsOff = (t) => (t.maneuverType ? t.maneuverType === "depart" : /^(?:drive|head) (?:(?:north|south)(?:east|west)?|east|west)\b/i.test((t.text || "").trim()));

const RAD = Math.PI / 180;
function metres(a, b) {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/// `turns`: the route's steps. `stops`: [{ lat, lon, … }], in order.
/// → the rows in order, each with how far along it is (`meters`):
/// { turn, n, meters } or { stop, meters }.
///
/// A stop goes in after the turn nearest to it. When that's the step setting
/// off again from a stop ("Drive southeast on Highway 9" for the next 5 miles),
/// it goes in before it: that step starts where the stop is.
export function printRows(turns, stops) {
  const before = new Map(), after = new Map();
  for (const stop of stops) {
    let best = 0, least = Infinity;
    turns.forEach((t, k) => {
      const d = metres({ lat: t.location?.latitude, lon: t.location?.longitude }, stop);
      if (d < least) { least = d; best = k; }
    });
    const at = best > 0 && setsOff(turns[best]) ? before : after;
    at.set(best, [...(at.get(best) || []), stop]);
  }
  const rows = [];
  let meters = 0;
  turns.forEach((turn, k) => {
    for (const stop of before.get(k) || []) rows.push({ stop, meters });
    rows.push({ turn, n: k + 1, meters });
    meters += turn.distanceMeters || 0;
    for (const stop of after.get(k) || []) rows.push({ stop, meters });
  });
  return rows;
}
