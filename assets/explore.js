// Explore (/drives/): every Carve drive on one map, and a list of the ones
// in view beside it (the user, 2026-10-29). Pointing at a drive, in the list
// or on the map, lights its road and shows its card on the map; clicking it
// opens its page, whose Back comes back here with the list as it was.
//
// The drives are /drives/roads.json (build_area_pages.py write_roads), the
// same lines the planner draws as good roads. The map starts where the
// visitor likely is (where.js); without a guess, the whole map, legends first.
//
// A state or a town searched for (areas.js, in the address) starts it there
// instead (Chris, 2027-01-01): all of it on the map, and only its routes and
// events in the list, until the map is moved; from then on, what's in view.
import "/assets/site-bar.js?v=c4c0e1518a";
import { level, lineOf } from "/plan/good-roads.js";
import { usesMiles } from "/plan/route-wire.js";
import { PLACE_KEY, guessPlace, km, store } from "/assets/where.js?v=4f0d709413";
import { heartButton, wireHearts } from "/assets/hearts.js?v=459befcfe4";
import { LIGHT_DEVICE, MAP_STYLE, NO_PHOTO, PHONE, addRoadLayers, railArrows as wireRail } from "/assets/explore-map.js?v=8e77971e79";
import { attachPlaceSearch } from "/assets/home-search.js?v=4749af6b41";
import { areaFrom, areaHref, frameOf, fullName, hasEvent, hasRoute, heading, isArea, isTown, lineKm, same, where } from "/assets/areas.js?v=8c940bdc94";
import { MAP_DAYS, addPins, cardHTML as eventCard, finishPictures, loadEvents, nearby, nextOn, within } from "/assets/events.js?v=875a2cf41c";

let area = areaFrom(location.search);
// On from an area by moving the map: looking around there, not at home.
let roaming = false;
// The view to come back to, one for each area looked at.
const viewKey = () => `carve.explore.view${area ? location.search : ""}`;
/// An area just picked starts afresh; only Back (or a reload) finds it as it was left.
const savedView = () => (area && performance.getEntriesByType("navigation")[0]?.type === "navigate" ? null : store.get(viewKey(), sessionStorage));
const LIST_MAX = 60;

const $ = (id) => document.getElementById(id);
const phone = () => window.matchMedia(PHONE).matches;
const miles = usesMiles(navigator.language || "en-US");
const escapeHTML = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ── the drives ───────────────────────────────────────────────────────

let roads = [];
let place = null;
let map = null;
let pointed = null;
let popup = null;
const filters = { query: "" };
let events = [];

function prepare(list) {
  list.forEach((road, k) => {
    const line = lineOf(road);
    let west = 180, south = 90, east = -180, north = -90;
    for (const [x, y] of line) { west = Math.min(west, x); east = Math.max(east, x); south = Math.min(south, y); north = Math.max(north, y); }
    road.k = k;
    road.box = [west, south, east, north];
    road.mid = line[Math.floor(line.length / 2)] || [0, 0];
    road.lv = level(road.b);
    road.photo = road.i || NO_PHOTO;
    road.text = `${road.n} ${road.p || ""} ${(road.e || []).join(" ")}`.toLowerCase();
  });
  return list.filter((r) => lineOf(r).length > 1);
}


function lengthText(road) {
  const m = road.m || 0;
  if (!miles) { const k = m * 1.609; return `${k >= 20 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, "")} km`; }
  return `${m >= 20 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, "")} mi`;
}

function awayText(road) {
  if (!place) return "";
  const d = km([place.lon, place.lat], lineOf(road)[0]);
  const n = miles ? d / 1.609 : d;
  return n < 2 ? "Right by you" : `${Math.round(n)} ${miles ? "mi" : "km"} away`;
}

/// Under a name: how far it is from the visitor; in an area searched for, and on from one, where it is.
const underName = (road) => (!area && !roaming && awayText(road)) || road.p || "";

function passes(road) {
  if (filters.query) return filters.query.split(/\s+/).every((word) => road.text.includes(word));
  return true;
}

function inView(road, bounds) {
  const [w, s, e, n] = road.box;
  return e >= bounds.getWest() && w <= bounds.getEast() && n >= bounds.getSouth() && s <= bounds.getNorth();
}

/// How much of the map's left side the list covers. From the map's own edge: signed in, the menu is beside it.
const covered = () => (phone() ? 0 : Math.max(0, document.querySelector(".ex-panel").getBoundingClientRect().right - $("ex-map").getBoundingClientRect().left));

/// The map that shows beside the list (all of it on a phone).
function openView() {
  const box = map.getContainer().getBoundingClientRect();
  const left = covered();
  const bounds = new maplibregl.LngLatBounds(map.unproject([left, box.height]), map.unproject([box.width, 0]));
  return { bounds, middle: bounds.getCenter().toArray() };
}

// ── the list ─────────────────────────────────────────────────────────

let shown = [];

function render() {
  const list = $("ex-list");
  const searching = !!filters.query;
  const passing = roads.filter(passes);
  let pool = passing;
  if (area) pool = pool.filter((r) => hasRoute(area, { place: r.p, line: lineOf(r) }));
  else if (map && !searching) { const bounds = roaming ? openView().bounds : map.getBounds(); pool = pool.filter((r) => inView(r, bounds)); }
  const from = roaming && map ? openView().middle : place ? [place.lon, place.lat] : map ? map.getCenter().toArray() : [-98, 39];
  // Before it knows where the visitor is, the legendary drives lead, then the twistiest.
  // An area's are in that order too.
  const anywhere = area || (!place && !moved && !searching);
  pool.sort(anywhere ? (a, b) => (b.f || 0) - (a.f || 0) || (b.b || 0) - (a.b || 0)
    : (a, b) => km(from, lineOf(a)[0]) - km(from, lineOf(b)[0]));
  shown = pool.slice(0, LIST_MAX);
  renderEvents();
  const happening = !$("ex-events").hidden;
  $("ex-title").textContent = area ? heading(area, pool.length, happening) : searching ? (pool.length ? `${pool.length} ${pool.length === 1 ? "route" : "routes"} found` : "No routes found")
    : anywhere ? "Legendary Roads" : "Best Roads in the Area";
  list.innerHTML = shown.map((r) => `<li><a class="ex-row" href="/drives/${encodeURIComponent(r.s)}/" data-k="${r.k}">
    <img src="${escapeHTML(r.photo)}" alt="" loading="lazy">
    <span class="t"><span class="n">${escapeHTML(r.n)}</span>
    <span class="m">${lengthText(r)}${r.lv ? ` · <span class="lv" style="color:${r.lv.colour}">${r.lv.title}</span>` : ""}</span>
    <span class="a">${escapeHTML(underName(r))}</span></span></a>${r.t ? heartButton(r.t, r.n) : ""}</li>`).join("")
    || `<li class="ex-empty">${area ? nearestHTML() : searching ? "Try a road's name, a town or a state." : "No drives here yet. Zoom out, or search a state."}</li>`;
  // A road's heart keeps it in My Drives, as the app's does (the user, 2026-11-04).
  wireHearts(list);
  const more = pool.length - shown.length;
  $("ex-more").hidden = more <= 0;
  $("ex-more").textContent = more > 0 ? `${more} more on the map: zoom in, or search.` : "";
  if (map?.getLayer("ex-hidden")) map.setFilter("ex-hidden", ["!", ["in", ["get", "k"], ["literal", passing.map((r) => r.k)]]]);
  // A phone's map says it too: the list is under it.
  const none = !!area && !pool.length && !happening;
  $("ex-none").hidden = !none;
  $("ex-none").innerHTML = none ? `<b>${escapeHTML(heading(area, 0, false))}</b><span>${nearestHTML()}</span>` : "";
}

// ── an area with nothing in it ──

/// The closest thing to it on the map: { km, box }.
function nearest() {
  const all = [...roads.map((r) => ({ km: lineKm(lineOf(r), area), box: r.box })),
    ...events.filter((ev) => within(ev, MAP_DAYS)).map((ev) => ({ km: lineKm([[ev.lon, ev.lat]], area), box: [ev.lon, ev.lat, ev.lon, ev.lat] }))];
  return all.reduce((best, one) => (!best || one.km < best.km ? one : best), null);
}

function nearestHTML() {
  const near = nearest();
  return near ? `The nearest is ${Math.max(1, Math.round(miles ? near.km / 1.609 : near.km))} ${miles ? "mi" : "km"} away. <button type="button" class="textlink" data-zoom-out>Zoom Out</button>` : "";
}

/// Out to the nearest: what's in view from there on.
function zoomOut() {
  const near = nearest();
  if (!near || !map) return;
  const from = frameOf(area);
  leaveArea();
  fitTo([{ box: from }, { box: near.box }]);
}

// ── the events: the next two weeks', near the visitor, or in the map's view once it's moved ──

function renderEvents() {
  let list = [];
  $("ex-ev-title").textContent = area ? `Events ${where(area)}` : "Nearby Events";
  document.querySelector(".ex-ev-all").hidden = !!area;
  if (!filters.query) {
    if (area) {
      list = events.filter((ev) => within(ev, MAP_DAYS) && hasEvent(area, ev)).sort((a, z) => nextOn(a).start - nextOn(z).start).slice(0, 12);
    } else if (map && moved) {
      const b = roaming ? openView().bounds : map.getBounds();
      const c = b.getCenter();
      list = events.filter((ev) => within(ev, MAP_DAYS) && b.contains([ev.lon, ev.lat]))
        .sort((a, z) => nextOn(a).start - nextOn(z).start).slice(0, 12);
      list = list.length ? list : nearby(events, { lat: c.lat, lon: c.lng });
    } else {
      list = nearby(events, place);
    }
  }
  $("ex-events").hidden = !list.length;
  $("ex-ev").innerHTML = list.map((ev) => `<li>${eventCard(ev, area ? null : place)}</li>`).join("");
  $("ex-ev").scrollLeft = 0;
  finishPictures($("ex-ev"));
  railArrows();
}

let railArrows = () => {};

// ── the map ──────────────────────────────────────────────────────────

let moved = false;

function features() {
  return {
    type: "FeatureCollection",
    features: roads.map((r) => ({ type: "Feature", id: r.k, properties: { k: r.k }, geometry: { type: "LineString", coordinates: lineOf(r) } })),
  };
}

function midpoints() {
  return { type: "FeatureCollection", features: roads.map((r) => ({ type: "Feature", id: r.k, properties: { k: r.k }, geometry: { type: "Point", coordinates: r.mid } })) };
}

function cardHTML(r, link) {
  const inner = `<img src="${escapeHTML(r.photo)}" alt=""><span><span class="n">${escapeHTML(r.n)}</span><br>
    <span class="m">${lengthText(r)}${r.lv ? ` · ${r.lv.title}` : ""}${!area && !roaming && place ? ` · ${escapeHTML(awayText(r))}` : ""}</span><br>
    <span class="go">${link ? "Open the drive ›" : "Click to open"}</span></span>`;
  return link ? `<a class="ex-card" href="/drives/${encodeURIComponent(r.s)}/">${inner}</a>` : `<div class="ex-card">${inner}</div>`;
}

function point(k, { fromMap = false, sticky = false } = {}) {
  if (pointed === k) return;
  if (pointed != null && map) map.setFeatureState({ source: "ex-roads", id: pointed }, { on: false });
  document.querySelectorAll(".ex-row.on").forEach((a) => a.classList.remove("on"));
  pointed = k;
  popup?.remove();
  popup = null;
  if (k == null || !map) return;
  const r = roads[k];
  map.setFeatureState({ source: "ex-roads", id: k }, { on: true });
  const row = document.querySelector(`.ex-row[data-k="${k}"]`);
  row?.classList.add("on");
  if (fromMap && row && !phone()) row.scrollIntoView({ block: "nearest" });
  popup = new maplibregl.Popup({ closeButton: false, closeOnClick: sticky, offset: 14, className: "ex-pop", maxWidth: "300px" })
    .setLngLat(r.mid).setHTML(cardHTML(r, sticky)).addTo(map);
}

function remember() {
  if (!map) return;
  const c = map.getCenter();
  store.set(viewKey(), { lon: c.lng, lat: c.lat, zoom: map.getZoom(), moved, roaming, scroll: $("ex-scroll").scrollTop || window.scrollY,
    query: area ? "" : $("ex-q").value, list: !$("ex").classList.contains("map-open") }, sessionStorage);
}

function open(k) {
  remember();
  location.href = `/drives/${encodeURIComponent(roads[k].s)}/`;
}

function padding() {
  if (phone()) return { top: 60, bottom: 90, left: 30, right: 30 };
  return { top: 70, bottom: 40, left: covered() + 30, right: 40 };
}

function fitTo(list, maxZoom = 9) {
  if (!map || !list.length) return;
  const b = list.reduce((acc, r) => [Math.min(acc[0], r.box[0]), Math.min(acc[1], r.box[1]), Math.max(acc[2], r.box[2]), Math.max(acc[3], r.box[3])],
    [180, 90, -180, -90]);
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), maxZoom, duration: 600 });
}

/// Where to look first: the place, with the dozen drives nearest it in view.
function startView(saved) {
  if (area) { const [w, s, e, n] = frameOf(area); return { bounds: [[w, s], [e, n]] }; }
  if (saved) return { center: [saved.lon, saved.lat], zoom: saved.zoom };
  if (!place) return { bounds: [[-125, 24], [-66, 50]] };
  const near = [...roads].sort((a, b) => km([place.lon, place.lat], lineOf(a)[0]) - km([place.lon, place.lat], lineOf(b)[0])).slice(0, 12);
  return { near };
}

function buildMap(saved) {
  if (!window.maplibregl) return;
  const view = startView(saved);
  map = new maplibregl.Map({
    container: "ex-map", style: MAP_STYLE, attributionControl: { compact: true },
    center: view.center || [-98, 39], zoom: view.zoom ?? 3.4, minZoom: 2, maxZoom: 15,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  map.on("load", () => {
    map.addSource("ex-roads", { type: "geojson", data: features() });
    map.addSource("ex-mids", { type: "geojson", data: midpoints() });
    addRoadLayers(map, { lines: "ex-roads", dots: "ex-mids" });
    // Drives the filters leave out sit under a pale veil, not gone.
    map.addLayer({ id: "ex-hidden", type: "line", source: "ex-roads", minzoom: 6, filter: ["==", ["get", "k"], -1], paint: { "line-color": LIGHT_DEVICE ? "#EFEDE6" : "#0E1210", "line-width": 6, "line-opacity": 0.85 } });
    map.addLayer({ id: "ex-hit", type: "line", source: "ex-roads", minzoom: 6, paint: { "line-color": "#000", "line-width": 18, "line-opacity": 0.01 } });
    map.addLayer({ id: "ex-dot-hit", type: "circle", source: "ex-mids", maxzoom: 6, paint: { "circle-radius": 12, "circle-opacity": 0.01 } });
    addPins(map);
    if (view.near) fitTo(view.near, 10);
    else if (view.bounds) map.fitBounds(view.bounds, { padding: padding(), duration: 0 });
    render();
    for (const layer of ["ex-hit", "ex-dot-hit"]) {
      map.on("mousemove", layer, (event) => {
        if (phone()) return;
        map.getCanvas().style.cursor = "pointer";
        point(event.features[0].properties.k, { fromMap: true });
      });
      map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; if (!phone()) point(null); });
      map.on("click", layer, (event) => {
        const k = event.features[0].properties.k;
        // A computer opens the drive; a phone has no pointing, so a tap shows its card first.
        if (phone()) { pointed = null; point(k, { sticky: true }); } else open(k);
      });
    }
  });
  let userMove = false;
  map.on("movestart", (event) => { userMove = !!event.originalEvent; });
  map.on("moveend", () => {
    if (userMove) { moved = true; if (area) leaveArea(); }
    if (!filters.query) render();
  });
}

// ── wiring ───────────────────────────────────────────────────────────

/// The heading's button: a town can be driven to from here; otherwise, another place to look around.
function whereButton() {
  const button = $("ex-where");
  button.hidden = area ? !isTown(area) : !place;
  button.textContent = area ? "Plan a Drive Here" : "Change";
}

/// The area's name in the field, and over a phone's map.
function nameArea() {
  const ex = $("ex");
  if (area) { $("ex-q").value = fullName(area); ex.classList.add("searched"); }
  $("ex-pill-words").textContent = area ? fullName(area) : "Search";
  whereButton();
}

/// The map's been moved, or something else asked for: no longer that area,
/// here or in the address. Back still goes to the page it was picked on.
function leaveArea({ keepWords = false } = {}) {
  if (!area) return;
  area = null;
  moved = roaming = true;
  history.replaceState(null, "", location.pathname);
  if (!keepWords) $("ex-q").value = "";
  nameArea();
  render();
}

/// The planner, with the town as where to go (as /search/ opens a place in it).
function planHere() {
  try {
    sessionStorage.setItem("carve.plan.handoff", JSON.stringify({ kind: "stops", to: { name: area.name, lat: area.lat, lon: area.lon }, at: Date.now() }));
  } catch { /* it opens empty */ }
  location.href = "/plan/";
}

function setPlace(next) {
  leaveArea();
  place = next;
  moved = roaming = false;
  if (next && !next.guessed) store.set(PLACE_KEY, next);
  whereButton();
  if (map && place) fitTo(startView(null).near || [], 10);
  render();
}

function wire() {
  const list = $("ex-list");
  list.addEventListener("mouseover", (event) => {
    const row = event.target.closest(".ex-row");
    if (row && !phone()) point(Number(row.dataset.k));
  });
  list.addEventListener("mouseleave", () => { if (!phone()) point(null); });
  list.addEventListener("click", (event) => {
    const row = event.target.closest(".ex-row");
    if (!row || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    open(Number(row.dataset.k));
  });

  let typing;
  $("ex-q").addEventListener("input", () => {
    clearTimeout(typing);
    leaveArea({ keepWords: true });
    typing = setTimeout(() => {
      filters.query = $("ex-q").value.trim().toLowerCase();
      render();
      if (filters.query && shown.length) fitTo(roads.filter(passes).slice(0, 300), 10);
    }, 180);
  });

  // States and towns under the field; anything else typed narrows the list, as above.
  attachPlaceSearch($("ex-q"), () => (place ? { lat: place.lat, lon: place.lon } : null), {
    field: document.querySelector(".ex-search"), keep: isArea,
    first: (places, typed) => places.findIndex((p) => same(p.name, typed) || same(fullName({ name: p.name, in: String(p.address || "").split(",")[0] }), typed)),
    onPick: (found) => { const to = found && areaHref(found); if (to) location.href = to; },
  });

  const locate = () => {
    if (!navigator.geolocation) return;
    $("ex-locate").disabled = true;
    navigator.geolocation.getCurrentPosition(
      (at) => { $("ex-locate").disabled = false; setPlace({ lat: at.coords.latitude, lon: at.coords.longitude, label: "you" }); },
      () => { $("ex-locate").disabled = false; },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  };
  $("ex-locate").addEventListener("click", locate);
  $("ex-where").addEventListener("click", () => { if (area) return planHere(); $("ex-q").focus(); $("ex-q").placeholder = "Search a town, road or state"; });

  const ex = $("ex"), toggle = $("ex-toggle");
  const showMap = (open) => {
    ex.classList.toggle("map-open", open);
    toggle.textContent = open ? "List" : "Map";
    toggle.setAttribute("aria-expanded", String(open));
    if (open) map?.resize();
    else point(null);
  };
  toggle.addEventListener("click", () => showMap(!ex.classList.contains("map-open")));
  if (area && !savedView()?.list) showMap(true);
  $("ex-pill").addEventListener("click", () => { showMap(false); window.scrollTo(0, 0); $("ex-q").focus(); $("ex-q").select(); });
  ex.addEventListener("click", (event) => { if (event.target.closest("[data-zoom-out]")) zoomOut(); });
  window.addEventListener("pagehide", remember);
  // Back from a drive restores this page as it was; the card it was opened from can go.
  window.addEventListener("pageshow", (event) => { if (event.persisted) point(null); });
}

async function main() {
  wire();
  nameArea();
  railArrows = wireRail($("ex-ev"), $("ex-ev-title"));
  const saved = savedView();
  if (saved && !area) {
    filters.query = (saved.query || "").trim().toLowerCase();
    $("ex-q").value = saved.query || "";
    moved = !!saved.moved;
    roaming = !!saved.roaming;
  }
  const [data, guess, evs] = await Promise.all([
    fetch("/drives/roads.json").then((r) => r.json()).catch(() => []),
    guessPlace(),
    loadEvents(),
  ]);
  events = evs;
  roads = prepare(data);
  place = guess;
  whereButton();
  render();
  const start = () => buildMap(saved);
  if (window.maplibregl) start(); else window.addEventListener("load", start, { once: true });
  if (saved?.scroll) requestAnimationFrame(() => { $("ex-scroll").scrollTop = saved.scroll; if (phone()) window.scrollTo(0, saved.scroll); });
}

main();
