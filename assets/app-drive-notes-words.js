// An organizer's note in words, and the place on the line nearest a pointer.
// Nothing here touches a page (scripts/plan-tests/app-drive-notes.test.mjs).

import { APPS_2_0 } from "/plan/club-flags.js?v=8";

/// In a note's box until the 2.0 apps, the first to show notes, are out.
export const WHERE = APPS_2_0 ? "" : "Drivers see it on the web, and in the app from version 2.0.";
/// route_note_add's longest note, counted as the server does.
export const LONGEST = 280;
export const lengthOf = (text) => [...String(text ?? "")].length;

/// "Note at mile 17", "Note at Alice’s Restaurant".
export const noteTitle = ({ kind, title }) => `Note at ${kind === "finish" ? "the finish" : /^(Mile|Km) \d+$/.test(title) ? title.toLowerCase() : title}`;

/// Why a note wasn't saved, from rpc()'s refusal.
export function failedWords({ code } = {}) {
  if (code === "sign_in") return "Note not saved. Please sign in again.";
  if (code === "rate_limited") return "Note not saved. Too many notes for now. Try again later.";
  return "Couldn’t save the note. Try again.";
}

/// The place on the line nearest (x, y) within `reach` pixels, or null.
/// `pixels`: the line's points as the map shows them, [[x, y]]; `line`:
/// app-drive-words.js's lineOf. → { lat, lon, meters }. Where a road is driven
/// twice the first time counts, as route_nearest has it.
export function nearestOn(pixels, line, x, y, reach = 14) {
  let best = null, off = reach;
  for (let i = 1; i < pixels.length; i++) {
    const [ax, ay] = pixels[i - 1], [bx, by] = pixels[i], dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy;
    const t = long ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long)) : 0;
    const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    const again = best && line.along[i] - line.along[best.i] > 200; // the way back, a hair nearer or not
    if (d < off - (again ? 0.5 : 0)) { off = d; best = { i, t }; }
  }
  if (!best) return null;
  const { i, t } = best, [a, b] = [line.points[i - 1], line.points[i]];
  return { lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t, meters: line.along[i - 1] + (line.along[i] - line.along[i - 1]) * t };
}
