// What a search finds and why: the app's own rules (DriveSearch.swift,
// EventSearch.swift), so the same words find the same routes, roads and
// events here. Node-safe (scripts/plan-tests/app-search-words.test.mjs).
import { decode, line } from "/assets/app-data.js?v=e7a0bda6f4";

// ── Words ──
/// Lowercase, accents off, apostrophes dropped, every other mark a space:
/// "Alice's" is "alices", "CA-35" is "ca 35".
export const words = (text) => String(text ?? "").normalize("NFKD").replace(/[\p{M}'’]/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/// Letters to change, add, drop or swap side by side to make one word the
/// other; past `limit` the exact figure doesn't matter.
export function apart(a, b, limit = Infinity) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before = [], previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(previous[j] + 1, now[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], before[j - 2] + 1);
    }
    if (Math.min(...now) > limit) return limit + 1;
    [before, previous] = [previous, now];
  }
  return previous[b.length];
}

const EXACT = 0, START = 1, CLOSE = 2;
/// How a typed word meets a word: the same, its start (the last word as it's
/// typed, any other from three letters), or a letter out (two from eight
/// letters; in three, only two swapped). null when it doesn't.
export function hit(typed, word, last, fuzzy = true) {
  if (typed === word) return EXACT;
  if (word.startsWith(typed) && typed.length >= (last ? 1 : 3)) return START;
  const n = typed.length;
  if (!fuzzy || n < 3) return null;
  if (n === 3) return word.length === 3 && [...typed].sort().join() === [...word].sort().join() && apart(typed, word, 1) <= 1 ? CLOSE : null;
  const most = n >= 8 ? 2 : 1;
  if (Math.abs(n - word.length) <= most && apart(typed, word, most) <= most) return CLOSE;
  return last && word.length > n && apart(typed, word.slice(0, n), most) <= most ? CLOSE : null;
}
/// Each typed word's best meeting in a field: [how, the field's word], or null.
const cover = (typed, field, fuzzy) => typed.map((t, i) => {
  let best = null;
  for (const word of field) {
    const how = hit(t, word, i === typed.length - 1, fuzzy);
    if (how != null && (!best || how < best[0])) best = [how, word];
    if (how === EXACT) break;
  }
  return best;
});

// ── Roads by number ──
const MARKS = new Set("al ak az ar ca co ct de fl ga hi id il ia ks ky la md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok pa ri sc sd tn tx ut vt va wa wv wi wy us sr rt fm rm hwy highway route rte sh m".split(" "));
const isNumber = (w) => /^\d+[a-z]?$/.test(w || "");
const numbered = (n, interstate = false) => ({ id: (interstate ? "i" : "") + n, name: interstate ? `I-${n.toUpperCase()}` : `Highway ${n.toUpperCase()}`, spoken: `${interstate ? "interstate" : "highway"} ${n}`, number: n.toUpperCase() });
/// A numbered road among words, by any name it goes by ("Highway 1", "CA-1",
/// "State Route 1"): [the road, from, to], or null.
export function findRoad(list) {
  for (let i = 0; i < list.length; i++) {
    const [w, next, after] = list.slice(i, i + 3);
    if ((w === "interstate" || w === "i") && isNumber(next)) return [numbered(next, true), i, i + 2];
    if ((w === "state" || w === "us") && /^(route|highway|hwy|road)$/.test(next || "") && isNumber(after)) return [numbered(after), i, i + 3];
    if (MARKS.has(w) && isNumber(next)) return [numbered(next), i, i + 2];
  }
  return list.length === 1 && /^\d{2,}$/.test(list[0]) ? [numbered(list[0]), 0, 1] : null;
}

// ── What's typed ──
const FILLERS = new Set("a an the drive drives near nearby around in on by with for of to at me my some good best great scenic route routes".split(" "));
const LEVELS = new Map([
  ..."leisurely relaxed relaxing easy gentle mellow chill cruisy".split(" ").map((w) => [w, [0]]),
  ..."sweeping flowing sweepers".split(" ").map((w) => [w, [1]]),
  ..."twisty twistier twistiest curvy curvier curviest winding bendy twisties".split(" ").map((w) => [w, [2, 3]]), // twisty or more
  ..."intense extreme hairpin hairpins technical".split(" ").map((w) => [w, [3]]),
]);
const level = (bends) => (bends < 90 ? 0 : bends < 180 ? 1 : bends < 300 ? 2 : 3);
const UNDER = new Set(["under", "below", "less", "within", "max"]);
const OVER = new Set(["over", "above", "more", "least"]);
const MILE = 1609.344;

/// The words to look for, a numbered road, and what only narrows ("twisty",
/// "short", "under 50 miles"). `place`: the words the place search is given.
export function parse(text, miles = true) {
  let list = words(text).filter((w) => w.length <= 30).slice(0, 8);
  const q = { words: [], road: null, levels: new Set(), shortest: 0, longest: Infinity, place: "", fuzzy: true };
  const found = findRoad(list);
  if (found) { q.road = found[0]; list = [...list.slice(0, found[1]), ...list.slice(found[2])]; }
  const [low, high] = miles ? [30 * MILE, 60 * MILE] : [50_000, 100_000];
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (LEVELS.has(w)) { LEVELS.get(w).forEach((l) => q.levels.add(l)); continue; }
    if (/^(short|shorter|quick)$/.test(w)) { q.longest = Math.min(q.longest, low); continue; }
    if (/^(long|longer)$/.test(w)) { q.shortest = Math.max(q.shortest, high); continue; }
    if (UNDER.has(w) || OVER.has(w)) {
      let at = i + 1;
      if (/^(than|of)$/.test(list[at] || "")) at++;
      if (/^\d+$/.test(list[at] || "")) {
        const unit = /^(mi|miles?)$/.test(list[at + 1] || "") ? MILE : /^(km|kms|kilomet(er|re)s?)$/.test(list[at + 1] || "") ? 1000 : 0;
        const far = +list[at] * (unit || (miles ? MILE : 1000));
        if (UNDER.has(w)) q.longest = Math.min(q.longest, far); else q.shortest = Math.max(q.shortest, far);
        i = unit ? at + 1 : at;
        continue;
      }
    }
    if (!FILLERS.has(w)) q.words.push(w);
  }
  q.fuzzy = q.words.length <= 4;
  q.place = [q.road?.spoken, ...q.words].filter(Boolean).join(" ");
  return q;
}
const narrows = (q) => q.levels.size > 0 || q.shortest > 0 || q.longest < Infinity;
const passes = (d, q) => (!q.levels.size || q.levels.has(level(d.bends))) && d.miles * MILE >= q.shortest && d.miles * MILE <= q.longest;

// ── The catalog's words, worked out once ──
const parts = (place) => String(place || "").split(",").map((p) => p.trim()).filter(Boolean);
/// A road's own name for its number: a drive that is the one numbered road
/// ("Skyline Boulevard", on CA 35 alone).
const NAMED = /\b(road|highway|boulevard|drive|parkway|avenue|street|way)$/i;
export function index(drives) {
  const entries = drives.map((drive) => {
    const place = parts(drive.place);
    return {
      drive, name: words(drive.name), state: place.length > 1 ? place.at(-1) : "",
      roads: (drive.roads || []).filter((r) => !/^\(/.test(r)).map((r) => { const key = findRoad(words(r))?.[0] || null; return { key, name: key?.name || r, words: words(r) }; }),
      regions: [...place.map((p) => words(p)), ...(drive.area ? [words(drive.area)] : [])],
      along: (drive.along || []).map((p) => words(p)), keywords: words(drive.keywords),
    };
  });
  const names = new Map(); // "#35|California" → { name, words }
  const ids = new Map(); // "skyline boulevard|California" → "#35|California"
  for (const e of entries) {
    const only = e.roads[0];
    if (e.drive.kind !== "road" || e.roads.length !== 1 || !only.key || /\d/.test(e.drive.name) || !NAMED.test(e.drive.name)) continue;
    const id = `#${only.key.id}|${e.state}`;
    if (!names.has(id)) { names.set(id, { name: e.drive.name, words: e.name }); ids.set(`${e.name.join(" ")}|${e.state}`, id); }
  }
  return { entries, names, ids };
}

/// Metres from { lat, lon } to a drive's nearest point, on a flat map around it.
const pointsOf = new WeakMap();
export function away(drive, at) {
  if (!at || !drive.road) return Infinity;
  if (!pointsOf.has(drive)) pointsOf.set(drive, decode(drive.road));
  const k = Math.cos(at.lat * Math.PI / 180) * 111320;
  const flat = pointsOf.get(drive).map(([x, y]) => [(x - at.lon) * k, (y - at.lat) * 110540]);
  let best = flat.length ? Math.hypot(...flat[0]) : Infinity;
  for (let i = 1; i < flat.length; i++) {
    const [[ax, ay], [bx, by]] = [flat[i - 1], flat[i]];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

// How strongly a route matched: its name, a road it's on, its region or a
// town along it, near a place, its blurb, only how twisty or long.
export const RANK = { name: 0, road: 1, where: 2, near: 3, blurb: 4, only: 5 };
/// Why a drive matches: { rank, fuzzy, spelled }, or null. The strongest
/// field with every word, or across fields when none has them all.
function reason(e, q) {
  if (q.road && !e.roads.some((r) => r.key?.id === q.road.id)) return null;
  if (!q.words.length) return { rank: q.road ? RANK.road : RANK.only, fuzzy: false, spelled: [] };
  const said = (rank, got) => ({ rank: q.road && rank !== RANK.name ? RANK.road : rank, fuzzy: got.some((g) => g[0] === CLOSE), spelled: got.map((g) => g[1]) });
  const best = q.words.map(() => null), ranks = [];
  const fields = [[e.name, RANK.name], ...e.roads.map((r) => [r.words, RANK.road]), ...e.regions.map((r) => [r, RANK.where]), ...e.along.map((r) => [r, RANK.where])];
  for (const [field, rank] of fields) {
    const got = cover(q.words, field, q.fuzzy);
    if (got.every(Boolean)) return said(rank, got);
    got.forEach((g, i) => { if (g && (!best[i] || g[0] < best[i][0])) { best[i] = g; ranks[i] = rank; } });
  }
  const blurb = cover(q.words, e.keywords, q.fuzzy);
  if (blurb.every(Boolean)) return said(RANK.blurb, blurb);
  blurb.forEach((g, i) => { if (g && !best[i]) { best[i] = g; ranks[i] = RANK.blurb; } });
  if (!best.every(Boolean)) return null;
  const weakest = Math.max(...ranks);
  return said(weakest >= RANK.blurb ? weakest : Math.min(...ranks), best);
}

const NEAR = 40 * MILE; // about an hour's drive
/// The routes the words find, strongest first, nearest `here` within each;
/// then up to 15 near `town`, the place search's first town. 60 at most.
export function findDrives(q, { entries }, { here = null, town = null, month = new Date().getMonth() + 1 } = {}) {
  if (!q.words.length && !q.road && !narrows(q)) return [];
  const found = [], near = [];
  for (const e of entries) {
    if (!passes(e.drive, q)) continue;
    const why = reason(e, q);
    if (why) found.push({ drive: e.drive, away: away(e.drive, here), ...why });
    else if (town && (q.words.length || q.road)) { const m = away(e.drive, town); if (m <= NEAR) near.push({ drive: e.drive, away: m, rank: RANK.near, fuzzy: false, spelled: [] }); }
  }
  found.push(...near.sort((a, b) => a.away - b.away).slice(0, 15));
  const shut = (m) => (m.drive.closed || []).includes(month) ? 1 : 0;
  const order = (m) => m.rank * 2 + (m.fuzzy ? 1 : 0);
  const apartBy = (a, b) => (a.away === b.away ? 0 : a.away - b.away);
  return found.sort((a, b) => order(a) - order(b) || (a.rank === RANK.near ? 0 : shut(a) - shut(b)) || apartBy(a, b)).slice(0, 60);
}
/// The roads the words name, each with the drives on it: nearest first, then
/// the one with more. { id, name, number, region, drives }.
export function findRoads(q, { entries, names, ids }, { here = null } = {}) {
  if (!q.words.length && !q.road) return [];
  const all = (typed, field) => cover(typed, field, q.fuzzy).every(Boolean);
  const groups = new Map();
  for (const e of entries) {
    if (!passes(e.drive, q)) continue;
    for (const r of e.roads) {
      const plain = r.words.join(" ");
      const id = r.key ? `#${r.key.id}|${e.state}` : ids.get(`${plain}|${e.state}`) || `${plain}|${e.state}`;
      const own = names.get(id);
      const byName = !q.road && q.words.length && own && all(q.words, own.words);
      if (!(q.road ? r.key?.id === q.road.id && (!q.words.length || all(q.words, [...e.regions.flat(), ...r.words, ...e.name])) : byName || all(q.words, r.words))) continue;
      if (!groups.has(id)) groups.set(id, { id, name: byName ? own.name : r.name, number: id.startsWith("#") ? id.slice(1).split("|")[0].replace(/^i/, "").toUpperCase() : "", region: e.state, drives: [] });
      const g = groups.get(id);
      if (!g.drives.some((d) => d.token === e.drive.token)) g.drives.push(e.drive);
      break;
    }
  }
  const far = new Map();
  for (const g of groups.values()) {
    const by = new Map(g.drives.map((d) => [d, away(d, here)]));
    if (here) g.drives.sort((a, b) => by.get(a) - by.get(b));
    far.set(g, by.get(g.drives[0]));
  }
  return [...groups.values()].sort((a, b) => (far.get(a) === far.get(b) ? 0 : far.get(a) - far.get(b)) || b.drives.length - a.drives.length);
}
/// "big sur" for "bgi sur": the words as the best match spells them, when
/// every match had a letter out. "" when anything matched as typed, a club too
/// (`names`; not a place: some shop somewhere is spelled any wrong way).
export function correction(q, found, names = []) {
  if (names.some((n) => cover(q.words, words(n), false).every(Boolean))) return "";
  const worded = found.filter((m) => m.rank !== RANK.near);
  if (!worded.length || worded.some((m) => !m.fuzzy) || worded[0].spelled.length !== q.words.length) return "";
  return [q.road?.spoken, ...worded[0].spelled].filter(Boolean).join(" ");
}

// ── Events ──
const KINDS = { coffee: ["Cars & Coffee", "Cars & Coffee"], cruise: ["Cruise", "Cruises"], show: ["Car Show", "Car Shows"], track: ["Track Day", "Track Days"], autocross: ["Autocross", "Autocross"] };
const eventWords = (text) => words(String(text ?? "").replaceAll("&", " and "));
/// Every word typed starts a word of the event's name, venue, town, organizer
/// or kind; nearest first when `far` says how far, else soonest. 30 at most.
export function findEvents(text, events, { far = null, start = () => 0 } = {}) {
  const typed = eventWords(text);
  if (typed.join("").length < 2) return [];
  const by = far || start;
  return events.filter((e) => {
    const has = eventWords([e.name, e.venue, e.locality, e.organizer, ...(KINDS[e.kind] || KINDS.show), "event"].filter(Boolean).join(" "));
    return typed.every((t) => has.some((w) => w.startsWith(t)));
  }).sort((a, b) => by(a) - by(b)).slice(0, 30);
}
/// The words name a kind of event ("track day"): events go first.
export function namesAKind(text) {
  const typed = eventWords(text).join(" ");
  return typed.length >= 4 && Object.values(KINDS).flat().some((k) => { const kind = eventWords(k).join(" "); return kind.startsWith(typed) || typed.includes(kind); });
}

// ── The lines under the names ──
const same = (a, b) => words(a).join(" ") === words(b).join(" ");
const COUNTRY = /^(United States( of America)?|USA|Canada)$/, ZIP = /^\d{5}(-\d{4})?$/;
/// An address's parts without the postcode or the country, and that postcode.
function where(address) {
  const list = parts(address);
  while (list.length > 1 && COUNTRY.test(list.at(-1))) list.pop();
  const zip = (list.at(-1) || "").split(/\s+/).slice(1).find((w) => ZIP.test(w)) || "";
  return { zip, list: list.map((p) => p.split(/\s+/).filter((w) => !ZIP.test(w)).join(" ")).filter(Boolean) };
}
/// An address as where it is: without the name again, the postcode or the
/// country. `inTown`: its town, said when neither the address ("California
/// 94103") nor the name has it. A spot with only its town's name says it too:
/// the town itself is "Half Moon Bay / California".
export function town(address, name = "", inTown = "") {
  const { list, zip } = where(address);
  if (list.length > 1 && same(list[0], name) && !(zip && list.length === 2)) list.shift();
  const named = ` ${words(name).join(" ")} `.includes(` ${words(inTown).join(" ")} `);
  if (inTown && list.length === 1 && !same(list[0], inTown) && (!named || (zip && same(inTown, name)))) list.splice(0, COUNTRY.test(list[0]) ? 1 : 0, inTown);
  return list.length ? list.join(", ") : parts(address).join(", ");
}

// ── What the place search answers ──
const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111;
/// The place search has a "Half Moon Bay" in the middle of San Francisco: a
/// business with a town's name, no street and another town of its state. Told
/// by the town being there too, and near when both say where they are.
function astray(p, places) {
  const { list, zip } = where(p.address);
  const filed = p.town ? list.length === 1 && p.town : list.length === 2 && list[0];
  return !!zip && !!filed && !same(filed, p.name) && places.some((t) => {
    const at = where(t.address);
    return same(t.name, p.name) && !at.zip && at.list.length === 1 && at.list[0] === list.at(-1) && (!t.town || same(t.town, t.name)) && !(km(t, p) > 100);
  });
}
/// For letters it knows nothing by, it answers with the airports nearby. Only
/// that is dropped: "petrol" finds Shell, which shares no word with it either.
function lost(places, typed) {
  if (!/(air|heli)port\b/i.test(places[0]?.name) || typed.join("").length < 5 || typed.some((w) => /[^a-z\d]|^(air|aero|flug)/.test(w))) return false;
  return !places.some((p) => cover(typed, words(`${p.name} ${p.address}`), true).some(Boolean));
}
/// The places worth showing for the words, each with its `line`. Two that
/// would read the same are one when they're the same spot (or both only a
/// town's name in that town), else told apart by the postcode; the first alone
/// when they share that too.
export function sift(places, text) {
  if (lost(places, words(text))) return [];
  const kept = [], twins = (a, b) => a !== b && same(a.name, b.name) && a.line === b.line;
  for (const found of places) {
    const p = { ...found, line: town(found.address, found.name, found.town) };
    if (!astray(p, places) && !kept.some((k) => twins(k, p) && (same(p.name, p.town) || !(km(k, p) > .3)))) kept.push(p);
  }
  return kept.map((p) => (kept.some((k) => twins(k, p)) ? { ...p, line: `${p.line} ${where(p.address).zip}`.trim() } : p))
    .filter((p, i, all) => !all.slice(0, i).some((k) => twins(k, p)));
}
export const onRoadCount = (n) => (n === 1 ? "1 drive on it" : `${n} drives on it`);
/// A club's line: where it stands with Carve, then its town (a chapter's, whose it is).
export const clubLine = (c) => (c.on_carve ? line(c.verified ? "Verified" : "On Carve", c.place) : line("Not on Carve yet", c.club_name || c.place));

/// The start of each word that's typed, for the suggestions' bold: [[text, bold], …].
export function marked(name, text) {
  const typed = words(text);
  const out = [];
  let last = 0;
  for (const m of String(name ?? "").matchAll(/[\p{L}\p{M}\p{N}'’]+/gu)) {
    const word = words(m[0])[0] || "";
    const got = typed.filter((t) => word.startsWith(t)).sort((a, b) => b.length - a.length)[0];
    if (!got) continue;
    // As many letters as it takes to spell what's typed (an apostrophe or accent isn't one).
    let end = 1;
    while (end < m[0].length && (words(m[0].slice(0, end))[0] || "").length < got.length) end++;
    if (m.index > last) out.push([name.slice(last, m.index), false]);
    out.push([name.slice(m.index, m.index + end), true]);
    last = m.index + end;
  }
  if (last < String(name ?? "").length) out.push([name.slice(last), false]);
  return out;
}
/// Up to `most` of several lists, in the lists' order: one of each, then
/// another round, so no kind crowds the rest out.
export function mix(lists, most = 6) {
  const take = lists.map(() => 0);
  let left = most, more = true;
  while (left && more) {
    more = false;
    for (let i = 0; i < lists.length && left; i++) if (take[i] < lists[i].length) { take[i]++; left--; more = true; }
  }
  return lists.flatMap((l, i) => l.slice(0, take[i]));
}
