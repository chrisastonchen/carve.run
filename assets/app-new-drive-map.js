// New Drive's map: the day's route in blue with its start and finish, or the
// club's own area until there is one (mockups NewDriveFilled, NewDrive).
const STYLE = matchMedia("(prefers-color-scheme: dark)").matches ? "/assets/map-dark.json?v=a36458fffd" : "https://tiles.openfreemap.org/styles/liberty";
const US = { center: [-98.5, 39.5], zoom: 3.4 };
const wide = matchMedia("(min-width: 768px)");

/// A map in `box`. `panel`: what's over its left side on a wide page.
/// → { show(line), home([lon, lat]), at() }
export function routeMap(box, panel) {
  let map = null, line = [], near = null, moved = false, ready = null;
  const load = () => (ready ||= new Promise((done) => {
    if (!window.maplibregl) return done(false);
    try {
      map = new maplibregl.Map({ container: box, style: STYLE, ...US, attributionControl: { compact: true }, fadeDuration: 0 });
    } catch { return done(false); }
    map.on("error", () => {});
    map.on("dragstart", () => { moved = true; });
    map.on("zoomstart", (e) => { if (e.originalEvent) moved = true; });
    map.once("load", () => {
      const line_ = { "line-cap": "round", "line-join": "round" };
      map.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "route-casing", type: "line", source: "route", layout: line_, filter: ["==", "$type", "LineString"], paint: { "line-color": "#fff", "line-width": 9.5 } });
      map.addLayer({ id: "route-line", type: "line", source: "route", layout: line_, filter: ["==", "$type", "LineString"], paint: { "line-color": "#2F6FE0", "line-width": 6 } });
      map.addLayer({ id: "route-ends", type: "circle", source: "route", filter: ["==", "$type", "Point"], paint: { "circle-radius": 8, "circle-color": ["get", "color"], "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
      // The credits' text stays shut behind its (i).
      box.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      done(true);
    });
  }));
  /// Beside the panel on a wide page; inside the header on a phone.
  const padding = () => (wide.matches ? { top: innerWidth < 1100 ? 160 : 80, bottom: 80, left: panel.offsetWidth + 40, right: 80 } : { top: 64, bottom: 72, left: 40, right: 40 });
  function frame() {
    if (!map || moved) return;
    map.resize();
    if (line.length > 1) {
      const [xs, ys] = [line.map((p) => p[0]), line.map((p) => p[1])];
      map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: padding(), maxZoom: 14, animate: false });
    } else if (near) {
      map.jumpTo({ center: near, zoom: wide.matches ? 10 : 8.1 });
    } else map.jumpTo(US);
  }
  addEventListener("resize", frame);
  async function draw() {
    if (!(await load())) return;
    const point = (at, color) => ({ type: "Feature", properties: { color }, geometry: { type: "Point", coordinates: at } });
    map.getSource("route").setData({ type: "FeatureCollection", features: line.length > 1
      ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } }, point(line.at(-1), "#1C1C1E"), point(line[0], "#2E9E57")] : [] });
    moved = false;
    frame();
  }
  return {
    show(points) { line = points || []; return draw(); },
    home(at) { near = at; if (line.length < 2) return draw(); },
    at: () => (map ? [map.getCenter().lng, map.getCenter().lat, map.getZoom()] : null),
    idle: () => !!map && map.loaded() && map.areTilesLoaded(),
  };
}
