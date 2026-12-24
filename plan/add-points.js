// Adding waypoints (Chris, 12/23; the "Adding waypoints" boards): the + on the
// line between two rows, the dot on the route's line, and "Which way?" where a
// road is driven twice. plan.js has the route, the field in the gap and the
// menus; slots.js says where a point goes and the words for it.
// Pure parts for the tests (scripts/plan-tests/add-points.test.mjs).
import { asideAt, bothWays, sideAt } from "./route-direction.js?v=1";
import { meters, slotAt } from "./slots.js?v=5";

/// The menus' icons, as the boards draw them.
const LINES = {
  before: "M12 20V5M6 11l6-6 6 6", after: "M12 4v15M6 13l6 6 6-6", note: "M4 20l1-4L16.5 4.5l3 3L8 19z",
  remove: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 10.5v5.5M14 10.5v5.5",
  plus: "M12 5v14M5 12h14", close: "M6 6l12 12M18 6L6 18",
};
export const icon = (name, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${LINES[name]}"/></svg>`;

// ── a gap ────────────────────────────────────────────────────────────

/// Where the gap between `prev` and `next` is now, as an index in the
/// waypoints, or -1. `keys`: the route's points in order, the start first and
/// the finish last. One of the two gone, it's beside the other; both there but
/// apart (one was moved, or a point went in between), there's no such gap.
export function gapNow(keys, { prev, next }) {
  const i = keys.indexOf(prev), j = keys.indexOf(next);
  if (i >= 0 && j >= 0) return j === i + 1 ? i : -1;
  return i >= 0 ? i : Math.max(-1, j - 1);
}

// ── the line as it's drawn ───────────────────────────────────────────

/// How near the pointer comes to the line as it's drawn, in pixels: the route
/// preview's reach (app-drive-notes-words.js nearestOn). LEAVE: and how far it
/// goes before the dot does, so it doesn't flicker at the edge.
const NEAR = 14, LEAVE = 15;
/// Two passes this alike in pixels: the one it's on already, or the first.
const HAIR = 3;
/// The map's tiles are 512 px: metres a pixel at a latitude and zoom.
export const metresPerPixel = (zoom, lat) => (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

/// Where [lon, lat] is on the whole world's map, 0 to 1 across and down.
const worldX = (lon) => lon / 360 + 0.5;
const worldY = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

/// Which way the drawn line is off the road at a corner, going `u` then `v`
/// (1 long each, down the screen), for each pixel it's to the side: one place
/// inside the corner, and round it outside (a U-turn's end too), as the map
/// draws it.
function corner([ux, uy], [vx, vy], side) {
  const along = ux * vx + uy * vy, turn = ux * vy - uy * vx;
  const a = [-uy * side, ux * side], b = [-vy * side, vx * side];
  if (along > 0.95 || (turn * side > 0 && along > -0.87)) {
    const k = 1 / Math.max(0.5, 1 + along);
    return [[(a[0] + b[0]) * k, (a[1] + b[1]) * k]];
  }
  const long = Math.hypot(a[0] + b[0], a[1] + b[1]);
  return [a, along < -0.87 ? [ux, uy] : [(a[0] + b[0]) / long, (a[1] + b[1]) / long], b];
}

/// The line as it's drawn (route-direction.js: two where it's driven both ways),
/// measured once and kept as long as the line is: the pointer asks on every
/// move. X, Y: its points on the world's map; NX, NY: how far to the side each is
/// drawn, for each pixel; along: metres.
const drawings = new WeakMap();
function drawingOf(line) {
  let road = drawings.get(line);
  if (road) return road;
  const X = [], Y = [], NX = [], NY = [], along = [], side = sideAt(line[0]);
  let far = 0;
  for (const part of bothWays(line, side)) {
    const at = part.line, x = at.map(([lon]) => worldX(lon)), y = at.map(([, lat]) => worldY(lat));
    const way = at.slice(1).map((_, i) => { const dx = x[i + 1] - x[i], dy = y[i + 1] - y[i], d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; });
    at.forEach(([lon, lat], i) => {
      if (i) far += meters({ lon: at[i - 1][0], lat: at[i - 1][1] }, { lon, lat });
      const into = way[i - 1] || way[i], out = way[i] || into;
      for (const [nx, ny] of part.both && into ? corner(into, out, side) : [[0, 0]]) { X.push(x[i]); Y.push(y[i]); NX.push(nx); NY.push(ny); along.push(far); }
    });
  }
  const flat = (all) => Float64Array.from(all);
  road = { X: flat(X), Y: flat(Y), NX: flat(NX), NY: flat(NY), along: flat(along), off: new Float64Array(Math.max(0, X.length - 1)), share: new Float64Array(Math.max(0, X.length - 1)) };
  drawings.set(line, road);
  return road;
}

/// The place on the drawn line nearest `p` ({ lat, lon }) within `reach` pixels,
/// or null. `last`: { along, moved }, where it was and how many pixels the
/// pointer has gone since: beside two passes as near, it stays on its own.
/// → { slot (slots.js slotAt), aside: [x, y] px from the road to where it's drawn }
export function drawnUnder(route, p, zoom, factor = 1, { reach = NEAR, last = null } = {}) {
  if (!(route?.line?.length > 1)) return null;
  const { X, Y, NX, NY, along, off, share } = drawingOf(route.line), n = off.length;
  const size = 512 * 2 ** zoom, aside = asideAt(zoom, factor), px = worldX(p.lon), py = worldY(p.lat);
  let least = Infinity, bx = 0, by = 0;
  for (let i = 0; i <= n; i++) {
    const ax = bx, ay = by;
    bx = (X[i] - px) * size + NX[i] * aside;
    by = (Y[i] - py) * size + NY[i] * aside;
    if (!i) continue;
    const dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy, t = long ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / long)) : 0;
    share[i - 1] = t;
    off[i - 1] = Math.hypot(ax + dx * t, ay + dy * t);
    if (off[i - 1] < least) least = off[i - 1];
  }
  if (!(least <= reach)) return null;
  let s = -1;
  if (last) {
    // As far along as the pointer can have taken it.
    const far = (last.moved * 3 + 10) * metresPerPixel(zoom, p.lat), own = (i) => along[i + 1] >= last.along - far && along[i] <= last.along + far;
    let best = least + HAIR, gone = Infinity;
    for (let i = 0; i < n; i++) if (off[i] < best && own(i)) best = off[i];
    for (let i = 0; i < n; i++) {
      if (off[i] > best + 0.5 || off[i] > least + HAIR || !own(i)) continue;
      const by = Math.abs(along[i] + (along[i + 1] - along[i]) * share[i] - last.along);
      if (by < gone) { gone = by; s = i; }
    }
  }
  if (s < 0) s = off.findIndex((d) => d <= least + 0.5);
  // The nearest of that pass.
  while (s + 1 < n && off[s + 1] <= off[s]) s++;
  while (s && off[s - 1] < off[s]) s--;
  const t = share[s], mix = (all) => all[s] + (all[s + 1] - all[s]) * t, y = mix(Y);
  const at = [(mix(X) - 0.5) * 360, (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90];
  return { slot: slotAt(route, mix(along), at), aside: [mix(NX) * aside, mix(NY) * aside] };
}

// ── the + between two rows ───────────────────────────────────────────

/// One + for the whole list, on the line nearest the pointer. It isn't inside
/// the list's scroll box, which would cut it in half at its edges. For the
/// keyboard it's one Tab stop after the list: Up and Down take it from line to
/// line, Enter opens the field there.
/// `h`: { el, list, scroll, allowed(), count() the waypoints, words(index), open(index, low, keys) }
/// → { sync() after the list is drawn or something hides it, focus(index) }
export function initGapPlus({ el, list, scroll, allowed, count, words, open }) {
  const box = el("div", "gap-add");
  const button = el("button", "gap-plus");
  button.type = "button";
  button.innerHTML = icon("plus", 16);
  const rule = el("span", "gap-line");
  rule.setAttribute("aria-hidden", "true");
  box.append(rule, button);
  box.hidden = true;
  list.after(box);
  let pointer = null; // its height in the window, over the list
  let on = null; // the line it's on

  /// Each line between two rows: { li, the row under it; index; low, under the add
  /// row; taken, the open field's own or a leg's Add a stop }.
  function lines() {
    const rows = [...list.children], out = [];
    for (let i = 1; i < rows.length; i++) {
      const li = rows[i], over = rows[i - 1];
      out.push({ li, index: li.dataset.role === "waypoint" ? Number(li.dataset.index) : count(), low: over.dataset.role === "add", taken: [li, over].some((r) => r.matches(".between, .leg-add")) });
    }
    return out;
  }
  const hide = () => { on = null; box.classList.remove("on"); };
  function put(line) {
    const r = line.li.getBoundingClientRect(), view = scroll.getBoundingClientRect(), whole = list.getBoundingClientRect();
    if (r.top < view.top || r.top > view.bottom) return hide();
    // Over the marks, in the same place on every line: a club day's rows with a
    // time have theirs further in, over the words of the row above.
    const marks = [...list.querySelectorAll(":scope > li > .badge:not(.new)")].map((b) => b.getBoundingClientRect()).filter((b) => b.width);
    const middle = marks.length ? Math.min(...marks.map((b) => b.left + b.width / 2)) : null;
    on = line;
    box.classList.add("on");
    box.style.transform = `translate(${Math.round(whole.left) + list.clientLeft}px, ${Math.round(r.top) - 1}px)`;
    box.style.width = `${list.clientWidth}px`;
    button.style.left = `${middle === null ? 9 : Math.floor(middle - whole.left - list.clientLeft) - 14}px`;
    button.setAttribute("aria-label", `Add a waypoint here. ${words(line.index)}`);
  }
  const free = () => lines().filter((l) => !l.taken);
  const focused = () => document.activeElement === button;
  function place() {
    if (box.hidden) return;
    const all = lines();
    if (pointer !== null) {
      const far = (l) => Math.abs(l.li.getBoundingClientRect().top - pointer);
      const near = all.reduce((a, b) => (a && far(a) <= far(b) ? a : b), null);
      return near && !near.taken ? put(near) : hide();
    }
    const same = focused() && (all.find((l) => !l.taken && l.index === on?.index && l.low === on.low) || free().at(-1));
    return same ? put(same) : hide();
  }
  function sync() {
    box.hidden = !allowed() || !free().length;
    if (box.hidden) { on = null; box.classList.remove("on"); pointer = null; } else place();
  }
  /// To a line for the keyboard, in view.
  function go(line) {
    pointer = null;
    const view = scroll.getBoundingClientRect(), { top } = line.li.getBoundingClientRect();
    if (top < view.top || top > view.bottom) line.li.scrollIntoView({ block: "nearest" });
    put(line);
  }

  list.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    pointer = event.clientY;
    sync();
  });
  const left = (event) => {
    if (event.relatedTarget && (box.contains(event.relatedTarget) || list.contains(event.relatedTarget))) return;
    pointer = null;
    place();
  };
  list.addEventListener("pointerleave", left);
  button.addEventListener("pointerleave", left);
  scroll.addEventListener("scroll", place, { passive: true });
  addEventListener("resize", place);
  // Come to from a row, the line nearest it; from past the list, the last one in
  // view. The list stays where it was scrolled.
  button.addEventListener("focus", (event) => {
    const all = free();
    if (on || !all.length) return;
    const from = event.relatedTarget, row = [...list.children].find((li) => li.contains(from));
    const view = scroll.getBoundingClientRect(), seen = all.filter((l) => { const { top } = l.li.getBoundingClientRect(); return top >= view.top && top <= view.bottom; });
    go(row ? all.find((l) => l.li === row.nextElementSibling) || all.findLast((l) => l.li === row) || all.at(-1) : (from ? seen.at(-1) : seen[0]) || all[0]);
  });
  button.addEventListener("blur", () => { if (pointer === null) hide(); });
  button.addEventListener("keydown", (event) => {
    const all = free(), at = all.findIndex((l) => l.li === on?.li);
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (all[to]) go(all[to]);
  });
  button.addEventListener("click", (event) => { if (on) open(on.index, on.low, event.detail === 0); });
  return {
    sync,
    /// → whether it's there to be on.
    focus: (index) => {
      sync();
      const line = free().find((l) => l.index === index);
      if (box.hidden || !line) return false;
      go(line);
      button.focus({ preventScroll: true });
      return true;
    },
  };
}

// ── the dot on the line ──────────────────────────────────────────────

/// Less than this is a click, as the map counts one.
const STILL = 3;

/// The dot on the route's line by the pointer, and what it says: it slides along
/// the line, always at the nearest place on it. A click there or a drag adds a
/// waypoint; a right-click (a Mac's ctrl-click) asks for the map's menu there.
/// `h`: { el, map, holder, factor, route(), allowed(), asks() whether a
/// right-click opens the menu, words(slot), hold(index) what says which gap a
/// drag began in, drop(held, { lat, lon }), menu({ slot, x, y, aside }) }
/// → { shown, dropped, asked, take() the slot under a click and the dot gone, hide() }
export function initLineDot({ el, map, holder, factor, route, allowed, asks, words, hold, drop, menu }) {
  const dot = el("span", "line-dot"), tip = el("div", "line-tip"), place = el("b"), box = map.getContainer(), canvas = map.getCanvas();
  dot.setAttribute("aria-hidden", "true");
  tip.setAttribute("role", "tooltip");
  tip.append(place, el("span", "", "Drag or click to add a waypoint"));
  dot.hidden = tip.hidden = true;
  holder.append(dot, tip);
  let on = null; // { slot, aside, x, y of the pointer }
  let grab = null; // { held, x, y, moved }
  let dropped = 0; // when a drag ended: a click that follows it isn't one
  let asked = 0; // when a right-click did: some browsers send a ctrl-click's click too
  // A finger's tap sends the mouse's events after it: not a pointer that points.
  let mouse = false;
  for (const type of ["pointermove", "pointerdown"]) box.addEventListener(type, (event) => { mouse = event.pointerType === "mouse"; }, true);

  const put = (node, x, y) => { node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; };
  function hide() {
    if (grab) return;
    on = null;
    dot.hidden = tip.hidden = true;
    box.classList.remove("on-line");
  }
  /// The place on the line by a mouse's event, or null.
  function by({ clientX, clientY }) {
    const r = box.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top, at = map.unproject([x, y]);
    const last = on && { along: on.slot.along, moved: Math.hypot(x - on.x, y - on.y) };
    const found = drawnUnder(route(), { lat: at.lat, lon: at.lng }, map.getZoom(), factor, { last, reach: on ? LEAVE : NEAR });
    return found && { ...found, x, y };
  }
  /// Where it's drawn, in the map's box.
  const spot = ({ slot, aside }) => { const { x, y } = map.project(slot.at); return [x + aside[0], y + aside[1]]; };
  function point(event) {
    if (grab) return;
    const at = mouse && event.target === canvas && allowed() && by(event);
    if (!at) return hide();
    on = at;
    const [x, y] = spot(at);
    dot.hidden = tip.hidden = false;
    box.classList.add("on-line");
    put(dot, x, y);
    const said = words(at.slot);
    if (place.textContent !== said) place.textContent = said;
    const wide = tip.offsetWidth, tall = tip.offsetHeight;
    put(tip, x + 25 + wide <= box.clientWidth - 8 ? x + 25 : x - 25 - wide, Math.max(8, Math.min(y - 28, box.clientHeight - tall - 8)));
  }
  function end(event) {
    const { held, moved } = grab;
    grab = null;
    dot.classList.remove("held");
    for (const [type, fn] of [["mousemove", move], ["mouseup", up], ["keydown", key], ["blur", away]]) removeEventListener(type, fn, true);
    if (!moved) return; // the map's own click takes it from here
    hide();
    dropped = Date.now();
    // Let go over the panel, or off the page: nothing's added.
    if (event?.type !== "mouseup" || !map.getCanvasContainer().contains(event.target)) return;
    const r = box.getBoundingClientRect(), at = map.unproject([event.clientX - r.left, event.clientY - r.top]);
    drop(held, { lat: at.lat, lon: at.lng });
  }
  function move(event) {
    if (!grab.moved && Math.hypot(event.clientX - grab.x, event.clientY - grab.y) < STILL) return;
    grab.moved = true;
    dot.classList.add("held");
    tip.hidden = true;
    const r = box.getBoundingClientRect();
    put(dot, event.clientX - r.left, event.clientY - r.top);
  }
  const up = (event) => end(event);
  // The page's own: a field left for the map says it too.
  const away = (event) => { if (event.target === window) end(); };
  const key = (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    grab.moved = true;
    end();
  };
  map.on("mousemove", (event) => { if (event.originalEvent.buttons) hide(); else point(event.originalEvent); });
  map.on("mouseout", hide);
  map.on("movestart", hide);
  map.on("mousedown", (event) => {
    const { button, ctrlKey, clientX: x, clientY: y } = event.originalEvent;
    if (button || ctrlKey) return;
    // Pressed again where it was, or under a menu since closed.
    if (!on) point(event.originalEvent);
    if (!on) return;
    event.preventDefault(); // the map stays where it is
    grab = { held: hold(on.slot.index), x, y, moved: false };
    for (const [type, fn] of [["mousemove", move], ["mouseup", up], ["keydown", key], ["blur", away]]) addEventListener(type, fn, true);
  });
  // (MapLibre already keeps the browser's own menu off the map; this doesn't count on it.)
  canvas.addEventListener("contextmenu", (event) => {
    const at = !grab && mouse && asks() && by(event);
    if (!at) return;
    event.preventDefault();
    asked = Date.now();
    const [x, y] = spot(at);
    menu({ slot: at.slot, aside: at.aside, x: Math.round(x), y: Math.round(y) });
  });
  return {
    get shown() { return !!on; },
    get dropped() { return Date.now() - dropped < 300; },
    get asked() { return Date.now() - asked < 1000; },
    take: () => { const slot = on?.slot || null; hide(); return slot; },
    hide,
  };
}

// ── a road driven twice ──────────────────────────────────────────────

/// "You drive this road twice. Which way?" and its switch. `words`:
/// slots.js waysWords; `on`: the one chosen; `times`: how often they pass.
/// → { node, step(by) } (the arrows on the menu's own rows)
export function wayChoice({ el, words, on, times, pick }) {
  const node = el("div", "ways");
  const laps = words.every((w) => w.way === words[0].way);
  const ask = el("p", "", `You drive this road ${times === 2 ? "twice" : `${times} times`}. Which ${laps ? "time" : "way"}?`);
  ask.id = "ways-ask";
  const seg = el("div", "ways-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-labelledby", ask.id);
  const choose = (i, focus = false) => {
    on = (i + words.length) % words.length;
    [...seg.children].forEach((b, n) => { b.setAttribute("aria-checked", String(n === on)); b.tabIndex = n === on ? 0 : -1; });
    if (focus) seg.children[on].focus();
    pick(on);
  };
  words.forEach(({ way, mile }, i) => {
    const b = el("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.append(el("b", "", way), " ", el("span", "", mile));
    b.addEventListener("click", () => choose(i));
    seg.append(b);
  });
  seg.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    choose(on + by, true);
  });
  node.append(ask, seg);
  choose(on);
  return { node, step: (by) => choose(on + by) };
}
