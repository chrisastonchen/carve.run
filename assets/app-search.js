// Search: the box under a search field (boards SearchRecent, SearchSuggest;
// the whole screen on a phone, PhoneSearchRecent, PhoneSearchSuggest) and
// what it finds, which /search/ shows in full (app-search-page.js). Routes,
// roads and events are found in the browser (app-search-words.js); clubs and
// places are asked for once the typing stops, as the app does.
import { SESSION_KEY, SUPABASE_KEY, SUPABASE_URL, accessToken, store } from "/assets/carve-session.js?v=9a2cb34985";
import { clubMark, draw, html, icon, url } from "/assets/app-ui.js?v=6229a69078";
import { circle, lead } from "/assets/app-cards.js?v=66424f04db";
import { distance, dropSearch, inMiles, keepSearch, line, meters, roads, searched } from "/assets/app-data.js?v=e7a0bda6f4";
import { eventWhen } from "/assets/app-home-words.js?v=8991a62a6c";
import { anchor, knownPlace } from "/assets/app-place.js?v=37c46ea096";
import { linkRpc } from "/assets/club-api.js?v=7bd1db9778";
import { clubSearch } from "/assets/club-search.js?v=21b4a0c1f1";
import { areaHref, isArea } from "/assets/areas.js?v=8c940bdc94";
import { distanceKm, loadEvents, nextOn, pageOf } from "/assets/events.js?v=875a2cf41c";
import { clubLine, findDrives, findEvents, findRoads, index, marked, mix, namesAKind, onRoadCount, parse, sift, words } from "/assets/app-search-words.js?v=9af6719355";

export const address = (q, more = {}) => `/search/?${new URLSearchParams({ q, ...more })}`;
const PAUSE = 300;
export const soon = (promise, ms, instead) => Promise.race([promise, new Promise((done) => setTimeout(done, ms, instead))]);

// ── What's searched ──
/// The routes with every road they're on (the app's own list), else Explore's.
async function catalog() {
  try {
    const r = await fetch("/drives/area.json");
    const { drives } = r.ok ? await r.json() : {};
    if (drives?.length) return drives.map((d) => ({ ...d, feet: d.climbFeet || 0, photo: d.card ? d.card.replace(/^https:\/\/carve\.run(?=\/)/, "") : d.famous ? `/assets/drives/${d.slug}.jpg` : "" }));
  } catch { /* Explore's list, then */ }
  return (await roads()).list;
}
let here = null; // roughly where they are: { lat, lon }
const place = () => (place.asked ||= knownPlace().then((at) => at || anchor()).then((at) => { here = Number.isFinite(at?.lat) ? { lat: at.lat, lon: at.lon } : null; }).catch(() => {}));
let saved = new Map(); // the routes saved: link → its copy
let all = null;
/// Everything found without asking: { drives, events, failed }. Asked for once, again after a failure.
export function load() {
  all ||= Promise.all([
    catalog(), loadEvents(), soon(place(), 400),
    store.get(SESSION_KEY)?.refresh_token ? soon(import("/assets/hearts.js?v=459befcfe4").then((m) => m.hearted()).then((m) => { saved = m; }).catch(() => {}), 400) : null,
  ]).then(([drives, events]) => {
    if (!drives.length) all = null;
    return { drives: index(drives), events: events.filter((e) => nextOn(e)), failed: !drives.length && !events.length };
  });
  return all;
}
/// The routes, roads and events for the words; `near`: a town the place search found.
export function findHere(text, { drives, events }, near = null) {
  const q = parse(text, inMiles());
  return {
    q, routes: findDrives(q, drives, { here, town: near }), roads: findRoads(q, drives, { here }),
    events: findEvents(text, events, { far: here && ((e) => distanceKm(e, here)), start: (e) => nextOn(e)?.start || 0 }), eventsFirst: namesAKind(text),
  };
}
const tenth = (n) => Math.round(n * 10) / 10; // about 11 km, as Home sends it
/// `wanted`: these are still the words (club-search.js).
export async function findClubs(text, limit = 30, wanted) {
  const got = await clubSearch(linkRpc, { p_query: text.slice(0, 80), p_make: null, p_lat: here ? tenth(here.lat) : null, p_lon: here ? tenth(here.lon) : null, p_limit: limit }, wanted);
  return got?.results || [];
}
/// The planner's place search, as the account or with the pass the planner
/// kept for this browser; [] without either (its check runs in the planner).
async function planner(action, body) {
  const token = await accessToken().catch(() => null);
  const kept = store.get("carve.plan.pass");
  const pass = !token && kept?.expires - 60 > Date.now() / 1000 ? kept.pass : null;
  if (!token && !pass) return {};
  const r = await fetch(`${SUPABASE_URL}/functions/v1/planner`, {
    method: "POST", headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}` },
    body: JSON.stringify({ action, ...body, ...(pass ? { pass } : {}) }),
  });
  if (!r.ok) throw new Error("search");
  return r.json();
}
/// Whole words, with where each place is and its `line`; as they're typed, `session` groups the asks and a pick looks it up.
export async function findPlaces(text, session) {
  const query = parse(text, inMiles()).place.slice(0, 120);
  if (query.length < 2) return [];
  return sift((await planner(session ? "search" : "places", { query, ...(session ? { session } : {}), ...(here ? { near: here } : {}) })).places || [], query);
}

// ── What each opens ──
const clubHref = (c) => {
  if (!c.on_carve) return c.slug ? `/clubs/club/?s=${encodeURIComponent(c.slug)}` : "";
  const token = c.share_token || (store.get("carve.menu")?.clubs || []).find((m) => m.id === c.org_id)?.share_token;
  return token ? `/club/${encodeURIComponent(token)}` : `/club/?org=${encodeURIComponent(c.org_id)}`;
};
const picture = (src) => html`<span class="rw-i se-p"><img src="${url(src)}" alt=""></span>`;
const badge = (number) => html`<span class="rw-i se-n${number.length > 2 ? " long" : ""}">${number || icon("plan", 21)}</span>`;
/// Each found thing as a row: { kind, key, href, lead, name, sub, short (the line while typing), place }.
export const ITEM = {
  club: (c) => ({ kind: "Club", key: `club:${c.org_id || c.region_id || c.club_id}`, href: clubHref(c), lead: clubMark(c, 44), name: c.name, sub: clubLine(c), short: c.place || c.club_name }),
  route: ({ drive: d }) => ({ kind: "Route", key: `route:${d.token}`, href: `/drives/${encodeURIComponent(d.slug)}/`, lead: url(d.photo) ? picture(d.photo) : lead("plan"), name: d.name, short: line(saved.has(d.token) && "Saved", distance(meters(d.miles)), !saved.has(d.token) && d.place.split(",")[0]) }),
  road: (r, text) => ({ kind: "Road", key: `road:${r.id}`, href: address(text, { show: "routes", road: r.id }), lead: badge(r.number), name: r.name, sub: line(r.region, onRoadCount(r.drives.length)), short: r.region || onRoadCount(r.drives.length) }),
  event: (e) => { const when = eventWhen(e, nextOn(e)?.start); return { kind: "Event", key: `event:${e.token}`, href: pageOf(e), lead: lead("cal"), name: e.name, sub: line(when, e.venue || e.locality), short: when.split(" · ")[0] }; },
  place: (p) => ({ kind: "Place", key: `place:${p.id || `${p.lat},${p.lon}`}`, href: areaHref(p) || "/plan/", lead: lead("pin"), name: p.name, sub: p.line, short: p.line, place: p }),
};
/// A state or a town opens Explore's map on it (areas.js); any other place
/// the planner, as where to go, as an event's "Plan" does.
/// One not looked up yet is; failing that, the planner searches for its name.
async function openPlace(p, session) {
  let to = Number.isFinite(p.lat) ? p : null;
  if (!to) to = { ...(await soon(planner("place", { id: p.id, session }).catch(() => null), 5000, null))?.place, name: p.name };
  const around = isArea(p) && areaHref({ ...p, ...to });
  if (around) { location.href = around; return; }
  if (!Number.isFinite(to.lat)) to = line(p.name, p.address).replace(" · ", ", ");
  else to = { name: to.name, lat: to.lat, lon: to.lon };
  try { sessionStorage.setItem("carve.plan.handoff", JSON.stringify({ kind: "stops", to, at: Date.now() })); } catch { /* it opens empty */ }
  location.href = "/plan/";
}
/// A press on a result in `root`: the words are kept in Recent; `places`: key → place.
export function wireOpens(root, text, places, session = () => null) {
  root.addEventListener("click", (e) => {
    const link = e.target.closest?.("a[data-key], .dc a");
    if (!link) return;
    keepSearch(text());
    const p = places.get(link.dataset.key);
    if (!p || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openPlace(p, session());
  });
}

// ── The box under the field ──
const row = (i, typed) => html`<a class="rw se-r" href="${i.href}" data-key="${i.key}">${i.lead}<span class="rw-m"><span class="se-w">${marked(i.name, typed).map(([t, on]) => (on ? html`<b>${t}</b>` : t))}</span>${i.short ? html`<span class="rw-s">${i.short}</span>` : ""}</span><span class="se-k">${i.kind}</span></a>`;
const recents = (list) => html`<div class="se-h"><h2>Recent</h2><button type="button" class="more" data-clear>Clear all</button></div>${list.map((q) => html`<div class="se-q"><a href="${address(q)}" data-again="${q}">${icon("clock", 20)}<span>${q}</span></a><button type="button" data-drop="${q}" aria-label="Remove ${q}">${icon("x", 16)}</button></div>`)}`;
const seeAll = (typed) => html`<a class="se-all" href="${address(typed)}" data-all><span>${icon("search", 20)}</span>See all results for “${typed}”</a>`;
const phone = () => matchMedia("(max-width: 767px)").matches;
const visit = (q) => { location.href = address(q); };

/// `box` holds the field (app-cards.js search). `go(words)`: Enter, See all and a recent search.
export function wireSearch(box, go = visit) {
  if (!document.querySelector('link[href^="/assets/app-search.css?v=ac72b9a7c2"]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/assets/app-search.css?v=ac72b9a7c2";
    document.head.append(css);
  }
  const input = box.querySelector("input");
  const panel = document.createElement("div");
  panel.className = "se-box";
  panel.hidden = true;
  box.classList.add("se");
  box.append(panel);
  box.insertAdjacentHTML("afterbegin", String(circle("left", "Back", html`data-back`)));
  const back = box.querySelector("[data-back]");
  Object.entries({ id: "se-box", role: "dialog", "aria-label": "Suggestions" }).forEach(([k, v]) => panel.setAttribute(k, v));
  Object.entries({ role: "combobox", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": "se-box" }).forEach(([k, v]) => input.setAttribute(k, v));

  let turn = 0, timer = 0, session = crypto.randomUUID();
  let on = false; // someone's at the field
  let asked = { clubs: [], places: [] }; // the last answers, kept while they still fit what's typed
  const places = new Map();
  const typed = () => input.value.trim().replace(/\s+/g, " ");

  function show(markup) {
    if (!on) return;
    const at = panel.contains(document.activeElement) ? document.activeElement.dataset.key : "";
    draw(panel, markup);
    panel.hidden = false;
    box.classList.add("open");
    document.documentElement.classList.add("se-on");
    input.setAttribute("aria-expanded", "true");
    if (at) (panel.querySelector(`[data-key="${CSS.escape(at)}"]`) || input).focus();
  }
  function hide() {
    panel.hidden = true;
    panel.textContent = "";
    box.classList.remove("open");
    document.documentElement.classList.remove("se-on");
    input.setAttribute("aria-expanded", "false");
  }
  function close() { on = false; turn++; clearTimeout(timer); hide(); }
  const leave = (q) => { keepSearch(q); close(); input.blur(); go(q); };

  function open() {
    on = true;
    const text = typed();
    if (text.length >= 2) return suggest(text);
    if (text) load(); // the next letter searches
    turn++;
    clearTimeout(timer);
    const list = text ? [] : searched();
    if (list.length) show(recents(list)); else hide();
  }
  async function suggest(text) {
    const mine = ++turn;
    clearTimeout(timer);
    const fits = (name) => { const has = words(name); return words(text).every((t) => has.some((w) => w.startsWith(t))); };
    asked = { clubs: asked.clubs.filter((c) => fits(c.name)), places: asked.places.filter((p) => fits(p.name)) };
    let waiting = 2; // clubs and places: room is left for them
    const paint = async () => {
      const found = findHere(text, await load());
      if (mine !== turn) return;
      const lists = [asked.clubs.map(ITEM.club), found.routes.map(ITEM.route), found.roads.map((r) => ITEM.road(r, text)), found.events.map(ITEM.event), asked.places.map(ITEM.place)];
      if (found.eventsFirst) lists.unshift(...lists.splice(3, 1));
      const items = mix(lists.map((l) => l.filter((i) => i.href)), waiting ? 4 : 6);
      items.forEach((i) => { if (i.place) places.set(i.key, i.place); });
      show(html`${items.map((i) => row(i, text))}${seeAll(text)}`);
    };
    timer = setTimeout(() => {
      const put = (kind) => (got) => { waiting--; if (mine === turn) { asked[kind] = got; paint(); } };
      findClubs(text, 6, () => mine === turn).catch(() => []).then(put("clubs"));
      findPlaces(text, session).catch(() => []).then(put("places"));
    }, PAUSE);
    await paint();
  }

  input.addEventListener("focus", () => { if (!on) open(); });
  input.addEventListener("click", () => { if (panel.hidden) open(); });
  input.addEventListener("input", open);
  // Pressing in the box keeps the field, except on a link or button.
  panel.addEventListener("mousedown", (e) => e.preventDefault());
  box.addEventListener("focusout", () => setTimeout(() => { if (on && !box.contains(document.activeElement) && !(phone() && !panel.hidden)) close(); }));
  document.addEventListener("pointerdown", (e) => { if (on && !box.contains(e.target)) close(); });
  back.addEventListener("click", () => { close(); input.blur(); });
  box.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      if (typed().length >= 2) leave(typed());
    } else if (e.key === "Escape" && !panel.hidden) {
      e.preventDefault();
      input.focus();
      close();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !panel.hidden) {
      const stops = [input, ...panel.querySelectorAll("a")];
      const now = stops.indexOf(document.activeElement);
      e.preventDefault();
      stops[(Math.max(now, 0) + (e.key === "ArrowDown" ? 1 : stops.length - 1)) % stops.length].focus();
    }
  });
  wireOpens(panel, typed, places, () => session);
  panel.addEventListener("click", (e) => {
    const [clear, drop, again, more] = ["clear", "drop", "again", "all"].map((k) => e.target.closest?.(`[data-${k}]`));
    if (clear) dropSearch();
    if (drop) dropSearch(drop.dataset.drop);
    if (clear || drop) { input.focus(); return open(); }
    if (!(again || more) || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const q = again ? again.dataset.again : typed();
    input.value = q;
    leave(q);
  });
  // Back from a result: the box as if never opened.
  window.addEventListener("pagehide", close);
  if (document.activeElement === input) open();
  return { close };
}
