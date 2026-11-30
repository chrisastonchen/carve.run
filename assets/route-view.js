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
import { session, signedIn } from "/assets/site-bar.js?v=4da8c708c1";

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

const SUPABASE_URL = "https://uvaabajzkzupecemzsug.supabase.co";
const SUPABASE_KEY = "sb_publishable_06nXswMcxyIj4PwTOb_0pg_3_IB5r0U";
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
      const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/redeem_share_token`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ share_token: token }),
      });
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
      label: String(w.label || "").trim(),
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
    const places = placesOf(payload);
    const labels = markerLabels(places);
    const add = (lon, lat, el) => {
      const marker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
      // MapLibre calls every marker "Map marker"; this one says what it is.
      el.setAttribute("aria-label", el.title);
      return marker;
    };
    // Stops lettered in order; waypoints small plain dots, not numbered
    // (Chris, 11/10: the previews only; the planner keeps its numbers).
    places.forEach((p, i) => {
      const stop = p.type === "stop";
      add(p.lon, p.lat, stop ? pin("stop", labels[i], `Stop ${labels[i]}${p.label ? `: ${p.label}` : ""}`) : pin("wp", "", `Waypoint${p.label ? `: ${p.label}` : ""}`));
    });
    const start = payload.start;
    if (start) add(start.longitude, start.latitude, pin("start", "", "Start"));
    const end = payload.end;
    if (end && !loops(payload)) add(end.longitude, end.latitude, pin("dest", "", "Destination"));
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

/// The code's model, from the vendored library once it has loaded.
function codeFor(link) {
  if (!qrModel && window.qrcode) {
    qrModel = qrcode(0, "M");
    qrModel.addData(link);
    qrModel.make();
  }
  return qrModel;
}

/// The link, its code and Download need only the token: they work before,
/// and without, the route (a slow phone, the backend down).
function wireLink(token, name) {
  const link = shareLink(token);
  const box = $("rv-qr");
  if (box && !box.querySelector("svg") && codeFor(link)) {
    box.innerHTML = qrModel.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    box.setAttribute("aria-label", `QR code for ${link}`);
  }
  const out = $("rv-link");
  if (out) out.value = link.replace("https://", "");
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

function meters(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/// Two pages, as the planner prints them: the code to scan, then every turn.
function printDirections(token, payload, row) {
  const unitMeters = miles ? 1609.344 : 1000;
  const unit = miles ? "mi" : "km";
  const turns = payload.turnInstructions || [];
  const places = placesOf(payload);
  const labels = markerLabels(places);
  const stopsAfter = new Map();
  places.forEach((w, i) => {
    if (w.type !== "stop") return;
    let best = 0;
    let nearest = Infinity;
    turns.forEach((t, k) => {
      const d = meters({ lat: t.location.latitude, lon: t.location.longitude }, w);
      if (d < nearest) {
        nearest = d;
        best = k;
      }
    });
    if (!stopsAfter.has(best)) stopsAfter.set(best, []);
    stopsAfter.get(best).push({ label: labels[i], name: w.label || `Stop ${labels[i]}`, stay: w.stayMinutes });
  });
  let mile = 0;
  let rows = "";
  turns.forEach((t, k) => {
    const kind = k === 0 ? "start" : turnKind(t.text);
    rows += `<tr><td class="n">${k + 1}</td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS[kind] || ARROWS.straight}</svg></td><td>${escapeHTML(t.text)}</td><td class="d">${t.arrives ? "" : `${(t.distanceMeters / unitMeters).toFixed(1)} ${unit}`}</td><td class="m">${(mile / unitMeters).toFixed(1)}</td></tr>`;
    for (const stop of stopsAfter.get(k) || []) {
      rows += `<tr class="stoprow"><td class="n"></td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS.stop}</svg></td><td>Stop ${stop.label} · ${escapeHTML(stop.name)}${stop.stay ? ` · stay ${Number(stop.stay)} min` : ""}</td><td class="d"></td><td class="m">${((mile + t.distanceMeters) / unitMeters).toFixed(1)}</td></tr>`;
    }
    mile += t.distanceMeters;
  });
  const name = row.name || payload.name || "A Carve route";
  const distance = formatDistance(row.distance_meters || mile, miles);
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
  const rows = [row(mark("start"), "Start")];
  places.forEach((p, i) => rows.push(p.type === "stop"
    ? row(mark("stop", labels[i]), p.label || `Stop ${labels[i]}`)
    : row(mark("wp", ""), p.label || "Waypoint")));
  rows.push(loops(payload) ? row(mark("start"), "Back to the start") : row(mark("dest"), "Destination"));
  list.replaceChildren(...rows);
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
  if (!link) return;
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
    if (/climb$/.test(t) && !out.climb) out.climb = t.replace(/ climb$/, "");
    else if (/^[\d,.]+ (mi|km)$/.test(t) && !out.distance) out.distance = t;
    else if (/^(\d+ (hr|h)( \d+ min)?|\d+ min)$/.test(t) && !out.time) out.time = t.replace(/ hr\b/, " h");
    else out.rest.push(t);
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
  wirePrint(token, payload, row);
  wireOwner(token, row);
}

// share_page.js may already hold the row; it says when it's ready.
if (document.documentElement.dataset.routeWait === "page" && !window.carveRouteReady) {
  window.addEventListener("carve:route", start, { once: true });
} else {
  start();
}
