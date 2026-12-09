// carve.run/club/drive/report/?id=<drive>[&day=<n>]: the pre-drive report
// (O6b; 0101, Chris 11/12: the crew is anyone signed in who drives a day
// link inside the pre-drive window). A day at a time: the crew's reviews
// by road, the notes they pinned to the route (0152: a map with numbered
// pins in the club's color, and the list); no stop times (0193, Chris 12/02). Organizers only: the
// server refuses anyone else (not_organizer).

import { $, armReset, el, myOrgs, rpc, signedIn } from "/assets/club-api.js?v=ed05725443";
import { showTips } from "/plan/tour.js?v=5";
import { dayText } from "/assets/club-words.js?v=faa9a64a58";
import { applyLook } from "/assets/club-look.js?v=deaa5677d5";
import { dayReviews, daySpots, dayTabs, notesAsSpots, groupLabel, groupPins } from "/assets/club-report-words.js?v=2e45d3bfb6";
import { decodeLine } from "/assets/day-words.js?v=fa3c08a5f0";

const q = new URLSearchParams(location.search);
const status = (text) => { $("cp-status").textContent = text || ""; $("cp-status").hidden = !text; };

let drive = null; // drive_get
let reviews = []; // drive_prerun_reviews .reviews
let spots = []; // … .spots (0152)
let lines = []; // … .lines: each day's route now, where it has spots on it
// A load that failed (QA, 11/13: a 400 read as "No times yet" and hid a
// server bug): said, with Try again, never shown as an empty report.
let reviewsFailed = false;
let tabs = [];
let day = 1;

async function start() {
  // Signed in by the app's hand-off first, when there's one (this page's head; App Dev 12/09).
  await (window.carveHandoffDone || null);
  if (!(await signedIn())) {
    status("");
    $("o-signin").hidden = false;
    $("o-signin-go").addEventListener("click", () => window.carveSignIn?.({ returnTo: location.pathname + location.search }));
    return;
  }
  const id = q.get("id");
  if (!id) return status("That report wasn't found.");
  try {
    drive = await rpc("drive_get", { p_drive_id: id });
  } catch (failure) {
    return status(failure.message);
  }
  // A drive with no pre-drive still has its notes (0189: anyone with the link leaves them; Chris 12/01):
  // the notes only, no reviews or times.
  const pre = drive?.prerun || null;
  // The club's color, the header too, as its other organizer pages (Chris,
  // 11/26). The page reads on without it.
  myOrgs().then((orgs) => applyLook(orgs.find((o) => o.id === drive.org_id) || null)).catch(() => {});
  const r = await loadReviews();
  // Anyone but an organizer: the server's refusal, said once for the page.
  if (r?.code === "not_organizer") return status("Only the club's organizers can see the pre-drive report.");
  const days = drive.days || [];
  tabs = dayTabs(days, pre?.days_with_report || []);
  const asked = Number(q.get("day"));
  day = tabs.some((t) => t.n === asked) ? asked : (pre?.days_with_report || [])[0] || 1;
  status("");
  $("r-page").hidden = false;
  $("r-drive").textContent = drive.name || "";
  $("r-line").textContent = pre ? `Pre-drive · ${dayText(pre.date)}` : "Notes along the route";
  for (const s of document.querySelectorAll('#r-reviews-h')) s.closest("section").hidden = !pre;
  $("r-back").setAttribute("href", `/club/drive/?id=${encodeURIComponent(drive.id)}`);
  $("r-back").textContent = `‹ ${drive.name || "The drive"}`;
  drawTabs();
  draw();
  wire();
}

/// Each load: null when it came back, else the failure.
async function loadReviews() {
  try {
    const [answer, notes] = await Promise.all([drive.prerun ? rpc("drive_prerun_reviews", { p_drive_id: drive.id }) : null,
      rpc("drive_notes_report", { p_drive_id: drive.id }).catch(() => null)]);
    reviews = Array.isArray(answer?.reviews) ? answer.reviews : [];
    // Notes along the route: every way in (route_notes, 0162), else the
    // reviews' own spots (a server before 0162).
    const fromNotes = Array.isArray(notes?.notes);
    spots = fromNotes ? notesAsSpots(notes.notes) : Array.isArray(answer?.spots) ? answer.spots : [];
    lines = fromNotes ? (notes.lines || []) : Array.isArray(answer?.lines) ? answer.lines : [];
    reviewsFailed = false;
    return null;
  } catch (failure) {
    reviewsFailed = true;
    return failure;
  }
}
function drawTabs() {
  $("r-days").hidden = tabs.length < 2;
  $("r-days").replaceChildren(...tabs.map((t) => {
    const b = el("button", "cv-chip", t.label);
    if (t.date) b.title = t.date;
    b.type = "button";
    b.setAttribute("aria-pressed", String(t.n === day));
    b.addEventListener("click", () => {
      day = t.n;
      // The day in the address, so a reload keeps it (no history entry).
      history.replaceState(null, "", `?id=${encodeURIComponent(drive.id)}&day=${day}`);
      drawTabs();
      draw();
    });
    return b;
  }));
}

// ── the spots: a map, its card, the list ──

// The map follows the device's theme, as the route pages' (route-view.js).
const MAP_STYLE = window.matchMedia("(prefers-color-scheme: dark)").matches ? "/assets/map-dark.json?v=a36458fffd" : "https://tiles.openfreemap.org/styles/liberty";
const ROUTE_BLUE = "#2F8CFF";
const ROUTE_CASING = "#0A2B5C";
let mapKey = "";
let map = null;
let pinsNow = []; // daySpots().pins on the map or list now
let markers = [];
let picked = []; // the spots on the card

/// MapLibre, fetched the first time a day has a pin to show (it's big).
let mapLibreLoad = null;
function mapLibre() {
  if (window.maplibregl) return Promise.resolve(true);
  mapLibreLoad ||= new Promise((resolve) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/plan/vendor/maplibre-gl.css?v=471";
    const script = document.createElement("script");
    script.src = "/plan/vendor/maplibre-gl.js?v=471";
    script.onload = () => resolve(!!window.maplibregl);
    script.onerror = () => resolve(false);
    document.head.append(css, script);
  });
  return mapLibreLoad;
}
function webglWorks() {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
/// Under the route's casing and line, the first label: names stay readable.
function firstLabel(layers) {
  let last = -1;
  layers.forEach((l, i) => { if (l.type !== "symbol" && /road|highway|bridge|tunnel|rail|aeroway|building|transportation|pier/.test(l.id)) last = i; });
  return layers.slice(last + 1).find((l) => l.type === "symbol")?.id;
}

function drawSpots() {
  const s = reviewsFailed ? daySpots([], [], day) : daySpots(spots, lines, day);
  $("r-spots-sect").hidden = !s.any;
  pinsNow = s.pins;
  $("r-spots").replaceChildren(...s.pins.map((p) => {
    const li = el("li", "r-spot");
    const b = el("button", "r-spot-go");
    b.type = "button";
    b.dataset.n = String(p.n);
    b.append(el("span", "r-pin-n", String(p.n)), el("span", "r-mile", p.mile), el("span", "r-spot-note", p.note), el("span", "r-by", p.by));
    if (p.how) b.append(el("span", "r-how dv-chip", p.how));
    b.addEventListener("click", () => pick([p.n], true));
    li.append(b, ...noteDelete(p));
    return li;
  }));
  $("r-spots-earlier").replaceChildren(...s.earlier.map((g) => {
    const box = el("div", "r-earlier-box");
    const ul = el("ul", "r-spots");
    ul.append(...g.rows.map((r) => {
      const li = el("li", "r-spot");
      const div = el("div", "r-spot-go");
      div.append(el("span", "r-mile", r.mile), el("span", "r-spot-note", r.note), el("span", "r-by", r.by));
      if (r.how) div.append(el("span", "r-how dv-chip", r.how));
      li.append(div, ...noteDelete(r));
      return li;
    }));
    box.append(el("p", "r-earlier", g.tag), ul);
    return box;
  }));
  pick([]);
  drawMap(s);
  // The first time it has a note (Final words, 11/30).
  if (s.any && spots.some((x) => x.id)) requestAnimationFrame(() => showTips("report", [{
    title: "Your crew's notes", body: "Drivers get these on the day, without the author's name. Delete any you don't want them to get.", target: () => $("r-spots-h"),
  }]));
}

/// Delete on a note from the notes report (route_note_delete, 0162): asked
/// twice, as the album's photos; gone for the drivers too.
let deleting = null;
function noteDelete(row) {
  if (!row.id) return [];
  const b = el("button", "textlink r-del", deleting === row.id ? "Delete for good" : "Delete");
  b.type = "button";
  b.setAttribute("aria-label", `${deleting === row.id ? "Confirm: delete" : "Delete"} the note "${row.note}"`);
  armReset(b, deleting === row.id, () => { deleting = null; drawSpots(); });
  b.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (deleting !== row.id) { deleting = row.id; return drawSpots(); }
    deleting = null;
    try {
      await rpc("route_note_delete", { p_id: row.id });
      spots = spots.filter((x) => x.id !== row.id);
    } catch {}
    drawSpots();
  });
  return [b];
}

function closeMap() {
  markers.forEach((m) => m.remove());
  markers = [];
  picked = [];
  map?.remove();
  map = null;
}

async function drawMap(s) {
  const key = s.line && s.pins.length ? `${day}|${s.line}|${s.pins.map((p) => `${p.lat},${p.lng}`).join(";")}` : "";
  if (key === mapKey && (map || !key)) return;
  mapKey = key;
  closeMap();
  $("r-map-box").hidden = true;
  if (!key || !(await mapLibre()) || !webglWorks() || key !== mapKey) return;
  const line = decodeLine(s.line).map((p) => [p.lon, p.lat]);
  if (line.length < 2) return;
  $("r-map-box").hidden = false;
  const bounds = [...line, ...s.pins.map((p) => [p.lng, p.lat])].reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(line[0], line[0]));
  const phone = innerWidth < 700;
  map = new maplibregl.Map({
    container: $("r-map"), style: MAP_STYLE, bounds, fitBoundsOptions: { padding: 36, maxZoom: 14 },
    attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    // On a phone a finger scrolls the page; two move the map.
    cooperativeGestures: phone,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.on("load", () => {
    const under = firstLabel(map.getStyle().layers);
    map.addSource("route", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: line }, properties: {} } });
    map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_CASING, "line-width": 8 } }, under);
    map.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_BLUE, "line-width": 5 } }, under);
    $("r-map").dataset.route = "drawn";
  });
  // The pins, grouped where they'd overlap; again at each new zoom.
  map.on("zoomend", placePins);
  map.on("resize", placePins);
  placePins();
  // A tap on the map itself closes the card.
  map.on("click", () => pick([]));
  pick(picked);
}

/// One marker per group of pins that would overlap at this zoom (a "2·3"
/// pin); a tap opens every note in it.
function placePins() {
  if (!map) return;
  const groups = groupPins(pinsNow.map((p) => ({ n: p.n, ...map.project([p.lng, p.lat]) })), 30);
  const key = groups.map((g) => g.join(",")).join("|");
  if (key === markers.key) return;
  markers.forEach((m) => m.remove());
  markers = groups.map((ns) => {
    const ps = ns.map((n) => pinsNow.find((p) => p.n === n));
    const pinEl = el("button", ns.length > 1 ? "r-pin group" : "r-pin", groupLabel(ns));
    pinEl.type = "button";
    pinEl.dataset.n = ns.join(",");
    pinEl.setAttribute("aria-label", ps.map((p) => `Note ${p.n}, ${p.mile}: ${p.note}`).join(". "));
    pinEl.setAttribute("aria-pressed", "false");
    // Its own tap, not the map's (which closes the card).
    pinEl.addEventListener("click", (event) => { event.stopPropagation(); pick(ns); });
    const at = [ps.reduce((t, p) => t + p.lng, 0) / ps.length, ps.reduce((t, p) => t + p.lat, 0) / ps.length];
    return new maplibregl.Marker({ element: pinEl }).setLngLat(at).addTo(map);
  });
  markers.key = key;
  pick(picked);
}

/// Picks these spots (none: []): the card with each note in route order,
/// their pin and rows marked; from the list, the map moves to the spot (in
/// close enough to part it from a neighbour it shares a pin with).
function pick(ns, center = false) {
  const ps = pinsNow.filter((p) => ns.includes(p.n));
  picked = ps.map((p) => p.n);
  $("r-card").hidden = !ps.length;
  $("r-card").replaceChildren(...ps.map((p) => {
    const item = el("div", "r-card-item");
    if (ps.length > 1) item.append(el("span", "r-pin-n", String(p.n)));
    item.append(el("p", "r-card-note", p.note), el("p", "r-by", p.by), el("p", "r-mile", p.mile));
    return item;
  }));
  for (const m of markers) {
    const on = m.getElement().dataset.n.split(",").some((n) => picked.includes(Number(n)));
    m.getElement().classList.toggle("on", on);
    m.getElement().setAttribute("aria-pressed", String(on));
  }
  for (const b of $("r-spots").querySelectorAll(".r-spot-go")) {
    if (picked.includes(Number(b.dataset.n))) b.setAttribute("aria-current", "true");
    else b.removeAttribute("aria-current");
  }
  if (ps.length === 1 && center && map) {
    // Sharing a pin: in by as much as puts 36 px between it and the nearest
    // spot it shares with (each zoom step doubles the distance).
    const p = ps[0];
    const shares = markers.map((m) => m.getElement().dataset.n.split(",").map(Number)).find((g) => g.length > 1 && g.includes(p.n)) || [];
    const at = map.project([p.lng, p.lat]);
    const apart = Math.min(...shares.filter((n) => n !== p.n).map((n) => { const q = pinsNow.find((x) => x.n === n); const o = map.project([q.lng, q.lat]); return Math.hypot(o.x - at.x, o.y - at.y); }));
    const zoom = shares.length ? Math.min(map.getZoom() + Math.log2(36 / Math.max(apart, 0.5)), 18) : map.getZoom();
    map.easeTo({ center: [p.lng, p.lat], zoom, duration: 300 });
    $("r-map-box").scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

function draw() {
  const dayId = tabs.find((t) => t.n === day)?.id;
  drawSpots();
  // Reviews.
  const list = reviewsFailed ? [] : dayReviews(reviews, day);
  $("r-reviews-err").hidden = !reviewsFailed;
  $("r-reviews-none").hidden = reviewsFailed || list.length > 0;
  $("r-reviews").replaceChildren(...list.map((r) => {
    const li = el("li", `r-review ${r.tone}`);
    li.append(el("p", "r-by", r.by));
    if (r.earlier) li.append(el("span", "r-earlier", r.earlier));
    li.append(el("b", "r-rating", r.rating));
    for (const road of r.roads) {
      const p = el("p", "r-road");
      p.append(el("span", `r-verdict ${road.good ? "good" : "bad"}`, road.good ? "Good" : "Not good"), el("b", "", road.name));
      if (road.reasons.length) p.append(el("span", "r-why", road.reasons.join(" · ")));
      li.append(p);
    }
    if (r.reasons.length) li.append(el("p", "r-why", r.reasons.join(" · ")));
    if (r.note) li.append(el("p", "r-note", `"${r.note}"`));
    return li;
  }));
}

function wire() {
  for (const [button, load] of [["r-reviews-retry", loadReviews]]) {
    $(button).addEventListener("click", async () => {
      $(button).disabled = true;
      await load();
      $(button).disabled = false;
      draw();
    });
  }

}

start();
