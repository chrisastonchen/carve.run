// Home, at carve.run for whoever's signed in (mockups Main, HomeNew,
// HomeNoLocation, HomeRail, HomeDark, PhoneHome). The page's own head
// decides before anything draws (index.html); signed out, the marketing page.
import { SESSION_KEY } from "/assets/carve-session.js?v=9a2cb34985";
import { avatar, clubMark, draw, html, icon, url } from "/assets/app-ui.js?v=6229a69078";
import { chip, clubCard, driveCard, REASONS, roadCard, routePoints, search, verdict, wireCards } from "/assets/app-cards.js?v=590e2fa29d";
import { ago, climb, dayWords, distance, isoToday, line, meters, othersShown, pictureFrom, roads as catalog, viewed } from "/assets/app-data.js?v=e7a0bda6f4";
import { activityFor, clubLine, driveFacts, eventWhen, firstName, going, HOME, isNewcomer, liked, onward, openTimes, order, others, promptWords } from "/assets/app-home-words.js?v=8991a62a6c";
import { anchor, askPlace, knownPlace } from "/assets/app-place.js?v=37c46ea096";
import { clubsMine, mountShell } from "/assets/app-shell.js?v=634bf6d3af";
import { linkRpc, rpc } from "/assets/club-api.js?v=7bd1db9778";
import { toast } from "/assets/app-window.js?v=dc81af1be9";

const state = { place: null, from: null, home: null, roads: [], near: null, events: [], next: null, radius: null, cut: false, apex: false, fresh: false, times: null };
const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
const session = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; } };
// The clubs hidden with ×, for this account in this browser (the app keeps them on the phone too).
const HIDDEN = "carve.home.hidden";
const hidden = () => { try { const h = JSON.parse(localStorage.getItem(HIDDEN) || "null"); return h?.id === session()?.user?.id ? h.clubs : []; } catch { return []; } };
const hide = (key) => { try { localStorage.setItem(HIDDEN, JSON.stringify({ id: session()?.user?.id, clubs: [...new Set([...hidden(), key])].slice(-200) })); } catch { /* private mode */ } };

const DEMO_OFF = "carve.home.demo"; // the account that closed the card
const demoOff = () => { try { return localStorage.getItem(DEMO_OFF) === session()?.user?.id; } catch { return false; } };

const box = document.createElement("main");
box.id = "home";
box.className = "pg";

// ── The parts ──
const part = (title, body, end = "") => html`<section class="part"><div class="part-h"><h2 class="h2">${title}</h2>${end}</div>${body}</section>`;
const drivePage = (d, token = d.route?.token) => (token ? `/${encodeURIComponent(token)}` : `/drive/${encodeURIComponent(d.drive.token)}`);
const album = new Map(); // a private photo's path → its signed address, "none" when it can't be
/// A drive's picture, an album photo signed (signCovers); without one, its route's.
function pictureOf(d) {
  const p = pictureFrom(d.drive?.picture), signed = album.get(p.path);
  return p.src || (signed && signed !== "none" ? signed : "") || pictureFrom(d.route?.photo).src;
}

function driveItem(d, today) {
  const club = d.club ? { ...d.club } : null;
  const why = d.access?.state === "members_only" ? `Join ${club?.name || "the club"} to see the route` : d.access ? "The organizers will share the route." : "";
  const closed = !d.route, needs = d.needs, photo = pictureOf(d) || needs?.cover;
  return driveCard({
    href: needs ? `/plan/?drive=${encodeURIComponent(d.drive.id)}&day=${needs.day}` : drivePage(d), name: d.drive.name, club, facts: line(driveFacts(d, today), needs && `Day ${needs.day} needs a route`), photo,
    unlocks: closed && !why ? d.unlocks_at || "" : "", locked: closed && !needs ? why || (d.unlocks_at ? "" : "The route isn’t out yet.") : "",
    save: d.route?.token, route: d.route && pictureFrom(d.drive.picture).inset ? { key: d.route.token, points: () => routePoints(d.route.token) } : null,
    share: closed ? { locked: true, name: d.drive.name, line: dayWords(d.drive.date), color: club?.color, link: `https://carve.run/club/${club?.share_token || ""}` }
      : { name: d.drive.name, line: dayWords(d.drive.date), photo, token: d.route.token, club: club || {} },
  });
}
const groupsCard = ({ drive, route, setup_groups: g }) => html`<div class="card hm-pr" data-prompt="${g.key}" data-kind="setup_groups"><span class="hm-ic">${icon("people", 22)}</span><span class="hm-w"><b>Set up driving groups</b><span>${going(g.drivers)} to ${drive.name}</span></span><a class="btn" href="${drivePage({ drive, route })}?groups">Set up groups</a><button type="button" class="hm-x" data-dismiss aria-label="Dismiss">${icon("x", 16)}</button></div>`;
function promptCard(p) {
  const w = promptWords(p);
  const page = drivePage(p);
  const pic = url(pictureFrom(p.route?.photo).src);
  return html`<div class="card hm-pr" data-prompt="${p.key}" data-kind="${p.kind}"><span class="hm-ic">${pic ? html`<img src="${pic}" alt="">` : icon(p.kind === "review" ? "up" : "plus", 22)}</span><span class="hm-w"><b>${w.title}</b><span>${w.line}</span></span>${p.kind === "review"
    ? html`<span class="hm-v">${[["love", "heartf", "Loved it"], ["like", "upf", "Liked it"], ["dislike", "upf", "Didn’t like"]].map(([k, i, t]) => html`<a class="btn quiet ${k}" href="${page}?review=${k}">${icon(i, 15)}${t}</a>`)}</span>`
    : html`<a class="btn" href="${page}?photos">Add Photos</a>`}<button type="button" class="hm-x" data-dismiss aria-label="Dismiss">${icon("x", 16)}</button></div>`;
}

const person = (club, key) => (club?.share_token && key ? `/club/${encodeURIComponent(club.share_token)}?person=${encodeURIComponent(key)}` : "");
function photosCard(item) {
  const by = item.by || {};
  return html`<article class="card hm-ph"><div class="hm-by">${avatar({ name: by.name, photo: by.avatar_url }, 40)}<span><b>${firstName(by.name)}</b> added ${item.count} ${item.count === 1 ? "photo" : "photos"}<br><span class="sec">${line(item.drive.name, item.club?.name, ago(item.at))}</span></span></div><a class="hm-strip" href="/drive/${encodeURIComponent(item.drive.token)}#album" aria-label="${`Photos from ${item.drive.name}`}">${(item.photos || []).map((p) => html`<span>${p.path ? html`<img alt="" loading="lazy" data-album="${p.path}">` : url(p.url) ? html`<img src="${url(p.url)}" alt="" loading="lazy">` : ""}</span>`)}</a></article>`;
}
function reviewItem(item) {
  const r = item.review || {};
  const pic = url(pictureOf(item));
  const n = item.route?.reviews || 0;
  const page = `/${encodeURIComponent(item.route?.token || "")}`;
  return html`<article class="card hm-rv"><div class="hm-by top">${avatar({ name: r.by, photo: r.avatar_url }, 40)}<span><b>${url(person(item.club, r.person)) ? html`<a href="${person(item.club, r.person)}">${r.by}</a>` : r.by || "Someone"}</b>${others(item.group)} reviewed <b><a href="${page}">${item.drive?.name || item.route?.name}</a></b><br><span class="sec">${line(item.club?.name, ago(item.at))}</span></span>${pic ? html`<span class="hm-sq"><img src="${pic}" alt=""></span>` : ""}</div><div class="hm-tags">${verdict(r.rating)}${[...(r.road_reasons || []), ...(r.day_reasons || [])].filter((k) => REASONS[k]).slice(0, 3).map((k) => chip(REASONS[k]))}</div>${r.note || n > 1 ? html`<div class="hm-note">${r.note ? html`<span>${r.note}</span>` : ""}${n > 1 ? html`<div><a class="more" href="${page}#reviews">See all ${n} reviews</a></div>` : ""}</div>` : ""}</article>`;
}

const clubKey = (c) => c.org_id || c.region_id || c.club_id;
function clubItem(c) {
  const on = c.kind === "carve";
  const claim = `/club/?add=1&claim=${encodeURIComponent(c.slug || c.club_id || "")}`;
  return clubCard({ key: clubKey(c), name: c.name, color: c.color, logo_url: c.logo_url, place: c.place, line: clubLine(c), verified: on && c.verified,
    state: !on ? "claim" : c.requested ? "requested" : "join", claim, href: on && c.share_token ? `/club/${encodeURIComponent(c.share_token)}` : "" });
}
const recentList = () => viewed().slice(0, 5);
const recentFacts = (v) => line(v.meters ? distance(v.meters) : "", v.feet ? climb(v.feet) : "");
const recentImg = (v) => html`<span>${v.path ? html`<img alt="" data-album="${v.path}">` : url(v.photo) ? html`<img src="${url(v.photo)}" alt="">` : ""}</span>`;
const recentSide = () => (recentList().length ? html`<h2 class="h2 hm-rh">${HOME.recent}</h2><div class="card hm-side">${recentList().map((v) => html`<a href="${url(v.href)}">${recentImg(v)}<span><b>${v.name}</b><span>${recentFacts(v)}</span></span></a>`)}</div>` : "");
const recentRow = () => (recentList().length ? html`<section class="part hm-recent"><div class="part-h"><h2 class="h2">${HOME.recent}</h2></div><div class="hm-row">${recentList().map((v) => html`<a href="${url(v.href)}">${recentImg(v)}<b>${v.name}</b><span>${recentFacts(v)}</span></a>`)}</div></section>` : "");

const locationCard = () => html`<div class="card hm-loc"><span class="hm-ic big">${icon("pin", 26)}</span><span class="hm-w"><b>See what’s near you</b><span>Turn on location for roads, clubs and drives around you.</span></span><button type="button" class="btn" data-locate>Turn On Location</button></div>`;
const apexCard = () => html`<section class="hm-apex"><div><span class="hm-k">CARVE APEX</span><h3>Drive it with no signal</h3><p>Offline maps, 3D preview, road conditions and popular times on every route.</p></div><a class="btn" href="/pricing/">Try Apex Free</a></section>`;
// A new account's first things: a call with Chris (his next open times), a route they have, a route to plan.
const VIDEO = html`<svg class="ic" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6h8.5A2.5 2.5 0 0 1 16 8.500v7a2.500 2.500 0 0 1-2.500 2.500H5a2.500 2.500 0 0 1-2.500-2.500v-7A2.500 2.500 0 0 1 5 6zM16 10.800l5.500-3v8.400l-5.500-3"/></svg>`;
const timesRow = () => (state.times?.length ? html`${state.times.map((t) => html`<a href="/demo/" data-time="${t.at}"><span>${t.day}</span> <span>${t.time}</span></a>`)}<a class="mt" href="/demo/">More times</a>` : html`<a href="/demo/">Pick a Time</a>`);
const demoCard = () => html`<div class="card hm-loc hm-demo"><span class="hm-ic big">${VIDEO}</span><div class="hm-w"><b>Plan your first club drive with Chris</b><span>A 20-minute walkthrough with Carve’s creator.</span><div class="hm-nt">${timesRow()}</div></div><button type="button" class="hm-x" data-demo-x aria-label="Dismiss">${icon("x", 16)}</button></div>`;
const startRow = (href, glyph, title, said) => html`<a href="${href}"><span class="hm-ic">${icon(glyph, 22)}</span><span class="hm-w"><b>${title}</b><span>${said}</span></span>${icon("right", 18)}</a>`;
const startCards = () => (state.fresh ? html`${demoOff() ? "" : demoCard()}<div class="card hm-go">${startRow("/plan/?import", "dl", "Import a route", "GPX file, or a Google Maps or Ride with GPS link")}${startRow("/plan/", "plan", "Plan a drive", "Draw your own route on the map")}</div>` : "");
const failedCard = () => html`<div class="card hm-loc"><span class="hm-w"><b>Couldn’t load Home</b><span>Check your connection and try again.</span></span><button type="button" class="btn" data-again>Try Again</button></div>`;
const furtherLine = () => html`<div class="hm-far"><h2>${HOME.further}</h2></div>`;

let evs = null;
const eventCard = (e) => html`<a class="card hm-ev" href="${evs.pageOf(e)}" data-ev="${e.token}"><span class="hm-evp" data-pic="${e.token}"></span><span class="hm-evw"><b>${e.name}</b><span>${eventWhen(e, evs.nextOn(e)?.start)}</span><span>${distance(evs.distanceKm(e, state.place) * 1000)} away</span></span></a>`;

let known = { list: [], byToken: new Map() };
function roadItem(r) {
  const found = known.byToken.get(r.route.token);
  const said = liked(r.route);
  const photo = pictureFrom(r.route.photo).src || found?.photo || "";
  if (found) return roadCard({ ...found, photo, name: r.route.name || found.name }, { liked: said });
  const page = `/${encodeURIComponent(r.route.token)}`;
  return driveCard({ href: page, name: r.route.name, photo, save: r.route.token, route: { key: r.route.token, points: () => routePoints(r.route.token) },
    share: { kind: "road", name: r.route.name, photo, token: r.route.token }, facts: line(r.route.distance_meters && distance(r.route.distance_meters), said) });
}

// ── The page ──
const PARTS = {
  location: locationCard,
  prompt: (r) => promptCard(r.prompt),
  groups: (r) => groupsCard(r.item),
  drives: (r) => part(r.title, html`<div class="dcs">${r.items.map((d) => driveItem(d, r.today))}</div>`),
  clubs: (r) => part(HOME.region, html`<div class="g3 swipe hm-clubs">${r.items.map(clubItem)}</div>`, html`<a class="more" href="/clubs/">See all</a>`),
  activity: (r) => part(r.title, r.items.map((i) => (i.type === "photos" ? photosCard(i) : reviewItem(i)))),
  roads: (r) => (r.title ? part(state.place ? r.title : state.from?.heading || "Great roads", html`<div class="dcs">${r.items.map(roadItem)}</div>`) : html`<div class="dcs">${r.items.map(roadItem)}</div>`),
  events: (r) => part(HOME.events, html`<div class="g3 swipe" style="--w:240px">${r.items.map(eventCard)}</div>`, html`<a class="more" href="/events/">See all</a>`),
  apex: apexCard,
  further: furtherLine,
};
const loaded = { home: false, roads: false };
function paint() {
  const off = new Set(hidden());
  const home = state.home && { ...state.home, clubs: { ...state.home.clubs, list: (state.home.clubs?.list || []).filter((c) => !off.has(clubKey(c))) } };
  const rows = loaded.home && loaded.roads ? order({ ...state, home, place: !!state.place, apex: state.apex }) : [];
  if (home) for (const r of rows) if (r.kind === "clubs") r.items = r.items.slice(0, matchMedia("(max-width: 767px)").matches ? 12 : 3);
  draw(box.querySelector(".feed"), html`${recentRow()}${loaded.home && loaded.roads ? startCards() : ""}${loaded.home && loaded.roads && !state.home && !state.roads.length ? failedCard() : rows.map((r) => PARTS[r.kind](r))}`);
  draw(box.querySelector("aside"), recentSide());
  box.setAttribute("aria-busy", String(!(loaded.home && loaded.roads)));
  if (evs) {
    for (const el of box.querySelectorAll("[data-pic]")) { const e = state.events.find((x) => x.token === el.dataset.pic); el.innerHTML = evs.pictureHTML(e, { compact: true }); }
    evs.finishPictures(box);
  }
  wireCards(box);
  signPhotos();
  watch();
}
async function sign(paths) {
  const waiting = [...new Set(paths)].filter((path) => path && !album.has(path));
  if (!waiting.length) return;
  const { signAlbum } = await import("/assets/photo-upload.js?v=9e5622b6f2");
  const signed = await signAlbum(waiting).catch(() => ({}));
  for (const path of waiting) album.set(path, signed?.[path] || "none");
}
/// The covers that are album photos, before the cards draw.
const signCovers = (items) => sign(items.map((d) => pictureFrom(d?.drive?.picture).path));
async function signPhotos() {
  const boxes = () => [...box.querySelectorAll("img[data-album]:not([src])")];
  await sign(boxes().map((img) => img.dataset.album));
  for (const img of boxes()) {
    const src = album.get(img.dataset.album);
    if (src && src !== "none") img.src = src;
    else if (src) (img.closest(".hm-strip") ? img.parentElement : img).remove(); // a recent one keeps its grey box
  }
}

const tenth = (n) => Math.round(n * 10) / 10;
/// A day with no route yet, of a drive they organize: said to them, and it opens the planner, as on the club's page.
/// → those drives.
async function needRoutes(items) {
  const bare = items.filter((d) => !d.route && !d.unlocks_at && !d.access);
  const mine = bare.length ? await clubsMine() : null;
  await Promise.all(bare.filter((d) => mine?.some((c) => c.id === d.club?.org_id && c.role === "organizer")).map(async (d) => {
    const [got, look] = await Promise.all([rpc("drive_get", { p_drive_id: d.drive.id }), import("/assets/club-look.js?v=ef886fc90c")]).catch(() => []);
    const day = (got?.days || []).map((x) => x.date).sort().indexOf(d.drive.date) + 1;
    if (day && !got.days.find((x) => x.date === d.drive.date).routes?.length) d.needs = { day, cover: look.coverOf(mine.find((c) => c.id === d.club.org_id)) };
  }));
  return bare.filter((d) => d.needs);
}
/// Said on their cards alone, once they're drawn: the page, and what has the keyboard, stay as they are.
function sayNeeds(items) {
  for (const d of items) {
    const card = box.querySelector(`.dc h3 a[href="${drivePage(d)}"]`)?.closest(".dc");
    if (!card) continue;
    const now = draw(document.createElement("div"), driveItem(d, d.drive.date === isoToday(d.drive.time_zone)));
    for (const sel of [".dc-pic > a", ".dc-f"]) card.querySelector(sel).replaceWith(now.querySelector(sel));
    card.querySelector("h3 a").href = now.querySelector("h3 a").getAttribute("href");
  }
}
async function loadHome() {
  const at = state.place;
  const answer = await rpc("home_page", { p_lat: at ? tenth(at.lat) : null, p_lon: at ? tenth(at.lon) : null, p_driven: null }).catch(() => null);
  if (answer) {
    // Home never waits for this: in before it draws, or put on those cards.
    needRoutes(answer.upcoming || []).then((these) => { if (state.home === answer && box.getAttribute("aria-busy") === "false") sayNeeds(these); }).catch(() => {});
    // Others' reviews wait for the 2.0 apps, but for those of the clubs they organize.
    if (!othersShown() && answer.activity?.items?.some((i) => i.type !== "photos")) answer.activity.items = activityFor(answer.activity.items, await clubsMine());
    await signCovers([...(answer.upcoming || []), ...(answer.activity?.items || [])]);
    state.home = answer;
  }
  loaded.home = true;
}
const from = () => state.place || state.from;
const askRoads = (at, cursor) => linkRpc("home_roads", { p_lat: tenth(at.lat), p_lon: tenth(at.lon), p_cursor: cursor, p_limit: 20, p_time_zone: zone }).catch(() => null);
let rest = null; // the catalog's roads after the server's last, once it's reached
async function loadRoads() {
  const at = from(), answer = at && await askRoads(at, null);
  if (answer) { Object.assign(state, { roads: answer.roads || [], next: answer.next_cursor || null, radius: answer.radius_miles, cut: false }); rest = null; }
  loaded.roads = true;
}
/// → the next roads, none at the catalog's end. A page that doesn't come (its place is kept 30 minutes) is the catalog's too.
async function nextRoads() {
  const at = from(), was = state.roads;
  while (state.next) {
    const answer = await askRoads(at, state.next);
    if (state.roads !== was) return []; // they've turned on location: another list
    state.next = answer?.next_cursor || null;
    state.cut = !answer;
    const had = new Set(state.roads.map((r) => r.route.token)), fresh = (answer?.roads || []).filter((r) => !had.has(r.route.token));
    if (fresh.length) return fresh;
  }
  if (!known.list.length) known = await catalog(); // it didn't come before
  if (state.roads !== was) return [];
  rest ||= known.list.length ? onward(known.list, { ...state, at: { lat: tenth(at.lat), lon: tenth(at.lon) } }) : null; // from where the server measures
  return rest?.splice(0, 20) || [];
}
/// More roads: under the last ones when they go on from them, so what's drawn stays as it is.
function addRoads(fresh) {
  const last = state.roads.at(-1)?.section, apart = state.roads.length > 3; // the first three are in lists of their own (order)
  state.roads = [...state.roads, ...fresh];
  if (!apart || fresh.some((r) => r.section !== last)) return paint();
  [...box.querySelectorAll(".feed .dcs")].at(-1).append(...draw(document.createElement("div"), html`${fresh.map(roadItem)}`).children);
  wireCards(box);
  watch();
}
// Before the end is in sight. Watched afresh after each drawing: a tall window,
// or a page put back far down, may still show the end, and that's no change to
// an observer. Not before the feed is drawn: until then the end is in sight on
// every page.
const foot = document.createElement("div");
const ahead = new IntersectionObserver(() => more(), { rootMargin: "1200px" });
const watch = () => { ahead.unobserve(foot); ahead.observe(foot); };
let busy = false;
async function more() {
  if (busy || box.getAttribute("aria-busy") !== "false" || !state.roads.length || foot.getBoundingClientRect().top > innerHeight + 1200) return;
  busy = true;
  const fresh = await nextRoads();
  busy = false;
  if (fresh.length) addRoads(fresh);
}
async function loadNear() {
  const at = state.place;
  state.near = at ? (await linkRpc("home_near_drive", { p_lat: at.lat, p_lon: at.lon }).catch(() => null))?.item || null : null;
  await signCovers([state.near]);
}
async function loadEvents() {
  evs = await import("/assets/events.js?v=875a2cf41c").catch(() => null);
  const all = evs ? await evs.loadEvents().catch(() => []) : [];
  state.events = state.place && evs ? evs.nearby(all, state.place, { count: 3 }) : [];
}
async function loadApex() { const mine = await rpc("apex_mine").catch(() => null); state.apex = !!mine && !mine.held; }

/// Chris's open times, from Cal.com: asked only for a new account, and nothing about it is sent. Home doesn't wait: Pick a Time until they're in.
const EVENT = "username=chris-aston-chen-q6edhs&eventTypeSlug=30min"; // demo.js CAL_LINK
async function loadFresh() {
  state.fresh = isNewcomer(session()?.user, await clubsMine());
  if (!state.fresh || demoOff() || state.times) return;
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  fetch(`https://api.cal.com/v2/slots?${EVENT}&start=${day(0)}&end=${day(10)}`, { headers: { "cal-api-version": "2024-09-04" }, referrerPolicy: "no-referrer", signal: AbortSignal.timeout(8000) })
    .then((r) => r.json()).then((got) => {
      state.times = openTimes(got.data, { zone: zone || undefined });
      const row = box.querySelector(".hm-nt");
      if (row && !row.contains(document.activeElement)) draw(row, timesRow());
    }).catch(() => {});
}

async function load() {
  state.place = await knownPlace();
  state.from = state.place ? null : await anchor();
  known = await catalog();
  // The feed draws once, whole: nothing jumps as answers come in.
  await Promise.all([loadHome(), loadRoads(), loadNear(), loadEvents(), loadApex(), loadFresh()]);
  paint();
}

async function onClick(e) {
  const at = (sel) => e.target.closest?.(sel);
  if (at("[data-locate]")) {
    const button = at("[data-locate]");
    button.disabled = true;
    try { state.place = await askPlace(); await Promise.all([loadHome(), loadRoads(), loadNear(), loadEvents()]); paint(); } catch (failure) {
      button.disabled = false;
      toast(failure?.code === 1 ? "Location is off for carve.run. Turn it on in your browser’s settings." : "Couldn't find where you are. Try again.");
    }
  } else if (at("[data-time]")) {
    try { sessionStorage.setItem("carve.demo.time", at("[data-time]").dataset.time); } catch { /* private mode: it opens on the calendar */ }
  } else if (at("[data-demo-x]")) {
    try { localStorage.setItem(DEMO_OFF, session()?.user?.id || ""); } catch { /* private mode */ }
    at(".hm-demo").remove();
  } else if (at("[data-again]")) {
    at("[data-again]").disabled = true;
    load();
  } else if (at("[data-dismiss]")) {
    const card = at("[data-prompt]");
    card.remove();
    if (state.home?.prompt?.key === card.dataset.prompt && card.dataset.kind !== "setup_groups") state.home.prompt = null;
    for (const d of state.home?.upcoming || []) if (d.setup_groups?.key === card.dataset.prompt && card.dataset.kind === "setup_groups") delete d.setup_groups;
    paint();
    rpc("home_dismiss", { p_key: card.dataset.prompt, p_kind: card.dataset.kind }).catch(() => {});
  } else if (at("[data-hide]")) {
    hide(at("[data-hide]").dataset.hide);
    paint();
  } else if (at("[data-join]")) join(at("[data-join]"));
}
/// Join, or Request to Join where organizers approve (club_request_join, 0258's join_mode).
async function join(button) {
  const c = state.home?.clubs?.list.find((x) => clubKey(x) === button.dataset.join);
  if (!c) return;
  button.disabled = true;
  try {
    const answer = await rpc("club_request_join", { p_org: c.org_id });
    const { count } = await import("/assets/site-events.js?v=a350325606");
    if (answer?.state === "member" || answer?.joined) {
      count("Club Joined", { via: "home" });
      location.href = `/club/${encodeURIComponent(c.share_token)}`;
      return;
    }
    count("Club Join Requested", { via: "home" });
    c.requested = true;
    paint();
  } catch (failure) {
    if (failure?.code === "member") { location.href = `/club/${encodeURIComponent(c.share_token)}`; return; }
    button.disabled = false;
    toast(failure?.code === "too_many" ? "You’ve asked to join a lot of clubs. Try again later." : "Couldn't send that. Try again.");
  }
}

function start() {
  mountShell({ key: "home" });
  draw(box, html`<div class="pg-in"><div class="hm-search" data-search>${search("q")}</div><div class="two"><div class="feed"></div><aside></aside></div></div>`);
  document.body.append(box);
  draw(box.querySelector(".feed"), recentRow());
  draw(box.querySelector("aside"), recentSide());
  signPhotos();
  box.addEventListener("click", onClick);
  box.append(foot);
  document.addEventListener("carve:route-out", () => loadHome().then(paint));
  load();
  import("/assets/app-search.js?v=16abdfae84").then((m) => m.wireSearch(box.querySelector("[data-search]"))).catch(() => {});
}
start();
