// Saved, carve.run/saved/ (board Saved): the routes this account made or
// kept, newest first, and the events it set reminders for (as the app's).
import { draw, html, icon } from "/assets/app-ui.js?v=2f69c64595";
import { driveCard, lead, list, roadCard, row, search, wireCards } from "/assets/app-cards.js?v=2c6cf1135a";
import { line, pathOf, roads } from "/assets/app-data.js?v=e7a0bda6f4";
import { eventWhen } from "/assets/app-home-words.js?v=4783075a75";
import { rpc, select } from "/assets/club-api.js?v=7bd1db9778";
import { dayLinkOf } from "/assets/day-one-link.js?v=a104e5f826";
import { foldCopies } from "/assets/saved-words.js?v=051c975fdd";
import { closedCard, closedOf, enter, none, signIn } from "/assets/app-saved-in.js?v=8eeeba4472";
import { SAVED, cardOf, matches, shareFor } from "/assets/app-saved-words.js?v=f1daffab90";

const box = document.getElementById("saved");
const PAGE = 60;
const state = { cards: [], events: [], evs: null, query: "", shown: PAGE };
const planButton = () => html`<a class="btn quiet" href="/plan/">${icon("plus", 18)}${SAVED.plan}</a>`;

const part = (c) => (c.part ? html`<a class="sv-part" data-drive="${c.drive.token || c.drive.id}">${c.part}</a>` : "");
const points = (id) => () => select("routes", `select=line:payload->pathGeometry&id=eq.${encodeURIComponent(id)}`).then((rows) => pathOf({ path: rows?.[0]?.line }));
function card(c) {
  if (c.closed) return closedCard(c.closed);
  if (c.road && !c.part) return roadCard({ ...c.road, name: c.name }, { small: true });
  const top = c.part ? part(c) : c.place;
  return driveCard({
    small: true, href: c.href, name: c.name, photo: c.photo, save: c.save, facts: html`${top}${top ? html`<br>` : ""}${c.figures}`,
    route: c.drawn ? null : { key: c.id, points: points(c.id) },
    share: c.share,
  });
}
/// The soonest first; one that's gone from the events list keeps its name and day.
function eventRow(s) {
  const e = state.evs?.byId.get(String(s.event_id));
  const when = e ? eventWhen(e, state.evs.lib.nextOn(e)?.start) : eventWhen({}, new Date(s.starts_at));
  const name = e?.name || s.name || "A car event", sub = line(when, e ? state.evs.lib.town(e) : s.place);
  return e ? row(state.evs.lib.pageOf(e), lead("cal"), name, sub) : html`<div class="rw">${lead("cal")}<span class="rw-m"><span class="rw-n">${name}</span><span class="rw-s">${sub}</span></span></div>`;
}

function paint() {
  const cards = state.cards.filter((c) => matches(c, state.query));
  const events = state.events.filter((s) => matches({ name: s.name, place: s.place || "", part: "" }, state.query));
  draw(box.querySelector("#sv-list"), html`${cards.length ? html`<div class="sv-g">${cards.slice(0, state.shown).map(card)}</div>` : ""}${cards.length > state.shown ? html`<button type="button" class="btn line sv-more" data-more>${SAVED.more}</button>` : ""}${events.length ? html`<section class="part sv-ev"><h2 class="h2">${SAVED.events}</h2>${list(events.map(eventRow))}</section>` : ""}${cards.length || events.length ? "" : html`<p class="sv-said" role="status">${SAVED.none}</p>`}`);
  wireCards(box);
  // The drive's page, by its day's route link once Carve says.
  for (const a of box.querySelectorAll("[data-drive]")) dayLinkOf(a.dataset.drive).then((to) => { if (to) a.href = to; });
}

async function reminders() {
  const [saved, lib] = await Promise.all([
    select("event_saves", `select=event_id,name,kind,place,starts_at&hidden=is.false&starts_at=gt.${encodeURIComponent(new Date().toISOString())}&order=starts_at.asc`).catch(() => []),
    import("/assets/events.js?v=ff25c2786f").catch(() => null),
  ]);
  if (!saved?.length) return;
  const all = lib ? await fetch(lib.EVENTS_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
  state.events = saved;
  state.evs = { lib, byId: new Map((all?.events || []).map((e) => [String(e.id), e])) };
}
const ROWS = "select=id,name,distance_meters,duration_seconds,origin:origin_route_id,copied_from,photo:payload->photo,opened:payload->>shareToken,follows:payload->>followsShareToken,heights:payload->elevationProfile->metersAboveSea&deleted_at=is.null&order=updated_at.desc&limit=500";

async function load() {
  const list_ = box.querySelector("#sv-list");
  draw(list_, html``);
  box.setAttribute("aria-busy", "true");
  const [rows, on, catalog] = await Promise.all([select("routes", ROWS).catch((failure) => failure), rpc("routes_drives").catch(() => null), roads(), reminders()]);
  const closed = rows instanceof Error ? null : await closedOf(rows, on);
  box.setAttribute("aria-busy", "false");
  if (rows instanceof Error) {
    if (rows.code === "sign_in") return signIn(list_, { title: rows.message });
    draw(list_, none("", SAVED.failed, html`<button type="button" class="btn quiet" data-again>${SAVED.again}</button>`));
    return;
  }
  // A club drive's copy of a route is that route, once.
  const { routes, drives } = foldCopies(rows || [], on || []);
  // Found by its drive and club, not by the route's name.
  const shut = (x) => x && { closed: x, name: x.name, place: x.club, part: "" };
  state.cards = routes.map((r) => {
    if (closed.has(r.id)) return shut(closed.get(r.id));
    const its = drives.get(r.id), c = cardOf(r, catalog.byToken.get(r.follows) || catalog.byToken.get(r.opened) || null, its?.[0].drive || null, its?.[0].day_date);
    return { ...c, share: shareFor(c, its) };
  });
  const nothing = !state.cards.length && !state.events.length;
  // One Plan a Route: the empty page's own.
  box.querySelector("#sv-plan").hidden = nothing;
  box.querySelector(".srch").hidden = nothing;
  if (nothing) return draw(list_, none(SAVED.emptyTitle, SAVED.empty, planButton()));
  paint();
}

function start() {
  if (!enter(box, "saved", SAVED.title, SAVED.signIn)) return;
  draw(box, html`<div class="pg-in"><div class="sv-h"><h1 class="h1">${SAVED.title}</h1><span id="sv-plan">${planButton()}</span></div>${search("sv-q", "", SAVED.search)}<div id="sv-list"></div></div>`);
  let typing = 0;
  box.querySelector("#sv-q").addEventListener("input", (e) => { clearTimeout(typing); typing = setTimeout(() => { state.query = e.target.value; state.shown = PAGE; paint(); }, 150); });
  box.addEventListener("click", (e) => {
    if (e.target.closest("[data-again]")) load();
    if (e.target.closest("[data-more]")) {
      const from = state.shown;
      state.shown += PAGE;
      paint();
      box.querySelectorAll(".sv-g h3 a")[from]?.focus({ preventScroll: true });
    }
  });
  load();
}
start();
