// carve.run/drive/<token>: one page per drive, for everyone (Chris, 11/30:
// one link per drive; the app's 1.7.9 drive page on the web). drive_view
// (0159) says who's looking and gives only what they may see:
//   - a guest (signed out, or not in the club): the cover screen once per
//     drive (the join step's dialog: Sign up or Log in joins the club;
//     Continue as Guest), then the photo, About, the days, each day's route
//     card (meet time and place before the drive), Open in Carve; no album.
//   - a member: everything, the album too.
//   - an organizer: the same page with ··· (Edit details, Groups and
//     pre-drive, Delete drive) and each route card's ··· (Edit route,
//     Replace route, Open in map, Print directions).
// Built from the club pages' parts (Chris, 11/30: no new patterns): the
// drive page's hero, card (dv-rc, dv-dets, dv-opens) and menus, the
// club form's chips for the days, the route page's share unit, the join
// step's dialog. The day picked is in the address (?day=n). The drive's
// tools (groups, pre-drive, the route picker) stay on /club/drive/?id=.

import "/assets/site-bar.js?v=7f4e88657d";
import { $, el, linkRpc, sessionUserId, signedIn } from "/assets/club-api.js?v=ed05725443";
import { applyLook, coverOf, coverYOf, logoInto } from "/assets/club-look.js?v=deaa5677d5";
import { apexWindow } from "/assets/club-words.js?v=faa9a64a58";
import { renderAlbum } from "/assets/drive-album.js?v=66c0c5719e";
import { confirmDelete } from "/assets/drive-delete.js?v=18e64c0c07";
import { WORDS, clockText, dayCardFacts, dayLabel, datesLine, dayShareLabel, drivePath, firstDay, routeLink, routePage, shareApexLine } from "/assets/drive-words.js?v=449171fdf9";
import { showTips } from "/plan/tour.js?v=5";
import { JOIN_WORDS, coverStep, joinOrSignIn, joinWaiting } from "/assets/join-step.js?v=b07e892c2c";
import { shareSheet, shareUnit } from "/assets/share-unit.js?v=650f92a055";

const params = new URLSearchParams(location.search);
// ?t= (404.html's hand-off), or the Worker's /drive/<token> (F, 11/30).
const token = params.get("t") || (location.pathname.match(/^\/drive\/([^/]+)\/?$/) || [])[1] || "";
const TOKEN_SHAPE = /^[2-9a-km-np-zA-HJ-NP-Z]{10,12}$/;
const miles = /^en(-(US|GB))?$/i.test(navigator.language || "en-US");
let view = null; // drive_view
let day = 1;

const status = (text) => { $("dp-status").textContent = text || ""; $("dp-status").hidden = !text; };
const organizer = () => view?.role === "organizer";
const toolsUrl = (extra = "") => `/club/drive/?id=${encodeURIComponent(view.drive.id)}${extra}`;

async function load() {
  return linkRpc("drive_view", { p_token: token });
}

let inside = false; // signed in (in the club or not)

async function start() {
  if (!TOKEN_SHAPE.test(token)) return status("This link isn't a drive's. Check it and try again.");
  try {
    view = await load();
  } catch (failure) {
    return status(failure?.code === "not_found" ? "This drive isn't on Carve any more." : "The drive couldn't be loaded. Check the connection and reload.");
  }
  // A day link comes as the drive's own: the page's address is the drive's.
  if (token !== view.token) history.replaceState(null, "", drivePath(view.token, view.day));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: view.drive.time_zone || undefined });
  day = firstDay(view.days, Number(params.get("day")) || view.day, today);
  inside = await signedIn().catch(() => false);
  render();
  // No cover screen asking to sign up or join (Chris, 12/05): the drive shows at once. Only a join
  // the album's Sign up or Log in started (back from signing in) finishes here.
  if (view.role == null && joinWaiting(view.token)) cover();
  // No Before the drive checklist (Chris, 12/01: "i thought i told you to
  // remove these steps"); the share tip once, the first time every day has
  // a route, on the Share the drive card.
  if (organizer() && view.days.length && view.days.every((d) => d.routes.length)) showShareTip(false);
}

// ── the page ─────────────────────────────────────────────────────────

function render() {
  const club = view.club;
  applyLook(club);
  renderJoin();
  document.title = `${view.drive.name} | Carve`;
  const hero = view.drive.photo_url || coverOf(club);
  $("dp-hero").style.setProperty("--hero", `url("${hero.replace(/"/g, "%22")}")`);
  $("dp-hero").style.setProperty("--hero-y", view.drive.photo_url ? "50%" : coverYOf(club));
  logoInto($("dp-logo"), club);
  $("dp-club").textContent = club.club_name ? [club.club_name, club.region_name].filter(Boolean).join(" · ") : club.name;
  // Back: organizers to their Club home, members to the club's own page
  // (QA S2, 11/30: Club home is the organizers'); a guest's bar names it, no way in.
  if (organizer() && view.drive.org_id) $("dp-back").href = `/club/?org=${encodeURIComponent(view.drive.org_id)}`;
  else if (view.role && club.share_token) $("dp-back").href = `/club/${encodeURIComponent(club.share_token)}`;
  else $("dp-back").removeAttribute("href");
  // No way back for a guest or a non-member: no chip (QA S3, 11/30: a chip
  // with no link; DevOps: a drive link doesn't open the club's page).
  $("dp-back").hidden = !$("dp-back").hasAttribute("href");
  $("dp-name").textContent = view.drive.name;
  $("dp-dates").textContent = datesLine(view.days);
  $("dp-more-box").hidden = !organizer();
  if (organizer()) {
    $("dp-edit").href = toolsUrl("&edit");
    $("dp-tools").href = toolsUrl();
    $("dp-tools").textContent = WORDS.tools;
  }
  renderDays();
  renderAbout();
  renderShareCard();
  renderAlbumSec();
  $("dp-page").hidden = false;
  status("");
}

/// The days, a multi-day drive's only: the club form's chips (cv-chips).
function renderDays() {
  const box = $("dp-days");
  box.hidden = view.days.length < 2;
  box.replaceChildren(...view.days.map((d, i) => {
    // A day with no route marked with the tools page's dot, for organizers
    // (Product, 12/01: with the checklist gone, it says which days still need one).
    const open = organizer() && !d.routes.length;
    const b = el("button", `cv-chip dp-day${open ? " unrouted" : ""}`);
    // "Day N" only, in Figtree: the date is the card's (Chris's E2E, E7-8/E7-9).
    b.append(`Day ${i + 1}`);
    if (d.date) b.title = dayLabel(d.date);
    if (open) b.setAttribute("aria-label", `Day ${i + 1}, no route yet`);
    b.type = "button";
    b.setAttribute("aria-pressed", String(i + 1 === day));
    b.addEventListener("click", () => pickDay(i + 1));
    return b;
  }));
  renderCard();
}

function pickDay(n) {
  day = n;
  history.replaceState(null, "", drivePath(view.token, n));
  renderDays();
}

/// A figure's cell: its numbers in Oxanium, its words and units in Figtree (Chris's E6-12).
const figB = (text) => { const b = el("b", "fig"); b.append(...String(text ?? "").split(/(\d[\d,.:]*K?)/).filter(Boolean).map((x) => (/^\d/.test(x) ? el("span", "num", x) : document.createTextNode(x)))); return b; };
/// A fact on the card, as the drive page's (club-drive.js det).
function det(k, value) {
  const box = el("div", "dv-det");
  box.append(el("span", "dv-k", k), value);
  return box;
}

/// The day's route card, the drive page's (cd-day dv-rc): its map, ··· for
/// organizers; the route's name; Meet and the meet place (a guest's before
/// the drive only: the server leaves them out after, and then the row
/// goes); Distance and Drive time; Open in Carve and Open route.
function renderCard() {
  const d = view.days[day - 1];
  const box = $("dp-route");
  if (!d) return box.replaceChildren();
  const r = d.routes?.[0];
  // Chris's E6-12, option A: the day's plan, no map (the route page has the
  // road): the date, Meet and Leave, "<start> → <end>", its figures, then
  // View Route in the club's colour; the organizer's ··· at the top right.
  const card = el("article", `cd-day dv-rc dp-daycard${r ? "" : " unplanned"}`);
  const top = el("div", "dp-dc-top");
  top.append(el("span", "dv-lbl dp-dc-date", d.date ? dayLabel(d.date) : `Day ${day}`));
  if (r && organizer()) top.append(routeMenu(r));
  card.append(top);
  // Chris's E2E, E7-10: date · route · figures · Meet / Leave · View Route.
  let rowA = null;
  if ("meet" in d) {
    rowA = el("div", "dv-dets dp-dc-times");
    rowA.append(det("Meet", figB(clockText(d.meet) || "–")));
    if (d.leave) rowA.append(det("Leave", figB(clockText(d.leave))));
  }
  if (r) {
    const way = el("p", "dp-dc-way");
    const figs = el("p", "dp-dc-figs");
    const draw = (payload) => {
      const f = dayCardFacts(r, payload, miles);
      way.textContent = f.way;
      way.hidden = !f.way;
      // Figures in Oxanium, words and units in Figtree (E6-12).
      figs.replaceChildren(...f.figures.flatMap((t, i) => [...(i ? [document.createTextNode(" · ")] : []), ...t.split(/(\d[\d,.]*K?)/).filter(Boolean).map((x) => (/^\d/.test(x) ? el("span", "num", x) : document.createTextNode(x)))]));
    };
    draw(routeRows.get(r.share_token) || null);
    // Its end, climb and stops come from the route itself, read once.
    if (!routeRows.has(r.share_token)) {
      routeRows.set(r.share_token, null);
      linkRpc("redeem_share_token", { share_token: r.share_token })
        .then((rows) => { const row = Array.isArray(rows) ? rows[0] : rows; routeRows.set(r.share_token, row?.payload || null); if (view.days[day - 1]?.routes?.[0]?.share_token === r.share_token) draw(row?.payload || null); })
        .catch(() => {});
    }
    const go = el("a", "go dp-view", "View Route");
    go.href = routePage(r.share_token);
    // The route's map as a small square beside its name and figures (Chris,
    // 11/30: "like the ones on the explore route cards"): the library
    // card's picture, the Worker's /map/<token>.png.
    // A link to the route page, as View Route (Chris's app note, 12/01).
    const pic = el("a", "cl-lib-pic dp-dc-pic");
    pic.href = routePage(r.share_token);
    pic.setAttribute("aria-label", "View Route");
    if (/^[A-Za-z0-9]{10}$/.test(r.share_token || "")) pic.style.backgroundImage = `url("/map/${r.share_token}.png")`;
    else pic.classList.add("none");
    // The square spans the name, the figures and Meet / Leave, its bottom
    // with theirs (Chris's app note, 12/01): its side the column's height.
    const words = el("div", "dp-dc-words");
    words.append(way, figs, ...(rowA ? [rowA] : []));
    const line = el("div", "dp-dc-route");
    line.append(pic, words);
    card.append(line, go);
    squareTo(pic, words);
  } else {
    if (rowA) card.append(rowA);
    card.append(el("p", "dp-dc-none", "No route yet"));
    if (organizer()) {
      // Plan route, that day's planner (Product's E2-7: Save lands here on the next day without one).
      const plan = el("a", "go dp-plan", "+ Plan route");
      plan.href = `/plan/?drive=${encodeURIComponent(view.drive.id)}&day=${day}`;
      card.append(plan);
    }
  }
  box.replaceChildren(card);
}
const routeRows = new Map(); // a day's route payload by its link, once read

/// `pic` square, its side `words`' height, as that changes (a name that
/// wraps, the route's figures arriving).
let squared = null;
function squareTo(pic, words) {
  squared?.disconnect();
  const fit = () => { const h = Math.round(words.getBoundingClientRect().height); if (h > 0) { const side = Math.min(h, 160); pic.style.width = `${side}px`; pic.style.height = `${side}px`; } };
  fit();
  if ("ResizeObserver" in window) { squared = new ResizeObserver(fit); squared.observe(words); }
}

/// A route card's ··· (organizers), the drive page's (cd-rmenu): Edit route,
/// Replace route (the drive's tools page picks), Open in map, Print directions.
function routeMenu(r) {
  const wrap = el("div", "cd-rmenu dp-rmenu");
  const btn = el("button", "cd-rmenu-btn dv-ovf", "···");
  btn.type = "button";
  btn.setAttribute("aria-haspopup", "menu");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-label", "Route menu");
  const menu = el("div", "cv-menu cd-rmenu-list");
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  const item = (text, href) => { const a = el("a", "", text); a.setAttribute("role", "menuitem"); a.href = href; return a; };
  menu.append(
    item("Edit route", `/plan/?drive=${encodeURIComponent(view.drive.id)}&day=${day}`),
    item("Replace route", toolsUrl(`#d-day-${day}`)),
    item("Open in map", routePage(r.share_token)),
    item("Print directions", routePage(r.share_token, true)));
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (!open) return;
    // Beside its button, kept on screen, as the tools page's Route ▾ (QA S2,
    // 11/30: the list is fixed, and opened at 0,0 under the bar).
    const at = btn.getBoundingClientRect();
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = `${Math.max(16, Math.min(at.right - w, innerWidth - w - 16))}px`;
    menu.style.top = `${at.bottom + 6 + h <= innerHeight - 8 ? at.bottom + 6 : Math.max(8, at.top - 6 - h)}px`;
    menu.querySelector("[role=menuitem]")?.focus({ preventScroll: true });
  });
  wrap.append(btn, menu);
  return wrap;
}

function renderAbout() {
  const text = String(view.drive.description || "").trim();
  $("dp-about").hidden = !text;
  $("dp-about-text").replaceChildren(...text.split(/\n\s*\n/).map((p) => el("p", "", p.trim())));
}

// ── sharing: each day's route link (Chris, 12/05: drives share the route again) ──

/// "Drivers open the link on their phone or scan the code. They get Carve
/// Apex free on the drive's routes from <date> to <date>." (Final; the
/// Apex window as the drive page works it out, club-words.js apexWindow).
function shareLine() {
  return shareApexLine(apexWindow(view.days), view.days.reduce((n, d) => n + (d?.routes || []).length, 0));
}
/// The routed days' links: one for a one-day drive, "Day 1 · Sat, Jan 9" each on more.
const dayLinks = () => view.days.map((d, i) => ({ n: i + 1, date: d.date, token: d.routes?.[0]?.share_token }))
  .filter((d) => d.token).map((d) => ({ ...d, link: routeLink(d.token), title: view.days.length > 1 ? dayShareLabel(d.n, d.date) : "Share the drive" }));
const unit = () => dayLinks().flatMap((d, i) =>
  shareUnit({ title: d.title, line: i === 0 ? shareLine() : "", link: d.link, label: view.days.length > 1 ? `${d.title}: the route's link` : "The route's link" }));

/// On a computer, beside the page.
function renderShareCard() {
  const box = $("dp-share-card");
  // No route on any day yet: no link or code to share, as the tools page
  // says it (QA S3, 11/30).
  const routed = view.days.some((d) => d.routes.length);
  $("dp-share").hidden = !routed;
  if (!routed) {
    box.className = "dv-card dv-share dp-share-card";
    return box.replaceChildren(el("h2", "dv-share-h", WORDS.shareTitle), el("p", "", WORDS.noRouteYet));
  }
  box.className = "dv-card dv-share dp-share-card su";
  // No Show me how here (Product 12/01, Coaching §4: only on Club home's two
  // cards; the share tip teaches this card).
  box.replaceChildren(...unit());
}

/// Share: the same unit in a sheet, the phone's own share first where it has one.
function openSheet() {
  // The day on screen, else the first with a route.
  const links = dayLinks();
  const d = links.find((x) => x.n === day) || links[0];
  if (!d) return;
  shareSheet($("dp-sheet"), { title: d.title, line: shareLine(), link: d.link, label: "The route's link", name: view.drive.name });
}

// ── the share tip (organizers; Organizer-Coaching-2026-11-30.md) ──

// A multi-day drive has a link for each day (Product 12/05).
const SHARE_TIP = () => ({ title: view.days.length > 1 ? "A link for each day's route" : "One link for the whole drive", body: "Send it to everyone, every run group included. Drivers pay nothing. Print the QR code for the meet sheet." });

/// The Share the drive card's tip (Final words): beside the card on a
/// computer, the Share button on a phone.
function showShareTip(force) {
  const card = $("dp-share-card");
  const target = () => (card.getClientRects().length ? card : $("dp-share"));
  if (force) target().scrollIntoView({ block: "center", behavior: "smooth" });
  setTimeout(() => showTips("share", [{ ...SHARE_TIP(), target }], { force }), force ? 400 : 0);
}

// ── the album (members and organizers; 0159/0160) ────────────────────

let albumUp = null;
function renderAlbumSec() {
  $("dp-album").hidden = !view.album;
  if (view.album && !albumUp) albumUp = renderAlbum({ box: $("dp-album-body"), add: $("dp-album-add"), file: $("dp-album-file"), where: { token: view.token } });
}

// ── Join, always there for anyone not in the club (QA, 11/30: once the
// cover was seen there was no way to join; Product's Final words). The
// club page's join row, the cover's words. ──

function renderJoin() {
  const club = view.club.club_name || view.club.name;
  $("dp-join").hidden = view.role != null;
  if (view.role != null) return;
  // The album's place, locked (Chris's app change, 12/01): the members-only line.
  $("dp-join-line").textContent = WORDS.albumMembers;
  $("dp-join-go").textContent = inside ? WORDS.joinIn : WORDS.join;
  $("dp-join-fine").textContent = inside ? WORDS.joiningIn : WORDS.joining(club);
}

async function joinFromRow() {
  const club = view.club.club_name || view.club.name;
  $("dp-join-go").disabled = true;
  $("dp-join-said").textContent = "Joining…";
  try {
    // Signed out: sign in or up, and back here, where the cover takes the join that waits.
    if (await joinOrSignIn(view.token)) {
      view = await load();
      albumUp = null;
      render();
      status(`You joined ${club}.`);
      setTimeout(() => { if ($("dp-status").textContent === `You joined ${club}.`) status(""); }, 6000);
    }
    $("dp-join-said").textContent = "";
  } catch (failure) {
    $("dp-join-said").textContent = JOIN_WORDS[failure.code] || WORDS.joinFailed;
  }
  $("dp-join-go").disabled = false;
}

// ── the cover screen: the join step's dialog, a guest's, once per drive ──

async function cover() {
  const club = view.club.club_name || view.club.name;
  const first = view.days[day - 1] || view.days[0] || {};
  coverStep(view.token,
    { club: view.club, drive: { name: view.drive.name, date: first.date, meet: first.meet } },
    inside ? { h: club, line: WORDS.coverLineIn(club), join: WORDS.joinIn, skip: WORDS.notNow, fine: WORDS.joiningIn, failed: WORDS.joinFailed }
      : { h: club, line: WORDS.coverLine(club), join: WORDS.join, skip: WORDS.guest, fine: WORDS.joining(club), failed: WORDS.joinFailed },
    async () => {
      view = await load();
      albumUp = null;
      render();
      // Said, as the apps say it (QA S3, 11/30): the page's own status line, for a moment.
      status(`You joined ${club}.`);
      setTimeout(() => { if ($("dp-status").textContent === `You joined ${club}.`) status(""); }, 6000);
    });
}

// ── wiring ───────────────────────────────────────────────────────────

function wire() {
  $("dp-join-go").addEventListener("click", joinFromRow);
  $("dp-share").addEventListener("click", openSheet);
  const menu = (open) => { $("dp-menu").hidden = !open; $("dp-more").setAttribute("aria-expanded", String(open)); };
  $("dp-more").addEventListener("click", (e) => { e.stopPropagation(); menu($("dp-menu").hidden); });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".dv-more")) menu(false);
    if (!e.target.closest(".dp-rmenu")) for (const m of document.querySelectorAll(".dp-rmenu .cv-menu")) m.hidden = true;
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
  $("dp-delete").addEventListener("click", async () => {
    menu(false);
    if (await confirmDelete({ id: view.drive.id, name: view.drive.name })) location.href = `/club/?org=${encodeURIComponent(view.drive.org_id)}`;
  });
}

// The tests' look, on this machine only.
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__drive = { view: () => view, day: () => day, me: () => sessionUserId() };

wire();
start();
