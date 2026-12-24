// The way the route is driven, on the planner's map (Chris, 12/23): small
// white arrows along the line, and where one road is driven both ways, two
// lines side by side once zoomed in, each on the side it's driven on.
// Pure parts for the tests (scripts/plan-tests/route-direction.test.mjs).

// ── which side of the road ───────────────────────────────────────────

/// Where they drive on the left: boxes [west, south, east, north], and rough
/// outlines where a neighbour drives on the right. Drawn by hand, so a few
/// miles out along a land border; small islands not listed count as right.
const LEFT = [
  // The UK (with the Isle of Man) and Ireland; the Channel Islands; Malta; Cyprus.
  [[-11, 49.7], [-6.5, 49.7], [-3, 49.95], [0, 50.4], [1.35, 50.95], [1.55, 51.15], [2.2, 52.5], [2.2, 54], [0, 56], [0, 61.2], [-11, 61.2]],
  [-2.75, 49.1, -1.98, 49.75], [14.1, 35.75, 14.65, 36.15], [32.2, 34.5, 34.65, 35.75],
  // Australia; New Zealand; Papua New Guinea and the Solomons; Fiji.
  [112, -44, 154.5, -9.1], [166, -47.6, 179, -34], [140.8, -12, 163, -0.8], [176.8, -19.3, 180, -16],
  // Japan; Hong Kong and Macau.
  [[122.6, 23.5], [146, 23.5], [146, 45.7], [141, 45.7], [138.5, 40], [131, 36], [129.2, 34.85], [128, 33.5], [126, 30], [122.6, 25.5]],
  [113.83, 22.15, 114.4, 22.51], [113.52, 22.1, 113.61, 22.22],
  // Indonesia; Borneo; Thailand, Malaysia and Singapore.
  [95, -11.2, 141, 4.5], [108.5, -4.5, 119.3, 7.4],
  [[95, 4.4], [95, 6.2], [98, 7], [98.6, 10], [99.6, 11.8], [98.2, 15.2], [98.7, 16.5], [97.4, 18.3], [97.7, 19.6], [100, 20.4], [101.2, 19.5], [101.1, 17.6], [102.1, 18.1], [102.6, 17.93], [103.3, 18.4], [104, 18.3], [104.75, 16.4], [105.6, 15.2], [105.1, 14.3], [103, 14.3], [102.5, 13.6], [102.9, 11.7], [102.5, 10], [104.6, 6], [104.8, 4.4]],
  // India, Pakistan, Nepal, Bhutan, Bangladesh, Sri Lanka and the Maldives.
  [[61.6, 25], [63.2, 27.2], [60.9, 29.8], [66.3, 29.9], [66.7, 31.2], [69.3, 31.9], [70.3, 33.4], [71.1, 34.1], [71.6, 36.4], [74.8, 37], [77.8, 35.5], [79, 32.5], [81, 30.2], [86, 28], [88.1, 27.9], [88.9, 27.3], [89.5, 28.2], [91.7, 27.8], [95, 29.2], [97.2, 28.2], [95.2, 26.6], [94.6, 24.5], [93.3, 24], [93.2, 22.2], [92.3, 20.6], [82.5, 6], [74, -1], [72, -1], [72, 8], [66, 22.5]],
  // Southern Africa up to Kenya and Uganda; Mauritius.
  [[11.7, -17.3], [23.4, -17.6], [22, -16.2], [22, -13], [24, -13], [24, -11], [27.2, -12], [29.8, -13.4], [28.4, -11.9], [28.7, -8.5], [30.8, -8.3], [29.4, -6], [29.4, -4.4], [30.8, -3.3], [30.5, -1.1], [29.6, -1.3], [29.7, 0.8], [31.3, 2.1], [30.8, 2.7], [30.8, 3.5], [36, 4.45], [38, 3.6], [41.2, 3.9], [41, -0.8], [41.6, -1.7], [41.5, -16], [36, -27], [33, -30], [20, -36], [17, -34], [14, -26]],
  [57.3, -20.6, 57.9, -19.9],
  // The Bahamas; Jamaica; Cayman; the Virgin Islands, the US ones too; Antigua and St Kitts.
  [-79.35, 23.4, -74, 27.4], [-75.4, 20.85, -71, 23.9], [-78.5, 17.6, -76.1, 18.6], [-81.5, 19.2, -79.7, 19.8], [-65.1, 17.6, -64.2, 18.8], [-62.9, 16.65, -61.6, 17.8],
  // Dominica; St Lucia to Grenada; Barbados; Trinidad and Tobago; Bermuda; Guyana and Suriname.
  [-61.5, 15.2, -61.2, 15.65], [-61.9, 11.9, -60.85, 14.12], [-59.7, 13, -59.4, 13.4], [-61.8, 10, -60.4, 11.4], [-64.9, 32.2, -64.6, 32.4],
  [[-60, 8.6], [-61.4, 5.9], [-60, 5], [-59.9, 2], [-58.8, 1.2], [-56.5, 1.9], [-54.6, 2.3], [-54, 3.6], [-54.4, 5], [-54, 5.9], [-57, 6.1]],
];

function inside([x, y], place) {
  if (!Array.isArray(place[0])) return x >= place[0] && x <= place[2] && y >= place[1] && y <= place[3];
  let within = false;
  for (let i = 0, j = place.length - 1; i < place.length; j = i++) {
    const [ax, ay] = place[i], [bx, by] = place[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  }
  return within;
}

/// The side they drive on at [lon, lat]: 1 the right, -1 the left.
export const sideAt = (at) => (LEFT.some((place) => inside(at, place)) ? -1 : 1);

// ── where a road is driven both ways ─────────────────────────────────

/// Metres. The line is looked at every STEP; NEAR is how far off the way back
/// may run (a divided road's other half), SAME how far off it's still the
/// same strip of road; shorter than LEAST isn't worth two lines, and a break
/// under GAP doesn't end them.
const STEP = 20, NEAR = 25, SAME = 8, LEAST = 60, GAP = 150;
/// Within this far along, the way back a little apart is a switchback's other
/// leg, not the same road.
const BEND = 300;
/// Heading the other way: more than 150° apart.
const OPPOSITE = -0.87;
const CELL = NEAR + STEP + 3;

/// The line in metres from its first point.
function flat(line) {
  const kx = 111320 * Math.cos((line[0][1] * Math.PI) / 180), ky = 110540;
  return { to: ([lon, lat]) => [(lon - line[0][0]) * kx, (lat - line[0][1]) * ky], back: ([x, y]) => [line[0][0] + x / kx, line[0][1] + y / ky] };
}

/// The line cut where it starts or stops being driven the other way too:
/// [{ both, line }] in order, each starting where the last ended.
export function bothWays(line, side = 1) {
  const points = (line || []).filter((c, i) => !i || c[0] !== line[i - 1][0] || c[1] !== line[i - 1][1]);
  if (points.length < 2) return [];
  const { to } = flat(points);
  // The steps: where each starts, its heading, how far along, and its segment.
  const X = [], Y = [], ux = [], uy = [], long = [], at = [], of = [], share = [];
  let along = 0;
  for (let s = 1, a = to(points[0]); s < points.length; s++) {
    const b = to(points[s]), dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1e-6, n = Math.ceil(m / STEP);
    for (let k = 0; k < n; k++) {
      X.push(a[0] + (dx * k) / n); Y.push(a[1] + (dy * k) / n); ux.push(dx / m); uy.push(dy / m);
      long.push(m / n); at.push(along + (m * k) / n); of.push(s); share.push(k / n);
    }
    along += m;
    a = b;
  }
  const n = X.length;
  at.push(along);
  const cells = new Map(), cell = (x, y) => Math.floor(x / CELL) * 0x4000000 + Math.floor(y / CELL);
  for (let i = 0; i < n; i++) {
    const key = cell(X[i], Y[i]), there = cells.get(key);
    if (there) there.push(i); else cells.set(key, [i]);
  }
  const comesBack = (i, x, y, there) => there.some((j) => {
    if (ux[i] * ux[j] + uy[i] * uy[j] > OPPOSITE) return false;
    // Beside it, not past its end, where the two part.
    const t = (x - X[j]) * ux[j] + (y - Y[j]) * uy[j];
    if (t < -SAME / 2 || t > long[j] + SAME / 2) return false;
    const dx = X[j] + ux[j] * t - x, dy = Y[j] + uy[j] * t - y, off = Math.hypot(dx, dy);
    if (off <= SAME) return true;
    // Apart: only a divided road's other half, over on the oncoming side.
    return off <= NEAR && Math.abs(at[i] - at[j]) > BEND && side * (ux[i] * dy - uy[i] * dx) > 0;
  });
  const both = [];
  for (let i = 0; i < n; i++) {
    const x = X[i] + (ux[i] * long[i]) / 2, y = Y[i] + (uy[i] * long[i]) / 2;
    let hit = false;
    for (let a = -1; a <= 1 && !hit; a++) for (let b = -1; b <= 1 && !hit; b++) {
      const there = cells.get(cell(x + a * CELL, y + b * CELL));
      hit = !!there && comesBack(i, x, y, there);
    }
    both.push(hit);
  }
  // Short breaks closed, then short stretches dropped.
  const settle = (value, least) => {
    for (let i = 0, j; i < n; i = j) {
      for (j = i; j < n && both[j] === both[i]; ) j++;
      if (both[i] === value && at[j] - at[i] < least && (value || (i > 0 && j < n))) both.fill(!value, i, j);
    }
  };
  settle(false, GAP);
  settle(true, LEAST);
  const parts = [{ both: both[0], line: [points[0]] }];
  for (let i = 0; i < n; i++) {
    if (i && both[i] !== both[i - 1]) {
      const a = points[of[i] - 1], b = points[of[i]], t = share[i];
      const cut = t ? [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] : a;
      if (t) parts.at(-1).line.push(cut);
      parts.push({ both: both[i], line: [cut] });
    }
    if (i === n - 1 || of[i + 1] !== of[i]) parts.at(-1).line.push(points[of[i]]);
  }
  return parts;
}

/// Metres: the little curve that joins the two lines where the route turns
/// round. The offset does the rest: much wider and it bulges, close in.
const ROUND = 1;

/// The line with each about-turn on the spot made a small half circle, so the
/// lines either side of it join up instead of ending in two loose ends.
export function rounded(line, side = 1) {
  if (line.length < 3) return line;
  const { to, back } = flat(line), P = line.map(to), out = [line[0]];
  const apart = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 1; i < P.length - 1; i++) {
    const [a, p, b] = [P[i - 1], P[i], P[i + 1]], da = apart(a, p), db = apart(p, b);
    const u = [(p[0] - a[0]) / da, (p[1] - a[1]) / da], v = [(b[0] - p[0]) / db, (b[1] - p[1]) / db];
    if (!(u[0] * v[0] + u[1] * v[1] < OPPOSITE)) { out.push(line[i]); continue; }
    const r = Math.min(ROUND, da / 3, db / 3), right = [u[1] * side, -u[0] * side], c = [p[0] - u[0] * r, p[1] - u[1] * r];
    // Three points: the map's own round corners do the rest, and more tore the inside of it at zoom 16 and 17.
    for (const q of [0, Math.PI / 2, Math.PI]) {
      const w = Math.cos(q) * r, f = Math.sin(q) * r;
      out.push(back([c[0] + right[0] * w + u[0] * f, c[1] + right[1] * w + u[1] * f]));
    }
  }
  out.push(line.at(-1));
  return out;
}

// ── on the map ───────────────────────────────────────────────────────

/// How far to the side each of the two lines is, in pixels by zoom: none far
/// out, a clear pair from about a town's width in, half a lane at the closest.
const ASIDE = [[12.5, 0], [14, 5.6], [17, 7], [19, 14], [21, 40]];
const between = (stops, zoom) => {
  const i = stops.findIndex(([z]) => z >= zoom);
  if (i <= 0) return stops.at(i)[1];
  const [[za, a], [zb, b]] = [stops[i - 1], stops[i]];
  return a + ((b - a) * (zoom - za)) / (zb - za);
};
const byZoom = (stops, value = (v) => v) => ["interpolate", ["linear"], ["zoom"], ...stops.flatMap(([z, v]) => [z, value(v)])];

/// The same at one zoom, in pixels: the turn drawn over it (preview-turns.js).
export const asideAt = (zoom, factor = 1) => between(ASIDE, zoom) * factor;
/// `line-offset` for the route's layers. `factor`: 1 for your own route's line, more for a wider one.
export const sideBy = (factor = 1) => byZoom(ASIDE, (px) => ["*", ["get", "side"], px * factor]);

const ARROW = "route-arrow";
/// A small white chevron, its middle on the line: 10 px square on screen.
function arrowImage(ratio) {
  const canvas = document.createElement("canvas"), k = (10.4 * ratio) / 48;
  canvas.width = canvas.height = Math.round(10.4 * ratio);
  const c = canvas.getContext("2d");
  c.scale(k, k);
  c.strokeStyle = "#fff";
  c.lineWidth = 8;
  c.lineCap = c.lineJoin = "round";
  c.beginPath();
  c.moveTo(18, 14);
  c.lineTo(29, 24);
  c.lineTo(18, 34);
  c.stroke();
  return c.getImageData(0, 0, canvas.width, canvas.height);
}

/// The arrows' layers over the route's line, under `before`. `sizes`: the
/// arrow's size by zoom; `factor`: as sideBy's.
export function addArrows(map, { source, before, sizes, factor = 1 }) {
  const ratio = 2 * Math.min(2, Math.max(1, Math.ceil(window.devicePixelRatio || 1)));
  if (!map.hasImage(ARROW)) map.addImage(ARROW, arrowImage(ratio), { pixelRatio: ratio });
  const layer = (id, more, layout) => map.addLayer({
    id, type: "symbol", source, ...more,
    layout: {
      "symbol-placement": "line", "symbol-spacing": ["interpolate", ["linear"], ["zoom"], 10, 90, 14, 60],
      "icon-image": ARROW, "icon-rotation-alignment": "map", "icon-keep-upright": false,
      "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-padding": 0, ...layout,
    },
  }, before);
  layer("route-arrows", { filter: ["all", ["get", "routed"], ["==", ["get", "side"], 0]] }, { "icon-size": byZoom(sizes) });
  // A pair's, once its lines are apart. An icon's offset is set once for each
  // whole zoom, in icon sizes, and the line's grows all the way through it:
  // so a layer a zoom, the arrow growing just enough to stay on its line.
  for (let z = 14; z <= 21; z++) {
    const px = (zoom) => between(ASIDE, Math.min(zoom, 21)) * factor;
    const offset = px(z + 0.5) / between(sizes, Math.min(z + 0.5, sizes.at(-1)[0]));
    layer(`route-arrows-${z}`, { minzoom: z, ...(z < 21 ? { maxzoom: z + 1 } : {}), filter: ["in", ["get", "side"], ["literal", [1, -1]]] }, {
      "icon-size": byZoom([[z, px(z) / offset], [z + 1, px(z + 1) / offset]]),
      "icon-offset": ["case", ["==", ["get", "side"], 1], ["literal", [0, offset]], ["literal", [0, -offset]]],
    });
  }
}

const last = new WeakMap(); // map source → the line it's showing

/// The route's line in its source: with its road (`routed`), split where it's
/// driven both ways, and arrows; without, as it is, and no arrows.
/// The same line again costs nothing.
export function drawLine(source, line, routed) {
  if (routed && last.get(source) === line) return;
  last.set(source, routed ? line : null);
  const side = routed ? sideAt(line[0]) : 1;
  const parts = routed ? bothWays(line, side) : line.length >= 2 ? [{ line }] : [];
  source.setData({ type: "FeatureCollection", features: parts.map((p) => ({
    type: "Feature", properties: { side: p.both ? side : 0, routed },
    geometry: { type: "LineString", coordinates: p.both ? rounded(p.line, side) : p.line },
  })) });
}
