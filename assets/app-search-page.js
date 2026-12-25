// The search's results, /search/?q= (boards Search, PhoneSearch), as the
// app's (SearchResultsPage.swift): pills for each kind with how many, three
// of each under All, See All picks the kind. What's searched is
// app-search.js's; the words, the kind and a road picked are in the address.
import { SESSION_KEY, store } from "/assets/carve-session.js?v=9a2cb34985";
import { draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { list, pills, roadCard, search, wireCards } from "/assets/app-cards.js?v=5e60585eac";
import { mountShell } from "/assets/app-shell.js?v=d61f8dbeff";
import { ITEM, address, findClubs, findHere, findPlaces, load, soon, wireOpens, wireSearch } from "/assets/app-search.js?v=113dcf8b71";
import { correction } from "/assets/app-search-words.js?v=9af6719355";

const KINDS = [["places", "Places"], ["clubs", "Clubs"], ["routes", "Routes"], ["events", "Events"], ["roads", "Roads"]];
const FEW = 3;
const box = document.getElementById("search");
let state = { q: "", show: "all", road: "" };
let found = { places: [], clubs: [], routes: [], events: [], roads: [], q: null };
let seq = 0;
const placeAt = new Map(); // a place's row → where it is

draw(box, html`<div class="pg-in se-in"><h1 class="se-t" aria-live="polite">Search</h1><div data-search>${search("q")}</div><div id="se-top"></div><div id="se-out"></div></div>`);
const [title, input, top, out] = ["h1", "#q", "#se-top", "#se-out"].map((s) => box.querySelector(s));

// app-cards.js row(), with its key for wireOpens.
const rows = (items) => list(items.map((i) => html`<a class="rw" href="${url(i.href)}" data-key="${i.key}">${i.lead}<span class="rw-m"><span class="rw-n">${i.name}</span>${i.sub ? html`<span class="rw-s">${i.sub}</span>` : ""}</span><span class="rw-e">${icon("right", 17)}</span></a>`));
const cards = (routes, every) => html`<div class="g3 se-cards ${every ? "all" : "swipe"}">${routes.map((m) => roadCard(m.drive, { small: true }))}</div>`;
const body = (kind, items, every) => (kind === "routes" ? cards(items, every) : rows(items.map((i) => (kind === "roads" ? ITEM.road(i, state.q) : ITEM[kind.slice(0, -1)](i)))));
const part = ([kind, title]) => {
  const all = found[kind];
  return all.length ? html`<section class="se-part${kind === "routes" ? " cards" : ""}"><div class="part-h"><h2>${title} <span>${all.length}</span></h2>${all.length > FEW ? html`<button type="button" class="more" data-see="${kind}">See All</button>` : ""}</div>${body(kind, all.slice(0, FEW), false)}</section>` : "";
};
function render() {
  const has = KINDS.filter(([kind]) => found[kind].length);
  const road = state.show === "routes" && found.roads.find((r) => r.id === state.road);
  const show = road || has.some(([kind]) => kind === state.show) ? state.show : "all";
  const did = !found.waiting && correction(found.q, found.routes, found.clubs.map((x) => x.name));
  const looking = found.waiting && html`<p class="se-said">${has.length ? "Looking for places…" : "Searching…"}</p>`;
  const count = has.reduce((n, [kind]) => n + found[kind].length, 0);
  if (!found.waiting) title.textContent = `${count} ${count === 1 ? "result" : "results"} for “${state.q}”`; // for a screen reader
  const press = document.activeElement?.dataset?.pick;
  draw(top, html`${has.length ? pills([["all", "All"], ...has.map(([kind, title]) => [kind, title, found[kind].length])], show, "Show") : ""}${did ? html`<p class="se-said">Did you mean <button type="button" class="more" data-mean="${did}">“${did}”?</button></p>` : ""}`);
  if (press) top.querySelector(`[data-pick="${press}"]`)?.focus();
  if (!has.length && !found.waiting) {
    draw(out, found.failed ? html`<p class="se-said">Couldn’t search. Check your connection and try again. <button type="button" class="more" data-retry>Try Again</button></p>` : html`<p class="se-said se-none">Nothing found for “${state.q}”</p>`);
  } else if (show === "all") {
    const order = found.eventsFirst ? [KINDS[3], ...KINDS.filter((k) => k[0] !== "events")] : KINDS;
    draw(out, html`${looking && !has.length ? looking : ""}${order.map((k) => (k[0] === "places" && !found.places.length && has.length ? looking || "" : part(k)))}`);
  } else {
    const only = road && road.drives.map((drive) => ({ drive }));
    draw(out, html`${road ? html`<button type="button" class="pil se-on-road" data-off aria-label="${`On ${road.name}. Show all routes`}">On ${[road.name, road.region].filter(Boolean).join(", ")}${icon("x", 14)}</button>` : ""}${body(show, only || found[show], true)}`);
  }
  wireCards(out);
}

/// Searches for the words in the address: what's in the browser first, then
/// clubs and places, once more for the routes near a town found.
async function run() {
  const mine = ++seq;
  const q = state.q;
  title.textContent = "Search";
  document.title = q ? `${q} | Search | Carve` : "Search | Carve";
  input.value = q;
  placeAt.clear();
  if (q.length < 2) { draw(top, ""); draw(out, ""); return; }
  found = { places: [], clubs: [], routes: [], events: [], roads: [], q: { words: [], road: null }, waiting: true };
  render();
  const ready = await load();
  if (mine !== seq) return;
  let near = null, failed = ready.failed;
  const again = (more = {}) => {
    if (mine !== seq) return;
    const { q: parsed, ...here } = findHere(q, ready, near);
    found = { ...found, ...here, q: parsed, failed, ...more };
    if (shown || !found.waiting) render();
  };
  let shown = false;
  const asks = [
    findClubs(q, 30, () => mine === seq).then((clubs) => again({ clubs: clubs.filter((c) => ITEM.club(c).href) })),
    findPlaces(q).then((places) => {
      if (mine !== seq) return;
      places.forEach((p) => placeAt.set(ITEM.place(p).key, p));
      const first = places[0];
      // A town's routes nearby, not a building's.
      if (first && first.town === first.name) near = { lat: first.lat, lon: first.lon };
      again({ places });
    }),
  ].map((ask) => ask.catch(() => { failed = true; }));
  const done = Promise.all(asks).then(() => again({ waiting: false }));
  await soon(done, 1200);
  shown = true;
  again();
}

const read = () => { const p = new URLSearchParams(location.search); return { q: (p.get("q") || "").trim().replace(/\s+/g, " ").slice(0, 120), show: p.get("show") || "all", road: p.get("road") || "" }; };
/// Another kind, the same words: the address follows, so Back from a result finds it.
function pick(show, road = "") {
  state = { ...state, show, road };
  history.replaceState(null, "", address(state.q, { ...(show !== "all" ? { show } : {}), ...(road ? { road } : {}) }));
  render();
}
/// Other words, or the same ones again.
function go(q) {
  if (q !== state.q || state.show !== "all") history.pushState(null, "", address(q));
  state = read();
  run();
  scrollTo(0, 0);
}
window.addEventListener("popstate", () => { const was = state.q; state = read(); if (state.q === was && found.q) render(); else run(); });

wireSearch(box.querySelector("[data-search]"), go);
wireOpens(out, () => state.q, placeAt);
box.addEventListener("click", (e) => {
  const of = (name) => e.target.closest?.(`[data-${name}]`);
  if (of("pick")) pick(of("pick").dataset.pick);
  if (of("see")) { pick(of("see").dataset.see); scrollTo(0, 0); top.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); }
  if (of("off")) { pick("routes"); top.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); }
  if (of("mean")) go(of("mean").dataset.mean);
  if (of("retry")) run();
});
if (store.get(SESSION_KEY)?.refresh_token) mountShell({ key: "home" });
else import("/assets/site-bar.js?v=c14147a8ac");
state = read();
run();
if (!state.q) input.focus();
