// The drive page's map: the day's route behind the panel (over the top on a
// phone), its organizers' notes as pins, and the card a note is read in.
//
// For app-drive-notes.js (organizers' notes, added after this): `here` is the
// page as it stands, and whenMap(fn) calls back once the map is drawn.
//   here.map, here.maplibregl     the live map and its library
//   here.line                     { points: [[lon, lat]], along: [meters], total, at(lat, lon) }
//   here.items                    Along the way's rows (alongRows in app-drive-words.js)
//   here.notes                    route_notes_list's notes, as last drawn
//   here.token, driveId, organizer, color
//   here.redraw(notes, id, block) draws rows and pins again; with a note's `id`
//                                 scrolls the panel to its row
//   here.drop(id)                 asks, then deletes a note
//   here.open(key), here.shut()   a note's dialog, as its row and its pin open it
//   here.isOpen()                 the open one's key ("new" without one), or ""
//   here.show(item, node, options) a dialog of its own above a point: { lat, lon }
//   here.card(node, at, options)  a card that isn't one; here.tuck(card) after it moves
//   here.editor = (item, close) => node
//                                 set by an organizers' form: its node takes the
//                                 read card's place in the same dialog
//   here.typing = () => bool      whether it has words not saved yet: only its
//                                 own Close and Esc shut it then
import { draw, html, icon } from "/assets/app-ui.js?v=2f69c64595";
import { byline } from "/assets/app-drive-words.js?v=c99447175f";

export const here = { map: null, maplibregl: null, line: null, items: [], notes: [], token: "", driveId: "", organizer: false, color: "", editor: null, typing: null, redraw() {}, drop() {}, open, shut, show, card, tuck, isOpen: () => (opened ? opened.key || "new" : "") };
const waiting = [];
export const whenMap = (fn) => (here.map?.drawn ? fn(here) : waiting.push(fn));

const phone = () => matchMedia("(max-width: 767px)").matches;
const dark = () => matchMedia("(prefers-color-scheme: dark)").matches;
const STYLE = "https://tiles.openfreemap.org/styles/liberty", DARK = "/assets/map-dark.json?v=a36458fffd";
const LIBRARY = "/plan/vendor/maplibre-gl.js?v=471", SHEET = "/plan/vendor/maplibre-gl.css?v=471";

function library() {
  if (!document.querySelector('link[href*="maplibre-gl.css"]')) document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: SHEET }));
  if (window.maplibregl) return Promise.resolve(true);
  return new Promise((done) => {
    let script = document.querySelector('script[src*="maplibre-gl.js"]');
    const fresh = !script;
    if (fresh) script = Object.assign(document.createElement("script"), { src: LIBRARY });
    script.addEventListener("load", () => done(!!window.maplibregl), { once: true });
    script.addEventListener("error", () => done(false), { once: true });
    if (fresh) document.head.append(script);
    else if (document.readyState === "complete") done(!!window.maplibregl);
  });
}

/// Where the panel ends, in the map's own pixels; none on a phone.
const edgeOf = (box) => (phone() ? 0 : Math.max(0, (document.querySelector(".dp-panel")?.getBoundingClientRect().right || 0) - box.getBoundingClientRect().left));
/// Where the route sits: right of the panel and near the top of a tall
/// window; all of the phone's.
function padding(box) {
  if (phone()) return 46;
  const { width, height } = box.getBoundingClientRect();
  const edge = edgeOf(box);
  const room = Math.max(120, width - edge);
  return { top: Math.min(110, height * 0.15), bottom: Math.max(40, height - 860), left: edge + Math.min(100, room * 0.12), right: Math.min(90, room * 0.105) };
}

/// Draws the day's line in `box`. → false when this browser can't.
export async function drawMap(box, line) {
  here.line = line;
  if (line.points.length < 2 || !(await library())) return false;
  const lib = (here.maplibregl = window.maplibregl);
  const bounds = line.points.reduce((b, p) => b.extend(p), new lib.LngLatBounds(line.points[0], line.points[0]));
  const fit = (map) => map.fitBounds(bounds, { padding: padding(box), duration: 0 });
  let map;
  try {
    map = new lib.Map({ container: box, style: dark() ? DARK : STYLE, bounds, fitBoundsOptions: { padding: padding(box) }, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, touchPitch: false,
      // A finger scrolls the page past the phone's map; two move the map.
      cooperativeGestures: phone() && matchMedia("(pointer: coarse)").matches });
  } catch { return false; }
  here.map = map;
  map.touchZoomRotate.disableRotation();
  // The map takes no Tab stop of its own before the page's buttons.
  map.getCanvas().setAttribute("aria-label", "Map of the route");
  const route = () => {
    const wide = phone() ? 5 : 6;
    const feature = (geometry) => ({ type: "geojson", data: { type: "Feature", properties: {}, geometry } });
    map.addSource("route", feature({ type: "LineString", coordinates: line.points }));
    const round = { "line-cap": "round", "line-join": "round" };
    map.addLayer({ id: "route-casing", source: "route", type: "line", layout: round, paint: { "line-color": "#fff", "line-width": wide + 3.5 } });
    map.addLayer({ id: "route-line", source: "route", type: "line", layout: round, paint: { "line-color": "#2F6FE0", "line-width": wide } });
    for (const [id, at, color] of [["route-start", line.points[0], "#2E9E57"], ["route-end", line.points.at(-1), "#1C1C1E"]]) {
      map.addSource(id, feature({ type: "Point", coordinates: at }));
      map.addLayer({ id, source: id, type: "circle", paint: { "circle-radius": 8, "circle-color": color, "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
    }
  };
  // The reader's own view is kept when the window changes size.
  let moved = false;
  map.on("dragstart", () => (moved = true));
  map.on("zoomstart", (e) => { if (e.originalEvent) moved = true; });
  map.on("resize", () => { if (!moved && !opened) fit(map); });
  map.on("click", () => { if (!here.typing?.()) shut(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { map.setStyle(dark() ? DARK : STYLE); map.once("style.load", route); });
  return new Promise((done) => {
    map.once("load", () => {
      route();
      fit(map);
      // The credits' text stays behind its (i).
      box.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      map.drawn = true;
      pins();
      for (const fn of waiting.splice(0)) fn(here);
      done(true);
    });
    map.on("error", () => done(!!map.drawn));
  });
}

// ── The pins ──
const BUBBLE = html`<svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M5 4h14a2 2 0 012 2v9a2 2 0 01-2 2h-7l-5 4v-4H5a2 2 0 01-2-2V6a2 2 0 012-2z"/></svg>`;
let markers = [];
/// A pin for every note but the ones typed on the start, a stop or the finish,
/// whose places the list names (as the mockups).
export function pins() {
  for (const m of markers) m.remove();
  markers = [];
  hover(null);
  if (!here.map?.drawn) return;
  for (const item of here.items) {
    if (!item.note || (item.kind !== "mile" && item.note.source === "marker") || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue;
    const pin = document.createElement("button");
    pin.type = "button";
    pin.className = "dp-pin";
    pin.dataset.pin = item.key;
    draw(pin, BUBBLE);
    pin.addEventListener("click", (e) => { e.stopPropagation(); open(item.key, { from: pin }); });
    pin.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !opened) hover(item); });
    pin.addEventListener("pointerleave", () => hover(null));
    const marker = new here.maplibregl.Marker({ element: pin }).setLngLat([item.lon, item.lat]).addTo(here.map);
    pin.setAttribute("aria-label", `Note, ${item.title}`);
    markers.push(marker);
  }
}

// ── The card over the map ──
/// `node` in a card whose point is `gap` above { lat, lon }. → the marker.
const PIN = () => (phone() ? 26 : 28); // clear of a pin
function card(node, { lat, lon }, { cls = "", label = "", gap = 22 } = {}) {
  const box = document.createElement("div");
  box.className = `dp-card ${cls}`.trim();
  if (label) { box.setAttribute("role", "dialog"); box.setAttribute("aria-label", label); }
  box.append(node);
  for (const type of ["click", "dblclick", "touchstart", "wheel"]) box.addEventListener(type, (e) => e.stopPropagation());
  box.addEventListener("mousedown", (e) => e.stopImmediatePropagation()); // before the marker's own, which cancels it: no cursor in the note
  const marker = new here.maplibregl.Marker({ element: box, anchor: "bottom", offset: [0, -gap] }).setLngLat([lon, lat]).addTo(here.map);
  if (label) box.setAttribute("aria-label", label);
  else box.removeAttribute("aria-label");
  const room = here.map.getContainer();
  if (!phone()) box.style.maxWidth = `${room.clientWidth - edgeOf(room) - 16}px`;
  if (!label) tuck(marker);
  return marker;
}
/// A card that follows the pointer stays on the map's open part, its point
/// still on its place. (A dialog moves the map instead: bring.)
function tuck(marker) {
  const box = marker.getElement(), room = here.map.getContainer(), half = box.offsetWidth / 2;
  const { x, y } = here.map.project(marker.getLngLat());
  const by = Math.round(Math.max(edgeOf(room) + 8 + half, Math.min(room.clientWidth - 8 - half, x)) - x);
  // Its point as near the place as the card's round corner lets it; under the place where there's no room above.
  const most = half - 30, gap = marker.gap ??= -marker.getOffset().y, under = y - gap - box.offsetHeight < 8;
  marker.setOffset([by, under ? gap + box.offsetHeight : -gap]);
  box.classList.toggle("under", under);
  box.style.setProperty("--shift", `${Math.max(-most, Math.min(most, by))}px`);
}
let hovering = null;
function hover(item) {
  hovering?.remove();
  hovering = null;
  if (!item) return;
  const node = document.createElement("div");
  const by = here.organizer ? byline(item.note) : "";
  draw(node, html`<b>${item.title}</b><span>${item.note.text}</span>${by ? html`<small>${by}</small>` : ""}`);
  hovering = card(node, item, { cls: "tip", gap: PIN() });
}

let opened = null; // { key, marker, from, done }
const listeners = new Set();
/// Told the key of the note open, or null.
export const onOpen = (fn) => listeners.add(fn);

/// Moves the map so the card and its point are clear of the panel and the
/// buttons; left alone when they already are.
function bring(item, box) {
  const { map } = here;
  const at = map.project([item.lon, item.lat]);
  const w = map.getContainer().clientWidth, h = map.getContainer().clientHeight;
  const high = box.offsetHeight + 40;
  if (phone()) map.resize(); // taller under a form
  // Its pin where the mockup has it.
  if (phone()) return map.easeTo({ center: [item.lon, item.lat], zoom: Math.max(map.getZoom(), (map.fitted ??= map.getZoom()) + 0.485), offset: [2, Math.min(h - 50, Math.max(240, high + (box.classList.contains("form") ? 84 : 60))) - h / 2], duration: 400 });
  const left = edgeOf(map.getContainer()), half = box.offsetWidth / 2;
  const tall = Math.min(h, innerHeight);
  if (at.x - half > left + 7 && at.x + half < w - 7 && at.y - high > 76 && at.y < tall - 30) return;
  map.easeTo({ center: [item.lon, item.lat], offset: [(left + w) / 2 - w / 2, Math.max(tall / 2, high + 90) - h / 2], duration: 400 });
}

function open(key, { from = null } = {}) {
  const item = here.items.find((i) => i.key === key && i.note);
  if (!item || !here.map?.drawn) return false;
  if (opened && here.typing?.()) { opened.marker.getElement().querySelector("textarea")?.focus({ preventScroll: true }); return false; }
  if (opened?.key === key) { shut(); return false; }
  return show(item, here.editor?.(item, shut) || read(item), { key, from, cls: here.editor ? "form" : "note", label: `Note, ${item.title}`, gap: PIN() });
}
/// `node` as the dialog over the map, in place of any other. `done` runs when it shuts.
function show(item, node, { key = null, from = null, done = null, ...look } = {}) {
  hover(null);
  shut();
  const marker = card(node, item, look);
  opened = { key, marker, from, done };
  const box = marker.getElement();
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); shut(true); } });
  box.querySelector("[data-shut]")?.addEventListener("click", () => shut(true));
  bring(item, box);
  if (phone()) scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  box.tabIndex = -1;
  (box.querySelector("[data-first]") || box).focus({ preventScroll: true });
  for (const fn of listeners) fn(key);
  return true;
}
function shut(back = false) {
  if (!opened) return;
  const { marker, from, done } = opened;
  opened = null;
  marker.remove();
  done?.();
  if (back === true && from?.isConnected) from.focus({ preventScroll: true });
  for (const fn of listeners) fn(null);
}
function read(item) {
  const node = document.createElement("div");
  draw(node, html`<div class="dp-card-h"><b>${item.title}</b><button type="button" class="circ flat" data-shut aria-label="Close">${icon("x", 16)}</button></div><p>${item.note.text}</p>`);
  return node;
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && opened && !document.querySelector("dialog[open], .dp-menu")) shut(true); });
