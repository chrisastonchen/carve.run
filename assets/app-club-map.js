// The club's map (mockups ClubMap, ClubMapHover, PhoneClubMap): its routes
// this person may open, with a list beside them, or on a phone one card at
// a time. Click a route and its line turns solid, with a small window to
// open it; point at one and it lights up on the map and in the list.
import { clubMark, draw, html, icon, onColor, url } from "/assets/app-ui.js?v=2f69c64595";
import { decode } from "/assets/app-data.js?v=e7a0bda6f4";
import { miniMap } from "/assets/app-mini.js?v=42f68c7f9d";
import { routePoints } from "/assets/app-cards.js?v=2c6cf1135a";
import { CLUB, badgeColor, boundsOf, clusters, mapRows, phoneFrame } from "./app-club-words.js";

const LIGHT = "https://tiles.openfreemap.org/styles/liberty", DARK = "/assets/map-dark.json?v=a36458fffd";
const NARROW = 900; // under this the list has no room beside the map: the phone's cards
const PANEL = 388; // the list and the gap before it

function library() {
  if (window.maplibregl) return Promise.resolve(true);
  if (!document.querySelector('link[href*="maplibre-gl.css"]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/plan/vendor/maplibre-gl.css?v=471";
    document.head.append(css);
  }
  let script = document.querySelector('script[src*="maplibre-gl.js"]');
  if (!script) {
    script = document.createElement("script");
    script.src = "/plan/vendor/maplibre-gl.js?v=471";
    document.head.append(script);
  }
  return new Promise((r) => { script.addEventListener("load", () => r(!!window.maplibregl), { once: true }); script.addEventListener("error", () => r(false), { once: true }); });
}

const lines = (rows) => ({ type: "FeatureCollection", features: rows.map((r) => ({ type: "Feature", properties: { token: r.token }, geometry: { type: "LineString", coordinates: r.points } })) });
/// The lines, as Explore's (explore-map.js addRoadLayers): dashed, the one
/// pointed at wider with a glow, the one picked solid and over the others.
function addLines(map, rows, narrow) {
  const round = { "line-cap": "round", "line-join": "round" };
  const layer = (id, source, layout, paint) => map.addLayer({ id, type: "line", source, layout, paint });
  map.addSource("all", { type: "geojson", data: lines(rows) });
  for (const id of ["picked", "lit"]) map.addSource(id, { type: "geojson", data: lines([]) });
  const w = narrow ? 4 : 5;
  layer("all-casing", "all", round, { "line-color": "#fff", "line-width": 6, "line-opacity": 0.9 });
  layer("all-line", "all", { "line-join": "round" }, { "line-color": "#6A4CFF", "line-width": 3, "line-dasharray": [2, 1.6], "line-opacity": 0.8 });
  layer("picked-casing", "picked", round, { "line-color": "#fff", "line-width": w + 3.5 });
  layer("picked-line", "picked", round, { "line-color": "#5B3FE0", "line-width": w });
  layer("lit-glow", "lit", round, { "line-color": "#6A4CFF", "line-width": 16, "line-blur": 6, "line-opacity": 0.5 });
  layer("lit-casing", "lit", round, { "line-color": "#fff", "line-width": 9, "line-opacity": 0.9 });
  layer("lit-line", "lit", { "line-join": "round" }, { "line-color": "#6A4CFF", "line-width": 5, "line-dasharray": [2, 1.6] });
  // Unseen and wide, so a line is easy to point at.
  layer("hit", "all", round, { "line-color": "#000", "line-width": 20, "line-opacity": 0 });
}

const words = (r) => html`<span class="cb-mw"><b>${r.name}</b>${r.drive ? html`<span>${r.drive}</span>` : ""}${r.facts ? html`<span>${r.facts}</span>` : ""}</span>`;
const mini = (r) => html`<span class="cb-mini"><span data-mini="${r.token}" hidden></span></span>`;
const TWIST = html`<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3L8 7.5l8 4-8 4L15 21"/></svg>`;

/// Fills `box`. `close`: the × (back to the club's page). → { destroy }.
export function clubMap(box, { club, routes, close }) {
  const rows = mapRows(routes).map((r) => ({ ...r, points: decode(r.road) })).filter((r) => r.points.length > 1);
  for (const r of rows) { r.at = r.points[r.points.length >> 1]; r.color = "#1C1C1E"; }
  const byToken = new Map(rows.map((r) => [r.token, r]));
  let picked = rows[0] || null, lit = null, map = null, ready = false, gone = false, narrow = null;
  const canPoint = matchMedia("(hover: hover) and (pointer: fine)");

  draw(box, html`<div class="cb-map-live" role="region" aria-label="Map of the club’s routes"></div><div class="cb-over" data-over></div><div data-side></div>`);
  const live = box.querySelector(".cb-map-live"), over = box.querySelector("[data-over]"), side = box.querySelector("[data-side]");

  function drawSide() {
    draw(side, narrow
      ? html`<button type="button" class="circ cb-map-x" data-shut aria-label="Close">${icon("x", 22)}</button><span class="cb-of" role="status"></span><div class="cb-cards" data-cards-of>${rows.map((r) => html`<a class="cb-mcard" data-row="${r.token}" href="/${encodeURIComponent(r.token)}"><span class="cb-mrow">${mini(r)}${words(r)}</span></a>`)}</div>`
      : html`<section class="cb-panel"><div class="cb-panel-h">${clubMark(club, 36)}<div><h1 class="h1" tabindex="-1" data-head>${club.name}</h1><span>${rows.length} ${rows.length === 1 ? "route" : "routes"}</span></div><button type="button" class="circ flat" data-shut aria-label="Close">${icon("x", 19)}</button></div><div class="cb-rows">${rows.map((r) => html`<button type="button" class="cb-mrow" data-row="${r.token}" aria-pressed="false">${mini(r)}${words(r)}</button>`)}</div></section>`);
    for (const m of side.querySelectorAll("[data-mini]")) miniMap(m, m.dataset.mini, byToken.get(m.dataset.mini).points);
    const track = side.querySelector("[data-cards-of]");
    if (!track) return;
    track.scrollLeft = track.children[Math.max(0, rows.indexOf(picked))]?.offsetLeft - track.children[0]?.offsetLeft || 0;
    // The card swiped to is the route picked.
    let still = 0;
    track.addEventListener("scroll", () => {
      clearTimeout(still);
      still = setTimeout(() => {
        const mid = track.scrollLeft + track.clientWidth / 2;
        const [i] = [...track.children].map((c, n) => [n, Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid)]).sort((a, b) => a[1] - b[1])[0] || [];
        if (rows[i] && rows[i] !== picked) pick(rows[i], { from: "card" });
      }, 90);
    }, { passive: true });
  }
  const rowOf = (r) => r && side.querySelector(`[data-row="${CSS.escape(r.token)}"]`);
  function markRows() {
    for (const b of side.querySelectorAll(".cb-rows [data-row]")) {
      b.setAttribute("aria-pressed", String(b.dataset.row === picked?.token));
      b.classList.toggle("lit", b.dataset.row === lit?.token && lit !== picked);
    }
    const n = side.querySelector(".cb-of");
    if (n) n.textContent = `${rows.indexOf(picked) + 1} of ${rows.length}`;
  }
  function showRow(r) {
    const row = rowOf(r), list = row?.closest(".cb-rows");
    if (!list) return;
    const [a, b] = [row.getBoundingClientRect(), list.getBoundingClientRect()];
    if (a.top < b.top) list.scrollTop -= b.top - a.top; else if (a.bottom > b.bottom) list.scrollTop += a.bottom - b.bottom;
  }

  // ── Over the map: the badges and the small windows, placed as it moves ──
  let badges = new Map(), where = new Map();
  function place() {
    if (!map || !ready) return;
    const groups = clusters(rows.map((r) => { const p = map.project(r.at); return { key: r.token, x: Math.round(p.x), y: Math.round(p.y) }; }));
    const next = new Map();
    where = new Map();
    for (const g of groups) {
      const id = g.keys.join(" ");
      let b = badges.get(id);
      if (!b) {
        b = document.createElement("button");
        b.type = "button";
        b.className = "cb-badge";
        b.dataset.badge = id;
        const one = g.keys.length === 1 ? byToken.get(g.keys[0]) : null;
        b.setAttribute("aria-label", one ? one.name : `${g.keys.length} routes`);
        draw(b, one ? TWIST : html`${g.keys.length}`);
        over.prepend(b);
      }
      b.style.background = g.keys.length === 1 ? byToken.get(g.keys[0]).color : "#1C1C1E";
      b.style.transform = `translate(${Math.round(g.x) - 17}px, ${Math.round(g.y) - 17}px)`;
      next.set(id, b);
      for (const k of g.keys) where.set(k, { x: Math.round(g.x), y: Math.round(g.y) });
    }
    for (const [id, b] of badges) if (!next.has(id)) b.remove();
    badges = next;
    placeCard(over.querySelector(".cb-pick"), picked, 28, false);
    placeCard(over.querySelector(".cb-tip"), lit, 27, true);
  }
  /// `inside`: kept in view (the one pointed at, which doesn't move the map).
  function placeCard(card, r, gap, inside) {
    const at = r && where.get(r.token);
    if (!card || !at) return;
    const [w, h] = [card.offsetWidth, card.offsetHeight];
    let left = at.x - w / 2, top = at.y - gap - h;
    if (inside) left = Math.max((narrow ? 0 : PANEL) + 8, Math.min(left, live.clientWidth - w - 8));
    const below = inside && top < 8;
    if (below) top = at.y + gap;
    card.classList.toggle("below", below);
    card.style.setProperty("--tip", `${Math.max(18, Math.min(w - 18, at.x - left))}px`);
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
  const picture = (r) => html`<span class="cb-pic">${url(r.photo) ? html`<img src="${url(r.photo)}" alt="">` : html`<span data-mini="${r.token}" hidden></span>`}</span>`;
  function card(cls, r, more) {
    over.querySelector(`.${cls}`)?.remove();
    if (!r || narrow) return;
    const el = document.createElement("div");
    el.className = `cb-card ${cls}`;
    if (cls === "cb-tip") el.setAttribute("role", "tooltip");
    draw(el, html`<span class="cb-card-r">${picture(r)}${words(r)}</span>${more || ""}`);
    over.append(el);
    const m = el.querySelector("[data-mini]");
    if (m) miniMap(m, r.token, r.points);
  }
  const drawPick = () => card("cb-pick", picked, picked && html`<a class="btn cb-c" href="/${encodeURIComponent(picked.token)}" target="_blank" rel="noopener">View Route</a>`);
  function paint() {
    if (!ready) return;
    map.getSource("picked").setData(lines(picked ? [picked] : []));
    map.getSource("lit").setData(lines(lit && lit !== picked ? [lit] : []));
  }

  function pick(r, { from = "map" } = {}) {
    picked = r;
    light(null);
    markRows();
    drawPick();
    paint();
    place();
    if (from !== "row") showRow(r);
    if (narrow) {
      if (from !== "card") { const c = rowOf(r); c?.parentElement.scrollTo({ left: c.offsetLeft - c.parentElement.children[0].offsetLeft, behavior: "auto" }); }
      frame([r.points], true);
    } else reveal();
  }
  function light(r) {
    if (lit === r) return;
    lit = r;
    markRows();
    card("cb-tip", r === picked ? null : r);
    paint();
    place();
  }
  /// How far the picked one's small window is out of view, across and down.
  function cut() {
    const el = over.querySelector(".cb-pick"), at = picked && where.get(picked.token);
    if (!el || !at || !ready) return [0, 0];
    const [w, h] = [live.clientWidth, live.clientHeight];
    const half = el.offsetWidth / 2;
    const dx = at.x - half < PANEL + 16 ? at.x - half - PANEL - 16 : at.x + half > w - 16 ? at.x + half - w + 16 : 0;
    const dy = at.y - 28 - el.offsetHeight < 16 ? at.y - 44 - el.offsetHeight : at.y > h - 40 ? at.y - h + 40 : 0;
    return [dx, dy];
  }
  /// The map moves only as far as the small window needs to be seen: gliding, or at once (0).
  function reveal(duration = 350) {
    const [dx, dy] = cut();
    if (dx || dy) map.panBy([dx, dy], { duration });
  }
  /// `more`: room besides, for the small window (cut's).
  function frame(of, move = false, [dx, dy] = [0, 0]) {
    const [w, s, e, n] = boundsOf(of);
    // Beside the list; on a phone, between the × and the card.
    const wide = live.clientWidth;
    const padding = narrow ? { top: 76, bottom: 150, left: 30, right: 30 } : { top: 60 + Math.max(0, -dy), bottom: 90 + Math.max(0, dy), left: Math.min(442, PANEL + Math.round(wide * 0.05)) + Math.max(0, -dx), right: 70 + Math.max(0, dx) };
    map.fitBounds([[w, s], [e, n]], { padding, animate: move, duration: 500, maxZoom: 14 });
  }
  const frameAll = (more) => rows.length && frame(narrow ? phoneFrame(rows.map((r) => r.points)) : rows.map((r) => r.points), false, more);
  /// Every route beside the list, the picked one's small window whole.
  function settle() {
    frameAll();
    place();
    const more = cut();
    if (more[0] || more[1]) { frameAll(more); reveal(0); }
  }

  async function start() {
    if (!rows.length) return;
    if (!(await library()) || gone) return fail();
    try {
      map = new maplibregl.Map({ container: live, style: matchMedia("(prefers-color-scheme: dark)").matches ? DARK : LIGHT, attributionControl: false, fadeDuration: 0, dragRotate: false, pitchWithRotate: false, touchPitch: false });
    } catch { return fail(); }
    map.addControl(new maplibregl.AttributionControl({ compact: true }), narrow ? "top-right" : "bottom-right");
    map.touchZoomRotate.disableRotation();
    map.on("error", () => {});
    frameAll();
    await new Promise((r) => map.once("load", r));
    if (gone) return;
    // The credits' words stay behind their (i).
    live.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    addLines(map, rows, narrow);
    ready = true;
    map.on("move", place);
    map.on("resize", place);
    map.on("click", (e) => { const f = map.queryRenderedFeatures(e.point, { layers: ["hit"] })[0]; if (f) pick(byToken.get(f.properties.token)); });
    map.on("mousemove", (e) => {
      if (!canPoint.matches) return;
      const f = map.queryRenderedFeatures(e.point, { layers: ["hit"] })[0];
      map.getCanvas().style.cursor = f ? "pointer" : "";
      const r = f ? byToken.get(f.properties.token) : null;
      if (r && r !== lit) showRow(r);
      light(r);
    });
    // Onto a row or a badge isn't off the routes: that one is lit already.
    map.on("mouseout", (e) => { if (!pointed(e.originalEvent?.relatedTarget)) light(null); });
    drawPick();
    paint();
    settle();
    await full();
    map.once("idle", () => { box.dataset.ready = "1"; });
    map.triggerRepaint();
  }
  /// Each route's whole line, read by its link, in place of the card's few
  /// points; how much it bends colors its badge.
  async function full() {
    const left = [...rows];
    await Promise.all([0, 1, 2].map(async () => {
      while (left.length && !gone) {
        const r = left.shift();
        const points = await routePoints(r.token).catch(() => null);
        if (gone || !(points?.length > 1)) continue;
        r.points = points;
        r.color = badgeColor(points);
        map.getSource("all").setData(lines(rows));
        if (r === picked || r === lit) paint();
        place();
      }
    }));
  }
  function fail() {
    if (gone) return;
    draw(over, html`<p class="cb-map-off" role="alert">${CLUB.noMap}</p>`);
    box.dataset.ready = "1";
  }

  // ── Presses, pointing and the keyboard ──
  box.addEventListener("click", (e) => {
    if (e.target.closest("[data-shut]")) return close();
    const badge = e.target.closest("[data-badge]");
    if (badge) {
      const keys = badge.dataset.badge.split(" ");
      if (keys.length === 1) return pick(byToken.get(keys[0]));
      // Several in one place: closer, till they part; as close as it goes, the next of them.
      if (map.getZoom() >= 15) return pick(byToken.get(keys[(keys.indexOf(picked?.token) + 1) % keys.length]));
      const [w, s, e2, n] = boundsOf([keys.map((k) => byToken.get(k).at)]);
      return map.easeTo({ center: [(w + e2) / 2, (s + n) / 2], zoom: Math.min(15, map.getZoom() + 2), duration: 500, offset: [narrow ? 0 : PANEL / 2, 0] });
    }
    const row = e.target.closest(".cb-rows [data-row]");
    if (row) pick(byToken.get(row.dataset.row), { from: "row" });
  });
  const pointed = (target) => byToken.get(target?.closest?.(".cb-rows [data-row]")?.dataset.row || target?.closest?.("[data-badge]")?.dataset.badge);
  box.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse" && !live.contains(e.target)) { const r = pointed(e.target); light(r || null); if (r && e.target.closest("[data-badge]")) showRow(r); } });
  box.addEventListener("pointerleave", () => light(null));
  box.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) light(pointed(e.target) || null); });

  const sized = new ResizeObserver(() => {
    const now = box.clientWidth < NARROW;
    if (now === narrow) return;
    const first = narrow === null;
    narrow = now;
    box.classList.toggle("narrow", narrow);
    drawSide();
    markRows();
    if (first) return start();
    if (ready) { map.resize(); drawPick(); settle(); }
  });
  sized.observe(box);
  return { destroy() { gone = true; sized.disconnect(); map?.remove(); } };
}
