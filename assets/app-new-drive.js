// New Drive (mockups NewDrive, NewDriveFilled, PhoneNewDrive): a panel over
// the map with the drive's name, cover, About, days and Route Visibility.
//   /club/new/?org=<club>[&draft=<id>]   a new drive, or a draft of one
//     [&route=<id>&day=<n>]              with a route just planned, on its day
//   /club/new/?drive=<id>                Edit Details of a drive that exists
//   /club/new/?copy=<id>                 Duplicate Drive
//     [&org=&draft=&route=&day=]         back from the planner with it
// Save Draft keeps it as it stands (draft_save, 0229). Create Drive makes
// every day's route ready first (a route on another drive, or saved from a
// link, as the organizer's copy), then the drive with all of them in one call
// (drive_create_with_routes, 0239); refused, everything typed stays and only
// this try's copies are undone.
import { myOrgs, rpc, sessionUserId, signedIn } from "/assets/club-api.js?v=7bd1db9778";
import { clubMark, draw, html, icon, onColor, url } from "/assets/app-ui.js?v=6229a69078";
import { isoToday } from "/assets/app-data.js?v=e7a0bda6f4";
import { ask, toggleMenu, toast } from "/assets/app-window.js?v=dc81af1be9";
import { clubsMine, mountShell, shellClub } from "/assets/app-shell.js?v=634bf6d3af";
import { SESSION_KEY, SUPABASE_KEY, SUPABASE_URL, accessToken, store } from "/assets/carve-session.js?v=9a2cb34985";
import { signAlbum, uploadPhoto } from "/assets/photo-upload.js?v=9e5622b6f2";
import { dayLinkOf } from "/assets/day-one-link.js?v=a104e5f826";
import { REG_WORDS, regProblem } from "/assets/registration-link.js?v=9e3fc1b900";
import { lockOf } from "/assets/club-lock-words.js?v=1550b22aff";
import { FREE_DRIVE_WORDS, lookColors } from "/assets/club-words.js?v=e72691bedb";
import { routeMap } from "/assets/app-new-drive-map.js?v=2f945b6267";
import { copyNotes, copyOk, dropRoute, makeReady, nameRoutes, readRoutes, retimeRoutes, routesOnDrives, idOf } from "/assets/app-new-drive-routes.js?v=748953ae65";
import { askKeep, chooseRoute, chooseVisibility, refuse, sayWrong } from "/assets/app-new-drive-windows.js?v=9dd35be29c";
import {
  WORDS, addDay, addRouteLine, blankDrive, copyOfSaved, dayChanges, driveBody, driveOfPlan, driveOfSaved, endsText, goesAtOnce, lineOf, newDriveHref, patchOf, planOf,
  problemOf, ready, refusedRoute, removeDay, roadsOf, routeNameFor, sameDrive, setDate, setLeave, setMeet, statsOf, tintOf, townOf, visibilityLine, whenWords,
} from "/assets/new-drive-words.js?v=437b907757";

const q = new URLSearchParams(location.search);
const MODE = q.get("drive") ? "edit" : q.get("copy") ? "copy" : "new";
const FROM = q.get("drive") || q.get("copy");
const MOST_DAYS = 14;
const page = document.getElementById("nd");
const $ = (name) => page.querySelector(`[data-nd="${name}"]`);

let org = null;
let draftId = q.get("draft") || null;
let zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
let drive = blankDrive();
let start = null; // as it opened: edited when they differ
let was = null; // Edit Details: as it is on the server
const first = new Map(); // a saved day's route as the page opened: the link its drivers have
let sent = null; // a drive whose answer never came: { token, name, dates, got }
let day = 0; // the day shown
let busy = "";
let uploading = null; // the cover on its way up
let picture = null; // { path, src }: the cover's picture
let map = null;
const towns = new Map(); // "lat,lon" → its town
const prepared = new Map(); // a day's picked route → { rid, token, copy }, made ready by an earlier try
let safe = null; // the form as a reload brings it back: as it opened, or as it's saved
let madeAt = null; // the new drive's address, once it's made
let stale = false; // saved, and leaving: what's drawn is from before
let leaving = false; // the page itself is going
// The route just planned, still to be read or saved: { id, day }, in the address till then.
let brought = MODE !== "edit" && q.get("route") ? { id: idOf(q.get("route")), day: Number(q.get("day")) || 1 } : null;
// The draft was made only to open the planner, so Discard takes it too. This
// tab knows which (TRIP), and this page that it's the planner's way back or
// this visit's own (history.state): opened from Drafts, or saved, it's theirs.
const TRIP = "carve.newdrive.trip";
let trip = false;
const copyJson = (v) => JSON.parse(JSON.stringify(v));

const clubPage = () => (org?.share_token ? `/club/${encodeURIComponent(org.share_token)}` : `/club/?org=${encodeURIComponent(org?.id || q.get("org") || "")}`);
const planFirst = () => `/club/?org=${encodeURIComponent(org.id)}&startclub`;
const go = (to) => { leaving = true; location.href = to; };
/// Done here, so the browser's Back never comes back to the form: to the page
/// they came from when `to` is that one, else to `to` in the form's place.
const leave = (to) => {
  if (leaving) return; // pressed twice: one step back
  leaving = true;
  const nav = window.navigation;
  if (nav?.entries?.()[nav.currentEntry.index - 1]?.url === new URL(to, location).href) history.back();
  else location.replace(to);
};
const back = async () => leave(MODE === "new" ? clubPage() : (await dayLinkOf(FROM, day + 1)) || clubPage());

function setAddress() {
  history.replaceState({ ...history.state, trip }, "", newDriveHref(org.id, draftId, MODE === "copy" ? FROM : null) + (brought ? `&route=${encodeURIComponent(brought.id)}&day=${brought.day}` : ""));
}
function setTrip(on) {
  trip = on;
  try {
    if (on) sessionStorage.setItem(TRIP, draftId);
    else if (sessionStorage.getItem(TRIP) === draftId) sessionStorage.removeItem(TRIP);
  } catch { /* not kept: the draft stays in Drafts */ }
}
/// Still a trip's: Save Draft on a later page ends it for this one too, which the browser's Back may bring back as it was.
function tripKept() {
  try { return trip && sessionStorage.getItem(TRIP) === draftId; } catch { return false; }
}
// The drive a draft became, for a form from before the planner that's still behind it.
const MADE = "carve.newdrive.made.";
const madeOf = (id) => { try { return id && sessionStorage.getItem(MADE + id); } catch { return null; } };
// Brought back like that: the drive it made; read again, when what's drawn is
// from before it was saved; else the form as it was left, free to press.
addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  const left = leaving;
  leaving = true;
  const drove = madeAt || madeOf(draftId);
  if (drove) return location.replace(drove);
  if (stale || (trip && !tripKept())) return location.reload();
  leaving = false;
  if (left) setBusy("");
});
// Left some other way with something typed that isn't saved: the browser asks.
addEventListener("beforeunload", (e) => { if (safe && !leaving && !madeAt && (uploading || !sameDrive(drive, safe))) e.preventDefault(); });
function readTrip() {
  let kept = null, from = null;
  try { kept = sessionStorage.getItem(TRIP); from = new URL(document.referrer); } catch { /* neither */ }
  const back = from?.origin === location.origin && from.pathname === "/plan/" && from.searchParams.get("newdrive") === draftId;
  setTrip(kept === draftId && (back || !!history.state?.trip));
}

// ── The page ──
const cap = { new: "NEW DRIVE", edit: "EDIT DETAILS", copy: "DUPLICATE DRIVE" }[MODE];
function frame() {
  const colors = lookColors(org.color);
  const css = document.documentElement.style;
  if (colors.club) for (const [k, v] of [["--nd-l", colors.club], ["--nd-lt", colors.textLight], ["--nd-lo", onColor(colors.club)], ["--nd-lb", tintOf(colors.club)], ["--nd-d", colors.text], ["--nd-do", onColor(colors.text) === "#fff" ? "#fff" : "#0E1210"]]) css.setProperty(k, v);
  draw(page, html`<div class="nd-map" data-nd="map" aria-label="Map"></div>
<div class="nd-add" data-nd="add"><button type="button" class="btn" data-do="route">${icon("plus", 20)}Add a route</button><span data-nd="add-line"></span></div>
<div class="nd-pill" data-nd="pill" hidden><span data-nd="ends"></span><button type="button" class="btn" data-do="route">Change</button></div>
<button type="button" class="nd-cancel" data-do="cancel" aria-label="Cancel"><span>Cancel</span>${icon("x", 21)}</button>
<span class="nd-title" data-nd="title" aria-hidden="true">${WORDS.title[MODE]}</span>
<section class="nd-panel" data-nd="panel" aria-label="${WORDS.title[MODE]}"><div class="nd-body">
<h1 class="caps nd-cap">${cap}</h1>
<div class="nd-form">
<div class="nd-names"><input class="nd-name" data-nd="name" aria-label="Drive name" placeholder="Name this drive" maxlength="80" autocomplete="off"><div class="nd-club">${clubMark(org, 24)}<span>${org.name}</span></div></div>
<div class="nd-cover" data-nd="cover"></div>
<div class="nd-about"><h2 class="h2">About this drive</h2><span>From ${org.name}</span><textarea data-nd="about" aria-label="About this drive" maxlength="1000" placeholder="The plan for the day: the pace, the stops, where you’ll end up."></textarea></div>
<div class="nd-when"><div class="nd-days" data-nd="days" role="group" aria-label="Days"></div>
<p class="nd-err" data-nd="day-err" role="alert" hidden></p>
<div class="nd-fs">${[["date", "cal", "Date"], ["meet", "clock", "Meet time"], ["leave", "clock", "Leave time"]].map(([k, i, label]) => html`<label class="nd-f" data-f="${k}"><span aria-hidden="true">${icon(i, 18)}<span></span></span><input type="${k === "date" ? "date" : "time"}" aria-label="${label}"${k === "date" ? "" : html` step="300"`}></label>`)}</div>
<div class="card nd-stats" data-nd="stats" hidden></div></div>
<label class="fld nd-link"><span>${REG_WORDS.label}${MODE === "edit" ? "" : html` <i>Optional</i>`}</span><input data-nd="link" type="url" inputmode="url" autocomplete="off" placeholder="${REG_WORDS.placeholder}"></label>
<button type="button" class="card nd-vis" data-do="vis">${icon("eye", 21)}<span><b>Route Visibility</b><span data-nd="vis"></span></span>${icon("right", 16)}</button>
</div></div>
<div class="nd-foot"><p class="nd-err" data-nd="err" role="alert" hidden></p><div>${MODE === "new" ? html`<button type="button" class="btn quiet" data-do="draft">${WORDS.saveDraft}</button>` : ""}<button type="button" class="btn" data-do="save"></button></div></div></section>
<input type="file" data-nd="file" accept="image/*" hidden>`);
  $("name").value = drive.name;
  $("about").value = drive.about;
  $("link").value = drive.link;
  map = routeMap($("map"), $("panel"));
}

function paint() {
  const d = drive.days[day], route = d.route;
  page.classList.toggle("routed", !!route);
  $("add").hidden = !!route;
  $("add-line").textContent = addRouteLine(day, drive.days.length);
  $("pill").hidden = !route;
  paintEnds();
  paintCover();
  paintDays();
  whenWords(d).forEach(([text, set], i) => {
    const f = page.querySelectorAll(".nd-f")[i], key = f.dataset.f, input = f.lastElementChild;
    f.querySelector("span > span").textContent = text;
    f.classList.toggle("set", set);
    if (input.value !== (d[key] || "")) input.value = d[key] || "";
    if (key === "date") input.min = d.id ? "" : isoToday(zone);
  });
  $("stats").hidden = !route;
  if (route) draw($("stats"), html`${statsOf(route.payload).map(([v, k]) => html`<span><b class="fig">${v}</b><span>${k}</span></span>`)}`);
  $("vis").textContent = visibilityLine(drive.vis);
  paintFoot();
  paintMap(route);
}
let onMap;
function paintMap(route) {
  if (onMap === (route?.id || null)) return;
  onMap = route?.id || null;
  map.show(route ? lineOf(route.payload) : []);
}
function paintFoot() {
  const save = page.querySelector('[data-do="save"]');
  const can = MODE === "edit" ? ready(drive, { routes: false }) && !sameForm() : ready(drive);
  save.textContent = MODE === "edit" ? (busy === "save" ? WORDS.saving : WORDS.save) : busy === "save" ? WORDS.creating : WORDS.createDrive;
  save.classList.toggle("off", !can);
  save.disabled = !can || !!busy;
  const draft = page.querySelector('[data-do="draft"]');
  if (draft) { draft.textContent = busy === "draft" ? WORDS.saving : WORDS.saveDraft; draft.disabled = !!busy; }
  $("panel").querySelector(".nd-form").inert = !!busy;
  for (const b of page.querySelectorAll('[data-do="route"], [data-do="cancel"]')) b.disabled = !!busy;
}
function paintEnds() {
  const route = drive.days[day].route, p = route?.payload;
  $("ends").textContent = (p && endsText(townAt(p.start), townAt(p.end))) || route?.name || "";
}

/// A route end's town: its own label, else the planner's lookup (once).
function townAt(p) {
  const own = townOf(p);
  if (own) return own;
  const lat = Number(p?.latitude ?? p?.lat), lon = Number(p?.longitude ?? p?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (!towns.has(key)) {
    towns.set(key, "");
    townNear(lat, lon).then((town) => { if (town) { towns.set(key, town); paintEnds(); } });
  }
  return towns.get(key);
}
async function townNear(lat, lon) {
  try {
    const token = await accessToken().catch(() => null);
    const r = await fetch(`${SUPABASE_URL}/functions/v1/planner`, {
      method: "POST", headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}` },
      body: JSON.stringify({ action: "reverse", at: { lat, lon } }),
    });
    const said = r.ok ? await r.json() : {};
    return String(said.town || said.name || "").split(",")[0].trim();
  } catch { return ""; }
}

// ── The cover ──
let coverDrawn = "";
function paintCover() {
  const own = !!(drive.cover?.path || drive.photoUrl);
  const src = drive.cover?.path ? (picture?.path === drive.cover.path ? picture.src : "") : url(drive.photoUrl || drive.days[0].route?.payload?.photo?.url);
  const key = JSON.stringify([own, src, !!uploading]);
  if (key === coverDrawn) return;
  coverDrawn = key;
  draw($("cover"), own || src || uploading
    ? html`<div class="nd-pic">${src ? html`<img src="${src}" alt="Cover photo">` : ""}<button type="button" class="btn quiet" data-do="cover"${uploading ? html` disabled` : ""}>${uploading ? WORDS.coverChecking : html`${icon("pencil", 16)}${own ? "Change" : "The route’s photo · Change"}`}</button></div>`
    : html`<button type="button" class="nd-slot" data-do="cover"><b>+ Add a cover photo</b><span>Or skip it and use the route’s photo</span></button>`);
  // One that can't be shown: the plain box and Change, no broken picture.
  $("cover").querySelector("img")?.addEventListener("error", (e) => e.target.remove(), { once: true });
}
/// A private photo's picture, signed for this session (0160); one just picked shows from its file.
async function showCover(path, file) {
  const inside = path.replace(/^album-photos\//, "");
  const src = file ? URL.createObjectURL(file) : (await signAlbum([inside]).catch(() => ({})))[inside];
  if (drive.cover?.path !== path) return;
  // A blob: of ours isn't an address url() lets through: straight in.
  picture = { path, src: src || "" };
  paintCover();
}
function takeCover(file) {
  if (busy || uploading || !file) return;
  say("");
  const mine = (uploading = uploadPhoto(file, sessionUserId(), { album: true }).then((up) => {
    drive.cover = { path: up.path, width: up.width, height: up.height };
    drive.photoUrl = null;
    uploading = null;
    return showCover(up.path, file);
  }, (failure) => { uploading = null; say(failure.message || WORDS.coverFailed); }).then(paint));
  paint();
  return mine;
}
function onCover(button) {
  if (!drive.cover?.path && !drive.photoUrl) return $("file").click();
  toggleMenu(button, [
    { label: "Choose a photo", icon: "photo", run: () => $("file").click() },
    { label: "Remove", icon: "trash", danger: true, run: () => { drive.cover = drive.photoUrl = null; say(""); paint(); } },
  ], { label: "Cover photo" });
}

// ── The days ──
function paintDays() {
  const box = $("days"), held = box.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  draw(box, html`${drive.days.map((_, i) => {
    const pick = html`<button type="button" class="nd-day" data-k="d${i}" data-day="${i}" aria-pressed="${String(i === day)}">Day ${i + 1}</button>`;
    return i ? html`<span class="nd-dayx${i === day ? " on" : ""}">${pick}<button type="button" data-k="x${i}" data-off="${i}" aria-label="Remove Day ${i + 1}">${icon("x", 14)}</button></span>` : pick;
  })}${drive.days.length < MOST_DAYS ? html`<button type="button" class="nd-more" data-k="add" data-do="add-day">+ Add a day</button>` : ""}`);
  if (held) (box.querySelector(`[data-k="${held}"]`) || box.querySelector(`[data-day="${day}"]`)).focus({ preventScroll: true });
}
async function takeOff(i) {
  const go_ = goesAtOnce(drive.days[i]) || (await ask({ title: `Remove Day ${i + 1}?`, line: "Its route, date and times come off this drive. The route stays in your saved routes.", action: `Remove Day ${i + 1}` }));
  if (!go_) return;
  day = removeDay(drive, i, day);
  say("");
  paint();
}

// ── What's said ──
/// Nothing, a line over the buttons, or a day's own under its pills with that day shown.
function say(text, at = null) {
  if (text && at != null) day = at;
  for (const [name, on] of [["day-err", text && at != null], ["err", text && at == null]]) { sayWrong($(name), on ? text : ""); }
  if (text && at != null) { paint(); $("day-err").scrollIntoView({ block: "center" }); }
}
function setBusy(what) { busy = what; paintFoot(); }
const plainFailure = (failure, other) => {
  if (failure?.code === "sign_in") return WORDS.signInAgain;
  const code = `${failure?.code || ""} ${failure?.details || ""} ${failure?.message || ""}`;
  if (/free_drive_limit/.test(code)) return FREE_DRIVE_WORDS.limits;
  if (/not_organizer/.test(code)) return WORDS.notOrganizer;
  if (/day_past/.test(code)) return "Pick a date from today on.";
  if (/meet_soon/.test(code)) return "Meet at least 30 minutes from now.";
  if (/date_taken/.test(code)) return WORDS.dateTaken;
  if (/link_unsafe/.test(code)) return REG_WORDS.unsafe.replace("'", "’");
  if (/club_route_copy/.test(code)) return refusedRoute();
  return failure?.said || other;
};
const said = (text) => Object.assign(new Error(text), { said: text });

// ── Its route ──
function onRoute() {
  const at = day;
  chooseRoute({
    current: drive.days[at].route?.id,
    use: (pick) => {
      drive.days[at].route = pick;
      // Another route than the one just planned: a reload doesn't bring that back.
      if (brought?.day === at + 1) { brought = null; setAddress(); }
      say("");
      paint();
    },
    plan: () => onPlan(at),
  });
}
/// Plan a New Route: this page kept first, then the planner. A new drive is
/// kept as a draft, and the planner's told which and for which day; a drive
/// that exists has its own planner address, as Edit Route's, with &new: a new
/// route, never the one that day has.
async function onPlan(at) {
  if (MODE === "edit") {
    const to = (i) => `/plan/?drive=${encodeURIComponent(FROM)}&day=${i + 1}&new`;
    if (sameForm()) return go(to(at));
    // Not saved, only a day the drive has already can be planned for.
    const there = was.days.findIndex((d) => d.id && d.id === drive.days[at].id);
    if (await dateLocked()) return;
    const did = await askKeep({ title: WORDS.saveFirst, line: WORDS.saveFirstLine, keep: WORDS.save, drop: there < 0 ? null : "Don’t Save", save: saveEdits });
    if (did) go(to(did === "save" ? at : there));
    return;
  }
  // Nothing asked, as in the apps (ND-2, 12/16): the planner brings its route
  // back to this drive. The draft is how the web keeps the form meanwhile.
  setBusy("draft");
  say("");
  try { await saveDraft(true); go(`/plan/?newdrive=${encodeURIComponent(draftId)}&org=${encodeURIComponent(org.id)}&day=${at + 1}${MODE === "copy" ? `&copy=${encodeURIComponent(FROM)}` : ""}`); } catch (failure) { say(failure.message); }
  setBusy("");
}

// ── Keeping it ──
/// The drive as it stands, private to its author (draft_save with the club,
/// 0229). `toPlan`: only to open the planner, so a draft made now is a trip's.
async function saveDraft(toPlan = false) {
  await uploading;
  const theirs = !!draftId && !tripKept();
  const body = (id) => ({ p_id: id, p_name: drive.name.trim(), p_roads: roadsOf(drive), p_plan: planOf(drive, day), p_org: org.id });
  try {
    // One deleted elsewhere is kept as a new one.
    const got = await rpc("draft_save", body(draftId)).catch((failure) => { if (failure.code !== "not_found" || !draftId) throw failure; return rpc("draft_save", body(null)); });
    if (got?.id) draftId = got.id;
  } catch (failure) {
    throw said(failure.code === "draft_cap" ? WORDS.draftFull : plainFailure(failure, WORDS.draftFailed));
  }
  setTrip(toPlan && !theirs);
  brought = null;
  setAddress();
  await nameRoutes(drive, { draft: draftId });
  safe = copyJson(drive);
  stale = !toPlan;
}
async function onDraft() {
  setBusy("draft");
  say("");
  try { await saveDraft(); leave(clubPage()); } catch (failure) { setBusy(""); say(failure.message); }
}
const sameForm = () => sameDrive(drive, start);
/// Left without keeping it: a draft made only to open the planner goes too.
async function dropTrip() {
  if (!tripKept()) return;
  try { await rpc("draft_delete", { p_id: draftId }); } catch (failure) { if (failure.code !== "not_found") throw said(WORDS.discardFailed); }
  setTrip(false);
  draftId = null;
}
async function onCancel() {
  if (sameForm() && !uploading) {
    try { await dropTrip(); } catch (failure) { return say(failure.message); }
    return back();
  }
  if (MODE !== "new") return (await ask({ title: MODE === "copy" ? WORDS.leaveCopy : WORDS.leaveEdit, action: WORDS.leave, cancel: WORDS.keepEditing, act: dropTrip })) && back();
  if (await askKeep({ title: WORDS.saveAsDraft, keep: WORDS.saveDraft, drop: WORDS.discard, save: () => saveDraft(), discard: dropTrip })) back();
}

// ── Create Drive ──
/// These days' routes ready, each its own: a route that's on another day of
/// the drive too goes on as the organizer's copy, with its own link. `used`:
/// the ones on other drives, asked for before anything's made or saved.
/// → { got: day → { rid, token, copy }, undo }. One that can't be used is said
/// with its day shown.
async function readyRoutes(days, used) {
  // Said before anything's made (a duplicate's routes are the club's own already).
  const ids = [...new Set(days.map((d) => d.route).filter((r) => !r.from && !prepared.has(r)).map((r) => r.id))];
  const ok = await copyOk(ids);
  const bad = ok ? days.find((d) => !d.route.from && ids.includes(d.route.id) && !ok.has(d.route.id)) : null;
  if (bad) { refuse(bad.route.id); throw Object.assign(said(refusedRoute(bad.route.name)), { day: drive.days.indexOf(bad) }); }
  // What each day has: on the server, then as it's made ready here. A day's
  // own first route is the one being changed, but not free for another day:
  // the link its drivers have would open that day.
  const has = new Map(drive.days.map((d) => { const r = savedDay(d)?.route; return [d, r ? [r.id, ...(r.rest || []).map((x) => idOf(x.route_id))] : []]; }));
  const now = [];
  // `on`: the routes that are on the drive all the same, so their copies stay.
  const undo = async (on = new Set()) => { for (const [r, rid] of now) if (!on.has(rid)) { prepared.delete(r); await dropRoute(rid); } };
  const got = new Map();
  for (const d of days) {
    const r = d.route;
    const taken = new Set([...used, ...drive.days.flatMap((x) => (x === d ? has.get(x).slice(1) : [...has.get(x), first.get(x.id)]))]);
    if (!prepared.has(r) || taken.has(prepared.get(r).rid)) {
      try {
        const one = await makeReady(r, taken, routeNameFor(drive.name, drive.days.indexOf(d), drive.days.length));
        prepared.set(r, one);
        if (one.copy) now.push([r, one.rid]);
      } catch (failure) {
        await undo();
        if (failure.code === "club_route_copy") refuse(r.id);
        throw Object.assign(said(failure.code === "club_route_copy" ? refusedRoute(r.name) : failure.code === "no_road" ? WORDS.noRoad : plainFailure(failure, MODE === "edit" ? WORDS.saveFailed : WORDS.makeFailed)), { day: drive.days.indexOf(d) });
      }
    }
    got.set(d, prepared.get(r));
    has.get(d).push(prepared.get(r).rid);
  }
  return { got, undo };
}
async function afterCopies(got) {
  for (const [{ route }, one] of got) if (one.copy && !one.notes) { one.notes = true; await copyNotes(route.id, one.rid, !!route.from); }
}
/// The form with each copied route left out: those have the drive's name already.
const planned = (got) => ({ ...drive, days: drive.days.map((d) => ({ ...d, route: d.route && !got.get(d)?.copy ? d.route : null })) });

/// The drive that link opens, when it's the one sent: its id; null, it isn't; undefined, can't tell.
const madeBy = async ({ token, name, dates }) => {
  const x = await rpc("route_drive", { p_share_token: token }).catch((e) => (e.code && e.code !== "sign_in" ? null : undefined));
  return x === undefined ? undefined : x?.drive_id && x.drive_name === name && (x.days || []).map((d) => d.date).join() === dates ? x.drive_id : null;
};
async function made(id, { token, got }) {
  madeAt = `/${token}`;
  try { if (draftId) sessionStorage.setItem(MADE + draftId, madeAt); } catch { /* only for Back */ }
  await afterCopies(got);
  await nameRoutes(planned(got), { drive: id, draft: draftId });
  if (drive.groups >= 2) await rpc("run_group_count_set", { p_drive_id: id, p_count: drive.groups }).catch(() => null);
  await retimeRoutes(id);
  return madeAt;
}
async function create() {
  await uploading;
  // The last try's answer never came: that drive, if it was made, not a second one.
  if (sent) {
    const id = await madeBy(sent);
    if (id === undefined) throw said(WORDS.makeFailed);
    if (id) return made(id, sent);
    sent = null;
  }
  const ok = await rpc("drive_create_ok", { p_org_id: org.id, p_days: drive.days.map((d) => ({ date: d.date })) });
  if (ok && !ok.ok) {
    if (ok.reason === "needs_plan") return planFirst();
    throw said(plainFailure({ code: ok.reason }, WORDS.makeFailed));
  }
  const { got, undo } = await readyRoutes(drive.days, await routesOnDrives());
  const routes = drive.days.map((d, i) => ({ day: i + 1, route_id: got.get(d).rid, share_token: got.get(d).token }));
  let id = null;
  try {
    const made = await rpc("drive_create_with_routes", { p_org_id: org.id, p_drive: driveBody(drive, zone), p_routes: routes, ...(draftId ? { p_draft: draftId } : {}) });
    id = made?.id || made?.drive_id;
    if (!id) throw new Error("no id");
  } catch (failure) {
    // No answer at all (the connection dropped): the drive may be made, and then these routes are its own.
    // The sign-in ended: they can't be taken back, and are used at the next try.
    const mine = { token: routes[0].share_token, name: drive.name.trim(), dates: drive.days.map((d) => d.date).join(), got };
    const there = failure.code === "sign_in" ? undefined : failure.code ? null : await madeBy(mine);
    if (there) id = there;
    else if (there === null) await undo();
    else if (failure.code !== "sign_in") sent = mine; // can't tell: asked first at the next try
    if (!id) {
      if (failure.code === "needs_plan") return planFirst();
      if (failure.code === "bad_input" && /cover/.test(String(failure.details || ""))) { drive.cover = null; paint(); throw said(WORDS.coverRefused); }
      if (failure.code === "bad_input" && /route|share/.test(String(failure.details || ""))) throw said(WORDS.routeGone);
      throw said(plainFailure(failure, WORDS.makeFailed));
    }
  }
  return made(id, { token: routes[0].share_token, got });
}

// ── Edit Details ──
/// A day as it is on the server; undefined for one added here.
const savedDay = (d) => was?.days.find((x) => x.id && x.id === d.id);
const shownCover = (list) => (list || []).find((p) => p.cover) || null;
async function readSaved(id) {
  const [d, routes, album, board] = await Promise.all([
    rpc("drive_get", { p_drive_id: id }), rpc("drive_routes", { p_drive_id: id }),
    MODE === "edit" ? rpc("drive_album", { p_drive_id: id, p_token: null }).catch(() => null) : null,
    MODE === "copy" ? rpc("run_group_board", { p_drive_id: id }).catch(() => null) : null,
  ]);
  return { d, routes: Array.isArray(routes) ? routes : [], cover: shownCover(album?.photos), groups: Number(board?.group_count) || 0 };
}
/// What the form changed, in the apps' order: the drive's own, its days, its
/// cover, its routes. Part way and refused, what went through is kept as
/// saved and the rest stays typed.
// The days whose date, leave time or route this page has changed, kept through a save refused half way: their routes
// are timed again once it's all saved.
const retime = new Set();
async function saveEdits() {
  await uploading;
  const wrong = wrongWith();
  if (wrong) throw said(wrong.text);
  let undo = null, got = null;
  try {
    const same = (d) => d.route && d.route.id === savedDay(d)?.route?.id;
    // Two days on one route, so on one link, from before each had its own: the later one gets a copy, notes and all.
    for (const [i, d] of drive.days.entries()) if (same(d) && drive.days.slice(0, i).some((x) => same(x) && x.route.id === d.route.id)) d.route.from = true;
    const moved = drive.days.filter((d) => d.route && (!same(d) || d.route.from));
    const used = moved.length ? await routesOnDrives(FROM) : null;
    const patch = patchOf(was, drive);
    if (patch) { await rpc("drive_update", { p_drive_id: FROM, p_patch: patch }); }
    const { gone, put } = dayChanges(was, drive);
    for (const id of gone) await rpc("drive_day_delete", { p_day_id: id });
    for (const d of put) {
      d.id ||= crypto.randomUUID();
      const old = savedDay(d);
      if (old?.date !== d.date || old?.leave !== d.leave) retime.add(d.id);
      await rpc("drive_day_put", { p_drive_id: FROM, p_day: { id: d.id, date: d.date, meet: d.meet, leave: d.leave, place: d.place ?? null } });
    }
    if (drive.cover?.path !== was.cover?.path) {
      if (drive.cover) {
        const c = drive.cover;
        const added = await rpc("drive_album_add", { p_drive_id: FROM, p_token: null, p_url: c.path, p_width: c.width || null, p_height: c.height || null });
        await rpc("drive_cover_set", { p_drive_id: FROM, p_photo_id: added.id });
      } else await rpc("drive_cover_set", { p_drive_id: FROM, p_photo_id: null });
    } else if (was.coverId && !drive.cover && !drive.photoUrl) await rpc("drive_cover_set", { p_drive_id: FROM, p_photo_id: null });
    if (moved.length) {
      const r = await readyRoutes(moved, used);
      ({ undo, got } = r);
      for (const d of moved) {
        const { rid, token } = r.got.get(d);
        retime.add(d.id); // before it's sent: its answer may be lost
        await rpc("drive_day_routes_set", { p_day_id: d.id, p_routes: [{ route_id: rid, share_token: token }, ...(savedDay(d)?.route?.rest || [])] });
      }
      await afterCopies(r.got);
      await nameRoutes(planned(r.got), { drive: FROM });
    } else await nameRoutes(drive, { drive: FROM });
    safe = copyJson(drive);
    stale = true;
    await retimeRoutes(FROM, retime);
  } catch (failure) {
    // What's on the drive now, whatever the page heard: only a copy that isn't on it goes. Unread, they all stay.
    const now = await readSaved(FROM).catch(() => null);
    if (now) {
      was = driveOfSaved(now.d, now.routes, now.cover);
      start = copyJson(was);
      const on = new Set(now.routes.map((r) => idOf(r.route_id)));
      await undo?.(on);
      if (got) await afterCopies(new Map([...got].filter(([, one]) => on.has(one.rid))));
      // The days that did move, in case they leave it here; not waited for, and again once it's all saved.
      retimeRoutes(FROM, new Set(retime));
    }
    throw Object.assign(said(plainFailure(failure, WORDS.saveFailed)), { day: failure.day });
  }
}

/// The first thing in the way: { text, day? }.
function wrongWith() {
  const link = regProblem(drive.link);
  return problemOf(drive, { zone, saved: was?.days }) || (link ? { text: String(link).replace("'", "’") } : null);
}
/// A drive that's over, given a new date or another day: planning a new one,
/// which is Club's (Chris 12/26). Everything else on it stays theirs to change.
const newlyDated = () => MODE === "edit" && was.days.every((d) => d.date < isoToday(zone)) && dayChanges(was, drive).put.some((d) => savedDay(d)?.date !== d.date);
/// Locked: its window instead, and true. Asked again first, as the club may
/// have its plan since this page opened. The checkout opens in its own tab:
/// what's typed here isn't kept anywhere else.
async function dateLocked() {
  if (!newlyDated() || !lockOf([org], org.id)) return false;
  setBusy("save");
  try {
    org = (await myOrgs().catch(() => [])).find((o) => o.id === org.id) || org;
    if (!lockOf([org], org.id)) return false;
    await (await import("/assets/club-lock.js?v=64cd5c519b")).openLock("reuse", org, { drive: was.name, tab: true });
  } catch { say(WORDS.saveFailed); } finally { setBusy(""); }
  return true;
}
async function onSave() {
  const wrong = wrongWith();
  if (wrong) return say(wrong.text, wrong.day ?? null);
  say("");
  if (await dateLocked()) return;
  setBusy("save");
  try {
    if (MODE === "edit") { await saveEdits(); return back(); }
    leave(await create());
  } catch (failure) {
    setBusy("");
    paint();
    say(failure.said || plainFailure(failure, MODE === "edit" ? WORDS.saveFailed : WORDS.makeFailed), failure.day ?? null);
  }
}

// ── Pressing and typing ──
const DO = {
  route: onRoute, cancel: onCancel, draft: onDraft, save: onSave, cover: onCover,
  "add-day": () => { day = addDay(drive); say(""); paint(); },
  vis: () => chooseVisibility({ vis: drive.vis, days: drive.days, zone, done: (vis) => { drive.vis = vis; say(""); paint(); } }),
};
function wire() {
  page.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || busy) return;
    entered = null;
    if (b.dataset.do) DO[b.dataset.do](b);
    else if (b.dataset.off) takeOff(+b.dataset.off);
    else if (b.dataset.day) { day = +b.dataset.day; say(""); paint(); }
  });
  $("name").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("about").focus(); } });
  for (const key of ["name", "about", "link"]) $(key).addEventListener("input", (e) => { drive[key] = e.target.value; say(""); paintFoot(); });
  $("file").addEventListener("change", (e) => { const f = e.target.files?.[0]; e.target.value = ""; takeCover(f); });
  const cover = $("cover");
  for (const on of ["dragenter", "dragover"]) cover.addEventListener(on, (e) => { e.preventDefault(); cover.classList.add("drop"); });
  for (const off of ["dragleave", "drop"]) cover.addEventListener(off, (e) => { e.preventDefault(); cover.classList.remove("drop"); if (off === "drop") takeCover(e.dataTransfer?.files?.[0]); });
  // A half-typed 9:50 on the way to 9:05 pushes the others too: the next value starts from the days as they were when the field was entered.
  let entered = null;
  const enter = (field) => { entered = { field, days: drive.days.map(({ date, meet, leave, leaveSet }) => ({ date, meet, leave, leaveSet: !!leaveSet })) }; };
  const SET = { date: (v) => setDate(drive, day, v), meet: (v) => setMeet(drive.days[day], v), leave: (v) => setLeave(drive.days[day], v) };
  for (const f of page.querySelectorAll(".nd-f")) {
    const input = f.lastElementChild;
    let typed = false;
    input.addEventListener("focus", () => enter(input));
    input.addEventListener("keydown", () => { typed = true; });
    input.addEventListener("click", () => { typed = false; try { input.showPicker(); } catch { /* typed into instead */ } });
    const set = () => {
      const v = input.value;
      if (v && f.dataset.f === "date" && v < "2000") return; // a year half typed
      if (v === (drive.days[day][f.dataset.f] || "")) return;
      if (entered?.field === input) entered.days.forEach((d, i) => Object.assign(drive.days[i], d));
      else enter(input);
      SET[f.dataset.f](v);
      say("");
      paint();
    };
    // Safari says `change` only as the field is left: the page drawn again under the press on a button then would lose it.
    input.addEventListener("input", set);
    input.addEventListener("change", () => { set(); if (!typed && f.dataset.f === "date" && !matchMedia("(pointer: coarse)").matches) input.blur(); }); // picked: its words again. An iPhone says so as its calendar opens
  }
}

// ── Opening ──
function instead(text, button) {
  page.className = "nd-none-page";
  draw(page, html`<p>${text}</p>${button || ""}`);
  page.removeAttribute("aria-busy");
}
/// Where the club's most recent drive with a route starts: the empty map opens there.
async function clubStart() {
  try {
    const d = ((await rpc("org_drives", { p_org_id: org.id })) || []).find((x) => x.status !== "cancelled" && (x.days || []).some((y) => y.routed));
    if (!d) return;
    const rows = (await rpc("drive_routes", { p_drive_id: d.id })) || [];
    const p = (rows.find((x) => x.day_id === d.days.find((y) => y.routed).id) || rows[0])?.payload?.start;
    const at = [Number(p?.longitude ?? p?.lon), Number(p?.latitude ?? p?.lat)];
    if (at.every(Number.isFinite)) map.home(at);
  } catch { /* the country instead */ }
}
/// Its draft, over the form. A read that fails is thrown, the address kept.
async function openDraft() {
  readTrip();
  const got = await rpc("draft_get", { p_id: draftId }).catch((failure) => { if (failure.code === "not_found") return null; throw failure; });
  const opened = got && got.org_id === org.id ? driveOfPlan(got.plan) : null;
  if (!opened) {
    setTrip(false);
    draftId = null;
    setAddress();
    return toast(WORDS.draftGone);
  }
  // The duplicated drive's routes are as that drive has them: a co-organizer's
  // can't be read among their own.
  const its = new Map(drive.days.filter((d) => d.route).map((d) => [d.route.id, d.route]));
  const { choosingDay, ...rest } = opened;
  const own = await readRoutes(roadsOf(rest).filter((id) => !its.has(id)));
  day = choosingDay;
  drive = rest;
  // A pick of its own for each day, the same route on two of them too.
  for (const d of drive.days) if (d.route) { const r = its.get(d.route.id) || own.get(d.route.id); d.route = r ? { ...r } : null; }
  if (!trip) start = copyJson(drive);
}
/// Back from the planner with the route planned for a day. The address keeps it
/// till the draft is saved, so a reload has it too, and a read that failed
/// (thrown) can be tried again.
async function takePlanned() {
  const pick = (await readRoutes([brought.id])).get(brought.id);
  if (!pick) {
    brought = null;
    setAddress();
    return toast(WORDS.routeGone);
  }
  day = Math.min(Math.max(brought.day, 1), drive.days.length) - 1;
  drive.days[day].route = pick;
}
const notOpened = (failure) => {
  instead(failure.message || WORDS.openFailed, html`<button type="button" class="btn" data-again>${WORDS.tryAgain}</button>`);
  page.querySelector("[data-again]").addEventListener("click", () => location.reload());
};

async function open() {
  if (madeOf(draftId)) return location.replace(madeOf(draftId));
  if (!(await signedIn())) {
    // The sign-in had ended: once more, drawn signed out (the page's head looks for a stored one).
    if (document.documentElement.classList.contains("shell") && !store.get(SESSION_KEY)) return location.reload();
    document.documentElement.classList.remove("shell");
    instead(WORDS.signIn, html`<button type="button" class="btn" data-in>Sign In</button>`);
    page.querySelector("[data-in]").addEventListener("click", () => window.carveSignIn?.({ returnTo: location.pathname + location.search }));
    return;
  }
  mountShell({ key: "clubs", rail: true });
  let saved = null;
  try {
    const mine = await myOrgs();
    if (MODE !== "new") {
      saved = await readSaved(FROM).catch((failure) => { if (/not_found|not_organizer|42501|sign_in/.test(`${failure.code} ${failure.message}`)) return null; throw failure; });
      // The duplicated drive gone meanwhile: what's in the draft.
      if (!saved?.d && draftId && q.get("org")) return location.replace(newDriveHref(q.get("org"), draftId) + (brought ? `&route=${brought.id}&day=${brought.day}` : ""));
      if (!saved?.d) return instead(WORDS.notYourDrive);
    }
    org = mine.find((o) => o.id === (saved ? saved.d.org_id : q.get("org"))) || null;
  } catch (failure) {
    return notOpened(failure);
  }
  if (!org) return instead(saved ? WORDS.notYourDrive : WORDS.notYourClub);
  shellClub(org.id);
  clubsMine().then((all) => { org.share_token ||= all?.find((c) => c.id === org.id)?.share_token; }); // the club's page by its link, as they came from it
  // Its free drive made and no plan: the plan first (App-Club-Planning §1).
  if (MODE !== "edit" && !["club", "group"].includes(org.tier) && org.free_drive_state !== "open") return location.replace(planFirst());
  document.title = `${WORDS.title[MODE]} · ${org.name} | Carve`;
  if (saved) {
    zone = saved.d.time_zone || zone;
    was = MODE === "edit" ? driveOfSaved(saved.d, saved.routes, saved.cover) : null;
    drive = MODE === "edit" ? copyJson(was) : copyOfSaved(saved.d, saved.routes, saved.groups);
    day = Math.min(Math.max(Number(q.get("day")) || 1, 1), drive.days.length) - 1;
  }
  for (const d of was?.days || []) if (d.route) first.set(d.id, d.route.id);
  start = copyJson(drive);
  try {
    if (draftId && MODE !== "edit") await openDraft();
    if (brought) await takePlanned();
  } catch (failure) {
    return notOpened(failure);
  }
  safe = copyJson(drive);
  frame();
  wire();
  paint();
  page.removeAttribute("aria-busy");
  if (drive.cover?.path) showCover(drive.cover.path);
  clubStart();
}
open();
// For the browser suite: the form, the day shown, the draft, and the map's centre and zoom.
window.__newDrive = { get drive() { return drive; }, get day() { return day; }, get draftId() { return draftId; }, get mapAt() { return map?.at() || null; }, get mapIdle() { return !!map?.idle(); } };
