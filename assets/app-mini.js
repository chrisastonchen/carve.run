// The small square map on a card: the route in purple on the site's own map.
// One map off the page draws them all, one after another, as pictures, so a
// long page doesn't open a map per card.

// The light map in dark too, as the mockups have it (HomeDark).
const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const LINE = "#5B3FE0";
const done = new Map(); // key -> picture address
let map = null, queue = Promise.resolve();

function library() {
  if (window.maplibregl) return Promise.resolve(true);
  let script = document.querySelector('script[src*="maplibre-gl.js"]');
  if (!script) {
    script = document.createElement("script");
    script.src = "/plan/vendor/maplibre-gl.js?v=471";
    document.head.append(script);
  }
  return new Promise((r) => { script.addEventListener("load", () => r(!!window.maplibregl), { once: true }); script.addEventListener("error", () => r(false), { once: true }); });
}

async function ready() {
  if (map) return map;
  if (!(await library())) return null;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;left:-600px;top:0;width:200px;height:200px;pointer-events:none;visibility:hidden";
  // Beside the body, not in it: a page may hide what it didn't draw there, and a map with no size draws at 400 by 300.
  document.documentElement.append(box);
  const made = new maplibregl.Map({ container: box, style: STYLE, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 2, canvasContextAttributes: { preserveDrawingBuffer: true }, preserveDrawingBuffer: true });
  await new Promise((r) => { made.once("load", r); setTimeout(r, 12000); });
  if (!made.isStyleLoaded()) { made.remove(); box.remove(); return null; }
  made.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const paint = (color, width) => ({ "line-color": color, "line-width": width });
  const layout = { "line-cap": "round", "line-join": "round" };
  made.addLayer({ id: "casing", type: "line", source: "route", layout, paint: paint("#fff", 8.5) });
  made.addLayer({ id: "line", type: "line", source: "route", layout, paint: paint(LINE, 5) });
  return (map = made);
}

/// This route is on the map and its tiles are in. A tab that isn't in front
/// draws nothing by itself, so each look asks for a drawing; a picture taken
/// before then would be the route before it.
async function drawn(m) {
  let ours = false;
  const seen = (e) => { if (e.sourceId === "route" && e.sourceDataType !== "metadata" && m.isSourceLoaded("route")) ours = true; };
  m.on("sourcedata", seen);
  try {
    for (const end = Date.now() + 12000; Date.now() < end; ) {
      await new Promise((r) => setTimeout(r, 60));
      m.redraw();
      if (ours && m.areTilesLoaded()) { m.redraw(); return true; }
    }
    return false;
  } finally { m.off("sourcedata", seen); }
}

async function render(key, points) {
  if (done.has(key)) return done.get(key);
  const m = await ready();
  if (!m) return "";
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  m.getSource("route").setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points } });
  m.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 26, animate: false, maxZoom: 14 });
  if (!(await drawn(m))) return "";
  const blob = await new Promise((r) => m.getCanvas().toBlob(r, "image/jpeg", 0.92));
  const src = blob ? URL.createObjectURL(blob) : "";
  if (src) done.set(key, src);
  return src;
}

/// Puts a route's small map in `box` once it's near the screen. `points` may
/// be a function (even async), asked for only then. Nothing to show: the box
/// goes away.
const waiting = new WeakMap();
const near = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { near.unobserve(e.target); waiting.get(e.target)?.(); waiting.delete(e.target); }
}, { rootMargin: "400px" });
export function miniMap(box, key, points) {
  // Its card is watched, since the box is hidden until its picture is in.
  const card = box.parentElement;
  const turn = () => {
    queue = queue.then(async () => {
      if (!box.isConnected) return;
      const at = card.getBoundingClientRect();
      if (near && (at.bottom < -400 || at.top > innerHeight + 400)) { waiting.set(card, turn); return near.observe(card); } // scrolled past: those in sight first
      const line = done.has(key) ? [] : typeof points === "function" ? await points() : points;
      const src = done.get(key) || (line?.length > 1 ? await render(key, line) : "");
      if (!src) return box.remove();
      const img = document.createElement("img");
      img.alt = "Map of the route";
      img.src = src;
      box.replaceChildren(img);
      box.hidden = false;
    }).catch(() => box.remove());
  };
  waiting.set(card, turn);
  near ? near.observe(card) : waiting.get(card)();
}
