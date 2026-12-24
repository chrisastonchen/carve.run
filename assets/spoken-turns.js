// What the Carve apps say on a route, turn by turn, for the planner's
// Preview Turns (Chris, 12/23). The stored steps (plan.path.instructions)
// aren't it: the apps drop, reword and join them as they drive. This is
// those rules, ported from the submitted 2.0 app (iOS and Android say the
// same): GuidanceCleanup, CurrentRoad.road, DestinationSide, VoicePrompt,
// PathProjector and VoiceGuide.maneuverLine. Change one there and it must
// change here. Pure: no page, no network.
//
//   const { cards, rows, issues } = spokenTurns({
//     line,          // plan.path.geometry: [[lon, lat], …]
//     instructions,  // plan.path.instructions, as stored
//     points,        // plan.waypoints: [{ id, lat, lon, type, label }, …], stops and waypoints in route order
//     notes,         // plan.markerNotes: { "start" | "end" | <id, lowercase>: text }
//     units,         // "imperial" (default) or "metric"
//     turnaround,    // the id of the last of `points` on an Out and back route: turning round there is no issue
//     end,           // the finish's pin, { lat, lon }: plan.end, or plan.start on a loop; null for the line's own end
//   });
//
// A plan with no finish yet ends at its last stop or waypoint, as saving makes
// it: give that one as `end` and leave it out of `points`.
//
// cards: what drivers hear, in driving order. Each:
//   n         its number, from 1 ("Turn 2 of 6")
//   kind      its icon: up, left, right, keepleft, keepright, uturn, roundabout, flag or alert
//   title     the line said at the turn, two joined turns as one, without its full stop
//   hear      what's said first: the quarter mile call where the app makes one, else the line; null where nothing is
//   note      the note drivers hear there ("Your note"), or null
//   meters    how far along `line` the turn is, and
//   at        where that is on it, [lon, lat]
//   sources   the stored steps it comes from, numbered from 1; [] for an imported waypoint no step matches
//   issue     null, or a possible issue:
//     kind        "missing", "uturn", "drive", "keep" or "label"
//     why         the card's amber words
//     pointId     the stop or waypoint behind it (its id in `points`), or null
//     pointIndex  the same one's place in `points`, or null
//     do          its row's words after Edit Here, or null when there's no stop or waypoint
//     key         the same for the same turn on the same road, whatever its places are called; its own for each pass of one corner
// rows: the list: { type: "turn", card } and, in between, { type: "stop", id, index, name, meters, at }
// issues: the cards with an issue, in order.
//
// heardLines(card): the card's Drivers Hear lines in the order they're said,
// [{ kind: "line" | "note", text }].
import { plainName, turnKind } from "/plan/route-wire.js?v=11";

/// The submitted 2.0 apps say a waypoint's note before its turn. The app
/// update that says it after makes this false (the mockup's order).
export const NOTE_BEFORE_TURN = true;

export function heardLines(card) {
  const line = card.hear ? [{ kind: "line", text: card.hear }] : [], note = card.note ? [{ kind: "note", text: card.note }] : [];
  return NOTE_BEFORE_TURN ? [...note, ...line] : [...line, ...note];
}

// ── the road (Coordinate, PathProjector) ─────────────────────────────

const RAD = Math.PI / 180;
/// NavigationTuning.projectionAmbiguityMeters, projectionForwardBiasMeters, projectionTieMeters.
const AMBIGUITY = 30, FORWARD_BIAS = 50, TIE = 10;
/// A U-turn's (Road.retraced, detour): how far along from it a stop or waypoint
/// can be its cause, how far apart a highway's two sides are, and how long a detour is.
const UTURN_REACH = 500, HALVES = 45, DETOUR = 2000;

function metres(a, b) {
  const h = Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function bearing(a, b) {
  const d = (b[0] - a[0]) * RAD, y = Math.sin(d) * Math.cos(b[1] * RAD);
  return (Math.atan2(y, Math.cos(a[1] * RAD) * Math.sin(b[1] * RAD) - Math.sin(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.cos(d)) / RAD + 360) % 360;
}

export class Road {
  constructor(line) {
    this.line = line;
    this.along = [0];
    for (let i = 1; i < line.length; i++) this.along.push(this.along[i - 1] + metres(line[i - 1], line[i]));
    this.length = this.along.at(-1);
  }
  /// The last of the line's points at or before `m`.
  index(m) {
    let lo = 0, hi = this.along.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.along[mid] <= m) lo = mid + 1; else hi = mid; }
    return Math.max(lo - 1, 0);
  }
  /// The point `m` along it, held to its ends.
  at(m) {
    const want = Math.min(Math.max(m, 0), this.length), i = this.index(want);
    if (i >= this.line.length - 1) return this.line.at(-1);
    const leg = this.along[i + 1] - this.along[i], t = leg > 0 ? (want - this.along[i]) / leg : 0, a = this.line[i], b = this.line[i + 1];
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  }
  /// Each segment's nearest place to `p`: { m along, off to the side }; of
  /// the road between `from` and `to` alone, where they're given.
  near(p, from = 0, to = this.length) {
    const kx = 111320 * Math.max(0.01, Math.cos(p[1] * RAD)), ky = 111320, out = [];
    for (let i = from > 0 ? this.index(from) : 0; i < this.line.length - 1 && this.along[i] <= to; i++) {
      const a = this.line[i], b = this.line[i + 1], ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, sq = dx * dx + dy * dy;
      const t = sq > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / sq)) : 0;
      const m = this.along[i] + t * (this.along[i + 1] - this.along[i]);
      if (m >= from && m <= to) out.push({ m, off: Math.hypot(ax + t * dx, ay + t * dy) });
    }
    const best = out.reduce((b, c) => Math.min(b, c.off), Infinity);
    return out.filter((c) => c.off <= best + AMBIGUITY);
  }
  /// A step's place, given the one before it (progress(of:nearOffset:)).
  step(p, hint) {
    const all = this.near(p), least = all.reduce((b, c) => Math.min(b, Math.abs(c.m - hint)), Infinity);
    const close = all.filter((c) => Math.abs(c.m - hint) <= least + FORWARD_BIAS), off = close.reduce((b, c) => Math.min(b, c.off), Infinity);
    return close.filter((c) => c.off <= off + TIE).reduce((b, c) => (c.m >= b.m ? c : b)).m;
  }
  /// A stop's or waypoint's: the first pass at or past the one before
  /// (progress(ofWaypointAt:after:), waypointOrderSlackMeters, waypointPassMeters).
  waypoint(p, before) {
    const ahead = this.near(p).filter((c) => c.m >= before - 50);
    if (!ahead.length) return this.step(p, before);
    const first = ahead.reduce((b, c) => Math.min(b, c.m), Infinity);
    return ahead.filter((c) => c.m <= first + 250).reduce((b, c) => (c.off < b.off ? c : b)).m;
  }
  /// The first place at or past `from` within `reach` metres of `p`, or Infinity.
  within(p, reach, from) {
    const kx = 111320 * Math.max(0.01, Math.cos(p[1] * RAD)), ky = 111320;
    for (let i = 0; i < this.line.length - 1; i++) {
      if (this.along[i + 1] < from) continue;
      const a = this.line[i], b = this.line[i + 1], leg = this.along[i + 1] - this.along[i];
      const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, sq = dx * dx + dy * dy;
      const start = leg > 0 ? Math.max(0, (from - this.along[i]) / leg) : 0;
      if (Math.hypot(ax + start * dx, ay + start * dy) <= reach) return this.along[i] + start * leg;
      // Where the segment comes into the circle.
      const toward = ax * dx + ay * dy, root = toward * toward - sq * (ax * ax + ay * ay - reach * reach), t = root >= 0 && sq > 0 ? (-toward - Math.sqrt(root)) / sq : -1;
      if (t >= start && t <= 1) return this.along[i] + t * leg;
    }
    return Infinity;
  }
  /// How far the way of travel swings at `m`, in degrees, right positive:
  /// the road from `arm` to `gap` before it against the same after it.
  bend(m, arm = 40, gap = 10) {
    if (m < arm / 2 || m > this.length - arm / 2) return 0;
    const a = bearing(this.at(m - arm), this.at(m - gap)), b = bearing(this.at(m + gap), this.at(m + arm));
    return ((b - a + 540) % 360) - 180;
  }
  /// How far the road is driven back after a U-turn at `m`: [metres before it, metres after].
  retraced(m) {
    let before = 0, after = m;
    for (let s = 10; s <= UTURN_REACH && s <= m; s += 10) {
      const p = this.at(m - s);
      let best = null;
      // Far enough on to be over the median and back beside `p`.
      for (let t = after; t <= after + 2 * HALVES + 10; t += 5) { const off = metres(p, this.at(t)); if (off <= HALVES && !(off >= best?.off)) best = { t, off }; }
      if (!best) break;
      before = s;
      after = best.t;
    }
    return [before, after - m];
  }
  /// The detour a U-turn at `m` is part of, [from, to]: the road just before
  /// it is driven again later the same way, or the road just after it already
  /// was, so the route is only away from its road in between. Else null.
  detour(m) {
    const way = (at) => bearing(this.at(at - 5), this.at(at + 5));
    const again = (at, from, to) => (at < 0 || at > this.length ? [] : this.near(this.at(at), Math.max(from, 0), to).filter((c) => c.off <= TIE && Math.abs(((way(c.m) - way(at) + 540) % 360) - 180) < 45));
    for (let s = 5; s < 200; s += 10) {
      const later = again(m - s, m + NEAR, m + DETOUR)[0], earlier = again(m + s, m - DETOUR, m - NEAR).at(-1);
      if (later || earlier) return [earlier?.m ?? m - s, later?.m ?? m + s];
    }
    return null;
  }
}

// ── the words (GuidanceCleanup, CurrentRoad, VoicePrompt) ────────────

const spot = (step) => [step.location.longitude, step.location.latitude];
const has = (text, words) => text.toLowerCase().includes(words);
const bare = (text) => text.trim().replace(/\.+$/, "");
const isArrival = (step) => !!step.arrives || has(step.text, "you have arrived") || has(step.text, "your destination");

/// "Drive east on Interstate 280.": a leg's opening.
function isDeparture(text) {
  const [a, b] = text.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  return (a === "drive" || a === "head") && /^(?:north|south)?(?:east|west)?$/.test(b || "-");
}
/// "Continue on CA 1.", but not "Continue left…", which changes direction.
const isContinue = (text) => /^continue(?! left| right| slight| sharp)/i.test(text);

/// The road a step puts them on: "Turn right onto Alpine Road." → "Alpine
/// Road". The first sentence only, never "the right" of "the exit on the right".
export function roadOnto(text) {
  const sentence = text.split(". ")[0].replace(/\s*\([^)]*\)/g, "").trim().replace(/\.+$/, "");
  for (const marker of [" onto ", " on "]) {
    let from = 0;
    for (let k; (k = sentence.toLowerCase().indexOf(marker, from)) >= 0;) {
      from = k + marker.length;
      let road = sentence.slice(from);
      for (const end of [" toward ", " towards ", ", ", " then ", " for "]) {
        const cut = road.toLowerCase().indexOf(end);
        if (cut >= 0) road = road.slice(0, cut);
      }
      road = road.trim();
      if (road && !/^(?:the|your) (?:left|right)/i.test(road)) return road;
    }
  }
  return null;
}
/// …or the one its ramp is ("Take the I 280 North ramp toward…").
function roadIn(text) {
  const ramp = () => /(?:^|\bto )take the (.+?) ramp\b/i.exec(text)?.[1].trim() || /\bto take (?!the\b|exit\b)(.+?)(?= toward |\.|,|$)/i.exec(text)?.[1].trim();
  return roadOnto(text) || ramp() || null;
}
/// Every name a road goes by: "CA 1/Cabrillo Highway" is both.
const names = (...roads) => new Set(roads.filter(Boolean).flatMap((r) => r.split("/")).map((r) => r.trim().toLowerCase()).filter(Boolean));
const meet = (a, b) => [...a].some((x) => b.has(x));
const sameRoad = (a, b) => meet(names(a), names(b));
const sameRoadSteps = (a, b) => meet(names(a.road, roadIn(a.text)), names(b.road, roadIn(b.text)));

/// "Turn left to stay on La Honda Road." → "Keep left on La Honda Road."
function reworded(text) {
  const stay = /^(?:Turn|Continue|Bear|Keep|Make a)(?: slight| sharp)? (left|right) to stay on (.+?)\.?$/i.exec(text);
  const said = stay ? `Keep ${stay[1].toLowerCase()} on ${stay[2]}.` : text;
  // "Drive west on Big Basin Way/CA 9. Continue on CA 9.": the first sentence says it all.
  const cut = said.toLowerCase().indexOf(". continue on ");
  if (cut < 0) return said;
  const first = `${said.slice(0, cut)}.`, rest = said.slice(cut + ". continue on ".length).replace(/^[. ]+|[. ]+$/g, "");
  return meet(names(roadIn(first)), names(rest)) ? first : said;
}

const goesTo = (text) => { const at = text.toLowerCase().lastIndexOf(" toward "); return at < 0 ? null : { before: text.slice(0, at), place: bare(text.slice(at + 8)) }; };
/// "Keep right to take Bunker Hill Drive toward Bunker Hill Drive." names it once.
function nameOnce(text) {
  const to = goesTo(text);
  return to?.place && has(to.before, to.place.toLowerCase()) ? `${to.before}.` : text;
}
/// A step said again is its exit number, where it has one.
function shorter(text) {
  const exit = /\b[Ee]xit (\d+[A-Za-z]?)\b/.exec(text);
  return exit ? `Take exit ${exit[1]}.` : text;
}
const FOLLOW_ON = [
  [/^Take the ramp on the (left|right)\b/i, "Keep"], [/^Keep (left|right)\b/i, "Keep"], [/^Take the (left|right) fork\b/i, "Keep"],
  [/^(?:Bear|Make a slight) (left|right)\b/i, "Bear"], [/^Turn (left|right)\b/i, "Turn"], [/^Make a sharp (left|right)\b/i, "Turn sharp"],
];
/// The step after "then", without the place the first has just named.
function followOn(next, first) {
  const text = nameOnce(next.trim()), theirs = goesTo(text), ours = goesTo(nameOnce(first));
  if (!theirs?.place || theirs.place.toLowerCase() !== ours?.place.toLowerCase()) return text;
  for (const [says, word] of FOLLOW_ON) { const side = says.exec(text); if (side) return `${word} ${side[1].toLowerCase()}.`; }
  return `${theirs.before}.`;
}
const lower = (text) => text.slice(0, 1).toLowerCase() + text.slice(1);
const joined = (first, second) => `${bare(first)}, then ${lower(second.trim())}`;

/// The destination's line, by the side of the road its pin is on (DestinationSide).
function destinationLine(road, pin) {
  const end = road.at(road.length), from = road.at(road.length - 30);
  const apart = pin ? metres(end, pin) : 0;
  if (apart <= 5 || metres(from, end) <= 1) return "Your destination is ahead.";
  const off = apart * Math.sin((bearing(end, pin) - bearing(from, end)) * RAD);
  return Math.abs(off) < 5 ? "Your destination is ahead." : `Your destination is ahead on the ${off > 0 ? "right" : "left"}.`;
}

// ── what's kept, and what's said ─────────────────────────────────────

/// The steps a drive goes by (NavigationModel.guidanceInstructions):
/// { step, text, source, m, stop }, and the ones it drops: { step, source, m }.
function guidance(road, instructions, points, pin) {
  const stops = points.filter((p) => p.type === "stop"), markers = points.filter((p) => p.type !== "stop");
  const within = (list, step, reach) => list.map((p) => ({ p, away: metres([p.lon, p.lat], spot(step)) })).filter((x) => x.away <= reach).sort((a, b) => a.away - b.away)[0]?.p ?? null;
  const kept = [], dropped = [], last = instructions.length - 1;
  let on = null, departed = null, first = true;
  instructions.forEach((step, i) => {
    // Only the destination's arrival is said.
    if (i !== last && isArrival(step)) return;
    const { text, maneuverType: type } = step, named = roadIn(text), arrival = isArrival(step), opening = first;
    first = false;
    const stop = !opening && !arrival && (type === "depart" || (!type && isDeparture(text))) ? within(stops, step, 60) : null;
    const drop = () => dropped.push({ step, source: i + 1, on });
    // A waypoint on the road already being driven, in a route from before the kinds were stored.
    if (!opening && !arrival && !type && isDeparture(text) && (!named || sameRoad(named, on)) && !stop) {
      drop();
      on = named || on;
      departed = step;
      return;
    }
    // A waypoint's own fork, continue or new name, on the same road.
    if (!opening && ["fork", "continue", "new name"].includes(type) && step.modifier !== "uturn" && within(markers, step, 40) && kept.length && sameRoadSteps(kept.at(-1), step)) return drop();
    if (!arrival && isContinue(text) && (!named || sameRoad(named, on) || (departed && metres(spot(departed), spot(step)) <= 500))) {
      drop();
      on = named || on;
      return;
    }
    departed = null;
    kept.push({ ...step, step, text: reworded(text), source: i + 1, arrival, stop, on });
    on = named || on;
  });
  if (kept.at(-1)?.arrival) kept.at(-1).text = destinationLine(road, pin);
  // Each step along the line, hinted by the one before (chainedOffsets).
  let m = 0;
  for (const k of kept) m = k.m = road.step(spot(k), m);
  for (const d of dropped) d.m = road.step(spot(d.step), kept.filter((k) => k.source < d.source).at(-1)?.m ?? 0);
  return { kept, dropped };
}

/// The apps tell two steps apart by their words and place, to about 100 m
/// (VoicePrompt.identity): the same one met again isn't said again.
const identity = (k) => `${k.text}@${k.step.location.latitude.toFixed(3)},${k.step.location.longitude.toFixed(3)}`;
/// VoicePrompt.quarterMileCeiling, nowCeiling, thenWithinMeters;
/// NavigationTuning.stopArrivalRadiusMeters, autoClearRadiusMeters (a waypoint's),
/// stopDepartureRadiusMeters, destinationArrivalRadiusMeters;
/// NavigationModel.atManeuverSlackMeters.
const QUARTER_MILE = 440, AT_TURN = 100, THEN_WITHIN = 150, STOP_REACHED = 45, WAYPOINT_REACHED = 402, PASSED = 300, END_REACHED = 30, AT_START = 15;
/// The drive's first turn is told at once, however near (VoicePrompt.introduction):
/// from here on as "a quarter mile" or "400 meters".
const FIRST_FROM = { imperial: 1150 * 0.3048, metric: 375 };

/// Where each stop and waypoint is reached, in metres along the road, as the
/// drive clears them (NavigationModel): one at a time, in order, the first time
/// it's near enough, on whichever pass, or 300 m after it was driven past.
function reachedAlong(road, points) {
  const reached = new Map();
  let at = 0, m = 0;
  for (const p of points) {
    const where = [p.lon, p.lat];
    m = road.waypoint(where, m);
    at = Math.min(road.within(where, p.type === "stop" ? STOP_REACHED : WAYPOINT_REACHED, at), Math.max(at, m + PASSED));
    reached.set(p, at);
  }
  return reached;
}

/// The lines a drive says, in order: { steps, title, hear }, and the steps it
/// never says. `called`: only ahead, not again at the turn. The quarter mile
/// call is made for a turn that's first ahead at least that far off. Not told
/// here: the mile and half mile calls, at highway speed only, and the shorter
/// distance a drive's first turn may open with ("In 700 feet, …").
function spoken(road, kept, units, points) {
  const call = units === "metric" ? "In 400 meters, " : "In a quarter mile, ";
  const said = [], silent = [], done = new Set(), seen = new Set(), told = new Set();
  // The one at the start is said on its own as the drive begins.
  const opens = kept.length > 1 && kept[0].m < AT_START;
  // A stop's own way out isn't said until the stop is reached; 0 for any other step.
  const reached = reachedAlong(road, points), heldTo = (k) => (k.stop ? reached.get(k.stop) : 0);
  let passed = 0;
  kept.forEach((k, i) => {
    if (!i && opens) return said.push({ steps: [k], title: k.text, hear: k.text });
    const ahead = k.m - passed, met = i === 1 && opens ? ahead >= 0 : i ? ahead > 0 : true, id = identity(k);
    const opener = i === (opens ? 1 : 0), first = Math.max(passed, heldTo(k));
    passed = Math.max(passed, k.m);
    const early = k.m - first >= (opener ? FIRST_FROM[units] || FIRST_FROM.imperial : QUARTER_MILE) && !seen.has(id) ? call + lower(nameOnce(k.text.trim())) : null;
    if (told.has(k)) {
      // Said with the one before it, but further on than its words made it
      // (a dropped step lay between): it still gets its quarter mile call.
      if (met && early) { said.at(-1).steps.pop(); said.push({ steps: [k], title: nameOnce(k.text.trim()), hear: early, called: true }); }
      if (met) seen.add(id);
      return;
    }
    // Within the arrival radius already: only "You have arrived".
    if (k.arrival && ahead <= END_REACHED) return said.push({ steps: [k], title: "You have arrived", hear: "You have arrived" });
    if (done.has(id) || (!met && !k.stop)) return silent.push(k);
    // A stop's way out left behind as the car passed its spot is said there, on its own (passedStopDeparture).
    if (!met || heldTo(k) > k.m) {
      done.add(id);
      return said.push({ steps: [k], title: nameOnce(k.text.trim()), hear: nameOnce(k.text.trim()) });
    }
    const next = kept[i + 1];
    // Two close together are one line, unless the second is still waiting for its stop.
    const from = Math.max(first, k.m - AT_TURN), waits = next && heldTo(next) > from;
    const then = next && !next.arrival && !waits && k.distanceMeters <= THEN_WITHIN && next.text.trim() ? next : null;
    const text = nameOnce((early ? shorter(k.text) : k.text).trim()), title = then ? joined(text, followOn(then.text, k.text)) : text;
    seen.add(id);
    done.add(id);
    if (then) { done.add(identity(then)); told.add(then); }
    said.push({ steps: then ? [k, then] : [k], title, hear: early || title });
  });
  return { said, silent };
}

// ── the icon ─────────────────────────────────────────────────────────

const ICON = { arrive: "flag", start: "up", straight: "up" };
const WAY = { left: "left", right: "right", "sharp left": "left", "sharp right": "right", "slight left": "keepleft", "slight right": "keepright", uturn: "uturn" };
/// turnKind's, from the step's words without its road ("Turn right onto Left
/// Fork Road" is a right), or from the way it goes where they don't say.
function iconOf(k) {
  // "Enter Main Circle and take the 3rd exit": a roundabout without the word.
  if (/roundabout|rotary/.test(k.step.maneuverType || "")) return "roundabout";
  const road = roadIn(k.text), kind = turnKind(road ? k.text.replace(road, "") : k.text), icon = ICON[kind] || kind;
  return kind === "straight" ? WAY[k.step.modifier] || icon : icon;
}

// ── possible issues ──────────────────────────────────────────────────

/// A turn's words, a waypoint's reach of one, and two flags on one place.
const NEAR = 60, SAME_PLACE = 30;
const isUturn = (step) => step.modifier === "uturn" || /\bu-?turn\b/i.test(step.text);
/// A step that is a turn whatever the road's shape.
const isTurn = (step) => isUturn(step) || /^(?:sharp )?(?:left|right)$/.test(step.modifier || "") || (!step.modifier && /\b(?:turn|sharp) (?:sharp )?(?:left|right)\b/i.test(step.text));
/// How far the road turns at `m`, in degrees, or 0 where it only curves: a
/// junction turns within a car's length or two, a canyon road's hairpin all
/// the way round.
function turnAt(road, m, least = 45) {
  const wide = road.bend(m), close = road.bend(m, 15, 3);
  return Math.abs(wide) >= least && Math.abs(close) >= Math.abs(wide) / 2 && wide * close > 0 ? wide : 0;
}
const turns = (degrees) => (Math.abs(degrees) >= 150 ? "turns around" : degrees > 0 ? "turns right" : "turns left");
/// Imported cue sheets leave waypoints named for their turns.
const CUE = /^(?:(?:(?:turn|bear|keep)\s+)?(?:(?:slight|sharp)\s+)?(?:left|right)(?:\s+turn)?|(?:make\s+a\s+)?u-?\s?turn)\.?$/i;
const isCue = (p) => CUE.test((p.label || "").trim());
const kindOf = (p) => (p.type === "stop" ? "stop" : "waypoint");
/// What to call the stop or waypoint in a sentence.
const called = (p) => (isCue(p) ? "" : plainName(p.label)) || `a ${kindOf(p)}`;

const MOVE = "Drag its pin on the map, or remove it.", MOVE_OFF = "Drag its pin away from the turn, or remove it.";

/// A turn nobody hears of: a step the app drops, or has already said nearby.
function missing(road, { step, m, on, source }, points) {
  const wide = isTurn(step) ? 0 : turnAt(road, m);
  if (!isTurn(step) && !wide) return null;
  const way = WAY[step.modifier] || /\b(left|right)\b/i.exec(step.text)?.[1].toLowerCase();
  const does = isUturn(step) ? "makes a U-turn" : wide ? turns(wide) : `turns ${/left/.test(way) ? "left" : "right"}`;
  const named = roadIn(step.text), stays = named ? sameRoad(named, on) : step.maneuverType === "continue";
  const where = isUturn(step) || !(named || (stays && on)) ? "here" : stays ? `to stay on ${named || on}` : `onto ${named}`;
  const point = isUturn(step) ? points.cause({ m, source })?.point : points.by(step);
  return { kind: "missing", why: `The route ${does} ${where}, but drivers won’t hear it.`, point, do: point && `Drivers won’t hear the turn at this ${kindOf(point.p)}. ${isUturn(step) ? MOVE : MOVE_OFF}` };
}

/// What may be wrong with a step that is said; `next` is the one kept after it.
function doubt(road, k, points, next) {
  if (isUturn(k)) {
    if (points.turnaround(k.m)) return null;
    const { point, why } = points.cause(k) || {};
    return point ? { kind: "uturn", why: `The route makes a U-turn ${why} ${called(point.p)}. Moving the ${kindOf(point.p)} may remove it.`, point, do: `The route makes a U-turn ${why} this ${kindOf(point.p)}. ${MOVE}` }
      : { kind: "uturn", why: "The route makes a U-turn here.", point: null };
  }
  // "Drive south" is where a waypoint's leg sets off; at a junction it's the only word of the turn.
  const drives = k.source > 1 && !k.stop && isDeparture(k.text) && !points.turnaround(k.m) && turnAt(road, k.m);
  if (drives && !(next && next.m - k.m <= SAME_SPOT && turnsThatWay(next, drives))) {
    const point = points.by(k.step), words = bare(k.text).split(" ").slice(0, 2).join(" ");
    return { kind: "drive", why: `Drivers hear ‘${words}’, but the route ${turns(drives)} here.`, point, do: point && `Drivers hear ‘${words}’ at this ${kindOf(point.p)}, not the turn. ${MOVE_OFF}` };
  }
  const keep = /^keep (left|right)\b/i.exec(k.text), bend = keep && turnAt(road, k.m, 60);
  // No stop or waypoint makes the router say Keep: only the spot is shown.
  return bend ? { kind: "keep", why: `Drivers hear ‘Keep ${keep[1].toLowerCase()}’, but the route ${turns(bend)} here.`, point: null } : null;
}

/// The turn itself, a step of its own at the same spot: "Drive south on Mill
/// Road, then turn right onto Mill Road".
const SAME_SPOT = 5;
function turnsThatWay(step, degrees) {
  if (isUturn(step)) return Math.abs(degrees) >= 150;
  const way = WAY[step.modifier] || /\b(left|right)\b/i.exec(step.text)?.[1].toLowerCase();
  return !!way && way.endsWith(degrees > 0 ? "right" : "left");
}

const nearest = (list, far) => list.map((x) => ({ x, far: far(x) })).sort((a, b) => a.far - b.far)[0]?.x || null;

/// Where the route itself leaves each stop, by its own "Drive east", and which
/// step that is: the pass that reached it, where the road goes by it on both
/// sides of a U-turn.
function leftAt(kept, dropped, placed) {
  const left = new Map();
  for (const { step, m, source } of [...kept, ...dropped].filter((k) => k.source > 1).sort((a, b) => a.source - b.source)) {
    if (step.maneuverType ? step.maneuverType !== "depart" : !isDeparture(step.text)) continue;
    const far = (x) => metres([x.p.lon, x.p.lat], spot(step)), x = nearest(placed.filter((v) => !left.has(v) && far(v) <= NEAR), far);
    if (x) left.set(x, { m, source });
  }
  return left;
}

/// The stop or waypoint a U-turn at `at` is for, or null where it's not
/// clear. On a detour, it's one the detour goes to. Else the route turns round
/// for good, and it's for the furthest out on the road driven back, just off it
/// or up a drive from it. The start and the finish count too, but have no name to give.
function uturnCause(road, { m: at, source }, placed, left) {
  const detour = road.detour(at), [before, after] = road.retraced(at);
  /// Its first pass there, of those as near.
  const pass = (x, from, to) => {
    const all = road.near([x.p.lon, x.p.lat], from, to), off = all.reduce((b, c) => Math.min(b, c.off), Infinity);
    return { m: all.find((c) => c.off <= off + 1)?.m, off };
  };
  let prev = 0;
  const reached = placed.map((x, i) => {
    const own = left.get(x);
    let m = own?.m ?? Math.max(x.m, prev);
    // Left before the U-turn, by the steps' order: a step near one can be placed on the way back.
    if (own?.source < source && m > at) m = pass(x, Math.max(prev, at - UTURN_REACH), at).m ?? m;
    if (!own && Math.abs(x.m - at) <= UTURN_REACH) {
      // The first pass, unless the pin is on the side of the road driven back.
      const next = left.get(placed.slice(i + 1).find((v) => left.has(v)))?.m ?? road.length;
      const out = pass(x, Math.max(prev, at - UTURN_REACH), Math.min(next, at)), back = pass(x, Math.max(prev, at), Math.min(next, at + UTURN_REACH));
      m = back.off < out.off - 2 ? back.m : out.m ?? m;
    }
    prev = Math.max(prev, m);
    return { x, m };
  });
  // Where the road driven back ends, the route may be on a drive it goes in and
  // out by, or starts or finishes up: what's up it is as far out as the drive is.
  const from = at - before, to = at + after, again = (m, a, b) => road.near(road.at(m), a, b).filter((c) => c.off <= TIE);
  const into = again(from, from - 2 * UTURN_REACH, from - 2 * TIE).at(-1)?.m, out = again(to, to + 2 * TIE, to + 2 * UTURN_REACH)[0]?.m;
  const far = (m) => (detour ? Math.abs(m - at) : m >= into && m < from ? before : m <= out && m > to ? after : Math.abs(m - at));
  const near = [...reached, { x: null, m: 0, far: before }, { x: null, m: road.length, far: after }].map((r) => ({ far: far(r.m), ...r }))
    .filter((r) => Math.abs(r.m - at) <= UTURN_REACH && (detour ? r.m > detour[0] && r.m < detour[1] : r.far <= (r.m < at ? before : after) + NEAR)).sort((a, b) => a.far - b.far);
  const [first] = near;
  if (!first?.x || near.some((r) => r.m > at !== first.m > at && r.far - first.far <= SAME_PLACE && Math.abs(r.m - at) - Math.abs(first.m - at) <= SAME_PLACE)) return null;
  return { point: first.x, why: first.m > at + TIE ? "to reach" : "after" };
}

const SERIOUS = ["missing", "uturn", "drive", "keep", "label"];

// ── the preview ──────────────────────────────────────────────────────

export function spokenTurns({ line, instructions, points = [], notes = {}, units = "imperial", end = null, turnaround = null }) {
  const steps = (instructions || []).filter((s) => typeof s?.text === "string" && s.location);
  if (!(line?.length > 1) || !steps.length) return { cards: [], rows: [], issues: [] };
  const road = new Road(line), { kept, dropped } = guidance(road, steps, points, end && [end.lon, end.lat]), { said, silent } = spoken(road, kept, units, points);

  let m = 0;
  const placed = points.map((p, index) => ({ p, index, m: (m = road.waypoint([p.lon, p.lat], m)) }));
  let left = null;
  const behind = {
    /// The stop or waypoint at a step.
    by: (step) => nearest(placed.filter((x) => metres([x.p.lon, x.p.lat], spot(step)) <= NEAR), (x) => metres([x.p.lon, x.p.lat], spot(step))),
    /// …or the one a U-turn is for: { point, why: "after" or "to reach" }.
    cause: (step) => uturnCause(road, step, placed, left ||= leftAt(kept, dropped, placed)),
    /// Whether it's where an Out and back route turns round, as asked.
    turnaround: (at) => placed.some((x) => turnaround !== null && x.p.id === turnaround && Math.abs(at - x.m) <= NEAR),
  };

  // The lines said, each at the turn it's about: its possible issue's, or
  // the first that turns ("Drive southwest, then make a left U-turn").
  const list = said.map((s) => {
    const doubts = s.steps.map((k) => ({ k, found: doubt(road, k, behind, kept[kept.indexOf(k) + 1]) })).filter((d) => d.found).sort((a, b) => SERIOUS.indexOf(a.found.kind) - SERIOUS.indexOf(b.found.kind));
    const about = doubts[0]?.k || s.steps.find((k) => iconOf(k) !== "up") || s.steps[0];
    return { kind: iconOf(about), title: s.title.replace(/\.+$/, ""), hear: s.hear, m: about.m, sources: s.steps.map((k) => k.source), found: doubts[0]?.found || null, from: s.steps[0].arrival ? Infinity : s.steps[0].m, steps: s.steps };
  });
  // The turns nobody hears. One the road only shows by its shape isn't one
  // when a line is said at it.
  const heardAt = list.flatMap((c) => c.steps.map((k) => k.m)), quiet = (at) => !heardAt.some((h) => Math.abs(h - at) <= NEAR);
  const silence = (at, sources, found) => list.push({ kind: "alert", title: "No turn is announced here", hear: null, m: at, sources, found, from: at, steps: [] });
  for (const d of [...dropped, ...silent].sort((a, b) => a.source - b.source)) {
    const found = missing(road, d, behind);
    if (found && (isTurn(d.step) || quiet(d.m)) && !list.some((c) => c.kind === "alert" && Math.abs(c.m - d.m) <= SAME_PLACE)) silence(d.m, [d.source], found);
  }
  for (const x of placed) {
    if (!isCue(x.p) || !quiet(x.m) || list.some((c) => c.kind === "alert" && Math.abs(c.m - x.m) <= NEAR)) continue;
    silence(x.m, [], { kind: "label", why: `This ${kindOf(x.p)} is named ‘${x.p.label.trim()}’, but drivers won’t hear a turn here.`, point: x, do: `Drivers won’t hear a turn at this ${kindOf(x.p)}. ${MOVE}` });
  }
  // In driving order: the steps' own, which two near each other can project out of.
  let reached = 0;
  for (const c of list.filter((x) => x.sources.length).sort((a, b) => a.sources[0] - b.sources[0])) c.from = reached = Math.max(reached, c.from);
  list.sort((a, b) => (a.from === b.from ? (a.sources[0] || 0) - (b.sources[0] || 0) : a.from - b.from));
  // One flag to a place, the most serious.
  const flagged = [];
  for (const c of list.filter((x) => x.found).sort((a, b) => SERIOUS.indexOf(a.found.kind) - SERIOUS.indexOf(b.found.kind))) {
    if (flagged.some((f) => Math.abs(f.m - c.m) <= SAME_PLACE)) c.found = null;
    else flagged.push(c);
  }

  // A note is heard at its waypoint: with the turn there, if there is one.
  const noteOf = (key) => String(notes?.[key] || "").trim();
  const noted = (c, text) => { if (c && text) c.note = c.note ? `${c.note} ${text}` : text; };
  noted(list[0], noteOf("start"));
  for (const x of placed) {
    const far = (c) => Math.min(...[c.m, ...c.steps.map((k) => k.m)].map((at) => Math.abs(at - x.m)));
    noted(nearest(list.filter((c) => far(c) <= NEAR), far), noteOf(String(x.p.id || "").toLowerCase()));
  }
  noted(list.find((c) => c.steps[0]?.arrival), noteOf("end"));

  const place = (at) => road.at(at).map((v) => +v.toFixed(6));
  // What Looks Good is remembered by: a U-turn's words name its stop, so not those.
  const passes = new Map();
  const keyOf = (f, at) => {
    const key = `${f.kind} ${at.map((v) => v.toFixed(5))}${f.kind === "uturn" ? "" : ` ${f.why}`}`, pass = (passes.get(key) || 0) + 1;
    passes.set(key, pass);
    return pass > 1 ? `${key} (${pass})` : key;
  };
  const cards = list.map((c, i) => {
    const at = place(c.m), f = c.found;
    return {
      n: i + 1, kind: c.kind, title: c.title, hear: c.hear, note: c.note || null, meters: c.m, at, sources: c.sources,
      issue: f && { kind: f.kind, why: f.why, pointId: f.point?.p.id ?? null, pointIndex: f.point?.index ?? null, do: f.do || null, key: keyOf(f, at) },
    };
  });
  // The stops between, each before its own way out (NavigationModel.roadOrder).
  const rows = cards.map((card, i) => ({ type: "turn", card, order: list[i].from }));
  for (const x of placed.filter((v) => v.p.type === "stop").reverse()) {
    let i = rows.findIndex((r) => r.type === "turn" && (list[r.card.n - 1].steps[0]?.stop === x.p || r.order >= x.m));
    if (i < 0) i = rows.length;
    // Before the later stops already there.
    while (rows[i - 1]?.type === "stop") i--;
    rows.splice(i, 0, { type: "stop", id: x.p.id ?? null, index: x.index, name: x.p.label || "Stop", meters: x.m, at: [x.p.lon, x.p.lat], order: x.m });
  }
  return { cards, rows: rows.map(({ order, ...row }) => row), issues: cards.filter((c) => c.issue) };
}

/// The same, with no flag on the turns someone has said Looks Good to (their
/// issues' keys): the preview and the planner's row count alike.
export function lookedAt(turns, keys = []) {
  const fine = new Set(keys), seen = (card) => (card.issue && fine.has(card.issue.key) ? { ...card, issue: null } : card);
  if (!fine.size) return turns;
  const cards = turns.cards.map(seen);
  return { cards, rows: turns.rows.map((r) => (r.type === "turn" ? { ...r, card: cards[r.card.n - 1] } : r)), issues: cards.filter((c) => c.issue) };
}
/// For the tests.
export const _spoken = { Road, guidance, spoken, turnAt };
