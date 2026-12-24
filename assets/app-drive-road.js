// A road's curves as the apps measure them (RoadCurvature): 20 m steps in
// classes A to F, a profile of 120 pieces and its twisty stretches. The same
// sums as scripts/drives/route_profile.js, which the plain route page and the
// map worker carry; scripts/plan-tests/app-drive-words.test.mjs holds the two
// together. `points` are [lat, lon].
const CURVE_STEP = 20, CURVE_WINDOW = 2, CURVE_ARC = CURVE_STEP * CURVE_WINDOW;
const CURVE_BOUNDS = [3.5, 5.5, 8.5, 14.0, 28.0];
const MAX_BEND_DEGREES = 75, MAX_GAP_METERS = 1000, MAX_CURVE_METERS = 3000000;
const PROFILE_TOP = 2.2, TWISTY_LEVEL = 0.6;
const rad = Math.PI / 180;

function distance(a, b) {
  const lat1 = a[0] * rad, lat2 = b[0] * rad, dlat = lat2 - lat1, dlon = (b[1] - a[1]) * rad;
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function bearing(a, b) {
  const lat1 = a[0] * rad, lat2 = b[0] * rad, dlon = (b[1] - a[1]) * rad;
  const y = Math.sin(dlon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dlon);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
function angleDelta(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}
function runs(path) {
  const out = [];
  let current = [];
  for (const p of path) {
    if (current.length && distance(current[current.length - 1], p) > MAX_GAP_METERS) {
      if (current.length > 1) out.push(current);
      current = [];
    }
    current.push(p);
  }
  if (current.length > 1) out.push(current);
  return out;
}
function resampled(path, step) {
  const out = [path[0]];
  let carried = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], segment = distance(a, b);
    if (segment <= 0) continue;
    let at = step - carried;
    while (at <= segment) {
      const t = at / segment;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      at += step;
    }
    carried = segment - (at - step);
  }
  return out;
}
function cornerDistances(path) {
  const out = [];
  let travelled = 0, previous = null;
  for (let i = 1; i < path.length; i++) {
    const segment = distance(path[i - 1], path[i]);
    if (segment <= 1) { travelled += segment; continue; }
    const heading = bearing(path[i - 1], path[i]);
    if (previous !== null && angleDelta(previous, heading) > MAX_BEND_DEGREES) out.push(travelled);
    previous = heading;
    travelled += segment;
  }
  return out;
}
function walk(path, steps) {
  const points = resampled(path, CURVE_STEP);
  if (points.length <= 2 * CURVE_WINDOW + 1) return;
  const corners = cornerDistances(path);
  let ci = 0;
  for (let i = CURVE_WINDOW; i < points.length - CURVE_WINDOW; i++) {
    const here = i * CURVE_STEP;
    while (ci < corners.length && corners[ci] < here - CURVE_ARC) ci++;
    if (ci < corners.length && corners[ci] <= here + CURVE_ARC) { steps.push(0); continue; }
    const turn = angleDelta(bearing(points[i - CURVE_WINDOW], points[i]), bearing(points[i], points[i + CURVE_WINDOW]));
    if (turn <= 0.01) { steps.push(0); continue; }
    const radiusFeet = CURVE_ARC / (turn * rad) * 3.28084;
    const degree = 5729.58 / radiusFeet;
    steps.push(CURVE_BOUNDS.filter((bound) => degree >= bound).length);
  }
}
function curveSteps(path) {
  const pieces = runs(path);
  let length = 0;
  for (const piece of pieces) for (let i = 1; i < piece.length; i++) length += distance(piece[i - 1], piece[i]);
  if (length < 1000 || length > MAX_CURVE_METERS) return null;
  const steps = [];
  for (const piece of pieces) walk(piece, steps);
  return steps.length ? steps : null;
}
function shares(steps) {
  const out = {};
  "abcdef".split("").forEach((key, k) => {
    out[key] = Math.round(100 * steps.filter((s) => s === k).length / steps.length);
  });
  return out;
}
function curveProfile(steps, pieces = 120) {
  const size = Math.max(1, Math.ceil(steps.length / pieces));
  const means = [];
  for (let s = 0; s < steps.length; s += size) {
    const chunk = steps.slice(s, s + size);
    means.push(chunk.reduce((x, y) => x + y, 0) / chunk.length);
  }
  const sigma = 2, reach = 6, out = [];
  for (let i = 0; i < means.length; i++) {
    let total = 0, weights = 0;
    for (let j = Math.max(0, i - reach); j <= Math.min(means.length - 1, i + reach); j++) {
      const w = Math.exp(-(((j - i) / sigma) ** 2) / 2);
      total += w * means[j];
      weights += w;
    }
    out.push(Math.min(1, total / weights / PROFILE_TOP));
  }
  return out;
}
function twistyStretches(profile) {
  const count = profile.length, found = [];
  if (count < 2) return [];
  let i = 0;
  while (i < count) {
    if (profile[i] < TWISTY_LEVEL) { i++; continue; }
    let end = i;
    while (end < count && profile[end] >= TWISTY_LEVEL) end++;
    if ((end - i) / count >= 0.05) found.push([i / count, end / count]);
    i = end;
  }
  const longest = found.slice().sort((x, y) => (y[1] - y[0]) - (x[1] - x[0])).slice(0, 3);
  return found.filter((s) => longest.includes(s));
}

/// { curves: { a…f in percent }, profile: 0…1 each, stretches: [[from, to]] },
/// or null for a line too short or too long to measure.
export function measureRoad(points) {
  const steps = (points || []).length > 1 ? curveSteps(points) : null;
  if (!steps) return null;
  const profile = curveProfile(steps);
  return { curves: shares(steps), profile, stretches: twistyStretches(profile) };
}
