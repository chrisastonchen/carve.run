// Preview Turns (Chris, 12/23; the "Preview Turns" boards): every turn of the
// route as drivers will hear it, one at a time, over the planner's own map.
// Read only: nothing here changes the route, "Edit Here" goes back to the
// planner at the spot. What's said comes from spoken-turns.js; plan.js opens
// it from the row over Save Route and loads this then.
// Pure parts for the tests (scripts/plan-tests/preview-turns.test.mjs).
import { heardLines, Road } from "/assets/spoken-turns.js?v=1250fdb9f3";
import { asideAt, bothWays, sideAt } from "./route-direction.js?v=1";

// ── the turn on its road ─────────────────────────────────────────────

/// Metres of road each side of a turn: the way up to it, and its arrow; less
/// of the arrow where it turns round, or it would run over itself.
const REACH = 45, REACH_ROUND = 34;
const STEP = 3;
/// Turned round on the spot: the way on more than 150° from the way in.
const ROUND = -0.87;

/// Metres east and north of `from`, and back.
function flat(from) {
  const kx = 111320 * Math.cos((from[1] * Math.PI) / 180), ky = 110540;
  return { to: ([lon, lat]) => [(lon - from[0]) * kx, (lat - from[1]) * ky], back: ([x, y]) => [from[0] + x / kx, from[1] + y / ky] };
}
const apart = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/// Where a turn is on the road to look at: the apps place one up to 10 m late
/// (spoken-turns.js TIE), so the nearest to its own step close by.
/// → { m, at }
export function spotOf(road, card, steps) {
  const own = card.sources.map((n) => steps?.[n - 1]?.location).filter(Boolean).map((l) => [l.longitude, l.latitude]);
  if (!own.length) return { m: card.meters, at: card.at };
  const { to } = flat(card.at), off = (at) => Math.min(...own.map((o) => apart(to(at), to(o))));
  let best = { m: card.meters, at: card.at, off: off(card.at) };
  const near = road.along.filter((m) => Math.abs(m - card.meters) <= 15);
  for (let m = card.meters - 15; m <= card.meters + 15; m++) near.push(m);
  for (const x of near) {
    const m = Math.min(Math.max(x, 0), road.length), at = road.at(m);
    if (off(at) < best.off - 0.05) best = { m, at, off: off(at) };
  }
  return { m: best.m, at: best.at };
}

/// Which way they're heading as they come up to `m` metres along: over the 45 m
/// before it; the 45 after it at the very start.
export function headingAt(road, m) {
  const [a, b] = m < 5 ? [road.at(0), road.at(REACH)] : [road.at(m - REACH), road.at(m)];
  const [x, y] = flat(a).to(b);
  return Math.hypot(x, y) < 1 ? 0 : ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
}

/// Where the route is driven both ways, in metres along it: [[from, to], …].
export function bothSpans(line, side) {
  let m = 0;
  return bothWays(line, side).flatMap((part) => {
    const from = m;
    m += new Road(part.line).length;
    return part.both ? [[from, m]] : [];
  });
}

/// The arrow over a turn: the road from a little before it to a little after,
/// on the side it's driven on where it's one of a pair (`aside` metres from
/// the middle), and turning round the end of it in one line.
export function arrowLine(road, m, { spans = [], aside = 0, side = 1 } = {}) {
  const stations = (reach) => {
    const from = Math.max(0, m - reach), to = Math.min(road.length, m + reach), at = road.along.filter((x) => x > from && x < to);
    for (let x = from; x < to; x += STEP) at.push(x);
    return [...at, to].sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1] > 0.05);
  };
  const { to, back } = flat(road.at(m));
  const way = (a, b) => { const d = apart(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  const roundAt = (P, S) => {
    let tip = -1;
    for (let i = 1; i < P.length - 1; i++) {
      const u = way(P[i - 1], P[i]), v = way(P[i], P[i + 1]);
      if (u[0] * v[0] + u[1] * v[1] < ROUND && (tip < 0 || Math.abs(S[i] - m) < Math.abs(S[tip] - m))) tip = i;
    }
    return tip;
  };
  let S = stations(REACH), P = S.map((x) => to(road.at(x))), tip = roundAt(P, S);
  if (tip >= 0) {
    S = stations(REACH_ROUND);
    P = S.map((x) => to(road.at(x)));
    tip = roundAt(P, S);
  }
  const off = (i) => (tip >= 0 || spans.some(([a, b]) => S[i] >= a && S[i] <= b) ? aside : 0);
  // Right of travel (left, where they drive on the left).
  const beside = (a, b) => { const [x, y] = way(a, b); return [y * side, -x * side]; };
  const out = [];
  P.forEach((p, i) => {
    if (i === tip) {
      const r = beside(P[i - 1], p), from = Math.atan2(r[1], r[0]);
      for (let s = 0; s <= 12; s++) {
        const a = from + (side * Math.PI * s) / 12;
        out.push([p[0] + Math.cos(a) * aside, p[1] + Math.sin(a) * aside]);
      }
      return;
    }
    const r = beside(P[Math.max(0, i - 1)], P[Math.min(P.length - 1, i + 1)]), d = off(i);
    out.push([p[0] + r[0] * d, p[1] + r[1] * d]);
  });
  // The head points along the last few metres.
  const end = out.at(-1), before = [...out].reverse().find((p) => apart(p, end) > STEP * 1.5) || out[0];
  return { line: out.map(back), turn: (-Math.atan2(end[1] - before[1], end[0] - before[0]) * 180) / Math.PI, round: tip >= 0 };
}

/// How far a line runs from `centre` with `heading` up, in metres: { up, down, across }.
export function spread(line, centre, heading) {
  const { to } = flat(centre), sin = Math.sin((heading * Math.PI) / 180), cos = Math.cos((heading * Math.PI) / 180);
  let up = 0, down = 0, across = 0;
  for (const [x, y] of line.map(to)) {
    const ahead = x * sin + y * cos;
    up = Math.max(up, ahead);
    down = Math.max(down, -ahead);
    across = Math.max(across, Math.abs(x * cos - y * sin));
  }
  return { up, down, across };
}

/// Where the middle of the look goes so all of it shows in `hole` (the map's
/// open part, in pixels), clear of the card: `y` where it can, else as near as
/// it can; zoomed out when it can't at all. `span`: spread's, in pixels at `zoom`.
const CLEAR_TOP = 40, CLEAR_FOOT = 24;
export function fitLook({ hole, y, zoom, span, top = CLEAR_TOP }) {
  const tall = hole.bottom - hole.top - top - CLEAR_FOOT, wide = hole.right - hole.left - 2 * CLEAR_FOOT;
  const scale = Math.max(1 / 8, Math.min(1, tall / (span.up + span.down || 1), wide / (2 * span.across || 1)));
  return { zoom: zoom + Math.log2(scale), y: Math.max(hole.top + top + span.up * scale, Math.min(y, hole.bottom - CLEAR_FOOT - span.down * scale)) };
}

// ── its words ────────────────────────────────────────────────────────

/// "Mile 12.8" ("Km 20.6"): how far along the route.
export function mileText(meters, miles) {
  const far = (meters / (miles ? 1609.344 : 1000)).toFixed(1);
  return `${miles ? "Mile" : "Km"} ${far === "0.0" ? "0" : far}`;
}
/// The card's title has the turn alone; the list and the line keep the rest.
export const shortTitle = (title) => title.replace(/, if permitted$/i, "");

/// The same turn once the route has changed under it: the one nearest where
/// it was, else the one with its number.
export function sameTurn(cards, was) {
  const far = (c) => { const [x, y] = flat(was.at).to(c.at); return Math.hypot(x, y) + Math.abs(c.meters - was.meters) / 100; };
  const near = cards.filter((c) => far(c) < 30).sort((a, b) => far(a) - far(b))[0];
  return near || cards[Math.min(was.n, cards.length) - 1] || null;
}

// ── the screens ──────────────────────────────────────────────────────

const LINES = {
  left: "M17 20v-8a3 3 0 0 0-3-3H5M9 5L5 9l4 4", right: "M7 20v-8a3 3 0 0 1 3-3h9M15 5l4 4-4 4",
  keepleft: "M15 20v-6L8 6M14 6H8v6", keepright: "M9 20v-6l7-8M10 6h6v6", up: "M12 20V4M7 9l5-5 5 5",
  uturn: "M16 20V9a4 4 0 0 0-8 0v7M4.500 12.500l3.500 3.500 3.500-3.500", roundabout: "M12 20v-6M12 14a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  flag: "M6 21V4h11l-2 4 2 4H6", alert: "M12 6.500v7M12 17.300v.200",
  note: "M5 5h14v10H11l-4 4v-4H5z", back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18",
  list: "M8.500 6.500h11M8.500 12h11M8.500 17.500h11M4.500 6.500h.100M4.500 12h.100M4.500 17.500h.100",
};
const icon = (name, size, stroke = 1.9) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"><path d="${LINES[name]}"/></svg>`;

const EDGE = "#123F8F";
const LAYERS = ["turn-edge", "turn-line", "turn-head"];
const RING = "turn-ring";

/// `h` from plan.js: { el, miles, factor (its line's, route-direction.js),
/// map(), line(), steps(), turns() → { cards, rows, issues }, still(), looksGood(key),
/// edit(card), opened(), closed(focus) }.
/// → { open, show(), close(), changed(), goTo(spots, padding, zoom), ring(at), put(node, text) }
export function initPreview(h) {
  const { el } = h;
  const root = document.documentElement;
  const phone = () => root.classList.contains("phone");
  // A phone lying down (preview-turns.css): the card beside the map, the list over the card.
  const lying = matchMedia("(max-height: 480px) and (min-width: 560px)");
  const oneAtATime = () => phone() || lying.matches;
  let open = false;
  let turns = { cards: [], rows: [], issues: [] };
  let card = null; // the one shown
  let filter = "all";
  let spot = null; // where it is on the road, to look at
  let road = null, spans = null; // the route's line, measured; where it's driven both ways
  let before = null; // the camera to put back
  let listOpen = false; // a phone's list

  const list = el("section", "turns-list");
  list.setAttribute("aria-label", "Preview Turns");
  list.hidden = true;
  list.innerHTML = `<i class="turns-grab" aria-hidden="true"></i>
    <div class="turns-top">
      <button type="button" class="turns-circle turns-back" aria-label="Back to the route">${icon("back", 19)}</button>
      <h2>Preview Turns</h2>
      <button type="button" class="turns-circle turns-x" aria-label="Close the list">${icon("close", 19)}</button>
    </div>
    <div class="turns-pills" role="group" aria-label="Show">
      <button type="button" data-show="all">All <span></span></button>
      <button type="button" data-show="issues">Possible issues <span></span></button>
    </div>
    <ol class="turns-rows"></ol>`;
  const over = el("div", "turns-over");
  over.hidden = true;
  over.innerHTML = `<button type="button" class="turns-circle turns-back" aria-label="Back to the route">${icon("back", 19)}</button>
    <div class="turns-holder"><section class="turns-card" tabindex="-1">
      <i class="turns-grab" aria-hidden="true"></i>
      <div class="turns-head">
        <span class="turns-icon" aria-hidden="true"></span>
        <div class="turns-words"><h2></h2><p></p></div>
        <button type="button" class="turns-circle turns-prev" aria-label="Previous turn">${icon("back", 21)}</button>
        <button type="button" class="turns-circle turns-next" aria-label="Next turn">${icon("next", 21)}</button>
        <button type="button" class="turns-circle turns-all" aria-label="All turns">${icon("list", 19)}</button>
      </div>
      <div class="turns-hear"><h3>DRIVERS HEAR</h3></div>
      <div class="turns-warn"><p></p><div><button type="button" class="turns-good">Looks Good</button><button type="button" class="turns-edit">Edit Here</button></div></div>
      <div class="turns-step"><button type="button" class="turns-prev">Previous</button><button type="button" class="turns-next">Next</button></div>
    </section></div>
    <p class="visually-hidden" role="status" aria-live="polite"></p>`;
  document.getElementById("panel").append(list);
  document.getElementById("panel").after(over);
  const box = over.querySelector(".turns-card");
  const rows = list.querySelector(".turns-rows");

  // ── what's shown ──

  /// Words with "U-turn" kept on one line.
  function put(node, text) {
    node.replaceChildren(...text.split(/(U-turn)/).filter(Boolean).map((part) => (part === "U-turn" ? el("span", "turns-whole", part) : part)));
  }
  const shown = () => (filter === "issues" ? turns.issues : turns.cards);
  const setIcon = (node, c, size, on) => {
    node.className = `turns-icon${c.issue ? " warn" : on ? " on" : ""}`;
    node.innerHTML = icon(LINES[c.kind] ? c.kind : "up", size, 2.2);
  };

  function drawList() {
    const at = rows.scrollTop, focused = rows.contains(document.activeElement) && document.activeElement.dataset.n;
    rows.replaceChildren();
    for (const row of turns.rows) {
      if (filter === "issues" && !row.card?.issue) continue;
      const li = el("li");
      const words = el("span", "turns-row-words");
      const name = el("b"), sub = el("span");
      words.append(name, sub);
      if (row.type === "stop") {
        li.className = "turns-stop";
        name.textContent = row.name;
        sub.textContent = "Stop";
        li.append(el("i", "turns-dot"), words);
      } else {
        const c = row.card, b = el("button", "turns-row");
        b.type = "button";
        b.dataset.n = String(c.n);
        put(name, c.title);
        sub.textContent = mileText(c.meters, h.miles);
        if (c.issue) sub.append(el("em", "", " · Possible issue"));
        b.append(el("span"), words);
        b.addEventListener("click", () => { go(c); if (oneAtATime()) showList(false); });
        li.append(b);
      }
      rows.append(li);
    }
    rows.scrollTop = at;
    // The keyboard stays on its row.
    if (focused) rows.querySelector(`[data-n="${focused}"]`)?.focus({ preventScroll: true });
    const pills = list.querySelector(".turns-pills");
    pills.hidden = !turns.issues.length;
    for (const b of pills.children) {
      b.setAttribute("aria-pressed", String(b.dataset.show === filter));
      b.querySelector("span").textContent = String(b.dataset.show === "all" ? turns.cards.length : turns.issues.length);
    }
    markRow();
  }

  /// The row that's on, tinted and in view.
  function markRow() {
    for (const b of rows.querySelectorAll(".turns-row")) {
      const c = turns.cards[b.dataset.n - 1], on = c === card;
      if (on) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
      setIcon(b.firstChild, c, 21, on);
      // The list alone scrolls: scrollIntoView would move the panel too.
      const r = b.getBoundingClientRect(), box = rows.getBoundingClientRect();
      if (on && r.height) rows.scrollTop += r.top < box.top ? r.top - box.top : Math.max(0, r.bottom - box.bottom);
    }
  }

  function drawCard() {
    const c = card, where = `Turn ${c.n} of ${turns.cards.length}`;
    box.setAttribute("aria-label", where);
    setIcon(box.querySelector(".turns-icon"), c, phone() ? 25 : 29, true);
    put(box.querySelector(".turns-words h2"), shortTitle(c.title));
    box.querySelector(".turns-words p").textContent = `${where} · ${mileText(c.meters, h.miles)}`;
    const hear = box.querySelector(".turns-hear");
    while (hear.children.length > 1) hear.lastChild.remove();
    const lines = heardLines(c);
    hear.hidden = !lines.length;
    for (const line of lines) {
      const p = el("p", line.kind === "note" ? "turns-note" : "");
      if (line.kind === "note") p.innerHTML = icon("note", 18);
      put(p.appendChild(el("span")), `“${line.text}”`);
      if (line.kind === "note") p.append(el("small", "", "Your note"));
      hear.append(p);
    }
    const warn = box.querySelector(".turns-warn");
    warn.hidden = !c.issue;
    if (c.issue) put(warn.querySelector("p"), c.issue.why);
    const all = shown(), at = all.indexOf(c);
    const focused = document.activeElement;
    for (const b of box.querySelectorAll(".turns-prev")) b.disabled = at <= 0;
    for (const b of box.querySelectorAll(".turns-next")) b.disabled = at < 0 || at >= all.length - 1;
    // The last one reached with the button: the keyboard stays on the card.
    if (focused?.disabled && box.contains(focused)) box.focus({ preventScroll: true });
    over.querySelector("[role=status]").textContent = [`${where}. ${shortTitle(c.title)}.`, ...lines.map((l) => (l.kind === "note" ? `Your note: ${l.text}` : `Drivers hear: ${l.text}`)), c.issue ? `Possible issue: ${c.issue.why}` : ""].join(" ").trim();
  }

  function go(next, { still = false } = {}) {
    if (!next) return;
    card = next;
    drawCard();
    markRow();
    box.scrollTop = 0;
    look(still);
  }
  function step(by) {
    const all = shown(), at = all.indexOf(card);
    go(all[at + by]);
  }

  // ── the map ──

  /// Flown there, or jumped with reduced motion.
  function move(to, still) {
    const map = h.map();
    if (!map) return;
    if (still || h.still()) map.easeTo({ ...to, duration: 0 });
    else map.flyTo({ ...to, duration: 900, essential: true });
  }

  /// Close in on the turn, the way they're driving up, clear of the card.
  function look(still) {
    const map = h.map();
    if (!map) return;
    spot = spotOf(road, card, h.steps());
    const narrow = phone(), round = card.kind === "uturn", view = map.getContainer().getBoundingClientRect(), size = box.getBoundingClientRect(), H = view.height;
    const heading = headingAt(road, spot.m), centre = round ? road.at(spot.m - REACH) : spot.at;
    const near = narrow ? (round ? 17.1 : 16.7) : round ? 17.6 : 17, pixels = 1 / metresPerPixel(near);
    // The open map: beside the card (a phone lying down), over it (a phone's sheet) or under it.
    const hole = { top: 0, bottom: H, left: 0, right: view.width };
    let y = H / 2;
    if (lying.matches) hole.left = size.right - view.left;
    else if (narrow) {
      hole.bottom = H - size.height;
      y = (H - Math.min(H - 80, Math.max(350, H - 2 * (hole.bottom - 70)))) / 2;
    } else {
      hole.top = size.bottom - view.top;
      hole.left = beside() - 24;
      y = (H + Math.min(H - 80, Math.max(230, 2 * (hole.top + 70) - H))) / 2;
    }
    // (The map's credits ride on the sheet, as on the planner's own.)
    if (narrow) root.style.setProperty("--turns-gap", `${lying.matches ? 0 : Math.round(size.height)}px`);
    // All of the arrow, or the ring, clear of the card.
    const far = card.kind === "alert" ? { up: 50, down: 50, across: 50 } : spread(arrowAt(near).line, centre, heading);
    const span = card.kind === "alert" ? far : { up: far.up * pixels, down: far.down * pixels, across: far.across * pixels };
    const at = fitLook({ hole, y, zoom: near, span, ...(oneAtATime() ? { top: 20 } : {}) });
    const padding = { top: Math.max(0, 2 * at.y - H), bottom: Math.max(0, H - 2 * at.y), left: hole.left, right: 0 };
    drawTurn(at.zoom);
    move({ center: centre, zoom: at.zoom, bearing: heading, padding }, still);
  }
  /// Where the card starts on a computer: 24 past the panel.
  const beside = () => Math.round(document.getElementById("panel").getBoundingClientRect().right - (h.map()?.getContainer() || document.body).getBoundingClientRect().left) + 24;

  /// The turn as a white arrow with a dark edge; one nobody hears, its spot ringed.
  let drawnAt = NaN;
  const metresPerPixel = (zoom) => (78271.5 * Math.cos((card.at[1] * Math.PI) / 180)) / 2 ** zoom;
  function arrowAt(zoom) {
    const side = sideAt(h.line()[0]);
    spans ||= bothSpans(h.line(), side);
    return arrowLine(road, spot.m, { spans, side, aside: asideAt(zoom, h.factor) * metresPerPixel(zoom) });
  }
  function drawTurn(zoom) {
    const map = h.map();
    if (!map) return;
    const silent = card.kind === "alert";
    ring(silent ? spot.at : null);
    for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", silent ? "none" : "visible");
    if (silent) return;
    const arrow = arrowAt(zoom);
    drawnAt = zoom;
    const data = { type: "FeatureCollection", features: [
      { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: arrow.line } },
      { type: "Feature", properties: { turn: arrow.turn }, geometry: { type: "Point", coordinates: arrow.line.at(-1) } },
    ] };
    if (map.getSource("turn")) return map.getSource("turn").setData(data);
    map.addSource("turn", { type: "geojson", data, tolerance: 0 });
    const line = { "line-join": "round", "line-cap": "round" }, only = ["==", ["geometry-type"], "LineString"];
    map.addLayer({ id: "turn-edge", type: "line", source: "turn", filter: only, layout: line, paint: { "line-color": EDGE, "line-width": 15 * h.factor } });
    map.addLayer({ id: "turn-line", type: "line", source: "turn", filter: only, layout: line, paint: { "line-color": "#fff", "line-width": 7 * h.factor } });
    if (!map.hasImage("turn-head")) map.addImage("turn-head", headImage(), { pixelRatio: 3.2 });
    map.addLayer({ id: "turn-head", type: "symbol", source: "turn", filter: ["==", ["geometry-type"], "Point"], layout: { "icon-image": "turn-head", "icon-size": h.factor, "icon-rotate": ["get", "turn"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true } });
  }
  function headImage() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const c = canvas.getContext("2d");
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(22, 14);
    c.lineTo(82, 48);
    c.lineTo(22, 82);
    c.closePath();
    c.fillStyle = "#fff";
    c.strokeStyle = EDGE;
    c.lineWidth = 12;
    c.stroke();
    c.fill();
    return c.getImageData(0, 0, 96, 96);
  }
  /// The spot of a possible issue, ringed; null takes it off.
  function ring(at) {
    const map = h.map();
    if (!map) return;
    if (!at) {
      if (map.getLayer(RING)) map.removeLayer(RING);
      if (map.getSource(RING)) map.removeSource(RING);
      return;
    }
    const data = { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: at } };
    if (map.getSource(RING)) return map.getSource(RING).setData(data);
    map.addSource(RING, { type: "geojson", data });
    map.addLayer({ id: RING, type: "circle", source: RING, paint: { "circle-radius": 46, "circle-color": "#E0A030", "circle-opacity": 0.18, "circle-stroke-width": 4, "circle-stroke-color": "#C77700" } });
  }
  /// Beside its line at every zoom: the pair stand further apart close in.
  const zoomed = () => { if (open && card && card.kind !== "alert" && Math.abs(h.map().getZoom() - drawnAt) > 0.04) drawTurn(h.map().getZoom()); };
  function clearMap() {
    const map = h.map();
    if (!map) return;
    map.off("zoom", zoomed);
    ring(null);
    for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource("turn")) map.removeSource("turn");
  }

  // ── opening and closing ──

  function read() {
    turns = h.turns();
    if (road?.line !== h.line()) {
      road = turns.cards.length ? new Road(h.line()) : null;
      spans = null;
    }
    if (!turns.issues.length) filter = "all";
  }

  function show() {
    if (open) return;
    read();
    if (!turns.cards.length) return;
    const map = h.map();
    // Opened again on the way back: the camera it was going back to.
    before ||= map && { center: map.getCenter(), zoom: map.getZoom(), padding: map.getPadding() };
    open = true;
    filter = "all";
    root.classList.add("turns-open");
    list.hidden = over.hidden = false;
    showList(false);
    h.opened();
    card = turns.issues[0] || turns.cards[0];
    fit();
    drawList();
    go(card);
    map?.on("zoom", zoomed);
    addEventListener("resize", resized);
    document.addEventListener("keydown", keys, true);
    box.focus({ preventScroll: true });
  }

  /// `to`: gone to a spot on the map instead of back to the camera before.
  function close({ focus = true, back = true } = {}) {
    if (!open) return;
    open = false;
    clearTimeout(resizing);
    removeEventListener("resize", resized);
    document.removeEventListener("keydown", keys, true);
    clearMap();
    showList(false);
    root.classList.remove("turns-open");
    list.hidden = over.hidden = true;
    const map = h.map();
    if (map && before && back) {
      const was = before;
      move({ ...was, bearing: 0 });
      if (map.isMoving()) map.once("moveend", () => { if (before === was && !open) before = null; });
      else before = null;
    }
    h.closed(focus);
  }

  /// Back in the planner at what to move: it and the turn, clear of the panel.
  function goTo(spots, padding, zoom) {
    const map = h.map();
    if (!map) return;
    const [a, b = a] = spots;
    move({ center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], zoom, bearing: 0, padding: before?.padding || map.getPadding(), offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2] });
    before = null;
    ring(a);
  }

  /// The route or its places changed while it's open (someone else's edit, a
  /// road's answer): the same turn, as it is now; with no road, the planner.
  function changed() {
    if (!open) return;
    const line = road?.line;
    const was = card;
    read();
    if (!turns.cards.length) return close();
    const next = sameTurn(turns.cards, was);
    const moved = line !== h.line() || next.at.join() !== was.at.join();
    card = next;
    drawList();
    drawCard();
    if (moved) look();
  }

  function looksGood() {
    const was = card.n;
    h.looksGood(card.issue.key);
    read();
    // Only the issues shown: on to the next one.
    card = filter === "issues" ? turns.issues.find((c) => c.n > was) || turns.issues.at(-1) : turns.cards[was - 1];
    drawList();
    if (card.n === was) drawCard();
    else go(card);
    box.focus({ preventScroll: true });
  }

  function showOnly(which) {
    filter = which;
    drawList();
    if (!shown().includes(card)) go(turns.issues.find((c) => c.n > card.n) || turns.issues[0]);
    else drawCard();
  }

  /// A phone's list, over the card.
  function showList(on) {
    const was = listOpen;
    listOpen = on;
    root.classList.toggle("turns-all-open", on);
    over.inert = on;
    if (on) { markRow(); list.querySelector(".turns-x").focus({ preventScroll: true }); }
    else if (was && open) over.querySelector(".turns-all").focus({ preventScroll: true });
  }

  /// The window's own size again: from a computer's card to a phone's sheet too.
  let resizing = 0;
  const fit = () => over.style.setProperty("--turns-beside", `${phone() ? 0 : beside()}px`);
  function resized() {
    clearTimeout(resizing);
    resizing = setTimeout(() => {
      if (!open) return;
      if (!oneAtATime() && listOpen) showList(false);
      fit();
      drawCard();
      markRow();
      look(true);
    }, 150);
  }

  /// ← → step, Escape closes; never while something's being typed.
  function keys(event) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.target.closest?.("input, select, textarea, [contenteditable]") || document.querySelector("dialog[open]")) return;
    // The site's own menu, open over it: that closes first.
    if (document.querySelector('.bar [aria-expanded="true"]')) return;
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by && event.key !== "Escape") return;
    // Not the map's or the planner's own as well.
    event.preventDefault();
    event.stopPropagation();
    if (by) step(by);
    else if (listOpen) showList(false);
    else close();
  }

  for (const b of [list, over].map((n) => n.querySelector(".turns-back"))) b.addEventListener("click", () => close());
  list.querySelector(".turns-x").addEventListener("click", () => showList(false));
  over.querySelector(".turns-all").addEventListener("click", () => showList(true));
  for (const b of box.querySelectorAll(".turns-prev")) b.addEventListener("click", () => step(-1));
  for (const b of box.querySelectorAll(".turns-next")) b.addEventListener("click", () => step(1));
  for (const b of list.querySelectorAll(".turns-pills button")) b.addEventListener("click", () => showOnly(b.dataset.show));
  box.querySelector(".turns-good").addEventListener("click", looksGood);
  box.querySelector(".turns-edit").addEventListener("click", () => {
    const at = card;
    close({ focus: false, back: false });
    h.edit(at);
  });

  return { get open() { return open; }, show, close, changed, goTo, ring, put };
}
