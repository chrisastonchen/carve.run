// Join a Club, carve.run/clubs (1.7.10; Chris 12/07 via Product and DevOps;
// Club-Search-Join-2026-12-07.md §1, mock board 7): the app's Club tab
// search on Explore's layout. Search by name or abbreviation; the make chips
// (one at a time, the picked one first with an ✕, kept in ?make=); "Near you"
// only when the browser already allows location (no ask on load: Use my
// location asks), otherwise "Popular". Clubs on Carve first; a club on Carve
// opens its page (Request to Join); one not on Carve yet is listed only.
// club_search and club_makes (0204), signed out too; hidden test clubs never
// come back from the server.

import "/assets/site-bar.js?v=c14147a8ac";
import { usesMiles } from "/plan/route-wire.js";
import { $, el, linkRpc } from "/assets/club-api.js?v=7bd1db9778";
import { clubSearch } from "/assets/club-search.js?v=21b4a0c1f1";
import { MAP_STYLE, PHONE } from "/assets/explore-map.js?v=8e77971e79";

export const FIND_WORDS = {
  search: "Search clubs",
  searchMake: (make) => `Search ${make} clubs`,
  near: "Near you",
  popular: "Popular",
  nearMake: (make) => `${make} clubs near you`,
  popularMake: (make) => `Popular ${make} clubs`,
  onCarve: "On Carve",
  notYet: "Not on Carve yet",
  none: (q) => `No clubs match "${q}".`,
  noneMake: (make) => `No ${make} clubs here yet.`,
  failed: "Couldn't load clubs. Check your connection and try again.",
  clear: (make) => `Clear ${make}`,
  map: "Map",
  list: "List",
};

const miles = usesMiles(navigator.language || "en-US");
const CHECK = '<svg class="cf-check" viewBox="0 0 24 24" width="16" height="16" role="img" aria-label="Verified"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="m7 12.5 3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const phone = () => window.matchMedia(PHONE).matches;
const GREEN = "#1D5B3A";

const state = { query: "", make: null, place: null, makes: [], results: [] };
let map = null;
let mapReady = false; // its sources are in (isStyleLoaded() is false while tiles load)
let seq = 0;

/// "Mazda Miata" → "mazda-miata", for ?make=.
export const makeSlug = (make) => String(make || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/// "6 mi" / "10 km"; under one: "<1 mi".
export function awayText(km) {
  if (km == null) return "";
  const n = miles ? km / 1.609 : km;
  return n < 1 ? `<1 ${miles ? "mi" : "km"}` : `${Math.round(n)} ${miles ? "mi" : "km"}`;
}

/// A club's mark without a logo: its first letters, three at most.
export function initials(name) {
  const words = String(name || "").replace(/[·|]/g, " ").split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w) && !/^(of|the|and|&)$/i.test(w));
  return words.slice(0, 3).map((w) => w[0].toUpperCase()).join("") || "?";
}

function placeArgs() {
  return state.place ? { p_lat: state.place.lat, p_lon: state.place.lon } : {};
}

// ── the chips ────────────────────────────────────────────────────────

function renderMakes() {
  const box = $("cf-makes");
  box.replaceChildren();
  const names = state.makes.map((m) => m.make);
  // The picked one first, even when it has no club in range.
  const order = state.make ? [state.make, ...names.filter((m) => m !== state.make)] : names;
  for (const make of order) {
    const on = make === state.make;
    const chip = el("button", "ex-chip cf-chip", make);
    chip.type = "button";
    chip.dataset.make = make;
    chip.setAttribute("aria-pressed", String(on));
    if (on) {
      chip.setAttribute("aria-label", FIND_WORDS.clear(make));
      chip.insertAdjacentHTML("beforeend", '<svg aria-hidden="true" viewBox="0 0 10 10"><path d="m1 1 8 8M9 1 1 9" stroke="currentColor" stroke-width="1.8"/></svg>');
    }
    box.append(chip);
  }
  box.hidden = order.length === 0;
  $("cf-q").placeholder = state.make ? FIND_WORDS.searchMake(state.make) : FIND_WORDS.search;
  $("cf-q-label").textContent = $("cf-q").placeholder;
}

// ── the list ─────────────────────────────────────────────────────────

function rowFor(r, k) {
  const sub = [];
  if (r.on_carve) sub.push(el("span", "cf-on", FIND_WORDS.onCarve));
  const where = r.kind === "region" ? r.club_name : (r.place || (r.on_carve ? r.club_name : null));
  if (where) sub.push(document.createTextNode(where));
  // A club on Carve: its page (Request to Join); one not on Carve yet: its catalog page (0206's slug, board 7d).
  const href = r.on_carve ? `/club/view/?id=${encodeURIComponent(r.org_id)}` : r.slug ? `/clubs/club/?s=${encodeURIComponent(r.slug)}` : null;
  const row = el(href ? "a" : "div", "ex-row cf-row");
  if (href) row.href = href;
  row.dataset.k = String(k);
  let mark;
  if (r.logo_url) {
    mark = el("img", "cf-av");
    mark.src = r.logo_url;
    mark.alt = "";
    mark.loading = "lazy";
    // A logo that won't load: its initials (Chris 12/08: initials only as the fallback).
    mark.addEventListener("error", () => {
      const span = el("span", r.on_carve ? "cf-av on" : "cf-av", initials(r.name));
      span.setAttribute("aria-hidden", "true");
      mark.replaceWith(span);
    }, { once: true });
  } else {
    mark = el("span", r.on_carve ? "cf-av on" : "cf-av", initials(r.name));
    mark.setAttribute("aria-hidden", "true");
  }
  const t = el("span", "t");
  const n = el("span", "n", r.name);
  // Verified (§7b, 0206): the check by the name, as on the club page and the switcher.
  if (r.verified) n.insertAdjacentHTML("beforeend", CHECK);
  t.append(n);
  const m = el("span", "m");
  sub.forEach((part, i) => { if (i) m.append(document.createTextNode(" · ")); m.append(part); });
  if (sub.length) t.append(m);
  row.append(mark, t);
  if (r.km != null) row.append(el("span", "cf-away", awayText(r.km)));
  const li = el("li");
  li.append(row);
  return li;
}

function group(title, rows) {
  const box = el("section", "cf-group");
  const head = el("div", "ex-head");
  head.append(el("h2", null, title));
  const list = el("ol", "ex-list");
  rows.forEach(({ r, k }) => list.append(rowFor(r, k)));
  box.append(head, list);
  return box;
}

function renderList() {
  const box = $("cf-groups");
  box.replaceChildren();
  const all = state.results.map((r, k) => ({ r, k }));
  const searching = !!state.query;
  $("cf-cant").hidden = !searching || all.length === 0;
  if (!all.length) {
    const none = el("p", "ex-empty");
    none.append(document.createTextNode(searching ? FIND_WORDS.none(state.query) + " " : (state.make ? FIND_WORDS.noneMake(state.make) + " " : "")));
    if (searching) {
      const start = el("a", null, "Start a Club");
      start.href = "/club/";
      none.append(start);
    }
    if (none.textContent.trim()) box.append(none);
    return;
  }
  if (searching) {
    const on = all.filter((x) => x.r.on_carve), off = all.filter((x) => !x.r.on_carve);
    if (on.length) box.append(group(FIND_WORDS.onCarve, on));
    if (off.length) box.append(group(FIND_WORDS.notYet, off));
    return;
  }
  const title = state.make
    ? (state.place ? FIND_WORDS.nearMake(state.make) : FIND_WORDS.popularMake(state.make))
    : (state.place ? FIND_WORDS.near : FIND_WORDS.popular);
  box.append(group(title, all));
}

function status(text) {
  $("cf-status").textContent = text || "";
  $("cf-status").hidden = !text;
}

// ── the map ──────────────────────────────────────────────────────────

function pins() {
  return {
    type: "FeatureCollection",
    features: state.results.flatMap((r, k) => r.lat == null || r.lon == null ? [] : [{
      type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { k, on: !!r.on_carve },
    }]),
  };
}

function you() {
  return { type: "FeatureCollection", features: state.place ? [{ type: "Feature", geometry: { type: "Point", coordinates: [state.place.lon, state.place.lat] }, properties: {} }] : [] };
}

function padding() {
  if (phone()) return { top: 60, bottom: 90, left: 30, right: 30 };
  const panel = document.querySelector(".ex-panel");
  return { top: 70, bottom: 40, left: (panel?.getBoundingClientRect().right || 500) + 30, right: 40 };
}

function drawMap() {
  if (!mapReady) return;
  map.getSource("cf-pins").setData(pins());
  map.getSource("cf-you").setData(you());
  const pts = pins().features.map((f) => f.geometry.coordinates);
  if (state.place) pts.push([state.place.lon, state.place.lat]);
  if (!pts.length) { map.fitBounds([[-125, 24], [-66, 50]], { padding: padding(), duration: 600 }); return; }
  const b = pts.reduce((a, [x, y]) => [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)], [180, 90, -180, -90]);
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), maxZoom: 10, duration: 600 });
}

function point(k) {
  document.querySelectorAll(".cf-row.on").forEach((r) => r.classList.remove("on"));
  if (k != null) document.querySelector(`.cf-row[data-k="${k}"]`)?.classList.add("on");
  if (map?.getLayer("cf-pin-lit")) map.setFilter("cf-pin-lit", ["==", ["get", "k"], k == null ? -1 : Number(k)]);
}

function buildMap() {
  if (!window.maplibregl || map) return;
  map = new maplibregl.Map({ container: "cf-map", style: MAP_STYLE, attributionControl: { compact: true }, center: [-98, 39], zoom: 3.4, minZoom: 2, maxZoom: 15 });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  map.on("load", () => {
    map.addSource("cf-pins", { type: "geojson", data: pins() });
    map.addSource("cf-you", { type: "geojson", data: you() });
    map.addLayer({ id: "cf-pin", type: "circle", source: "cf-pins", paint: {
      "circle-radius": 7, "circle-color": ["case", ["get", "on"], GREEN, "#FFFFFF"], "circle-stroke-color": ["case", ["get", "on"], "#FFFFFF", GREEN], "circle-stroke-width": 2.5 } });
    map.addLayer({ id: "cf-pin-lit", type: "circle", source: "cf-pins", filter: ["==", ["get", "k"], -1], paint: {
      "circle-radius": 11, "circle-color": GREEN, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 3 } });
    map.addLayer({ id: "cf-you", type: "circle", source: "cf-you", paint: { "circle-radius": 7, "circle-color": "#2E92FF", "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 3 } });
    map.on("mousemove", "cf-pin", (event) => { if (phone()) return; map.getCanvas().style.cursor = "pointer"; point(event.features[0].properties.k); });
    map.on("mouseleave", "cf-pin", () => { map.getCanvas().style.cursor = ""; if (!phone()) point(null); });
    mapReady = true;
    map.on("click", "cf-pin", (event) => {
      const k = event.features[0].properties.k;
      const r = state.results[k];
      if (r?.on_carve) location.href = `/club/view/?id=${encodeURIComponent(r.org_id)}`;
      else if (r?.slug) location.href = `/clubs/club/?s=${encodeURIComponent(r.slug)}`;
      else { point(k); document.querySelector(`.cf-row[data-k="${k}"]`)?.scrollIntoView({ block: "nearest" }); }
    });
    drawMap();
  });
}

// ── loading ──────────────────────────────────────────────────────────

async function loadMakes() {
  try {
    const got = await linkRpc("club_makes", placeArgs());
    state.makes = got?.makes || [];
  } catch {
    state.makes = [];
  }
}

async function search() {
  const mine = ++seq;
  try {
    const got = await clubSearch(linkRpc, { p_query: state.query || null, p_make: state.make, ...placeArgs(), p_limit: 40 }, () => mine === seq);
    if (mine !== seq) return;
    state.results = got?.results || [];
    status("");
  } catch (failure) {
    if (mine !== seq) return;
    // A make the server doesn't list (an old link): drop it and look again.
    if (state.make && failure?.code === "bad_input") { setMake(null); return; }
    state.results = [];
    status(FIND_WORDS.failed);
  }
  renderList();
  drawMap();
}

function keepMake() {
  const url = new URL(location.href);
  if (state.make) url.searchParams.set("make", makeSlug(state.make)); else url.searchParams.delete("make");
  history.replaceState(history.state, "", url.pathname + url.search + url.hash);
}

function setMake(make) {
  state.make = make;
  keepMake();
  renderMakes();
  search();
}

async function setPlace(place) {
  state.place = place;
  await loadMakes();
  renderMakes();
  await search();
}

/// The browser's place, only when it's allowed already (no ask).
async function allowedPlace() {
  try {
    const p = await navigator.permissions?.query({ name: "geolocation" });
    if (p?.state !== "granted") return null;
  } catch {
    return null;
  }
  return new Promise((resolve) => navigator.geolocation.getCurrentPosition(
    (at) => resolve({ lat: at.coords.latitude, lon: at.coords.longitude }),
    () => resolve(null),
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }));
}

function wire() {
  $("cf-makes").addEventListener("click", (event) => {
    const chip = event.target.closest(".cf-chip");
    if (!chip) return;
    // One make at a time; the picked one again clears it.
    setMake(chip.dataset.make === state.make ? null : chip.dataset.make);
  });
  let typing;
  $("cf-q").addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => { state.query = $("cf-q").value.trim().slice(0, 80); search(); }, 220);
  });
  const groups = $("cf-groups");
  groups.addEventListener("mouseover", (event) => { const row = event.target.closest(".cf-row"); if (row && !phone()) point(row.dataset.k); });
  groups.addEventListener("mouseleave", () => { if (!phone()) point(null); });
  $("cf-locate").addEventListener("click", () => {
    if (!navigator.geolocation) return;
    $("cf-locate").disabled = true;
    navigator.geolocation.getCurrentPosition(
      (at) => { $("cf-locate").disabled = false; setPlace({ lat: at.coords.latitude, lon: at.coords.longitude }); },
      () => { $("cf-locate").disabled = false; },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  });
  const ex = $("ex"), toggle = $("cf-toggle");
  toggle.addEventListener("click", () => {
    const open = !ex.classList.contains("map-open");
    ex.classList.toggle("map-open", open);
    toggle.textContent = open ? FIND_WORDS.list : FIND_WORDS.map;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) { map?.resize(); drawMap(); }
  });
}

async function main() {
  wire();
  if (window.maplibregl) buildMap(); else window.addEventListener("load", buildMap, { once: true });
  state.place = await allowedPlace();
  await loadMakes();
  const slug = new URLSearchParams(location.search).get("make");
  if (slug) state.make = state.makes.find((m) => makeSlug(m.make) === slug)?.make
    // Not in range: the chip list without a place still names it.
    || (await linkRpc("club_makes", {}).catch(() => null))?.makes?.find((m) => makeSlug(m.make) === slug)?.make || null;
  keepMake();
  renderMakes();
  await search();
}

// Only on Join a Club (clubs-page.js borrows initials()).
if (document.getElementById("cf-groups")) main();
