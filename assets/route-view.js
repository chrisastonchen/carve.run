// A route's page — a drive's guide, a shared link — brought to life: the
// live map of its road with the planner's marks (the flags, the stops'
// letters, the waypoints' numbers), the QR code's download, the printed
// directions, the link to copy, Edit for the route's owner, and the bar's
// account. The page's words are already there (page_parts.py, or
// share_page.js for a shared link); this only adds what needs the route.
//
// The route comes from the backend by its share token, as the share page
// and the apps redeem it; a page without one (no token, no network, no
// WebGL) keeps its picture of the road and still reads.
import { markerLabels, turnKind, formatDistance, formatDuration, usesMiles } from "/plan/route-wire.js";
import { printRows } from "/assets/print-rows.js?v=7d27d9a249";
import { nameSuffixes } from "/assets/route-names.js?v=8e0cea2231";
import { climbText, driveTime } from "/assets/time-words.js?v=051422b3e1";
import { session, signedIn } from "/assets/site-bar.js?v=c14147a8ac";
import { drawRoadNames, stretches } from "/assets/road-names.js?v=40bfb5a67b";
import { initLayers } from "/plan/layers.js?v=2";
import { APPS_2_0 } from "/plan/club-flags.js?v=8";

// The route, impossible to miss (Chris, 11/15: thin white and blue melted
// into the tan roads near Saratoga): a vivid blue core in a dark casing,
// both wider as the map zooms in; under the labels, over every road.
const ROUTE_BLUE = "#2F8CFF";
const ROUTE_CASING = "#0A2B5C";
const ROUTE_WIDTH = ["interpolate", ["exponential", 1.4], ["zoom"], 5, 3.5, 10, 5.5, 13, 7.5, 16, 11, 19, 16];
const ROUTE_CASING_WIDTH = ["interpolate", ["exponential", 1.4], ["zoom"], 5, 6.5, 10, 9, 13, 12, 16, 16.5, 19, 23];

/// Where the route goes in a map style: over every road, bridge, rail and
/// building, under the first label after them (our dark style starts its
/// labels before its roads; Liberty draws its bridges after its first label).
function overRoads(layers) {
  let last = -1;
  layers.forEach((l, i) => { if (l.type !== "symbol" && /road|highway|bridge|tunnel|rail|aeroway|building|transportation|pier/.test(l.id)) last = i; });
  return layers.slice(last + 1).find((l) => l.type === "symbol")?.id;
}

// Carve's backend as the other pages have it (carve-session.js: a local
// preview's carve.dev.backend on localhost, else production; 12/09).
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
// The map follows the device's theme, light unless it's set to dark (the
// user, 2026-11-02); map-dark.json is scripts/map_dark_style.py's.
const LIGHT_DEVICE = !window.matchMedia("(prefers-color-scheme: dark)").matches;
const MAP_STYLE = LIGHT_DEVICE ? "https://tiles.openfreemap.org/styles/liberty" : "/assets/map-dark.json?v=a36458fffd";
const PANEL_GAP = 30;

const $ = (id) => document.getElementById(id);
const miles = usesMiles(navigator.language || "en-US");
// The one-column layout: a phone, or one held sideways (route-view.css).
const PHONE = "(max-width: 699px), (max-height: 560px)";
const phone = () => window.matchMedia(PHONE).matches;
const escapeHTML = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);


// ── the route ────────────────────────────────────────────────────────

/// The shared route's row, asked again for a few seconds: a link shared
/// the moment its route was saved can be a second ahead of the backend.
async function routeRow(token, attempts = 1) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      // As whoever's signed in, as the page's own ask (r/index.html, QA 12/09):
      // a locked club route is open to its organizers, leads and sweeps.
      const ask = (bearer) => fetch(`${SUPABASE_URL}/rest/v1/rpc/redeem_share_token`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${bearer || SUPABASE_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ share_token: token }),
      });
      const bearer = await accessToken().catch(() => null);
      let response = await ask(bearer);
      if (bearer && response.status === 401) response = await ask(null);
      if (response.ok) {
        const row = (await response.json())[0];
        if (row) return row;
      } else if (response.status >= 500) {
        return null;
      }
    } catch {
      // Offline: try again, then keep the picture.
    }
  }
  return null;
}

/// Its places in the app's order: every waypoint (allWaypoints when the
/// wire's 30 were thinned for older builds), stops and markers.
function placesOf(payload) {
  const list = Array.isArray(payload.allWaypoints) && payload.allWaypoints.length ? payload.allWaypoints : payload.waypoints || [];
  return list
    .filter((w) => w && w.location && Number.isFinite(w.location.latitude) && Number.isFinite(w.location.longitude))
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((w) => ({
      lat: w.location.latitude, lon: w.location.longitude, type: w.type === "stop" ? "stop" : "marker",
      // Its key for its note (route_notes, 0162).
      id: String(w.id || "").toLowerCase(),
      label: String(w.label || "").trim(),
      ...(typeof w.town === "string" && w.town.trim() ? { town: w.town.trim() } : {}),
      // Whatever the stored route says, a stay is a whole number of minutes
      // (a string here was markup on carve.run: the QA pass, 2026-10-29).
      stayMinutes: Number.isInteger(w.stayMinutes) && w.stayMinutes > 0 && w.stayMinutes <= 1440 ? w.stayMinutes : undefined,
    }));
}

/// A round trip, or a drive that ends where it began (within ~150 m).
function loops(payload) {
  if (payload.tripType === "roundtrip") return true;
  const a = payload.start, b = payload.end;
  if (!a || !b) return false;
  const rad = Math.PI / 180;
  const dy = (b.latitude - a.latitude) * 111000;
  const dx = (b.longitude - a.longitude) * 111000 * Math.cos(a.latitude * rad);
  return Math.hypot(dx, dy) < 150;
}

// ── the map ──────────────────────────────────────────────────────────

const MARKS = {
  start: '<svg aria-hidden="true"><use href="#i-flag"/></svg>',
  dest: '<svg aria-hidden="true"><use href="#i-flag-checkered"/></svg>',
};

function webglWorks() {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function pin(kind, label, title) {
  const el = document.createElement("div");
  el.className = `pin ${kind}`;
  el.style.cursor = "default";
  if (kind === "start" || kind === "dest") el.innerHTML = MARKS[kind];
  else el.textContent = label;
  el.title = title;
  return el;
}

function padding() {
  if (phone()) return { top: 36, bottom: 36, left: 30, right: 30 };
  const panel = document.querySelector(".rv .panel");
  const right = panel ? panel.getBoundingClientRect().right : 0;
  // Beside the panel, with at least 80 px of map left for the route: at 768
  // wide the panel's padding and 80 more were wider than the map (QA, 11/12).
  const box = document.querySelector(".rv .map")?.getBoundingClientRect();
  const want = { top: 70, bottom: 80, right: innerWidth < 1100 ? 40 : 80, left: Math.round(right) + PANEL_GAP };
  if (!box?.width || !box?.height) return want;
  const fit = (a, b, room) => (a + b <= room - 80 ? [a, b] : [Math.floor((a * Math.max(0, room - 80)) / (a + b)), Math.floor((b * Math.max(0, room - 80)) / (a + b))]);
  const [left, side] = fit(want.left, want.right, box.width);
  const [top, bottom] = fit(want.top, want.bottom, box.height);
  return { top, bottom, left, right: side };
}

/// MapLibre loads after this module (it's big, and nothing else waits for it).
function mapLibre() {
  if (window.maplibregl) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.querySelector('script[src*="maplibre-gl.js"]');
    script?.addEventListener("load", () => resolve(!!window.maplibregl), { once: true });
    script?.addEventListener("error", () => resolve(false), { once: true });
    window.addEventListener("load", () => resolve(!!window.maplibregl), { once: true });
  });
}

/// The planner's Layers tile (layers.js, its markup and plan.css's look),
/// in the map's corner; shown once the Worker says satellite is on.
function layersTile(host, map) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "layers rv-layers";
  button.hidden = true;
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "Satellite view");
  button.innerHTML = `<img alt="" width="88" height="88" decoding="async"><span><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>Layers</span>`;
  host.append(button);
  initLayers({ map: () => map, below: () => "route-casing", toast: () => {}, visible: () => true, button, img: button.querySelector("img") });
}

async function drawMap(host, payload) {
  if (!(await mapLibre()) || !webglWorks()) return;
  const line = (payload.pathGeometry || [])
    .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
    .map((c) => [c.longitude, c.latitude]);
  if (line.length < 2) return;
  const bounds = line.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(line[0], line[0]));
  const box = document.createElement("div");
  box.className = "map";
  host.append(box);
  const map = new maplibregl.Map({
    container: box,
    style: MAP_STYLE,
    bounds,
    fitBoundsOptions: { padding: padding(), maxZoom: 14 },
    attributionControl: { compact: false },
    dragRotate: false,
    pitchWithRotate: false,
    // On a phone a finger scrolls the page; two move the map.
    cooperativeGestures: phone(),
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.on("load", () => {
    const firstLabel = overRoads(map.getStyle().layers);
    map.addSource("route", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: line }, properties: {} } });
    map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_CASING, "line-width": ROUTE_CASING_WIDTH } }, firstLabel);
    map.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_BLUE, "line-width": ROUTE_WIDTH } }, firstLabel);
    // Map | Satellite (Chris, 11/29: "previews need a satellite view";
    // always hybrid, the map's labels over the imagery): the planner's
    // Layers tile, the imagery under the route.
    layersTile(host, map);
    // Its main roads named, zoomed in, as the apps do (Chris, 11/29).
    drawRoadNames(map, stretches(line.map(([lon, lat]) => ({ lat, lon })), payload.turnInstructions || [])).catch(() => {});
    const places = placesOf(payload);
    const labels = markerLabels(places);
    const markers = new Map();
    const add = (lon, lat, el) => {
      const marker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
      // MapLibre calls every marker "Map marker"; this one says what it is.
      el.setAttribute("aria-label", el.title);
      markers.set(el, marker);
      return marker;
    };
    // Stops lettered in order; waypoints small plain dots, not numbered
    // (Chris, 11/10: the previews only; the planner keeps its numbers).
    places.forEach((p, i) => {
      const stop = p.type === "stop";
      const el = stop ? pin("stop", labels[i], `Stop ${labels[i]}${p.label ? `: ${p.label}` : ""}`) : pin("wp", "", `Waypoint${p.label ? `: ${p.label}` : ""}`);
      if (p.id) pinsByKey.set(p.id, el);
      add(p.lon, p.lat, el);
    });
    const start = payload.start;
    if (start) { const el = pin("start", "", "Start"); pinsByKey.set("start", el); add(start.longitude, start.latitude, el); }
    const end = payload.end;
    if (end && !loops(payload)) { const el = pin("dest", "", "Destination"); pinsByKey.set("end", el); add(end.longitude, end.latitude, el); }
    noteMap = { map, add, markers };
    if (notesHere) drawNotes();
    host.classList.add("live");
    const legend = $("rv-legend");
    if (legend && !phone()) legend.hidden = false;
    map.fitBounds(bounds, { padding: padding(), maxZoom: 14, duration: 0 });
  });
  // Refit to a new window size once the map has taken it, unless the
  // reader has moved the map themselves.
  let moved = false;
  map.on("dragstart", () => (moved = true));
  map.on("zoomstart", (event) => { if (event.originalEvent) moved = true; });
  map.on("resize", () => { if (!moved) map.fitBounds(bounds, { padding: padding(), maxZoom: 14, duration: 0 }); });
}

// ── into the app: the code, the link, the printed turns ─────────────

let qrModel = null;

function shareLink(token) {
  return `https://carve.run/${token}`;
}

/// The code's model for `link`, from the vendored library once it has
/// loaded (made again for another link: the scan card's and the printout's
/// can differ on a club day, E7-5).
function codeFor(link) {
  if ((!qrModel || qrModel.carveLink !== link) && window.qrcode) {
    qrModel = qrcode(0, "M");
    qrModel.addData(link);
    qrModel.make();
    qrModel.carveLink = link;
  }
  return qrModel;
}

/// The link, its code and Download need only the token: they work before,
/// and without, the route (a slow phone, the backend down).
function wireLink(token, name) {
  let link = shareLink(token);
  const box = $("rv-qr");
  const out = $("rv-link");
  const show = (redraw = false) => {
    if (box && (redraw || !box.querySelector("svg")) && codeFor(link)) {
      box.innerHTML = qrModel.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
      box.setAttribute("aria-label", `QR code for ${link}`);
    }
    if (out) out.value = link.replace("https://", "");
  };
  show();
  // A club drive's day shares the route's own link (Chris, 12/05).
  $("rv-copy")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(link);
      $("rv-copy").textContent = "Copied";
      setTimeout(() => ($("rv-copy").textContent = "Copy link"), 1800);
    } catch {
      out?.select();
    }
  });
  $("rv-download")?.addEventListener("click", () => {
    codeFor(link);
    downloadQR(document.querySelector("h1")?.textContent || name);
  });
}

/// Print directions on every route with a line (Chris, 11/10). A route
/// saved without its turns (attached by hand, or an older save) gets them
/// when asked: its own path matched to the roads by the planner (`import`,
/// as a GPX is), for someone signed in; kept for the visit. Signed out, or
/// when that fails, the printout says so and lists the stops.
function wirePrint(token, payload, row) {
  const print = $("rv-print");
  if (!print || (payload.pathGeometry || []).length < 2) return;
  const go = async () => {
    codeFor(shareLink(token));
    let turns = payload.turnInstructions || [];
    if (!turns.length) {
      const label = print.textContent;
      print.disabled = true;
      print.textContent = "Getting directions…";
      turns = (await turnsFor(token, payload)) || [];
      print.disabled = false;
      print.textContent = label;
    }
    printDirections(token, { ...payload, turnInstructions: turns }, row);
  };
  print.addEventListener("click", go);
  print.hidden = false;
  // carve.run/<token>?print, a group drive email's "Printable directions":
  // straight to them (the club sprint, 2026-11-08).
  if (new URLSearchParams(location.search).has("print")) go();
}

/// The most path points sent to be matched (a long route's line, thinned).
const MOST_MATCH_POINTS = 2000;

/// A route's turns from its own path, by the planner's road matching; null
/// signed out or when it can't. Kept in this tab per link.
async function turnsFor(token, payload) {
  const key = `carve.turns.${token}`;
  try {
    const kept = JSON.parse(sessionStorage.getItem(key) || "null");
    if (Array.isArray(kept) && kept.length) return kept;
  } catch {}
  if (!signedIn || !(session?.expires_at > Date.now() / 1000)) return null;
  const line = payload.pathGeometry.filter((c) => Number.isFinite(c?.latitude) && Number.isFinite(c?.longitude));
  const step = Math.max(1, Math.ceil(line.length / MOST_MATCH_POINTS));
  const track = line.filter((_, i) => i % step === 0 || i === line.length - 1).map((c) => [c.longitude, c.latitude]);
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/planner`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ action: "import", track, name: payload.name || null }),
    });
    if (!response.ok) return null;
    const turns = (await response.json())?.route?.path?.instructions;
    if (!Array.isArray(turns) || !turns.length) return null;
    try { sessionStorage.setItem(key, JSON.stringify(turns)); } catch {}
    return turns;
  } catch {
    return null;
  }
}

function downloadQR(name) {
  if (!qrModel) return;
  const count = qrModel.getModuleCount();
  const scale = 24;
  const margin = 4 * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = count * scale + margin * 2;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111113";
  for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qrModel.isDark(r, c)) ctx.fillRect(margin + c * scale, margin + r * scale, scale, scale);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${(name || "carve-route").replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "carve-route"}-qr.png`;
  a.click();
}

const ARROWS = {
  start: '<circle cx="12" cy="12" r="7" fill="#2E9E52"/>',
  left: '<path d="M17 21V12a3 3 0 0 0-3-3H5M9 5L5 9l4 4" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  right: '<path d="M7 21V12a3 3 0 0 1 3-3h9M15 5l4 4-4 4" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  keepleft: '<path d="M15 21v-7L8 6M14 6H8v6" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  keepright: '<path d="M9 21v-7l7-8M10 6h6v6" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  straight: '<path d="M12 21V4M7 9l5-5 5 5" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  uturn: '<path d="M8 21V9a4 4 0 0 1 8 0v8M12 13l4 4 4-4" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  roundabout: '<circle cx="12" cy="10" r="4" fill="none" stroke="#111" stroke-width="2.4"/><path d="M12 21v-7" stroke="#111" stroke-width="2.6" stroke-linecap="round"/>',
  arrive: '<path d="M6 21V4M6 4h11l-2 4 2 4H6" fill="#111" stroke="#111" stroke-width="2.2" stroke-linejoin="round"/>',
  stop: '<circle cx="12" cy="12" r="8" fill="#E4731C"/>',
};

/// Two pages, as the planner prints them: the code to scan, then every turn.
function printDirections(token, payload, row) {
  const unitMeters = miles ? 1609.344 : 1000;
  const unit = miles ? "mi" : "km";
  const turns = payload.turnInstructions || [];
  const places = placesOf(payload);
  const labels = markerLabels(places);
  const stops = places.map((w, i) => ({ ...w, letter: labels[i] })).filter((w) => w.type === "stop");
  const rows = printRows(turns, stops).map(({ turn: t, n, stop, meters: at }) => {
    const mile = (at / unitMeters).toFixed(1);
    if (stop) return `<tr class="stoprow"><td class="n"></td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS.stop}</svg></td><td>Stop ${stop.letter} · ${escapeHTML(stop.label || `Stop ${stop.letter}`)}${stop.stayMinutes ? ` · stay ${Number(stop.stayMinutes)} min` : ""}</td><td class="d"></td><td class="m">${mile}</td></tr>`;
    return `<tr><td class="n">${n}</td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS[n === 1 ? "start" : turnKind(t.text)] || ARROWS.straight}</svg></td><td>${escapeHTML(t.text)}</td><td class="d">${t.arrives ? "" : `${(t.distanceMeters / unitMeters).toFixed(1)} ${unit}`}</td><td class="m">${mile}</td></tr>`;
  }).join("");
  const name = row.name || payload.name || "A Carve route";
  const distance = formatDistance(row.distance_meters || turns.reduce((sum, t) => sum + (t.distanceMeters || 0), 0), miles);
  const time = row.duration_seconds ? ` · about ${formatDuration(row.duration_seconds)}` : "";
  const sub = `${distance.value} ${distance.unit}${time}`;
  const qr = qrModel ? qrModel.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) : "";
  const link = shareLink(token).replace("https://", "");
  $("printout").innerHTML = `
    <section class="pp">
      <svg class="wm"><use href="#i-wordmark"/></svg>
      <h1>${escapeHTML(name)}</h1>
      <p class="sub">${sub}</p>
      <div class="scanrow"><div class="qrbig">${qr}</div><div><b>Scan with your phone's camera to drive it in Carve</b><span>Turn by turn on the exact roads.</span><span class="url">${link}</span></div></div>
      ${payload.blurb ? `<p style="margin-top:18pt;font-size:12pt;line-height:1.5">${escapeHTML(payload.blurb)}</p>` : ""}
      <p class="foot-note">No Carve yet? It's free on iPhone and Android. The link takes you to the store first.</p>
    </section>
    <section class="pp">
      <svg class="wm"><use href="#i-wordmark"/></svg>
      <h1 style="font-size:22pt">${escapeHTML(name)}: turn by turn</h1>
      <p class="sub">${sub} · ${link}</p>
      ${turns.length ? `<table><thead><tr><th></th><th></th><th>Direction</th><th style="text-align:right">Then</th><th style="text-align:right">${miles ? "Mile" : "Km"}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="foot-note">Directions are the route as planned in Carve. Watch for road signs and closures.</p>`
        : `<p style="font-size:12pt;line-height:1.5">${signedIn ? "Turn-by-turn directions couldn't be made for this route just now. Print again in a minute, or scan the code to drive it in Carve." : "This route was saved without turn-by-turn directions. Sign in on carve.run and print again to get them, or scan the code to drive it in Carve."}</p>
      ${places.some((w) => w.type === "stop") ? `<table><tbody>${places.map((w, i) => (w.type === "stop" ? `<tr class="stoprow"><td class="n"></td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS.stop}</svg></td><td>Stop ${labels[i]} · ${escapeHTML(w.label || `Stop ${labels[i]}`)}${w.stayMinutes ? ` · stay ${Number(w.stayMinutes)} min` : ""}</td></tr>` : "")).join("")}</tbody></table>` : ""}`}
    </section>`;
  // Afterwards the browser's own Print gives the page again.
  window.addEventListener("afterprint", () => ($("printout").innerHTML = ""), { once: true });
  window.print();
}

/// A shared route's Along the way, from the route itself: every stop and
/// waypoint in the map's marks (the share link's own list has stops only).
function listAlong(payload) {
  const list = document.querySelector(".along[data-from-route]");
  if (!list) return;
  const places = placesOf(payload);
  const labels = markerLabels(places);
  const mark = (kind, text) => {
    const span = document.createElement("span");
    span.className = `badge ${kind}`;
    if (kind === "start" || kind === "dest") span.innerHTML = MARKS[kind];
    else span.textContent = text;
    return span;
  };
  const row = (badge, name) => {
    const li = document.createElement("li");
    const what = document.createElement("div");
    what.className = "what";
    const strong = document.createElement("strong");
    strong.textContent = name;
    what.append(strong);
    li.append(badge, what);
    return li;
  };
  // A waypoint is listed only with a note (Product, from Chris's E2E 11/30:
  // "Waypoint" ×4 was noise for drivers); listNotes shows the ones that
  // have one. The map and the turns keep them all. Every waypoint, named by
  // the planner or not, is titled by how far along it is, "Mile 12.4" /
  // "Km 19.9" in the viewer's units, a grey dot for its mark (the apps'
  // Along the way rule, Chris 12/09); stops, the start and the end by name.
  const waypointRow = (li) => { li.classList.add("wp-row"); li.hidden = true; return li; };
  const at = metersAlong(payload);
  const keyed = (li, key, meters) => { li.dataset.marker = key; li.dataset.meters = String(meters); return li; };
  const rows = [keyed(row(mark("start"), "Start"), "start", 0)];
  // A name the route has more than once, told apart (E3-14b).
  const named = places.map((p, i) => (p.type === "stop" ? p.label || `Stop ${labels[i]}` : p.label || "Waypoint"));
  const wheres = nameSuffixes(places.map((p, i) => ({ name: named[i], town: p.town, meters: at(p.lat, p.lon) })), { metric: !miles });
  // No line to measure a waypoint along: its name, as the apps do.
  const said = (i) => (places[i].type !== "stop" && at.measured ? mileText(at(places[i].lat, places[i].lon))
    : wheres[i] ? `${named[i]} ${wheres[i]}` : named[i]);
  places.forEach((p, i) => rows.push(keyed(p.type === "stop"
    ? row(mark("stop", labels[i]), said(i))
    : waypointRow(row(mark("wp", ""), said(i))), p.id, at(p.lat, p.lon))));
  rows.push(loops(payload) ? keyed(row(mark("start"), "Back to the start"), "", at.total) : keyed(row(mark("dest"), "Destination"), "end", at.total));
  list.replaceChildren(...rows);
}

// ── notes on the route (route_notes, 0162; Chris, 11/30) ─────────────
// In Along the way in route order with their mile, a marker's under its
// row; on the map, teal note markers (a marker with a note, a teal dot on
// its pin). Anyone with the link sees them, never who left them.

const pinsByKey = new Map();
let noteMap = null; // { map, add } once the map is up
let notesHere = null; // route_notes_list's notes, once asked

/// meters along the route's line to the point nearest (lat, lon); .total.
function metersAlong(payload) {
  const line = (payload.pathGeometry || []).filter((c) => Number.isFinite(c?.latitude) && Number.isFinite(c?.longitude));
  const R = 6371008.8, rad = Math.PI / 180;
  const dist = (a, b) => {
    const h = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1], line[i]));
  const at = (lat, lon) => {
    let best = Infinity, m = 0;
    line.forEach((c, i) => { const d = dist(c, { latitude: lat, longitude: lon }); if (d < best) { best = d; m = cum[i]; } });
    return m;
  };
  at.total = cum.at(-1) || 0;
  at.measured = line.length > 1;
  return at;
}

const mileText = (m) => (miles ? `Mile ${(m / 1609.344).toFixed(1)}` : `Km ${(m / 1000).toFixed(1)}`);

async function routeNotes(token) {
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/route_notes_list`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ p_share_token: token }),
    });
    // A review's notes wait for the 2.0 apps, as reviews do (app-data.js othersShown).
    return response.ok ? ((await response.json())?.notes || []).filter((n) => APPS_2_0 || n.source !== "review") : [];
  } catch {
    return [];
  }
}

/// Along the way with the notes in it.
function listNotes(notes) {
  const list = document.querySelector(".along[data-from-route]");
  if (!list) return;
  for (const n of notes) {
    const under = n.marker_id || n.joined_marker_id;
    const host = under && list.querySelector(`li[data-marker="${CSS.escape(under)}"] .what`);
    if (host) {
      host.append(Object.assign(document.createElement("p"), { className: "along-note", textContent: n.text }));
      host.closest("li").hidden = false;
      continue;
    }
    const li = document.createElement("li");
    li.className = "note-row";
    const badge = document.createElement("span");
    badge.className = "badge note";
    const what = document.createElement("div");
    what.className = "what";
    what.append(Object.assign(document.createElement("span"), { className: "along-note", textContent: n.text }),
      Object.assign(document.createElement("small"), { className: "dim", textContent: mileText(n.meters_along || 0) }));
    li.append(badge, what);
    li.dataset.meters = String(n.meters_along || 0);
    const next = [...list.children].find((x) => x.dataset.meters != null && Number(x.dataset.meters) > (n.meters_along || 0));
    list.insertBefore(li, next || null);
  }
}

/// A marker with a note shows it on hover, or a tap on a touch screen (E4-2,
/// Product: the planner's popup, its name in bold then the note); a tap
/// elsewhere closes it. Without a note, the marker's small name as before.
function notePopup(el, text) {
  if (!noteMap || !window.maplibregl) return;
  const name = el.title || "";
  el.removeAttribute("title");
  const body = document.createElement("div");
  body.append(Object.assign(document.createElement("b"), { textContent: name }), Object.assign(document.createElement("p"), { textContent: text }));
  const popup = new window.maplibregl.Popup({ closeButton: false, closeOnClick: true, offset: 16, maxWidth: "280px", className: "rv-note-pop" }).setDOMContent(body);
  const at = () => noteMap.markers.get(el)?.getLngLat();
  const open = () => { const ll = at(); if (ll && !popup.isOpen()) popup.setLngLat(ll).addTo(noteMap.map); };
  el.addEventListener("mouseenter", open);
  el.addEventListener("mouseleave", () => { if (!el.dataset.tapped) popup.remove(); });
  el.addEventListener("click", (e) => { e.stopPropagation(); el.dataset.tapped = "1"; open(); });
  popup.on("close", () => { delete el.dataset.tapped; });
  el.style.cursor = "pointer";
}

/// The map's teal note markers; a teal dot on a marker with a note.
function drawNotes() {
  for (const n of notesHere) {
    const under = n.marker_id || n.joined_marker_id;
    if (under && pinsByKey.has(under)) {
      const el = pinsByKey.get(under);
      el.classList.add("has-note");
      notePopup(el, n.text);
      continue;
    }
    const el = pin("note", "", `Note: ${n.text}`);
    noteMap.add(n.lon, n.lat, el);
  }
}

async function showNotes(token) {
  const notes = (await routeNotes(token)).filter((n) => !n.hidden_for_me && Number.isFinite(n.lat) && Number.isFinite(n.lon));
  if (!notes.length) return;
  notesHere = notes;
  listNotes(notes);
  if (noteMap) drawNotes();
}

/// Along the way, marked as the map marks it: a place the route has by name
/// takes its letter (a stop) or a plain dot (a waypoint); the rest keep theirs.
function markAlong(payload) {
  const places = placesOf(payload);
  const labels = markerLabels(places);
  const key = (s) => String(s || "").toLowerCase().replace(/\s*\([^)]*\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const byName = new Map();
  places.forEach((p, i) => {
    if (p.label && !byName.has(key(p.label))) byName.set(key(p.label), { stop: p.type === "stop", label: labels[i] });
  });
  document.querySelectorAll(".along li[data-place]").forEach((li) => {
    const found = byName.get(key(li.dataset.place));
    const badge = li.querySelector(".badge");
    if (!found || !badge) return;
    badge.className = `badge ${found.stop ? "stop" : "wp"}`;
    badge.textContent = found.stop ? found.label : "";
  });
}

// ── the owner's Edit, and the app's pitch for those without it ───────

/// The share link keeps its owner private, so ask the routes table as the
/// visitor: row-level security answers only the route's owner.
async function ownsRoute(row) {
  if (!signedIn || !row.id || !(session.expires_at > Date.now() / 1000)) return false;
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/routes?id=eq.${encodeURIComponent(String(row.id).toLowerCase())}&select=owner_id`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` },
    });
    if (!response.ok) return false;
    const found = (await response.json())[0];
    return !!found && String(found.owner_id).toLowerCase() === String(session.user.id).toLowerCase();
  } catch {
    return false;
  }
}

async function wireOwner(token, row) {
  const mine = await ownsRoute(row);
  const edit = $("rv-edit");
  if (edit && mine && !phone()) {
    edit.href = `/plan/?edit=${encodeURIComponent(token)}`;
    edit.hidden = false;
    edit.closest(".rv-head")?.classList.add("with-edit");
  }
  // The card's foot: Edit route for the route's owner (Chris, 11/29: was
  // "+ Plan a new route"); a club day's organizers get the drive's planner
  // (club-share.js). Everyone else keeps Plan a new route.
  if (mine && !new URLSearchParams(location.search).has("club")) footEdit(`/plan/?edit=${encodeURIComponent(token)}`);
}

/// The card's quiet foot as Edit route, to `href`.
export function footEdit(href) {
  const link = document.querySelector(".foot.quiet a");
  // A club day's foot already set to the drive's planner (day-extras.js).
  if (!link || link.dataset.clubDay) return;
  link.textContent = "Edit route";
  link.href = href;
}

// ── start ────────────────────────────────────────────────────────────

// The bar doesn't wait for the route (a bad link still has its menu).
wireBanner();

// The phone's "open in the app" bar: closed, it stays closed for the visit.
// The share page adds its bar later, so the click is caught on the page.
function wireBanner() {
  const BANNER_KEY = "carve.banner.closed";
  const close = () => document.documentElement.classList.add("banner-closed");
  try { if (sessionStorage.getItem(BANNER_KEY)) close(); } catch {}
  document.addEventListener("click", (event) => {
    if (!event.target.closest?.("[data-close-banner]")) return;
    close();
    try { sessionStorage.setItem(BANNER_KEY, "1"); } catch {}
  });
}

/// Opened, signed in: in Home's Recently viewed (Main). A road by its guide's address, a shared route by its link.
async function keepSeen(token, row, payload) {
  const { climbOf, pictureFrom, sawPage } = await import("/assets/app-data.js?v=e7a0bda6f4");
  sawPage({ href: location.pathname.startsWith("/drives/") ? location.pathname : `/${token}`, name: row.name || payload.name,
    photo: pictureFrom(payload.photo).src || `/map/${token}.png`, meters: Number(row.distance_meters) || 0, feet: climbOf(payload) });
}

/// A road's guide: Plan a drive on this road hands the road to the planner
/// (plan.js takeHandoff, "road"), in this tab's sessionStorage, never the
/// address. A new tab or window goes to a plain planner.
function wirePlanRoad() {
  const link = document.querySelector("[data-plan-road]");
  link?.addEventListener("click", (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    try {
      sessionStorage.setItem("carve.plan.handoff", JSON.stringify({ kind: "road", slug: link.dataset.planRoad, at: Date.now() }));
    } catch {
      // No storage: the planner opens as it is.
    }
  });
}

/// A route's page (Chris, 11/18; on a computer too, 11/19; Growth's spec C): under the
/// title, three big numbers as the app has them (drive time, distance,
/// climb), the intensity chip small beside the title, and the rest of the
/// facts line (high point, stops, one way) with the road names and "A drive
/// by @…" moved down to the top of Along the way. Built from the facts line
/// the page already has (route-view.css lays it out).
export function bigNumbers(texts) {
  const out = { time: null, distance: null, climb: null, rest: [] };
  for (const t of texts.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean)) {
    // E6-4: a climb from 1,000 as "15.4K ft", a time from an hour as "9h 24m".
    if (/climb$/.test(t) && !out.climb) {
      const c = /^([\d,]+) (ft|m) climb$/.exec(t);
      out.climb = c ? climbText(Number(c[1].replace(/,/g, "")), c[2]) : t.replace(/ climb$/, "");
    } else if (/^[\d,.]+ (mi|km)$/.test(t) && !out.distance) out.distance = t;
    else if (/^(\d+ ?(hr|h)( \d+ ?(min|m))?|\d+ min)$/.test(t) && !out.time) {
      const h = /(\d+) ?(hr|h)\b/.exec(t), m = /(\d+) ?(min|m)$/.exec(t);
      out.time = driveTime((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
    } else out.rest.push(t);
  }
  return out;
}

function routeTop() {
  const card = document.querySelector(".rv .scroll");
  const facts = card?.querySelector(":scope > .facts");
  const head = card?.querySelector(":scope > .rv-head");
  if (!facts || !head || card.querySelector(".rv-big")) return;
  const chip = facts.querySelector(".chip");
  const texts = [...facts.children].filter((n) => n !== chip && !n.classList.contains("sep")).map((n) => n.textContent);
  const got = bigNumbers(texts);
  if (!got.time && !got.distance && !got.climb) return;
  const big = document.createElement("div");
  big.className = "rv-big";
  for (const [value, label] of [[got.time, "Drive time"], [got.distance, "Distance"], [got.climb, "Climb"]]) {
    if (!value) continue;
    const cell = document.createElement("div");
    const figure = document.createElement("span");
    figure.className = "rv-big-n";
    // The figure in Oxanium, its unit small, as the app.
    figure.innerHTML = escapeHTML(value).replace(/(\d[\d,.]*)/g, "<b>$1</b>");
    const name = document.createElement("span");
    name.className = "rv-big-l";
    name.textContent = label;
    cell.append(figure, name);
    big.append(cell);
  }
  head.after(big);
  const h1 = head.querySelector("h1");
  if (chip && h1) {
    const small = chip.cloneNode(true);
    small.classList.add("rv-title-chip");
    small.setAttribute("aria-hidden", "true");
    h1.after(small);
  }
  // The rest, at the top of Along the way (or after the numbers, without it).
  const sub = head.querySelector(".sub")?.textContent.trim();
  const lines = [sub, got.rest.join(" · ")].filter(Boolean);
  if (!lines.length) return;
  const more = document.createElement("div");
  more.className = "rv-more";
  more.setAttribute("aria-hidden", "true");
  for (const line of lines) {
    const p = document.createElement("p");
    p.textContent = line;
    more.append(p);
  }
  const along = [...card.querySelectorAll("h2")].find((h) => /^Along the way$/.test(h.textContent.trim()));
  if (along) along.after(more);
  else big.after(more);
}

async function start() {
  wirePlanRoad();
  routeTop();
  // Someone signed in to Carve has the app's pitch already.
  if (signedIn) $("rv-app")?.setAttribute("hidden", "");
  const host = $("rv-map");
  const token = host?.dataset.token;
  if (!token) return;
  wireLink(token, "carve-route");
  const row = window.carveRouteRow || (await routeRow(token, host.dataset.wait ? 5 : 1));
  if (!row) return;
  // Kept for scripts that load after the event (share-plan.js, the note).
  window.carveRouteRow = row;
  window.dispatchEvent(new CustomEvent("carve:row", { detail: row }));
  const payload = row.payload || {};
  drawMap(host, payload);
  markAlong(payload);
  listAlong(payload);
  showNotes(token);
  wirePrint(token, payload, row);
  wireOwner(token, row);
  if (signedIn) keepSeen(token, row, payload).catch(() => {});
}

// share_page.js may already hold the row; it says when it's ready.
if (document.documentElement.dataset.routeWait === "page" && !window.carveRouteReady) {
  window.addEventListener("carve:route", start, { once: true });
} else {
  start();
}
