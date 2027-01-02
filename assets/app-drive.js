// A club drive's day at its route link, carve.run/<route token> (mockups
// DriveMember … PhoneMembersOnly; the app's ClubRoutePage): the map with a
// panel over it. app-drive-gate.js opens it there; /drive/<drive token> does
// for a day with no route yet.
//
// app-drive-notes.js, organizers' notes on the map, plugs into `here` and
// whenMap (app-drive-map.js): imported once the page is up, for organizers.
import { clubMark, draw, html, icon, onColor, url } from "/assets/app-ui.js?v=6229a69078";
import { circle } from "/assets/app-cards.js?v=590e2fa29d";
import { climb, climbOf, countdown, dayWords, duration, isoToday, line, othersShown, sawPage } from "/assets/app-data.js?v=e7a0bda6f4";
import { ask, toast } from "/assets/app-window.js?v=dc81af1be9";
import { mountShell, siteLinks } from "/assets/app-shell.js?v=634bf6d3af";
import { linkRpc, rpc, sessionUserId } from "/assets/club-api.js?v=7bd1db9778";
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { coverOf } from "/assets/cover-album.js?v=fe479cb015";
import { drawMosaic, viewCover } from "/assets/drive-album.js?v=fe8f665518";
import { PILL_WORDS, REQUEST_WORDS, WORDS as DRIVE_WORDS, deviceOf, openInCarve } from "/assets/drive-words.js?v=3e0361e00e";
import { JOIN_WORDS, cancelRequest, joinOrSignIn, takePendingJoin } from "/assets/join-step.js?v=323f75c673";
import { aboutWords, alongRows, awayWords, between, byline, daysOf, droveOn, forecastWords, heldBack, isMember, isOrganizer, lengthOf, lineOf, lockOf, metersBetween, notesShown, roadWords, shades, shareOf, skyOf, times } from "/assets/app-drive-words.js?v=c99447175f";
import { drawMap, here, onOpen, pins, whenMap } from "/assets/app-drive-map.js?v=8f83a11a3e";

const phone = matchMedia("(max-width: 767px)");
const query = () => new URLSearchParams(location.search);
const $ = (s) => S.main?.querySelector(s);
let S = {}; // the day on screen

const editHref = () => `/club/new/?drive=${encodeURIComponent(S.id)}${S.here.n > 1 ? `&day=${S.here.n}` : ""}`;
const copyHref = (id) => `/club/new/?copy=${encodeURIComponent(id)}`;
const planHref = () => `/plan/?drive=${encodeURIComponent(S.id)}&day=${S.here.n}`;
const clubHref = () => (S.club.share_token ? `/club/${encodeURIComponent(S.club.share_token)}` : S.member && S.club.id ? `/club/?org=${encodeURIComponent(S.club.id)}` : "");
const signIn = () => { if (!window.carveSignIn?.({ join: true, returnTo: location.pathname + location.search })) location.href = "/plan/#sign-in"; };

// ── Loading ──
/// `token`: a day's route link; `day`: route_drive's answer for it. Or
/// `driveToken` and `n`: the drive's own link, for a day with no route.
export async function openDrive({ token = "", day = null, driveToken = "", n = 0 }) {
  await load({ token, day, driveToken, n });
  await show();
  flags();
  document.addEventListener("carve:who", () => { if (!!sessionUserId() !== S.signedIn) location.reload(); });
}

async function load({ token, day: rd, driveToken, n }) {
  const open = rd?.access?.state === "open" && !!token;
  let failed = false;
  const [view, rows] = await Promise.all([
    linkRpc("drive_view", { p_token: token || driveToken }).catch((e) => { if (rd || e.code === "not_found") return null; throw e; }),
    open ? linkRpc("redeem_share_token", { share_token: token }).catch(() => { failed = true; return null; }) : null,
  ]);
  if (!rd && !view) throw new Error("no drive");
  const row = rows?.[0] || null;
  const drive = view?.drive || {};
  const club = { name: rd?.club_name || "", ...(view?.club || {}) };
  if (view?.club?.region_name && !view.club.name) club.name = view.club.region_name;
  const days = daysOf(rd, view, { token, day: n });
  const at = days.find((d) => d.here) || { n: 1, date: "", meet: "", leave: "" };
  if (!at.meet) Object.assign(at, { meet: rd?.meet || "", leave: rd?.leave || "" });
  const zone = rd?.time_zone || drive.time_zone || undefined;
  const route = { ...(view?.days?.[at.n - 1]?.routes?.[0] || {}), ...(rd?.route || {}) };
  S = {
    token, link: token || driveToken, rd, view, row, payload: row?.payload || null, route, club, days, here: at, zone,
    id: rd?.drive_id || drive.id || "", name: rd?.drive_name || drive.name || "Club drive", orgId: club.id || drive.org_id || view?.request?.org_id || "",
    signedIn: !!sessionUserId(), organizer: isOrganizer(rd, view), member: isMember(rd, view), role: rd?.role || (isOrganizer(rd, view) ? { kind: "organizer" } : null),
    groups: Number(rd?.group_count) || 0, request: view?.request || null,
    after: !!at.date && at.date < isoToday(zone),
    access: !rd ? { state: "none" } : open && !row ? { state: failed || rd.route ? "failed" : "none" } : rd.access || { state: "unknown" },
    cover: await coverHere(view, token), album: null, notes: [], reviews: null, mine: null, forecast: null, away: null, seen: false,
  };
  S.locked = lockOf(S.access, S.club.name);
  if (S.access.state === "failed") S.locked = { say: ["The route couldn’t be loaded."], sub: "Check your connection and try again.", again: true };
}

/// The drive's own cover, an album photo or an older upload, else the route's photo.
async function coverHere(view, token) {
  const c = view?.drive?.cover;
  if (c?.url) return { url: c.url, source: c.source, opens: true };
  if (c?.path) {
    const src = await signCover(String(c.path).replace(/^album-photos\//, ""));
    if (src) return { url: src, path: String(c.path).replace(/^album-photos\//, ""), source: "album", opens: true };
  }
  return coverOf(view, token);
}
/// A cover is anyone's to see (0235), so signed out too: photo-upload.js signs only for an account.
async function signCover(path) {
  try {
    const bearer = (await accessToken().catch(() => null)) || SUPABASE_KEY;
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/album-photos`, {
      method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({ paths: [path], expiresIn: 3600 }),
    });
    const got = r.ok ? (await r.json())?.[0] : null;
    return got?.signedURL && !got.error ? `${SUPABASE_URL}/storage/v1${got.signedURL}` : "";
  } catch { return ""; }
}

// ── The page ──
async function show() {
  const root = document.documentElement;
  root.classList.add("app", "dp-page");
  document.title = `${S.name} | Carve`;
  if (S.signedIn) mountShell({ key: "clubs", rail: true, club: S.club });
  // A phone has no bar here, signed in or out, so its strip isn't the bar's green in dark mode (carve-site.js).
  if (matchMedia("(max-width: 767px)").matches) { for (const m of document.querySelectorAll('meta[name="theme-color"][media*="dark"]')) m.dataset.own = m.content = "#0E1210"; }
  document.getElementById("drive")?.remove();
  here.map?.remove();
  here.map = null;
  const main = document.createElement("main");
  main.id = "drive";
  main.className = "dp";
  const color = /^#[0-9a-f]{6}$/i.test(S.club.color || "") ? S.club.color : "#1D5B3A";
  main.style.setProperty("--club", color);
  main.style.setProperty("--on", onColor(color));
  main.classList.toggle("pale", onColor(color) !== "#fff");
  S.main = main;
  draw(main, page());
  (document.querySelector("body > .sheet") || document.querySelector("body > header.bar") || document.body.lastElementChild).after(main);
  wire();
  Object.assign(here, { items: [], notes: [], token: S.token, driveId: S.id, organizer: S.organizer, clubLock, color, line: null, editor: null, typing: null, redraw, drop: dropNote });
  if (!S.locked) { const line_ = lineOf(S.payload); here.line = line_; along(); drawMap($(".dp-mapbox"), line_).then((drawn) => { if (!drawn && !here.map?.drawn) noMap(); }); fillRoad(); if (S.organizer) import("/assets/app-drive-notes.js?v=da11854cd2").then((m) => whenMap(m.wireNotes)).catch(() => {}); }
  code();
  await album();
  later();
  const closed = S.locked && !S.locked.again; // kept by its name alone
  if (S.name && S.token) sawPage({ href: `/${S.token}`, name: S.name, photo: S.cover?.path ? "" : S.cover?.url || "", ...(S.cover?.path ? { path: S.cover.path } : {}), meters: closed ? 0 : Number(S.route.distance_meters) || 0, feet: closed ? 0 : feetUp() });
}

const noMap = () => { const at = $(".dp-mapbox"); if (at) draw(at, html`<p class="dp-nomap">The map couldn’t be loaded. Try again.</p>`); };

const feetUp = () => (S.route.climb_meters != null ? Number(S.route.climb_meters) * 3.28084 : climbOf(S.payload));

const part = (id, title, body, cls = "") => html`<section class="dp-s ${cls}" id="${id}"><h2>${title}</h2>${body}</section>`;
const button = (name, label, attrs, cls = "quiet") => html`<button type="button" class="btn ${cls}" ${attrs}>${icon(name, 18)}<span>${label}</span></button>`;

function page() {
  const { locked, organizer } = S;
  const held = heldBack(S.access, S.role);
  const back = clubHref();
  return html`<div class="dp-map"${locked ? "" : html` role="region" aria-label="Map of the route"`}>${locked ? lockView() : html`<div class="dp-mapbox"></div>`}</div>
<a class="circ dp-back" href="${url(back) || "/"}" aria-label="Back">${icon("left", 21)}</a>
${held && !locked ? html`<span class="dp-held">${icon("lock", 16)}<span${held.until ? html` data-left="${held.until}" data-before="${held.words} · Unlocks in "` : ""}>${held.until ? `${held.words} · Unlocks in ${countdown(held.until)}` : held.words}</span></span>` : ""}
<div class="dp-acts">${locked ? "" : html`<button type="button" class="circ" data-heart aria-pressed="false" aria-label="Save">${icon("heart", 22)}</button>`}<button type="button" class="circ" data-share aria-label="Share">${icon("share", 22)}</button>${organizer ? html`<button type="button" class="circ" data-more aria-label="More" aria-haspopup="menu" aria-expanded="false">${icon("dots", 22)}</button>` : ""}</div>
<div class="dp-panel"><div class="dp-body">${head()}${locked ? "" : stats()}${register()}
<section class="dp-al" id="album"><div data-album></div><div class="dp-own"></div><button type="button" hidden data-add></button><input type="file" accept="image/*" multiple hidden data-file></section>
<div class="dp-slot" data-about></div>${S.after ? html`<div class="dp-slot" id="reviews"></div>` : ""}${locked || !S.payload ? "" : html`${scan()}<div class="dp-slot dp-road" data-road></div><div class="dp-slot" data-along></div>`}${S.after ? "" : html`<div class="dp-slot" id="reviews"></div>`}${S.signedIn ? "" : siteLinks()}</div>${foot()}</div>`;
}

function lockView() {
  const k = S.locked;
  return html`<div class="dp-veil" aria-hidden="true"></div><div class="dp-lock">${icon("lock", 34)}${k.until ? html`<span class="dp-lock-t">Route unlocks in</span><span class="fig" data-left="${k.until}">${countdown(k.until)}</span>` : html`<span class="dp-lock-b">${k.say.map((x, i) => html`${i ? html`<br>` : ""}${x}`)}</span>${k.sub ? html`<span class="dp-lock-s">${k.sub}</span>` : ""}${k.again ? html`<button type="button" class="btn quiet" data-again>Try Again</button>` : ""}`}</div>`;
}

// ── The head: its days, the club, the name ──
const headFigure = () => {
  if (S.after) return line(droveOn(S.here.date), S.locked ? "" : between(S.route.start_name, S.route.end_name, S.here.place?.name));
  if (S.locked) return times(S.here).map(([k, t]) => `${k} ${t}`).join(" · ");
  return line(between(S.route.start_name, S.route.end_name, S.here.place?.name), S.away != null ? awayWords(S.away) : "");
};
function joinPill() {
  if (S.member) return "";
  const asks = S.club.join_mode === "approval", r = S.request;
  if (r?.state === "pending") return html`<button type="button" class="btn line dp-join" data-cancel>${REQUEST_WORDS.requested}</button>`;
  if (r?.state === "declined" && r.again_after) return html`<button type="button" class="btn line dp-join" disabled>${REQUEST_WORDS.button}</button>`;
  return html`<button type="button" class="btn line dp-join" data-join>${asks ? REQUEST_WORDS.button : PILL_WORDS.join}</button>`;
}
function head() {
  const pct = S.reviews?.summary?.liked_pct, words = headFigure(), club = clubHref();
  const liked = html`${icon("upf", 16)}${pct}%`, says = `${pct}% liked or loved it`;
  const name = html`${clubMark(S.club, 22)}<span>${S.club.name}</span>`;
  return html`<header class="dp-head"><nav class="dp-days" aria-label="Days">${S.days.map((d) => (d.here
    ? html`<span class="dp-day" aria-current="true">${dayWords(d.date) || `Day ${d.n}`}</span>`
    : html`<a class="dp-day" href="${d.token ? `/${encodeURIComponent(d.token)}` : `/drive/${encodeURIComponent(S.view?.token || S.link)}?day=${d.n}`}">${dayWords(d.date) || `Day ${d.n}`}</a>`))}</nav>
<div class="dp-names"><div class="dp-club">${club ? html`<a href="${club}">${name}</a>` : html`<span class="dp-club-n">${name}</span>`}${joinPill()}</div><h1 class="h1">${S.name}</h1>
<div class="dp-sub">${pct != null && !S.locked ? othersShown(S.organizer) ? html`<a class="dp-pct" href="#reviews" aria-label="${says}">${liked}</a>` : html`<span class="dp-pct" role="img" aria-label="${says}">${liked}</span>` : ""}${words ? html`<span>${words}</span>` : ""}</div></div></header>`;
}
const redrawHead = () => { const at = $(".dp-head"); if (at) { const box = document.createElement("div"); draw(box, head()); at.replaceWith(box.firstElementChild); } };

function stats() {
  const long = lengthOf(S.route.distance_meters), seconds = Number(S.route.duration_seconds) || 0;
  const cells = [seconds ? [duration(seconds), "Drive Time"] : null, long, [climb(feetUp()), "Climb"]].filter(Boolean);
  const when = S.after ? [] : times(S.here);
  return html`<div class="card dp-stats">${when.length ? html`<div class="dp-when">${when.map(([k, t], i) => html`${i ? " · " : ""}${k} <b>${t}</b>`)}</div>` : ""}<div class="dp-figs">${cells.map(([v, k]) => html`<span><b class="fig">${v}</b><span>${k}</span></span>`)}</div></div>`;
}

// ── A club's own registration page ──
function register() {
  const link = S.rd?.registration_url || S.view?.drive?.registration_url;
  if (S.after || !/^https:\/\//i.test(link || "")) return "";
  return html`<div class="dp-reg"><button type="button" class="btn line wide" data-register>Register</button><span class="sec" data-reg></span></div>`;
}
async function wireRegister() {
  const b = $("[data-register]");
  if (!b) return;
  const link = S.rd?.registration_url || S.view.drive.registration_url;
  const { REG_WORDS, regDomain } = await import("/assets/registration-link.js?v=9e3fc1b900");
  const domain = regDomain(link) || link;
  draw($("[data-reg]"), html`${REG_WORDS.opens(domain)} · <button type="button" class="dp-plain" data-report>${REG_WORDS.report}</button>`);
  b.addEventListener("click", () => ask({ title: REG_WORDS.leaveTitle, line: REG_WORDS.leaveLine(S.club.name || "The club", domain), action: REG_WORDS.open(domain), danger: false, act: () => { window.open(link, "_blank", "noopener"); } }));
  $("[data-report]").addEventListener("click", async (e) => {
    const at = e.currentTarget;
    const sent = await ask({ title: REG_WORDS.reportTitle, line: REG_WORDS.reportLine, action: REG_WORDS.reportGo, act: () => linkRpc("registration_link_report", { p_token: S.link }).catch(() => { throw new Error(REG_WORDS.reportFailed); }) });
    if (sent) { at.textContent = REG_WORDS.reported; at.disabled = true; }
  });
}

// ── The album ──
let watching = null;
async function album() {
  const box = $("[data-album]");
  const visitor = !S.signedIn;
  if (visitor) return lockedAlbum(box);
  // The cover at once; its photos beside it once they're read.
  if (S.cover) box.replaceChildren(...[drawMosaic({ cover: S.cover, layout: { big: "cover", side: [], more: 0 }, onCover: () => viewCover(S.cover) })].filter(Boolean));
  own();
  tidy(box);
  const { renderAlbum } = await import("/assets/drive-album.js?v=fe8f665518");
  const page_ = S;
  watching?.disconnect();
  watching = new MutationObserver(() => tidy(box));
  watching.observe(box, { childList: true, subtree: true });
  renderAlbum({ box, add: $("[data-add]"), file: $("[data-file]"), where: { token: S.link }, layout: "mosaic", cover: S.cover, instead: coverOf(S.view, S.token), onState: (a) => { if (S === page_) { S.album = a; S.cover = a.cover; own(); about(); } } }).then(() => {
    // Not in the club: the cover, its side locked, and what joining shows.
    if (S === page_ && !S.album && box.textContent.trim() === "This drive has no album.") { watching.disconnect(); if (S.member) box.replaceChildren(); else lockedAlbum(box); }
  });
}
/// drive-album.js's mosaic as this page shows it: its pictures named, Add
/// Photos below, and no "Drive this route" while it's held back.
function tidy(box) {
  const big = box.querySelector(".dx-mos-big img");
  if (big) {
    big.alt ||= "Cover photo";
    for (const t of box.querySelectorAll(".dx-mos-sm")) t.querySelector("img").alt ||= t.querySelector(".dx-mos-more") ? "The drive’s album" : "Album photo";
  }
  const add = $("[data-photos]"), adding = box.querySelector(".dx-mos-add");
  if (add && adding) { add.disabled = adding.disabled; add.querySelector("span").textContent = adding.textContent.trim() || "Add Photos"; }
  const why = box.querySelector(".dx-add-why");
  if (why && S.locked && why.textContent !== DRIVE_WORDS.joinToAdd) why.textContent = DRIVE_WORDS.joinToAdd;
}
function lockedAlbum(box) {
  const asks = S.club.join_mode === "approval";
  const press = () => (S.member ? signIn() : $("[data-join]")?.click());
  box.replaceChildren(...[S.cover ? drawMosaic({ cover: S.cover, layout: { big: "cover", side: [], more: 0 }, locked: true, onCover: () => viewCover(S.cover), onLocked: press, lockedLabel: asks ? REQUEST_WORDS.button : S.signedIn ? "Join to see this drive’s album" : "Sign in to see this drive’s album" }) : null].filter(Boolean));
  const lock = box.querySelector(".dx-mos-lock svg");
  if (lock) { const span = document.createElement("span"); draw(span, icon("lock", 24)); lock.replaceWith(span.firstElementChild); }
  const big = box.querySelector(".dx-mos-big img");
  if (big) big.alt = "Cover photo";
  if (S.request?.state !== "pending") {
    const p = document.createElement("p");
    p.className = "dp-why";
    p.textContent = (asks ? PILL_WORDS.approval : S.signedIn ? PILL_WORDS.openIn : PILL_WORDS.openGuest).replace(/'/g, "’");
    box.append(p);
  }
  own();
}
/// The buttons under it: Groups, your review, Add Photos.
function own() {
  const at = $(".dp-own");
  if (!at) return;
  // Drawn again under the one that has the focus: it keeps it.
  const had = at.contains(document.activeElement) && ["data-groups", "data-review", "data-photos"].find((n) => document.activeElement.hasAttribute(n));
  const canAdd = !!S.album && !S.album.refusal && S.album.can_add !== false;
  const review = S.mine?.existing, can = !!S.mine?.can && !review;
  const verb = { love: "You loved it", like: "You liked it", dislike: "You didn’t like it" }[review?.rating];
  const pair = [S.organizer ? button("people", S.groups ? `Groups · ${S.groups}` : "Groups", html`data-groups`) : "", can ? button("up", "Leave a Review", html`data-review`) : "", canAdd ? button("plus", "Add Photos", html`data-photos`) : ""].filter(Boolean);
  draw(at, html`${verb ? html`<div class="card dp-mine"><span class="dp-mine-i ${review.rating}">${icon(review.rating === "love" ? "heartf" : "upf", 22)}</span><b>${verb}</b><button type="button" class="more" data-review>Edit</button></div>` : ""}${pair.length ? html`<div class="dp-pair">${pair}</div>` : ""}`);
  if (had) at.querySelector(`[${had}]`)?.focus({ preventScroll: true });
  tidy($("[data-album]"));
}

// ── About ──
let aboutOpen = false;
function about() {
  const at = $("[data-about]");
  // The organizer's own words; drive.about is those or the route's (0218), which isn't said while the route is closed.
  const own_ = (S.album?.description || S.view?.drive?.description || "").trim();
  const text = own_ || (!S.locked && (S.view?.drive?.about || S.route.about || S.payload?.blurb)) || "";
  if (!text.trim()) { draw(at, ""); return; }
  const { short, full } = aboutWords(text);
  draw(at, part("about", "About this drive", html`${own_ && S.club.name ? html`<span class="dp-from">From ${S.club.name}</span>` : ""}<p class="dp-text">${short && !aboutOpen ? html`${short} <button type="button" class="dp-plain" data-all aria-expanded="false">See more</button>` : html`${full}${short ? html` <button type="button" class="dp-plain" data-all aria-expanded="true">See less</button>` : ""}`}</p>`, "tight"));
}

// ── Scan, download, print ──
function scan() {
  return html`<div class="card dp-scan"><div class="dp-scan-h"><span class="dp-qr"></span><span><b>Scan to drive it in Carve</b><span>Point a phone’s camera here. It opens ready to drive.</span></span></div><div class="dp-pair">${button("dl", "Download", html`data-download`)}${button("print", "Print directions", html`data-print`)}</div></div>`;
}
let codeHere = null;
async function code() {
  const at = $(".dp-qr");
  if (!at) return;
  const { codeOf } = await import("/assets/app-drive-print.js?v=ec49edbff3");
  codeHere = await codeOf(`https://carve.run/${S.token}`);
  if (codeHere) draw(at, codeHere.svg(92)); else at.remove();
}
async function print() {
  if (!S.payload) return;
  const { printDirections } = await import("/assets/app-drive-print.js?v=ec49edbff3");
  const b = $("[data-print]");
  b.disabled = true;
  try { await printDirections({ token: S.token, name: S.name, payload: S.payload, meters: Number(S.route.distance_meters) || 0, seconds: Number(S.route.duration_seconds) || 0, signedIn: S.signedIn }); } finally { b.disabled = false; }
}

// ── The road and its forecast ──
async function fillRoad() {
  const { measureRoad } = await import("/assets/app-drive-road.js?v=60d0d3377c");
  S.road = measureRoad(here.line.points.map(([lon, lat]) => [lat, lon]));
  road();
}
const SKY = { cloud: "M7.500 18.500a4.500 4.500 0 01-.500-8.970 6 6 0 0111.600 1.500A3.800 3.800 0 0117.500 18.500z", rain: "M7.500 15a4.200 4.200 0 01-.400-8.380 5.700 5.700 0 0111 1.400A3.600 3.600 0 0117.300 15M8.500 18l-1 2.500M12.500 18l-1 2.500M16.500 18l-1 2.500", snow: "M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9", fog: "M4 9h16M4 13h16M7 17h10", wind: "M3 9.500h11a2.700 2.700 0 10-2.600-3.500M3 14h15a2.700 2.700 0 11-2.600 3.500", storm: "M7.500 14.500a4.200 4.200 0 01-.400-8.380 5.700 5.700 0 0111 1.400 3.600 3.600 0 01-.800 7M12.500 11.500l-2.500 4.500h4l-2.500 4.500" };
const sky = (name) => (SKY[name] ? html`<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${SKY[name]}"/></svg>` : icon("sun", 18));
function road() {
  const at = $("[data-road]");
  if (!at) return;
  const words = roadWords(S.road || {}), cells = shades(S.road?.profile);
  const f = S.forecast;
  draw(at, html`${words ? part("road", "The road", html`<span class="dp-curves">${words[0]}${words[1] ? html`<b>${words[1]}</b>` : ""}${words[2]}</span>${cells.length ? html`<div class="dp-bar" role="img" aria-label="Twistiness along the route">${cells.map((x) => html`<span style="background:rgba(214,51,108,${(0.12 + x * 0.085).toFixed(2)})"></span>`)}</div>` : ""}<div class="dp-ends"><span>${S.route.start_name || ""}</span><span>${S.route.end_name || ""}</span></div>`, "tight") : ""}${f ? part("forecast", "Forecast", html`<div class="dp-fc">${sky(skyOf(f.condition))}<span>${f.words}</span><a href="https://weatherkit.apple.com/legal-attribution.html" target="_blank" rel="noopener">Apple Weather</a></div>`, "fc") : ""}`);
}
async function weather() {
  if (S.locked || !here.line || here.line.points.length < 2) return;
  const w = await import("/assets/day-words.js?v=fa3c08a5f0");
  const start = w.zonedInstant(S.here.date, S.here.leave || S.here.meet || "09:00", S.zone);
  // Past, the server has the last 24 hours' weather and no more.
  if (S.after ? start < Date.now() - 23 * 36e5 : !w.shows(w.daysAhead(S.here.date, S.zone)).weather) return;
  const spots = w.stretches(here.line.points.map(([lon, lat]) => ({ lat, lon })), (f) => start + f * (Number(S.route.duration_seconds) || 0) * 1000);
  const some = spots.filter((_, i) => i % Math.max(1, Math.ceil(spots.length / 11)) === 0).slice(0, 11).concat(spots.at(-1));
  const from = some[0].at;
  // WeatherKit's warnings are asked for by country (day-extras.js); only the US is told apart here.
  const country = from.lat > 24 && from.lat < 49.4 && from.lon > -125 && from.lon < -66 ? { countryCode: "US" } : {};
  const r = await fetch(`${SUPABASE_URL}/functions/v1/weather`, {
    method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ points: some.map((s) => s.at), at: new Date(start).toISOString(), timeZone: S.zone || "UTC", ...country }),
  });
  const areas = r.ok ? ((await r.json())?.areas || []).map((a) => ({ ...a, hours: (a.hours || []).map((h) => ({ ...h, date: Date.parse(h.date) })) })) : [];
  if (!areas.length) return;
  const far = (a, p) => (a.lat - p.lat) ** 2 + (a.lon - p.lon) ** 2;
  const hours = some.map((s) => w.nearest(areas.reduce((best, a) => (far(a, s.at) < far(best, s.at) ? a : best)).hours, s.passAt));
  const fahrenheit = ["US", "LR", "MM"].includes((navigator.language || "en-US").split("-")[1]?.toUpperCase() || "US");
  S.forecast = forecastWords(hours, w.label, w.degrees(fahrenheit));
  road();
}

// ── Along the way ──
const badge = (r) => (r.badge ? html`<span class="dp-badge ${r.kind}" aria-hidden="true">${r.badge}</span>` : html`<span class="dp-dot" aria-hidden="true"></span>`);
let openKey = null;
function along(notes = S.notes) {
  S.notes = notes;
  const at = $("[data-along]");
  const items = alongRows(S.payload, notes, { startName: S.route.start_name, endName: S.route.end_name });
  here.items = items;
  here.notes = notes;
  if (at) draw(at, part("along", "Along the way", html`<div class="card list">${items.map((r) => {
    const by = S.organizer && r.note ? byline(r.note) : "";
    const inside = html`${badge(r)}<span class="rw-m"><span class="rw-n">${r.title}</span>${r.note ? html`<span class="rw-s">${r.note.text}${by ? html`<br><small>${by}</small>` : ""}</span>` : ""}</span>${r.minutes ? html`<span class="dp-min">${r.minutes} min</span>` : ""}`;
    return html`<div class="li" data-key="${r.key}">${r.note ? html`<button type="button" class="rw" data-note="${r.key}">${inside}</button>` : html`<div class="rw">${inside}</div>`}${S.organizer && r.note && r.note.source !== "marker" ? html`<button type="button" class="circ flat" data-drop="${r.note.id}" aria-label="Delete note">${icon("x", 16)}</button>` : ""}</div>`;
  })}</div>`));
  mark(openKey);
  pins();
}
function mark(key) {
  openKey = key;
  for (const li of S.main?.querySelectorAll("[data-along] .li") || []) li.classList.toggle("on", li.dataset.key === key);
}
onOpen(mark);
/// The rows and pins again, for whoever changed the notes; `id`: the note to
/// show, `block` where (as scrollIntoView). Its row takes the focus.
function redraw(notes = S.notes, id = null, block = "center") {
  along(notes);
  const row = id && here.items.find((r) => r.note?.id === id);
  const li = row && $(`.li[data-key="${CSS.escape(row.key)}"]`);
  if (!li) return;
  li.scrollIntoView({ block, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  li.tabIndex = -1;
  li.focus({ preventScroll: true });
}
async function dropNote(id) {
  const note = S.notes.find((n) => n.id === id);
  const gone = await ask({ title: "Delete this note?", line: note?.text || "", action: "Delete for good", act: () => rpc("route_note_delete", { p_id: id }).catch(() => { throw new Error("Couldn’t delete the note. Try again."); }) });
  if (!gone) return;
  here.shut();
  along(S.notes.filter((n) => n.id !== id));
}

// ── Reviews ──
// Until the 2.0 apps are out only the club's organizers see everyone's; anyone else their own, and how many liked it.
const SHOWN = () => (phone.matches ? 2 : 3);
async function reviews() {
  const at = $("#reviews");
  // While the route is held back the page stops at About, as the app's.
  if (!at || !S.token || (S.locked && !S.after)) return;
  const { reviewBars, reviewItem } = await reviewParts();
  const got = await linkRpc("drive_route_reviews", { p_token: S.token, p_cursor: null, p_limit: 4 }).catch(() => null);
  if (!got || !S.main?.contains(at)) return;
  S.reviews = got;
  redrawHead();
  S.drawReviews = () => {
    const n = SHOWN(), everyone = othersShown(S.organizer);
    const all = (got.reviews || []).filter((r) => r.mine || everyone).sort((a, b) => !!b.mine - !!a.mine);
    const shown = all.slice(0, n), theirs = (got.organizer_reviews || []).filter((r) => !r.mine);
    const count = Number(got.summary?.reviews) || all.length;
    const rows = [...shown, ...(S.organizer ? theirs.slice(0, 1) : [])];
    const more = everyone && (!!got.next_cursor || all.length > n || theirs.length > 1);
    draw(at, rows.length ? html`<section class="dp-s wide"><h2>${everyone ? "Reviews" : "Your review"}</h2>${everyone ? reviewBars(got.summary) : ""}${rows.map((r) => reviewItem(r, S.member ? S.club.share_token : ""))}${more ? html`<a class="dp-all" href="/reviews/?r=${encodeURIComponent(S.token)}">See all ${count} reviews</a>` : ""}</section>` : "");
  };
  S.drawReviews();
}
let sheet = null;
const reviewParts = () => {
  sheet ||= new Promise((done) => { if (document.querySelector('link[href*="app-reviews.css"]')) return done(); document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/assets/app-reviews.css?v=6549c4be51", onload: done, onerror: done })); });
  return Promise.all([import("/assets/app-review-list.js?v=1da16780dc"), sheet]).then(([m]) => m);
};
async function mine() {
  if (!S.signedIn || S.locked || !S.row?.id) return;
  const { myReview } = await import("/assets/app-review.js?v=fff1d611f2");
  S.mine = await myReview({ id: S.row.id, token: S.token }).catch(() => null);
  own();
}
async function review(rating) {
  const { openReview } = await import("/assets/app-review.js?v=fff1d611f2");
  const page_ = S;
  openReview({
    drive: S.mine?.drive || undefined, existing: S.mine ? S.mine.existing : undefined, rating,
    route: { id: S.row?.id, token: S.token, name: S.row?.name || S.route?.name || S.name, photo: S.cover?.url || "", payload: S.payload || undefined, days: S.days, zone: S.zone },
    onSaved: (saved) => { if (S !== page_) return; S.mine = { ...(S.mine || {}), existing: saved }; own(); reviews(); },
  });
}

// ── What the page waits for no longer ──
function later() {
  about();
  wireRegister();
  hearts();
  reviews().catch(() => {});
  mine().catch(() => {});
  weather().catch(() => {});
  if (S.locked) return;
  linkRpc("route_notes_list", { p_share_token: S.token }).then((got) => along(notesShown((Array.isArray(got) ? got : got?.notes) || [], S.organizer))).catch(() => {});
  if (!S.after) import("/assets/app-place.js?v=37c46ea096").then((m) => m.knownPlace()).then((p) => {
    const [lon, lat] = here.line?.points[0] || [];
    if (p && Number.isFinite(lat)) { S.away = metersBetween(p, { lat, lon }); redrawHead(); }
  }).catch(() => {});
}

async function hearts() {
  const b = $("[data-heart]");
  if (!b) return;
  const { heart, hearted, signedIn, unheart } = await import("/assets/hearts.js?v=459befcfe4");
  const set = (on) => { b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? "Saved" : "Save"); draw(b, icon(on ? "heartf" : "heart", 22)); };
  b.addEventListener("click", async () => {
    if (!signedIn()) return signIn();
    const on = b.getAttribute("aria-pressed") !== "true";
    set(on);
    b.disabled = true;
    try { await (on ? heart : unheart)(S.token); } catch (failure) { set(!on); toast(failure.status || failure.plain ? failure.message : "Couldn’t save that. Try again."); }
    b.disabled = false;
  });
  if ((await hearted()).has(S.token)) set(true);
}

// ── The foot ──
function foot() {
  if (!S.after && S.locked?.foot) return html`<div class="dp-foot"><button type="button" class="btn quiet wide" data-remind>${icon("bell", 18)}Remind Me</button></div>`;
  // The app opens a day's route link and nothing else, while the route is open to them; opened by the app, there's nothing to open.
  if (window.carveFromApp || !S.token || !["open", "failed"].includes(S.access.state)) return "";
  return html`<div class="dp-foot app"><a class="btn dp-app" href="https://open.carve.run/${encodeURIComponent(S.token)}" data-app>Open in Carve</a></div>`;
}
async function remind() {
  const { downloadCalendar, driveCalendar } = await import("/assets/drive-calendar.js?v=84996ad47c");
  const ics = S.rd && driveCalendar(S.rd, S.view);
  if (!ics) return toast("There’s no meet time to add yet.");
  downloadCalendar(ics, S.name);
  toast("Calendar file downloaded. Open it to add the reminder.");
}

// ── Joining ──
async function join() {
  const b = $("[data-join]");
  if (b) b.disabled = true;
  try {
    const got = await joinOrSignIn(S.link);
    if (!got) return; // signing in, then back here
    if (got.state === "requested") { S.request = got.request || { state: "pending" }; S.orgId = got.org_id || S.orgId; redrawHead(); if (!S.album) lockedAlbum($("[data-album]")); return; }
    await again();
    toast(`You joined ${S.club.name || "the club"}.`);
  } catch (failure) {
    toast(JOIN_WORDS[failure.code] || (failure.code === "no_sign_in" ? failure.message : "Couldn’t join. Try again."));
  } finally { if (b?.isConnected) b.disabled = false; }
}
async function cancel() {
  const line_ = REQUEST_WORDS.requestedLine.replace(/'/g, "’");
  let got = null;
  if (await ask({ title: REQUEST_WORDS.requested, line: line_, action: REQUEST_WORDS.cancel, cancel: "Not Now", act: async () => { got = await cancelRequest(S.orgId).catch(() => { throw new Error("Couldn’t cancel it. Try again."); }); } })) {
    S.request = got?.state ? got : { state: "none" };
    redrawHead();
    lockedAlbum($("[data-album]"));
  }
}
/// The same address, read again: after joining, or the route is out.
async function again() {
  const day = S.token ? await linkRpc("route_drive", { p_share_token: S.token }) : null;
  await load({ token: S.token, day, driveToken: S.token ? "" : S.link, n: S.here.n });
  await show();
}

/// No cover: the route's map, which the site draws only for a route open to everyone.
const mapPicture = () => (S.payload && S.token && !S.access.audience && !heldBack(S.access, S.role) ? `/map/${encodeURIComponent(S.token)}.png` : "");

// ── The organizer's menu ──
let shutMenu = null;
addEventListener("pagehide", () => shutMenu?.()); // not still open on coming Back
function menu(b) {
  if (shutMenu) return shutMenu(true);
  const box = document.createElement("div");
  box.className = "dp-menu";
  box.setAttribute("role", "menu");
  box.setAttribute("aria-label", "Drive");
  draw(box, html`<a role="menuitem" href="${planHref()}">${icon("plan", 20)}Edit Route</a><a role="menuitem" href="${editHref()}">${icon("pencil", 20)}Edit Details</a><a role="menuitem" href="${copyHref(S.id)}">${icon("dup", 20)}Duplicate Drive</a><hr><button type="button" role="menuitem" class="danger" data-delete>${icon("trash", 20)}Delete Drive</button>`);
  b.after(box);
  b.setAttribute("aria-expanded", "true");
  const items = [...box.querySelectorAll('[role="menuitem"]')];
  const close = (back) => { box.remove(); b.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", out, true); document.removeEventListener("keydown", key, true); shutMenu = null; if (back) b.focus(); };
  const out = (e) => { if (!box.contains(e.target) && !b.contains(e.target)) close(); };
  const key = (e) => {
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
  };
  document.addEventListener("pointerdown", out, true);
  document.addEventListener("keydown", key, true);
  box.querySelector("[data-delete]").addEventListener("click", () => { close(); remove(); });
  shutMenu = close;
  items[0].focus({ preventScroll: true });
}
/// Whether everyone with the drive's links sees its route now. A day with no route: as its others say.
async function openToAll() {
  const other = S.rd ? null : S.days.find((d) => d.token)?.token;
  const access = (S.rd || (other && (await linkRpc("route_drive", { p_share_token: other }).catch(() => null))))?.access;
  return !access?.audience && !heldBack(access, { kind: "organizer" });
}
async function remove() {
  const { deleteWords } = await import("/assets/drive-delete.js?v=fea364e16d");
  const { first, second } = deleteWords(S.name, await openToAll());
  const nice = (s) => s.replace(/'/g, "’");
  if (!(await ask({ title: first.h, line: nice(first.p), action: first.go, cancel: "Keep it" }))) return;
  if (await ask({ title: second.h, line: nice(second.p), action: second.go, cancel: "Keep it", act: () => rpc("drive_delete", { p_drive_id: S.id }).catch((failure) => { throw new Error(failure?.message && failure.code !== failure.message ? failure.message : "Couldn’t delete it. Try again."); }) })) location.href = clubHref() || "/";
}
let grouping = false; // one window, however often it's pressed on a slow line
async function groups() {
  if (grouping) return;
  grouping = true;
  try { await openedGroups(); } catch { clean("groups"); toast("Couldn’t open Groups. Try again."); } finally { grouping = false; }
}
/// Whether this club's tools need its plan (Chris 12/26, club-lock-words.js):
/// → { org }, or null, theirs or not known. Asked once a club; `again`: now,
/// as when it was locked and may have its plan since.
let lockFor = null, lockAsked = null;
function clubLock(again = false) {
  if (!S.organizer) return Promise.resolve(null);
  if (again || lockFor !== S.orgId) {
    const id = (lockFor = S.orgId);
    lockAsked = Promise.all([import("/assets/club-lock-words.js?v=1550b22aff"), import("/assets/club-api.js?v=7bd1db9778").then((m) => m.myOrgs())])
      .then(([m, orgs]) => (id ? m.lockOf(orgs, id) : null)).catch(() => { lockFor = null; return null; });
  }
  return lockAsked;
}
async function openedGroups() {
  // Groups not set up yet are Club's; ones that are stay theirs to change.
  const lock = S.groups ? null : (await clubLock()) && (await clubLock(true));
  if (lock) {
    const board = await rpc("run_group_board", { p_drive_id: S.id }).catch(() => null);
    if (board && !Number(board.group_count)) {
      clean("groups");
      return (await import("/assets/club-lock.js?v=64cd5c519b")).openLock("groups", lock.org);
    }
  }
  const { openGroups } = await import("/assets/groups-modal.js?v=289ba2510b");
  const at = new URL(location.href);
  if (!at.searchParams.has("groups")) { at.searchParams.set("groups", ""); history.replaceState(null, "", at.toString().replace("groups=", "groups")); }
  const page_ = S;
  // How many, on the button behind it: Done may come before Carve's answer.
  const counted = (b) => {
    const n = Number(b.group_count) || 0;
    if (S !== page_ || n === S.groups) return;
    S.groups = n;
    own();
  };
  await openGroups({ driveId: S.id, driveName: S.name, day: S.days.length > 1 ? S.here.n : null, print: { drive: { name: S.name, days: S.days.map((d) => ({ date: d.date, meet: d.meet || null, leave: d.leave || null })) }, club: S.club.name }, say: toast, onBoard: counted });
  clean("groups");
  $("[data-groups]")?.focus({ preventScroll: true });
}

// ── Clicks, once a drawing; the clock and the address, once ──
function wire() {
  S.main.addEventListener("click", (e) => {
    const on = (s) => e.target.closest?.(s);
    let b;
    if (on(".dp-back")) { if (document.referrer.startsWith(`${location.origin}/`) && history.length > 1) { e.preventDefault(); history.back(); } }
    else if ((b = on("[data-more]"))) menu(b);
    else if (on("[data-share]")) import("/assets/app-share.js?v=d029568efa").then((m) => m.openShare(shareOf({ name: S.name, dates: S.days.map((d) => d.date), photo: S.cover?.url || mapPicture(), token: S.token, driveToken: S.view?.token || S.link, days: S.days, open: !!S.payload || S.access.state === "failed", access: S.rd?.access, role: S.role, club: S.club })));
    else if (on("[data-join]")) join();
    else if (on("[data-cancel]")) cancel();
    else if (on("[data-groups]")) groups();
    else if (on("[data-photos]")) $("[data-add]").click();
    else if (on("[data-review]")) review();
    else if (on("[data-all]")) { aboutOpen = !aboutOpen; about(); $("[data-all]")?.focus({ preventScroll: true }); }
    else if (on("[data-download]")) { if (codeHere) import("/assets/app-drive-print.js?v=ec49edbff3").then((m) => m.saveCode(codeHere, S.name)); }
    else if (on("[data-print]")) print();
    else if ((b = on("[data-drop]"))) dropNote(b.dataset.drop);
    else if ((b = on("[data-note]"))) here.open(b.dataset.note, { from: b });
    else if (on("[data-remind]")) remind();
    else if (on("[data-again]")) location.reload();
    else if (on("[data-app]")) {
      const to = openInCarve(deviceOf(navigator.userAgent, navigator.maxTouchPoints), S.link, "https://play.google.com/store/apps/details?id=run.carve.app");
      if (to) { e.preventDefault(); location.href = to; }
    }
  });
}
const clean = (...names) => { const at = new URL(location.href); for (const n of names) at.searchParams.delete(n); history.replaceState(null, "", at); };
/// What the address asks for: ?groups, ?review=, ?photos, ?album, ?details, ?print, #reviews.
function flags() {
  const q = query();
  if (S.signedIn && !S.member && takePendingJoin(S.link)) join();
  if (S.organizer && q.has("details")) return location.replace(editHref());
  if (q.has("groups")) {
    if (!S.signedIn) return signIn();
    if (S.organizer) groups();
  }
  const land = (s) => requestAnimationFrame(() => $(s)?.scrollIntoView({ block: "center" }));
  if (q.has("print") && S.payload) print();
  if (location.hash === "#album" || q.has("album")) land("#album");
  if (q.has("photos")) {
    if (!S.signedIn) return signIn(); // back here after, still asking
    clean("photos");
    land("#album");
    // A picker opens only on a press, so the button waits, focused.
    const until = Date.now() + 8000;
    const wait = setInterval(() => { const b = $("[data-photos]"); if (b || Date.now() > until) clearInterval(wait); b?.focus(); }, 100);
  }
  if (location.hash === "#reviews") { const until = Date.now() + 8000; const wait = setInterval(() => { if (S.drawReviews || Date.now() > until) { clearInterval(wait); ($("#reviews h2") || $(".dp-own > *"))?.scrollIntoView({ block: "start" }); } }, 100); }
  if (q.has("review")) {
    if (!S.signedIn) return signIn();
    const rating = ["love", "like", "dislike"].includes(q.get("review")) ? q.get("review") : undefined;
    clean("review");
    review(rating);
  }
}

function tick() {
  for (const el of S.main?.querySelectorAll("[data-left]") || []) {
    el.textContent = `${el.dataset.before || ""}${countdown(el.dataset.left)}`;
    if (Date.parse(el.dataset.left) <= Date.now() && !el.dataset.out) { el.dataset.out = "1"; setTimeout(() => again().catch(() => {}), 1500); }
  }
}
setInterval(tick, 20_000);
phone.addEventListener("change", () => S.drawReviews?.());
export { whenMap };
