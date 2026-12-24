// The main roads a route follows, named on the map zoomed in (Chris,
// 11/29: "road labels match apps (>=2 mi)"; the apps' RouteRoadNames):
// each run of one road 2 miles or longer, its name in a small blue tag
// halfway along it, from zoom 10.5; tags that would collide give way, and
// the pins (DOM markers) sit over them. Found from the turn instructions,
// each naming the road it turns onto, as the apps read them
// (RouteInversion.roadName). The tags are Figtree, drawn to images, so the
// map's own fonts aren't needed. The planner and the route page draw them.
// Pure parts for the tests (scripts/plan-tests/road-names.test.mjs).

/// A stretch is named once it runs this far (2 miles): shorter, and the tag
/// crowds the turns either side.
export const MIN_METERS = 3218.7;
/// Zoomed in: further out they crowded a long route.
export const NAMES_ZOOM = 10.5;

/// The road an instruction names: what follows " onto " or " on ", up to
/// the first comma, full stop or " toward ". Null when it names none.
export function roadName(text) {
  const t = String(text || "");
  const marker = [" onto ", " on "].find((m) => t.includes(m));
  if (!marker) return null;
  let rest = t.slice(t.indexOf(marker) + marker.length);
  for (const stop of [",", ".", " toward "]) {
    const at = rest.indexOf(stop);
    if (at >= 0) rest = rest.slice(0, at);
  }
  rest = rest.trim();
  return rest || null;
}

/// Leaves the road it was on: "Turn right toward CA 84." names none to go by.
const leaves = (text) => /\b(turn|make|take|merge|exit)\b/i.test(text || "") && !/u-turn/i.test(text);

/// One road's name, as a tag has room for: "US 395 South/CA 120" is two
/// roads and a heading; the first, without it.
export function short(name) {
  let first = String(name).split("/")[0];
  for (const heading of [" North", " South", " East", " West"]) if (first.endsWith(heading)) first = first.slice(0, -heading.length);
  return first.trim() || String(name);
}

const RADIUS = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
export function meters(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}
const lengthOf = (line) => line.slice(1).reduce((sum, p, i) => sum + meters(line[i], p), 0);
const point = (a, b, t) => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });

/// The part of a line between two distances along it, cut where they fall.
export function slice(path, start, end) {
  if (!(end > start)) return [];
  const out = [];
  let travelled = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const length = meters(a, b);
    const next = travelled + length;
    if (next >= start && travelled <= end && length > 0) {
      if (!out.length) out.push(point(a, b, (Math.max(start, travelled) - travelled) / length));
      out.push(next <= end ? b : point(a, b, (end - travelled) / length));
    }
    travelled = next;
    if (travelled > end) break;
  }
  return out;
}

/// The point `fraction` of the way along a line.
export function along(fraction, line) {
  const total = lengthOf(line);
  if (!(total > 0)) return line[Math.floor(line.length / 2)] || null;
  let left = total * fraction;
  for (let i = 1; i < line.length; i++) {
    const length = meters(line[i - 1], line[i]);
    if (left <= length) return point(line[i - 1], line[i], length ? left / length : 0);
    left -= length;
  }
  return line[line.length - 1];
}

/// Each run of one road in the order driven, long enough to name: { name,
/// middle }. `path`: [{ lat, lon }]; `instructions`: [{ text,
/// distanceMeters, arrives }]. A step naming no road ("Continue straight")
/// stays on the last one, a turn onto one it doesn't name has no tag; the
/// steps' lengths are scaled to the line's own.
export function stretches(path, instructions) {
  if (!Array.isArray(path) || path.length < 2 || !Array.isArray(instructions) || !instructions.length) return [];
  const runs = [];
  let offset = 0;
  let current = null;
  for (const step of instructions) {
    if (!step || step.arrives) continue;
    const named = roadName(step.text);
    if (named || leaves(step.text)) current = named;
    const end = offset + Math.max(0, Number(step.distanceMeters) || 0);
    if (current) {
      const last = runs[runs.length - 1];
      if (last && last.name === current && Math.abs(last.end - offset) < 1) last.end = end;
      else runs.push({ name: current, start: offset, end });
    }
    offset = end;
  }
  if (!(offset > 0)) return [];
  const scale = lengthOf(path) / offset;
  const tags = runs.flatMap((run) => {
    if (run.end - run.start < MIN_METERS) return [];
    const line = slice(path, run.start * scale, run.end * scale);
    if (line.length < 2) return [];
    return [{ name: short(run.name), middle: along(0.5, line) || line[Math.floor(line.length / 2)], meters: run.end - run.start }];
  });
  // One tag a road where it's driven twice (up and back the same road, or a
  // road left and rejoined): its longest run's, unless the other is far off
  // (Chris's E2E 11/30, E3-15: Summit Road ×2 on the Mt Diablo route).
  const kept = [];
  for (const t of [...tags].sort((a, b) => b.meters - a.meters)) {
    if (!kept.some((k) => k.name === t.name && meters(k.middle, t.middle) < SAME_ROAD_METERS)) kept.push(t);
  }
  return tags.filter((t) => kept.includes(t)).map(({ name, middle }) => ({ name, middle }));
}
/// Two runs of one road nearer than this are one tag.
const SAME_ROAD_METERS = 15000;

// ── on the map ───────────────────────────────────────────────────────

const SOURCE = "road-names";
const BLUE = "#0A85FF"; // the apps' route blue (RouteLineStyle.blueUI)
const imageOf = (name) => `road-tag:${name}`;

/// A tag: white Figtree bold on the blue capsule with a white edge, as the
/// apps draw it.
function tagImage(name, ratio) {
  const font = `700 ${11 * ratio}px Figtree, system-ui, sans-serif`;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = font;
  const textWidth = Math.ceil(ctx.measureText(name).width);
  const pad = 7 * ratio, h = 18 * ratio, shadow = 2 * ratio;
  canvas.width = textWidth + pad * 2 + shadow * 2;
  canvas.height = h + shadow * 2;
  const c = canvas.getContext("2d");
  const r = h / 2, x = shadow, y = shadow, w = textWidth + pad * 2;
  c.shadowColor = "rgba(0, 0, 0, .2)";
  c.shadowBlur = shadow;
  c.shadowOffsetY = ratio;
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
  c.fillStyle = BLUE;
  c.fill();
  c.shadowColor = "transparent";
  c.lineWidth = ratio;
  c.strokeStyle = "rgba(255, 255, 255, .9)";
  c.stroke();
  c.font = font;
  c.fillStyle = "#fff";
  c.textBaseline = "middle";
  c.fillText(name, x + pad, y + h / 2 + ratio * 0.5);
  return c.getImageData(0, 0, canvas.width, canvas.height);
}

/// The tags for `list` (stretches()), over the route's line; [] takes
/// them off. Again after a style change (the satellite switch), which
/// drops the map's own sources and images.
export async function drawRoadNames(map, list) {
  if (!map) return;
  map.__roadNames = list || [];
  // What's named, for the page's tests (and a glance in the inspector).
  const box = map.getContainer?.();
  if (box) { box.dataset.roadNames = map.__roadNames.map((x) => x.name).join("|"); box.__roadMap = map; }
  try { await document.fonts?.load("700 11px Figtree"); } catch {}
  const ratio = Math.min(3, Math.max(1, Math.round(window.devicePixelRatio || 1)));
  const put = () => {
    try { if (!map.getStyle()) return; } catch { return; }
    for (const s of map.__roadNames) {
      if (!map.hasImage(imageOf(s.name))) map.addImage(imageOf(s.name), tagImage(s.name, ratio), { pixelRatio: ratio });
    }
    const data = { type: "FeatureCollection", features: map.__roadNames.filter((s) => s.middle).map((s) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [s.middle.lon, s.middle.lat] }, properties: { tag: imageOf(s.name) },
    })) };
    if (map.getSource(SOURCE)) map.getSource(SOURCE).setData(data);
    else {
      map.addSource(SOURCE, { type: "geojson", data });
      map.addLayer({ id: SOURCE, type: "symbol", source: SOURCE, minzoom: NAMES_ZOOM,
        layout: { "icon-image": ["get", "tag"], "icon-allow-overlap": false, "icon-ignore-placement": false, "symbol-z-order": "source" } });
    }
  };
  put();
  if (!map.__roadNamesWired) {
    map.__roadNamesWired = true;
    map.on("style.load", put);
  }
}
