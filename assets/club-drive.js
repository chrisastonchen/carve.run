// carve.run/club/drive/, club v2 (the wires' O3 and O4; Chris, 11/9 night).
//   ?org=<club>           New drive: name, the date with meet and leave
//                         times, + Add a day, the pre-run (Club).
//                         Create: one day opens the planner on it; more
//                         open this drive's page. The drive is the club's
//                         it was planned from (Product, 11/9).
//   ?id=<drive>           The drive page: a card per day (Plan route ▾,
//                         then Route ▾: edit, replace or remove it; Share
//                         once it has a route), the pre-run card, More ▾
//                         Edit details and Delete drive.
//   ?id=<drive>&edit      Edit details: the same form, filled in.
//   ?id=<drive>&groups    The groups board (run groups, run-groups.js).
//   ?copy=<drive>         Duplicate (Club home's ⋯): the new-drive form
//                         filled from that drive, dates empty; Create
//                         copies each day's route as a new route and link.
// Pages never act on a GET: every change is a tap.

import { showTips } from "/plan/tour.js?v=5";
import { routeCopy, newShareToken } from "/plan/route-wire.js?v=9";
import { $, el, insert, myOrgs, rpc, select, sessionUserId, signedIn } from "/assets/club-api.js?v=155cf57240";
import { payClub } from "/assets/club-pay.js?v=3302ff4e98";
import { applyLook, coverOf, coverYOf, logoInto } from "/assets/club-look.js?v=deaa5677d5";
import { renderAlbum } from "/assets/drive-album.js?v=a1c3f2f213";
import { ALBUM_UI } from "/plan/club-flags.js?v=6";
import { uploadPhoto } from "/assets/photo-upload.js?v=5235892381";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { dayCardFacts, dayLabel as dateChip, dayShareLabel, firstDay, routeLink, routeLinkText, routePage, shareApexLine } from "/assets/drive-words.js?v=449171fdf9";
import { confirmDelete, confirmRemove } from "/assets/drive-delete.js?v=d7206792e6";
import { timeSelects } from "/assets/club-time.js?v=02f4200f94";
import { openImport, renderBoard } from "/assets/run-groups.js?v=afe7c6a225";
import { MOST_GROUPS, REFUSAL, boardLine, groupsDown, groupsText, groupsUp } from "/assets/run-groups-words.js?v=97350e9980";
import { FREE_DRIVE, FREE_DRIVE_WORDS, priceText, DEFAULT_MEET, TIME_MISSING, addDays, apexWindow, datesText, dayWhenProblem, inDays, zoneNow, leaveAfter, libraryParts, libraryRows, meetLeave, prerunDefault, dayText, blankPattern, formProblemAt, statusChip, timeText, updatedAgo, clubTitle, lookSrc, keepNotesLine } from "/assets/club-words.js?v=faa9a64a58";

const q = new URLSearchParams(location.search);
const status = (text) => { $("cp-status").textContent = text || ""; $("cp-status").hidden = !text; };
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/// The drive's own time zone (a new one: this browser's), for "today".
const driveZone = () => drive?.time_zone || zone();
// Miles in the US and the UK, as the planner's usesMiles.
const miles = () => /^en(-(US|GB))?$/i.test(navigator.language || "en-US");

/// The planner on one day of a drive (O5). Share (O7) and the pre-run (O6)
/// are the day's own route page, carve.run/<token>, in the club's view
/// (share_page.js and club-share.js).
export const plannerUrl = (driveId, n) => `/plan/?drive=${encodeURIComponent(driveId)}&day=${n}`;
/// The pre-drive report (O6b) on day n.
export const reportUrl = (driveId, n) => `/club/drive/report/?id=${encodeURIComponent(driveId)}&day=${n}`;

let org = null;
let drive = null; // drive_get
let driveToken = null; // the drive's own link (0162's drives.share_token, by club_drive)
let routes = []; // drive_routes
let source = null; // Duplicate: the drive copied ({ drive, routes })
let board = null; // run_group_board (run groups, 0130), or null when it can't be read
let groupCount = 0; // the form's "How many driving groups?"
/// The groups board's link.
export const groupsUrl = (driveId) => `/club/drive/?id=${encodeURIComponent(driveId)}&groups`;

async function start() {
  if (!(await signedIn())) {
    status("");
    $("o-signin").hidden = false;
    $("o-signin-go").addEventListener("click", () => window.carveSignIn?.({ returnTo: location.pathname + location.search }));
    return;
  }
  let orgs;
  try {
    orgs = await myOrgs();
    if (q.get("id")) {
      let face;
      [drive, routes, board, face] = await Promise.all([rpc("drive_get", { p_drive_id: q.get("id") }), rpc("drive_routes", { p_drive_id: q.get("id") }).catch(() => []),
        rpc("run_group_board", { p_drive_id: q.get("id") }).catch(() => null), rpc("club_drive", { p_drive_id: q.get("id") }).catch(() => null)]);
      driveToken = face?.share_token || null;
      routes ||= [];
    } else if (q.get("copy")) {
      const [d, r] = await Promise.all([rpc("drive_get", { p_drive_id: q.get("copy") }), rpc("drive_routes", { p_drive_id: q.get("copy") }).catch(() => [])]);
      source = { drive: d, routes: r || [] };
    }
  } catch (failure) {
    return status(failure.message);
  }
  org = orgs.find((o) => o.id === (drive?.org_id || source?.drive?.org_id || q.get("org"))) || null;
  if (!org) return status(drive ? "This drive's club isn't one you organize." : "Pick the club from its page first.");
  status("");
  const back = `/club/?org=${encodeURIComponent(org.id)}`;
  $("f-back").textContent = `‹ ${org.name}`;
  $("f-back").setAttribute("href", back);
  $("d-back").setAttribute("href", back);
  // The club's color on its drive pages, the header too (Chris, 11/26).
  applyLook(org);
  // Back from Start Club's checkout on the form: its plan, then the form as typed.
  const paid = q.has("paid");
  if (paid) await waitForPlan();
  const form = (d, copy) => { openForm(d, copy); if (paid) restoreForm(); };
  if (source) return form(null, source.drive);
  if (!drive) return form(null);
  if (q.has("edit")) return form(drive);
  if (q.has("groups")) return renderGroups();
  renderDrive();
}

// ── New drive / Edit details (O3) ──

/// A club with an active plan (Club or its trial): every feature (one plan, Chris 11/10 afternoon).
const onPlan = () => BY_TIER[org?.tier]?.for === "organizers";
/// No plan, and this is (or will be) the club's free drive (0156): up to 4
/// days, the first within 180 days of when it's made.
const freeDrive = () => !onPlan() && (drive ? org?.free_drive?.id === drive.id : org?.free_drive_state === "open");
/// No plan and its free drive made: a new drive asks for Club.
const needsClub = () => !onPlan() && org?.free_drive_state !== "open";
const nextDriveLine = () => FREE_DRIVE_WORDS.next(Number.isFinite(BY_TIER.club?.year) ? priceText(BY_TIER.club.year) : "");
let days = []; // [{ id, date, meet, leave, leaveSet, routed, place }]; leaveSet: Leave chosen, not following Meet; place: the meet place's name
let gone = []; // day ids taken off while editing
let prerun = { on: false, date: "" };
let confirming = null; // a routed day's id, asked once before it comes off
let made = null; // a new drive as drive_create answered it (tried again: the same drive, its days)

// ── 5 and 6, and folding what's answered (mock v13) ──

let photoUrl = null; // Add a photo's, checked and published (screen-photo)
function renderPhoto() {
  $("f-photo-pick").hidden = !photoUrl;
  $("f-photo-drop").hidden = !!photoUrl;
  if (photoUrl) $("f-photo-img").src = lookSrc(photoUrl);
}
async function takePhoto(file) {
  if (!file) return;
  $("f-photo-said").textContent = "Checking the photo…";
  try {
    photoUrl = (await uploadPhoto(file, sessionUserId())).url;
    $("f-photo-said").textContent = "";
    renderPhoto();
  } catch (failure) {
    $("f-photo-said").textContent = failure.message || "Couldn't add the photo. Try again.";
  }
}

/// The answered questions above 5 fold to one line once 5 or 6 has the
/// focus (Chris via Product, 11/26); a folded line opens them again.
const FOLDS = [
  ["f-q-name", "Name", () => $("f-name").value.trim()],
  // The times only when every day has the same (Chris's E2E 11/30, E2-9: a
  // three-day drive showed Day 1's for all), else "Times per day".
  ["f-q-when", "When", () => {
    const d = days.filter((x) => x.date);
    if (!d.length) return "";
    const same = d.every((x) => x.meet === d[0].meet && x.leave === d[0].leave);
    return [datesText(d), ...(same ? meetLeave(d[0]) : ["Times per day"])].join(" · ");
  }],
  ["f-prerun", "Pre-drive", () => (prerun.on ? (prerun.date ? dayText(prerun.date) : "") : "No")],
  ["f-groups", "Driving groups", () => groupsText(groupCount) || "No groups"],
];
function fold() {
  for (const [id, label, value] of FOLDS) {
    const sec = $(id);
    const v = value();
    if (sec.hidden || !v) continue;
    let line = sec.previousElementSibling?.classList.contains("cd-fold") ? sec.previousElementSibling : null;
    if (!line) {
      line = el("button", "cd-fold");
      line.type = "button";
      line.addEventListener("click", () => { unfold(); sec.querySelector("input, button, select, textarea")?.focus(); });
      sec.before(line);
    }
    line.replaceChildren(el("span", "cd-fold-n", sec.querySelector(".cd-n")?.textContent || ""), el("span", "cd-fold-k", label), el("b", "", v));
    line.setAttribute("aria-label", `${label}: ${v}. Change`);
    line.hidden = false;
    sec.classList.add("folded");
  }
}
function unfold() {
  for (const [id] of FOLDS) {
    $(id).classList.remove("folded");
    const line = $(id).previousElementSibling;
    if (line?.classList.contains("cd-fold")) line.hidden = true;
  }
}

/// `d`: the drive being edited. `copy`: the drive being duplicated (a new
/// drive filled from it: "(copy)", its days' times, no dates; each day
/// remembers the day it came from, for its route).
function openForm(d, copy = null) {
  // A new drive (or a copy) with the free drive made and no plan: Club home
  // with Keep planning drives over it (Chris 12/01, option B), not the form.
  if (!d && needsClub()) return location.replace(`/club/?org=${encodeURIComponent(org.id)}&startclub`);
  $("f-page").hidden = false;
  document.title = d ? "Edit details | Carve" : copy ? "Duplicate drive | Carve" : "Plan a drive | Carve";
  $("f-title").textContent = d ? "Edit details" : copy ? "Duplicate drive" : "Plan a drive";
  // A new drive asks its questions with no title over them (mock v11); Edit and Duplicate say which.
  $("f-title").classList.toggle("visually-hidden", !d && !copy);
  $("f-go").textContent = d ? "Save" : "Create drive";
  $("f-go").classList.toggle("cd-arrow", !d);
  $("f-cancel").setAttribute("href", d ? `/club/drive/?id=${encodeURIComponent(d.id)}` : `/club/?org=${encodeURIComponent(org.id)}`);
  $("f-name").value = d?.name || (copy ? `${copy.name || "Untitled drive"} (copy)` : "");
  const routed = new Set(routes.map((r) => r.day_id));
  const hm = (t) => (t || "").slice(0, 5);
  days = d ? d.days.map((x) => ({ id: x.id, date: x.date || "", meet: hm(x.meet), leave: hm(x.leave), leaveSet: true, routed: routed.has(x.id), place: x.place?.name || "" }))
    : copy?.days?.length ? copy.days.map((x) => ({ id: crypto.randomUUID(), date: "", meet: hm(x.meet) || DEFAULT_MEET, leave: hm(x.leave) || leaveAfter(hm(x.meet) || DEFAULT_MEET), leaveSet: true, from: x.id, place: x.place?.name || "" }))
    : [{ id: crypto.randomUUID(), date: "", meet: DEFAULT_MEET, leave: leaveAfter(DEFAULT_MEET), leaveSet: false, place: "" }];
  // The pre-drive answer comes with a copy; its date is picked again.
  const pr = d?.prerun || copy?.prerun;
  prerun = { on: !!pr, date: d?.prerun?.date || "" };
  $("f-copy-note").hidden = !copy;
  if (copy) $("f-copy-note").textContent = `From ${copy.name || "your drive"}: the times${copy.prerun ? " and the pre-drive" : ""} and each day's route, with new links. Pick the dates.`;
  // The pre-drive on every club with a plan, with no plan label (O3, v41).
  $("f-prerun").hidden = !onPlan() && !freeDrive() && !pr;
  // How many driving groups (run groups §1.1): the next question's number.
  groupCount = d ? board?.group_count ?? 0 : 0;
  $("f-gr-num").textContent = $("f-prerun").hidden ? "3" : "4";
  $("f-groups").hidden = !!d && !board;
  // 5 and 6 (Chris via Product, 11/26): numbered after the groups question.
  const last = $("f-groups").hidden ? Number($("f-gr-num").textContent) - 1 : Number($("f-gr-num").textContent);
  $("f-ab-num").textContent = String(last + 1);
  $("f-ph-num").textContent = String(last + 2);
  $("f-about-in").value = d?.description || "";
  $("f-about-count").textContent = `${$("f-about-in").value.length} / 1000`;
  photoUrl = d?.photo_url || null;
  renderPhoto();
  unfold();
  renderGroupCount();
  renderDays();
  renderPrerun();
  // From About's Edit (#about): at the description, ready to type.
  if (d && location.hash === "#about") {
    const about = $("f-about-in");
    // Focus first: it folds the questions above (shorter page), then in view.
    about.focus({ preventScroll: true });
    about.setSelectionRange(about.value.length, about.value.length);
    requestAnimationFrame(() => about.scrollIntoView({ block: "center" }));
  } else {
    $("f-name").focus();
  }
}

function renderDays() {
  const several = days.length > 1;
  $("f-days").replaceChildren(...days.map((d, i) => {
    const row = el("div", "cv-day-row cd-day-row");
    const date = input("date", d.date, several ? `Day ${i + 1} date` : "Date", (v) => {
      const before = days[i].date;
      days[i].date = v;
      // A note from the last Create goes once the date changes (the rows
      // aren't rebuilt now, so nothing else clears it).
      sayOn(date, "");
      // Only a whole date moves the later days: Chrome says "changed" as
      // each part is typed, 0002 for the first digit of 2026 (QA, 11/13).
      // The rows stay as they are, so the typing keeps its place.
      if (!wholeDate(v)) return;
      // Later days follow a moved day, a day apart at least (group.js's
      // followDates); days with no date yet (a duplicate's) take the next ones.
      const rows = $("f-days").children;
      for (let j = i + 1; j < days.length; j++) {
        if (days[j].date && !(before && days[j].date <= days[j - 1].date) && wholeDate(days[j].date)) continue;
        days[j].date = addDays(days[j - 1].date, 1);
        const next = rows[j]?.querySelector("input[type=date]");
        if (next) { next.value = days[j].date; next.markBlank?.(); }
      }
    });
    // No date before today in the picker (Chris, 11/10); a saved past day still shows its date.
    date.min = zoneNow(Date.now(), driveZone()).date;
    // The free drive's first day: within 180 days of when it's made (0156).
    if (i === 0 && freeDrive()) date.max = addDays(drive?.created_at ? zoneNow(Date.parse(drive.created_at), driveZone()).date : date.min, FREE_DRIVE.leadDays);
    // Meet and Leave as three selects each (Chris, 11/14: no time popup in
    // Safari); each change is a whole time or none.
    const meet = time(d.meet, `${several ? `Day ${i + 1} meet` : "Meet"} time`, (v) => {
      days[i].meet = v;
      // Leave follows Meet by half an hour until it's set by hand; a Leave
      // set by hand moves on when Meet passes it.
      if (v && (!days[i].leaveSet || (days[i].leave && days[i].leave < v))) {
        days[i].leave = leave.value = leaveAfter(v);
        missing(leave, "leave");
        sayOn(leave, "");
      }
      missing(meet, "meet");
    });
    const leave = time(d.leave, `${several ? `Day ${i + 1} leave` : "Leave"} time`, (v) => {
      days[i].leave = v;
      days[i].leaveSet = true;
      if (!missing(leave, "leave")) sayOn(leave, leaveEarly(days[i]) ? LEAVE_EARLY : "");
    });
    // One row a day (mock v11): DAY N, then Date, Meet and Leave as pickers.
    row.append(el("span", "cd-dn", `Day ${i + 1}`), field("Date", date, "cv-date"), field("Meet", meet), field("Leave", leave));
    // No meet place field (Product's E2-1, Chris's E2E 11/30): the meet
    // place is the start of the day's route; a stored one is kept as is.
    if (several) {
      const remove = el("button", confirming === d.id ? "cv-x ask" : "cv-x", confirming === d.id ? "Remove, with its route" : "✕");
      remove.type = "button";
      remove.setAttribute("aria-label", confirming === d.id ? `Confirm: remove Day ${i + 1} and its route` : `Remove Day ${i + 1}`);
      remove.addEventListener("click", () => {
        if (d.routed && confirming !== d.id) { confirming = d.id; return renderDays(); }
        confirming = null;
        if (drive?.days?.some((x) => x.id === d.id)) gone.push(d.id);
        days.splice(i, 1);
        renderDays();
      });
      row.append(remove);
    }
    return row;
  }));
  $("f-add-day").hidden = false;
  // The free drive: 4 days at most, said once it's there (0156).
  const full = freeDrive() && days.length >= FREE_DRIVE.days;
  $("f-add-day").hidden = full;
  freeNote(full);
}

// ── The free drive's limit line, its "start Club" (Product, 11/30) ──

const FORM_KEY = "carve.drive.form"; // the form as typed, through Start Club's checkout
/// The limit line with "start Club" as a link: Club's checkout over the
/// form (club-pay.js, as Club home's); Back leaves the form as typed.
function freeNote(full) {
  const box = $("f-free-note");
  box.hidden = !full;
  if (!full) return box.replaceChildren();
  const words = FREE_DRIVE_WORDS.limits;
  const at = words.lastIndexOf("upgrade to Club");
  const go = el("button", "textlink cd-free-go", "upgrade to Club");
  go.type = "button";
  go.addEventListener("click", async () => {
    go.disabled = true;
    keepForm();
    try {
      await payClub({ org, from: go, onBack: () => { go.disabled = false; dropForm(); } });
    } catch (failure) {
      go.disabled = false;
      dropForm();
      $("f-err").textContent = failure.message;
      $("f-err").hidden = false;
    }
  });
  box.replaceChildren(words.slice(0, at), go, words.slice(at + "upgrade to Club".length));
}
/// The form as typed, kept for the page Stripe brings back (?paid=1).
function keepForm() {
  try {
    sessionStorage.setItem(FORM_KEY, JSON.stringify({ org: org.id, drive: drive?.id || null, name: $("f-name").value, about: $("f-about-in").value,
      days, gone, prerun, groupCount, photoUrl }));
  } catch {}
}
const dropForm = () => { try { sessionStorage.removeItem(FORM_KEY); } catch {} };
/// Back from paying (?paid=1): the club's plan read again (Stripe's word may
/// take a moment to reach Carve), before the form opens.
async function waitForPlan() {
  try { history.replaceState(history.state, "", location.href.replace(/([?&])paid=1&?/, "$1").replace(/[?&]$/, "")); } catch {}
  for (const end = Date.now() + 20000; !onPlan() && Date.now() < end; await new Promise((r) => setTimeout(r, 1500))) {
    org = (await myOrgs().catch(() => [])).find((o) => o.id === org.id) || org;
  }
}
/// …then the form as it was typed.
function restoreForm() {
  let kept = null;
  try { kept = JSON.parse(sessionStorage.getItem(FORM_KEY) || "null"); } catch {}
  dropForm();
  if (!kept || kept.org !== org.id || (kept.drive || null) !== (drive?.id || null)) return;
  $("f-name").value = kept.name || "";
  $("f-about-in").value = kept.about || "";
  $("f-about-count").textContent = `${$("f-about-in").value.length} / 1000`;
  days = Array.isArray(kept.days) && kept.days.length ? kept.days : days;
  gone = Array.isArray(kept.gone) ? kept.gone : gone;
  prerun = kept.prerun || prerun;
  groupCount = Number(kept.groupCount) || 0;
  photoUrl = kept.photoUrl || null;
  // On a plan now: the pre-drive question as a plan's.
  $("f-prerun").hidden = !onPlan() && !freeDrive() && !prerun.on;
  renderPhoto();
  renderGroupCount();
  renderDays();
  renderPrerun();
}

/// A day's place to send: `kept` (as stored); the form no longer edits it
/// (E2-1), so it's sent back unchanged.
function placeOf(d, kept) {
  const name = (d.place || "").trim();
  if (kept && (kept.name || "") === name) return kept;
  return name ? { name } : null;
}

/// A date typed or picked whole: four year digits, this year or later.
const wholeDate = (v) => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(v || "");
  return !!m && Number(m[1]) >= new Date().getFullYear() && Number(m[1]) <= new Date().getFullYear() + 10;
};
const LEAVE_EARLY = "Leave is before meet.";
const leaveEarly = (d) => !!(d.meet && d.leave && d.leave < d.meet);

function time(value, label, set) {
  const box = timeSelects(value, label);
  box.addEventListener("change", () => set(box.value));
  return box;
}

function input(type, value, label, set) {
  const i = el("input");
  i.type = type;
  i.value = value || "";
  i.setAttribute("aria-label", label);
  i.addEventListener(type === "date" ? "change" : "input", () => set(i.value));
  return i;
}
/// A picker (mock v11): its label over the browser's own date or time
/// field, seen and used as it is: clicked, typed into, stepped with the
/// arrows, in every browser (Chris, 11/13: an invisible field over our own
/// text couldn't be clicked where there's no time popup, Safari and Firefox).
function field(name, control, more = "") {
  const l = el("label", `cd-pick cv-time${more ? ` ${more}` : ""}`);
  l.append(el("small", "cv-time-name", name), control);
  if (control.tagName === "INPUT") pickOnTap(l, control);
  return l;
}
/// A click anywhere on the picker opens the browser's calendar or clock
/// where it has one (showPicker); where it hasn't, the field has the focus.
function pickOnTap(box, control) {
  blankWhileEmpty(box, control);
  box.addEventListener("click", (e) => {
    if (e.target !== control) control.focus();
    if (!matchMedia("(pointer: fine)").matches || typeof control.showPicker !== "function") return;
    try { control.showPicker(); } catch {}
  });
}

/// An empty date reads "mm / dd / yy" (the locale's order), not the faded
/// real date Safari puts there (Chris, 11/14), until it's focused or set.
function blankWhileEmpty(box, control) {
  box.dataset.blank = blankPattern();
  const mark = () => box.classList.toggle("blank", !control.value);
  control.addEventListener("input", mark);
  control.addEventListener("change", mark);
  control.markBlank = mark;
  mark();
}

/// The note said on a field, for the top line.
const fieldNote = (control) => document.getElementById(control.getAttribute("aria-describedby") || "")?.textContent || "";

/// What's wrong with a field, said under it; "" clears it.
function sayOn(control, text) {
  const box = control.closest(".cv-time");
  let note = box ? box.querySelector(".cv-miss") : control.nextElementSibling?.classList.contains("cv-miss") ? control.nextElementSibling : null;
  if (text && !note) {
    note = el("small", box ? "cv-miss" : "cv-miss cv-miss-line");
    note.id = `miss-${crypto.randomUUID().slice(0, 8)}`;
    note.setAttribute("role", "alert");
    if (box) box.append(note); else control.after(note);
    control.setAttribute("aria-describedby", note.id);
  }
  if (note && !text) {
    // Fixed: the note goes, so nothing empty is left to read.
    note.remove();
    control.removeAttribute("aria-describedby");
  } else if (note) note.textContent = text;
  control.toggleAttribute("aria-invalid", !!text);
}

/// An emptied time says so on its field ("Add a meet time"). → missing?
function missing(control, which) {
  const empty = !control.value;
  sayOn(control, empty ? TIME_MISSING[which] : "");
  return empty;
}

function renderGroupCount() {
  $("f-gr-val").textContent = groupsText(groupCount);
  $("f-gr-down").disabled = groupCount === 0;
  $("f-gr-up").disabled = groupCount >= MOST_GROUPS;
}

function renderPrerun() {
  $("f-pr-yes").setAttribute("aria-pressed", String(prerun.on));
  $("f-pr-no").setAttribute("aria-pressed", String(!prerun.on));
  // The date inside Yes (mock v11).
  $("f-pr-pick").hidden = !prerun.on;
  $("f-pr-date").value = prerun.date || "";
  $("f-pr-date").markBlank?.();
}

async function submit(e) {
  e.preventDefault();
  unfold();
  const say = (t) => { $("f-said").textContent = t; };
  // What's wrong, in red at the top and on its field (Chris, 11/14).
  const wrong = (t) => { $("f-err").textContent = t; $("f-err").hidden = !t; };
  // Said again from scratch each time (QA, 11/13: a stale pre-drive line).
  say("");
  wrong("");
  sayOn($("f-name"), "");
  sayOn($("f-pr-date"), "");
  const name = $("f-name").value.trim();
  const problem = formProblemAt({ name, days, prerun, prerunWas: drive?.prerun?.date || null });
  if (problem) {
    const rows = $("f-days").querySelectorAll(".cv-day-row");
    const control = problem.at === "name" ? $("f-name") : problem.at === "prerun" ? $("f-pr-date")
      : problem.at.field === "date" ? rows[problem.at.day]?.querySelector("input[type=date]") : rows[problem.at.day]?.querySelectorAll(".cd-tsel")[1];
    wrong(problem.text);
    if (control) { sayOn(control, problem.text); control.focus(); }
    return;
  }
  // Both times on every day (the server refuses a day without them), said
  // on the field.
  const times = [...$("f-days").querySelectorAll(".cv-day-row")].flatMap((row) => {
    const [meet, leave] = row.querySelectorAll(".cd-tsel");
    return [missing(meet, "meet") && meet, missing(leave, "leave") && leave].filter(Boolean);
  });
  if (times.length) { wrong(fieldNote(times[0])); return times[0].focus(); }
  // Leave before Meet (QA, 11/13): said on the Leave.
  const early = [...$("f-days").querySelectorAll(".cv-day-row")].map((row, i) => {
    if (!leaveEarly(days[i])) return null;
    const control = row.querySelectorAll(".cd-tsel")[1];
    sayOn(control, LEAVE_EARLY);
    return control;
  }).filter(Boolean);
  if (early.length) { wrong(LEAVE_EARLY); return early[0].focus(); }
  // No day in the past, and today's meet 30 minutes out, in the drive's zone
  // (Chris, 11/10; the server's 0061 says the same). A saved day left as it
  // was may stay where it is.
  const saved = drive || made;
  const late = [...$("f-days").querySelectorAll(".cv-day-row")].map((row, i) => {
    const p = dayWhenProblem(days[i], { was: saved?.days?.find((x) => x.id === days[i].id) || null, zone: driveZone() });
    if (!p) return null;
    const control = p.field === "date" ? row.querySelector("input[type=date]") : row.querySelector(".cd-tsel");
    sayOn(control, p.text);
    return control;
  }).filter(Boolean);
  if (late.length) { wrong(fieldNote(late[0])); return late[0].focus(); }
  // A duplicate's "Keep the notes?" before anything is made: Escape backs
  // out of the whole Duplicate, nothing made (QA S3, 11/30, as the join
  // step's Escape); Try again keeps the answer.
  if (source && source.keepNotes === undefined) {
    const keep = await keepNotes(copyTokens());
    if (keep === null) return;
    source.keepNotes = keep;
  }
  $("f-go").disabled = true;
  say(drive ? "Saving…" : "Making the drive…");
  const id = drive?.id || made?.id || crypto.randomUUID();
  // What's on the server already: the drive being edited, or the one made
  // on an earlier try.
  const base = drive || made;
  try {
    if (!base) {
      // The drive and its days in one call (0086): a day refused refuses
      // the drive, so none is left empty (DevOps, 11/10).
      made = await rpc("drive_create", { p_org_id: org.id, p_name: name, p_time_zone: zone(), p_id: id,
        p_days: days.map((d) => ({ date: d.date, meet: d.meet, leave: d.leave, place: placeOf(d, null) })) });
      // The server's day ids, in order, so a retry changes them in place.
      (made.days || []).forEach((x, i) => { if (days[i]) days[i].id = x.id; });
    } else if (name !== base.name) await rpc("drive_update", { p_drive_id: id, p_patch: { name } });
    for (const dayId of gone) await rpc("drive_day_delete", { p_day_id: dayId });
    for (const d of days) {
      const was = (drive || made)?.days?.find((x) => x.id === d.id);
      // The place: as stored (its point too) unless its name changed here.
      const placeChanged = (was?.place?.name || "") !== (d.place || "").trim();
      if (!was || placeChanged || was.date !== d.date || (was.meet || "").slice(0, 5) !== d.meet || (was.leave || "").slice(0, 5) !== d.leave) {
        await rpc("drive_day_put", { p_drive_id: id, p_day: { id: d.id, date: d.date, meet: d.meet || null, leave: d.leave || null, place: placeOf(d, was?.place ?? null) } });
      }
    }
    if (source) await copyRoutes(id);
    const had = (drive || made)?.prerun || null;
    if (prerun.on && (!had || had.date !== prerun.date)) await rpc("drive_prerun_set", { p_drive_id: id, p_date: prerun.date });
    else if (!prerun.on && had) await rpc("drive_prerun_set", { p_drive_id: id, p_off: true });
    // 5 and 6 (0141): only when they changed; a server without 0141 says
    // no, and the drive is made all the same.
    const about = $("f-about-in").value.trim();
    const was = drive || made;
    const patch = {};
    if (about !== String(was?.description || "").trim()) patch.description = about;
    if ((photoUrl || null) !== (was?.photo_url || null)) patch.photo_url = photoUrl || null;
    if (Object.keys(patch).length) {
      try {
        const got = await rpc("drive_update", { p_drive_id: id, p_patch: patch });
        if (made) Object.assign(made, { description: got?.description ?? about, photo_url: got?.photo_url ?? photoUrl });
      } catch (failure) {
        if (failure.code !== "bad_input") throw failure;
      }
    }
    // The groups (0130): only when the answer changed.
    if (!$("f-groups").hidden && groupCount !== (drive ? board?.group_count ?? 0 : made?.group_count ?? 0)) {
      const b = await rpc("run_group_count_set", { p_drive_id: id, p_count: groupCount });
      if (made) made.group_count = b?.group_count ?? groupCount;
    }
  } catch (failure) {
    $("f-go").disabled = false;
    say("");
    // The free drive's limits, or no free drive left (0156).
    if (failure.code === "free_drive_limit") return wrong(FREE_DRIVE_WORDS.limits);
    if (failure.code === "needs_plan") return wrong(nextDriveLine());
    return wrong(REFUSAL[failure.code] || failure.message);
  }
  // A duplicate: a day's route that didn't copy is said, and Create tries again.
  const missed = days.map((d, i) => (d.copy === false ? i + 1 : 0)).filter(Boolean);
  if (missed.length) {
    $("f-go").disabled = false;
    $("f-go").textContent = "Try again";
    say("");
    return wrong(`The drive is made, but ${missed.map((n) => `Day ${n}`).join(" and ")}'s route didn't copy. Try again, or plan it from the drive page.`);
  }
  // One day: straight to its route. Several, or a duplicate: the drive page (the wires).
  // A new drive opens Day 1's planner, whatever its days (Product's E2-7,
  // Chris's E2E 11/30); a copy (its routes copied) and an edit, its page.
  location.href = !drive && !source ? plannerUrl(id, 1) : `/club/drive/?id=${encodeURIComponent(id)}`;
}

/// A duplicate's routes: each day's from its source day, as a new route
/// owned by this organizer with its own link (the source's links never
/// change), set on the new day. A day done already is left; one that
/// fails is marked (d.copy === false) for Try again.
/// A copied route's row saved; on a server without copied_from yet (0154),
/// saved without it rather than not at all.
async function insertCopy(row) {
  try {
    await insert("routes", [row]);
  } catch (failure) {
    if (!("copied_from" in row) || !/copied_from/.test(String(failure?.code || failure?.message))) throw failure;
    const { copied_from, ...rest } = row;
    await insert("routes", [rest]);
  }
}

/// Keep the notes? (Product's Final words, 11/30): how many notes the
/// routes behind `tokens` have tied to places; none, no question. Discard
/// is where the focus starts. → true to keep them, false not; null on
/// Escape (the Duplicate called off).
async function keepNotes(tokens) {
  let n = 0;
  for (const t of tokens) {
    try { n += ((await rpc("route_notes_list", { p_share_token: t }))?.notes || []).length; } catch {}
  }
  if (!n) return false;
  const dlg = el("dialog", "cd-dlg cd-del-dlg");
  dlg.setAttribute("aria-labelledby", "cd-keep-h");
  const h = el("h2", "", "Keep the notes?");
  h.id = "cd-keep-h";
  const keep = el("button", "go", "Keep notes");
  keep.type = "button";
  const discard = el("button", "textlink", "Discard notes");
  discard.type = "button";
  const row = el("div", "cd-del-row");
  row.append(keep, discard);
  dlg.append(h, el("p", "", keepNotesLine(n, tokens.length)), row);
  (document.querySelector("main") || document.body).append(dlg);
  return new Promise((resolve) => {
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    keep.addEventListener("click", () => done(true));
    discard.addEventListener("click", () => done(false));
    // Escape: neither, the Duplicate called off (null).
    dlg.addEventListener("cancel", (e) => { if (e.target !== dlg) return; e.preventDefault(); done(null); });
    dlg.showModal();
    discard.focus();
  });
}

/// The links of the routes a duplicate copies: each day's first.
function copyTokens() {
  return days.filter((d) => d.from && d.copy !== true)
    .map((d) => source.routes.filter((r) => r.day_id === d.from).sort((a, b) => a.position - b.position)[0]?.share_token).filter(Boolean);
}

async function copyRoutes(driveId) {
  const owner = sessionUserId();
  // "Keep the notes?" was asked before the drive was made (submit).
  const keep = !!source.keepNotes;
  for (const d of days) {
    if (!d.from || d.copy === true) continue;
    const from = source.routes.filter((r) => r.day_id === d.from).sort((a, b) => a.position - b.position)[0];
    if (!from) { d.copy = true; continue; }
    try {
      const rid = crypto.randomUUID();
      const token = newShareToken((n) => crypto.getRandomValues(new Uint8Array(n)));
      const copy = routeCopy(from.payload, { id: rid, token, ownerId: owner, copiedFrom: from.route_id });
      if (!copy || !owner) throw new Error("no route");
      await insertCopy(copy.row);
      await insert("shares", [{ token, route_id: rid }]);
      await rpc("drive_day_routes_set", { p_day_id: d.id, p_routes: [{ route_id: rid, share_token: token, label: from.label || "" }] });
      if (keep) await rpc("route_notes_copy", { p_from: from.route_id, p_to: rid, p_sources: ["voice", "review", "marker"] }).catch(() => null);
      d.copy = true;
    } catch {
      d.copy = false;
    }
  }
}

// ── The drive page (O4; club flow mock v11, Chris 11/13) ──

/// A link, its Copy button beside it (Copied for two seconds): a day's route
/// link (Chris, 12/05: drives share each day's route again), or after the
/// drive the drive page's, for its album.
function linkRow(link, shown) {
  const row = el("div", "dv-link");
  const text = el("a", "dv-link-t", shown);
  text.href = link;
  text.target = "_blank";
  text.rel = "noopener";
  const copy = el("button", "go dv-copy", "Copy link");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Copy didn't work";
    }
    setTimeout(() => { copy.textContent = "Copy link"; }, 2000);
  });
  row.append(text, copy);
  return row;
}

/// The QR code for a link, as SVG (the vendored generator, Kazuhiko Arase, MIT).
function qrBox(link, shown) {
  const qr = el("span", "cd-qr dv-qr");
  qr.setAttribute("role", "img");
  qr.setAttribute("aria-label", `QR code for ${shown}`);
  try {
    const code = window.qrcode(0, "M");
    code.addData(link);
    code.make();
    qr.innerHTML = code.createSvgTag({ cellSize: 1, margin: 0, scalable: true });
  } catch {
    qr.hidden = true;
  }
  return qr;
}

/// The Share card (mock v13), pinned on the right: what it's for, the QR
/// code and the drive's one link with Copy (Chris, 11/30: the drive link,
/// not each day's). On a phone, Share (the phone's sheet) first and the code
/// behind Show QR code. After the drive: the link alone, for the album
/// (Chris, 11/26: nobody scans in any more).
function shareCard(ds, apex, past) {
  const box = $("d-share");
  if (!ds.some((d) => d.routed)) {
    box.replaceChildren(el("h2", "dv-share-h", "Share the drive"), el("p", "", "Plan a route to get its link and QR code."));
    box.id = "d-share";
    return;
  }
  const parts = [];
  if (past) {
    // After the drive: the route link(s), to drive it again. No Album link row: a route link
    // shows no album (Chris, 12/05); drivers reach the album from the club page.
    const routed = ds.map((d, i) => ({ n: i + 1, date: d.date, token: d.route?.share_token })).filter((d) => d.token);
    const many = routed.length > 1;
    parts.push(el("h2", "dv-k", many ? "Route links" : "Route link"), el("p", "", many ? "Drivers open them to see the routes again." : "Drivers open it to see the route again."));
    for (const d of routed) {
      if (ds.length > 1) parts.push(el("h3", "dv-k", dayShareLabel(d.n, d.date)));
      parts.push(linkRow(routeLink(d.token), routeLinkText(d.token)));
    }
    box.replaceChildren(...parts);
    box.classList.add("past");
    return;
  }
  box.classList.remove("past");
  parts.push(el("h2", "dv-share-h", "Share the drive"));
  // Product's Final line, as the drive page's (QA W6: "this route" on a two-day drive).
  parts.push(el("p", "", shareApexLine(apex, ds.filter((d) => d.routed).length)));
  // Each routed day's route link (Chris, 12/05): one on a one-day drive, "Day 1 · Sat, Jan 9" each on more.
  ds.forEach((d, i) => {
    const token = d.route?.share_token;
    if (!d.routed || !token) return;
    const link = routeLink(token), shown = routeLinkText(token);
    if (ds.length > 1) parts.push(el("h3", "dv-k", dayShareLabel(i + 1, d.date)));
    // A phone's own share sheet (Messages, WhatsApp, Mail), first (mock v13).
    if (navigator.share) {
      const share = el("button", "go dv-share-btn", "Share");
      share.type = "button";
      share.addEventListener("click", () => navigator.share({ title: drive.name || "Drive", url: link }).catch(() => {}));
      parts.push(share);
    }
    const qrWrap = el("div", "dv-qr-wrap");
    qrWrap.append(qrBox(link, shown));
    parts.push(qrWrap, linkRow(link, shown));
  });
  const showQr = el("button", "linkish dv-qr-show cd-qr-show", "Show QR code");
  showQr.type = "button";
  showQr.addEventListener("click", () => {
    const on = box.classList.toggle("qr-on");
    showQr.textContent = on ? "Hide QR code" : "Show QR code";
  });
  parts.push(showQr);
  box.replaceChildren(...parts);
}
const isoToday = (tz) => new Date().toLocaleDateString("en-CA", { timeZone: tz });

/// When each of this organizer's routes was last saved: { route_id: iso }.
async function savedTimes(list) {
  const mine = list.filter((r) => r.yours && r.route_id).map((r) => r.route_id);
  if (!mine.length) return {};
  try {
    const rows = await select("routes", `select=id,updated_at&id=in.(${mine.map(encodeURIComponent).join(",")})`);
    return Object.fromEntries((rows || []).map((r) => [r.id, r.updated_at]));
  } catch {
    return {};
  }
}

/// A button with a small menu under it: `items` are [label, href or tap,
/// class?], a null between them a rule.
/// One open at a time; a tap elsewhere, Escape or a scroll closes it. Placed
/// on the screen, not in the card (its rounded corners clip what's outside:
/// a phone's short card cut the menu off): under the button, or over it
/// with no room below, inside the screen's 16 px edges.
function routeMenu(label, cls, items) {
  const box = el("div", "cd-rmenu");
  const button = el("button", `${cls} cd-rmenu-btn`, label);
  button.type = "button";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  const list = el("div", "cv-menu cd-rmenu-list");
  list.setAttribute("role", "menu");
  list.hidden = true;
  for (const entry of items) {
    if (!entry) { list.append(el("hr", "cd-rmenu-rule")); continue; }
    const [text, go, cls = ""] = entry;
    const item = el(typeof go === "string" ? "a" : "button", cls, text);
    item.setAttribute("role", "menuitem");
    if (typeof go === "string") item.href = go;
    else {
      item.type = "button";
      item.addEventListener("click", () => { closeRouteMenus(); go(); });
    }
    list.append(item);
  }
  button.addEventListener("click", () => {
    const open = list.hidden;
    closeRouteMenus();
    list.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (!open) return;
    const at = button.getBoundingClientRect();
    const w = list.offsetWidth, h = list.offsetHeight;
    list.style.left = `${Math.max(16, Math.min(at.left, innerWidth - w - 16))}px`;
    list.style.top = `${at.bottom + 6 + h <= innerHeight - 8 ? at.bottom + 6 : Math.max(8, at.top - 6 - h)}px`;
    list.querySelector("[role=menuitem]")?.focus({ preventScroll: true });
  });
  box.append(button, list);
  return box;
}

function closeRouteMenus() {
  for (const m of document.querySelectorAll(".cd-rmenu-list")) m.hidden = true;
  for (const b of document.querySelectorAll(".cd-rmenu-btn")) b.setAttribute("aria-expanded", "false");
}

/// The drive's hero picture, in the order of the app's plan (Chris via
/// Product, 11/26): the first route's own photo, then the drive's photo,
/// then the route's Wikimedia one, then the club's cover.
function heroPhoto(ds) {
  const photo = ds.find((d) => d.routed)?.route?.payload?.photo?.url || "";
  const own = photo && /\/route-photos\//.test(photo) && !/\/route-photos\/commons\//.test(photo) ? photo : "";
  return lookSrc(own || drive.photo_url || photo) || coverOf(org);
}

async function renderDrive() {
  $("d-page").hidden = false;
  document.title = `${drive.name || "Drive"} | Carve`;
  const byDay = new Map();
  for (const r of routes) if (!byDay.has(r.day_id) || r.position < byDay.get(r.day_id).position) byDay.set(r.day_id, r);
  const ds = drive.days.map((d) => ({ ...d, routed: byDay.has(d.id), route: byDay.get(d.id) }));
  const several = ds.length > 1;
  const chip = statusChip({ days: ds });
  const past = chip.tone === "done";
  $("d-page").classList.toggle("past", past);
  // The hero: the photo, the date line, the name large, the status pill.
  const hero = heroPhoto(ds);
  $("d-hero").style.setProperty("--hero", `url("${hero.replace(/"/g, "%22")}")`);
  // The club's cover as the hero: where the club set it in its frame (0149).
  $("d-hero").style.setProperty("--hero-y", hero === coverOf(org) ? coverYOf(org) : "50%");
  $("d-name").textContent = drive.name || "Untitled drive";
  $("d-line").textContent = [datesText(ds), past ? "" : inDays(ds)].filter(Boolean).join(" · ");
  // No status pill on the cover (Chris, 12/01): the day pills' dots say which days still need a route.
  $("d-back").setAttribute("href", `/club/?org=${encodeURIComponent(drive.org_id)}`);
  $("d-club").textContent = clubTitle(org).name;
  logoInto($("d-logo"), org);
  $("d-edit").setAttribute("href", `/club/drive/?id=${encodeURIComponent(drive.id)}&edit`);
  const apex = apexWindow(ds);
  renderAbout();
  // Each day's route card.
  $("d-routes-h").textContent = several ? "The routes" : "The route";
  // One day at a time (Product's E3-16, Chris's E2E 11/30: the cards were
  // so big the other days were off screen): #d-day-N (Save route, the
  // checklist) picks it, else the first day not over (E3-18), kept as the
  // page draws again.
  const asked = /^#d-day-(\d+)$/.exec(location.hash);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: drive.time_zone || undefined });
  if (asked || !(shownDay >= 1 && shownDay <= ds.length)) shownDay = firstDay(ds, asked ? Number(asked[1]) : null, today);
  drawDayPills(ds);
  $("d-days").replaceChildren(routeCard(ds[shownDay - 1], shownDay, several));
  $("d-latest").hidden = !ds.some((d) => d.routed);
  shareCard(ds, apex, past);
  // The side's second card: the pre-drive's, only when there is one. No
  // drivers count (Chris, 11/29: drive_signins has had no writer since 0065).
  const pr = drive.prerun;
  $("d-pr").hidden = !pr;
  $("d-drivers").hidden = !pr;
  if (pr) {
    $("d-pr-h").textContent = dayText(pr.date);
    $("d-pr-line").textContent = pr.report_ready ? "Your crew's pre-drive is in."
      : `Your crew drives the route first, on ${dayText(pr.date)}.`;
    $("d-pr-go").setAttribute("href", reportUrl(drive.id, (pr.days_with_report || [])[0] || 1));
  }
  renderGroupsStep();
  // The album: off for phase 1 (ALBUM_UI), its section hidden.
  $("d-album").hidden = !ALBUM_UI;
  if (ALBUM_UI && !albumUp) albumUp = renderAlbum({ box: $("d-album-body"), add: $("d-album-add"), file: $("d-album-file"), where: { driveId: drive.id } });
}
let albumUp = null;

/// About this drive (Plan a drive's 5): the text, Edit for organizers; with
/// none, a dashed box and Add a description. Both open Edit details at the
/// description (Chris, 11/29: the whole drive's edit, not a box here).
const aboutUrl = () => `/club/drive/?id=${encodeURIComponent(drive.id)}&edit#about`;
function renderAbout() {
  const text = String(drive.description || "").trim();
  const box = $("d-about-text");
  $("d-about-form").hidden = true;
  box.hidden = false;
  $("d-about-edit").hidden = !text;
  $("d-about-edit").setAttribute("href", aboutUrl());
  if (text) {
    box.className = "dv-about";
    box.replaceChildren(...text.split(/\n\s*\n/).map((para) => el("p", "", para.trim())));
  } else {
    box.className = "dv-about dv-empty";
    const add = el("a", "textlink", "Add a description");
    add.href = aboutUrl();
    box.replaceChildren(el("span", "", "No description yet. Tell drivers the plan for the day, the pace, and where you'll end up. "), add);
  }
}

/// A day's route card (mock v13): the map with its ··· menu (Edit route,
/// Replace route, Open in map, Print directions, Remove from this day);
/// Meet, Leave and the meeting place; the figures; Open route (and the map
/// itself) opening the day's route in a new tab (Chris, 11/29); the route's
/// notes in a box that saves when you leave it. A day with no route: Add a
/// route ▾.
let shownDay = null; // the day whose card shows (E3-16)
/// The days' pills (the drive page's, #dp-days): the one shown pressed, a
/// day with no route marked with a dot, for drives of 2 days or more.
function drawDayPills(ds) {
  const box = $("d-pills");
  box.hidden = ds.length < 2;
  box.replaceChildren(...ds.map((d, i) => {
    const b = el("button", `cv-chip dp-day${d.routed ? "" : " unrouted"}`);
    // The day's number in Oxanium, "Day" in Figtree (E6-12).
    // "Day N" only, in Figtree; the day's heading has its date (E7-8/E7-9).
    b.append(`Day ${i + 1}`);
    if (d.date) b.title = dateChip(d.date);
    b.type = "button";
    b.setAttribute("aria-pressed", String(i + 1 === shownDay));
    if (!d.routed) b.setAttribute("aria-label", `${b.textContent}, no route yet`);
    b.addEventListener("click", () => {
      if (shownDay === i + 1) return;
      shownDay = i + 1;
      try { history.replaceState(null, "", `${location.pathname}${location.search}#d-day-${shownDay}`); } catch {}
      drawDayPills(ds);
      $("d-days").replaceChildren(routeCard(ds[shownDay - 1], shownDay, ds.length > 1));
    });
    return b;
  }));
}

/// A figure's cell: its numbers in Oxanium, its words and units in Figtree (Chris's E6-12).
const figB = (text) => { const b = el("b", "fig"); b.append(...String(text ?? "").split(/(\d[\d,.:]*K?)/).filter(Boolean).map((x) => (/^\d/.test(x) ? el("span", "num", x) : document.createTextNode(x)))); return b; };
function routeCard(d, n, several) {
  const seq = el("section", "cd-seq dv-day");
  const label = el("h3", "dv-day-h", several ? `Day ${n}${d.date ? ` · ${dayText(d.date)}` : ""}` : "");
  label.id = `d-day-${n}`;
  label.hidden = !several;
  seq.setAttribute("aria-labelledby", label.id);
  const card = el("article", `cd-day dv-rc${d.routed ? "" : " unplanned"}`);
  const three = [
    ["Choose from your routes", () => openPick(d, n, several)],
    ["Plan a new route", d.routed ? `${plannerUrl(drive.id, n)}&new` : plannerUrl(drive.id, n)],
    ["Import a route", `${plannerUrl(drive.id, n)}&import`],
  ];
  const ways = d.routed
    ? routeMenu("···", "dv-ovf", [["Edit route", plannerUrl(drive.id, n)], null,
        ["Replace with one of your routes", three[0][1]], ["Replace with a new route", three[1][1]], ["Replace with an import", three[2][1]], null,
        ["Open in map", routePage(d.route.share_token)], ["Print directions", routePage(d.route.share_token, true)], null,
        ["Remove from this day", () => removeRoute(d, n, several), "danger"]])
    : routeMenu("Plan route", "go", three);
  ways.querySelector(".cd-rmenu-btn").setAttribute("aria-label", d.routed ? `Route menu${several ? ` for Day ${n}` : ""}` : "Plan route");
  const body = el("div", "cd-day-body dv-rc-body");
  if (d.routed) {
    // The member drive page's compact card, as the app's (Chris, 12/01: the
    // full-width map took too much room): the date and ···; the route's map
    // as a small square beside its name, figures and Meet / Leave; View Route.
    const url = routePage(d.route.share_token);
    const clock = (hhmm) => { const x = /^(\d{1,2}):(\d{2})/.exec(hhmm || ""); return x ? `${Number(x[1]) % 12 || 12}:${x[2]} ${Number(x[1]) < 12 ? "AM" : "PM"}` : "–"; };
    const top = el("div", "dp-dc-top");
    top.append(el("span", "dv-lbl dp-dc-date", d.date ? dateChip(d.date) : `Day ${n}`), ways);
    const facts = dayCardFacts(d.route, d.route.payload, miles());
    const pic = el("a", "cl-lib-pic dp-dc-pic");
    pic.href = url;
    pic.target = "_blank";
    pic.rel = "noopener";
    pic.setAttribute("aria-label", "View Route");
    pic.style.backgroundImage = `url("/map/${encodeURIComponent(d.route.share_token)}.png")`;
    const words = el("div", "dp-dc-words");
    const way = el("p", "dp-dc-way", facts.way);
    way.hidden = !facts.way;
    const figs = el("p", "dp-dc-figs");
    figs.replaceChildren(...facts.figures.flatMap((t, i) => [...(i ? [document.createTextNode(" · ")] : []), ...t.split(/(\d[\d,.]*K?)/).filter(Boolean).map((x) => (/^\d/.test(x) ? el("span", "num", x) : document.createTextNode(x)))]));
    const times = el("div", "dv-dets dp-dc-times");
    times.append(det("Meet", figB(clock(d.meet))), det("Leave", figB(clock(d.leave))));
    // The meet place is where the route starts (Product's E2-1): its name, Change to the planner.
    const start = String(d.route.payload?.startName || "").trim();
    if (start) {
      const box = el("span", "dv-place-start");
      const change = el("a", "textlink dv-place-change", "Change");
      change.href = plannerUrl(drive.id, n);
      change.setAttribute("aria-label", `Change the meet place (the route's start, ${start})`);
      box.append(el("b", "", start), change);
      times.append(det("Meet place", box));
    }
    words.append(way, figs, times);
    const line = el("div", "dp-dc-route");
    line.append(pic, words);
    const open = el("a", "go dp-view dv-open", "View Route");
    open.href = url;
    open.target = "_blank";
    open.rel = "noopener";
    open.setAttribute("aria-label", `View ${several ? `Day ${n}'s ` : "the "}route in a new tab`);
    card.classList.add("dp-daycard");
    card.append(top, line, open);
    seq.classList.add("dp-route");
    seq.append(label, card);
    squareTo(pic, words);
    return seq;
  } else {
    // SDR's president didn't know he could bring his own route (Final words, 11/30).
    body.append(el("p", "cd-hint", "Plan a new route, choose one of yours, or import one."));
    const acts = el("div", "cd-acts");
    acts.append(ways);
    body.append(acts);
  }
  // Compact, as the routed card (Chris, 12/01): the date, No route yet, the ways in.
  const top = el("div", "dp-dc-top");
  top.append(el("span", "dv-lbl dp-dc-date", d.date ? dateChip(d.date) : `Day ${n}`));
  card.classList.add("dp-daycard");
  card.append(top, el("p", "dp-dc-none", "No route yet"), body);
  seq.classList.add("dp-route");
  seq.append(label, card);
  return seq;
}
/// `pic` square, its side `words`' height (at most 160 px), as the drive page's card.
function squareTo(pic, words) {
  const fit = () => { const h = Math.round(words.getBoundingClientRect().height); if (h > 0) { const side = Math.min(h, 160); pic.style.width = `${side}px`; pic.style.height = `${side}px`; } };
  requestAnimationFrame(fit);
  if ("ResizeObserver" in window) new ResizeObserver(fit).observe(words);
}
function det(k, value) {
  const box = el("div", "dv-det");
  box.append(el("span", "dv-k", k), value);
  return box;
}

function stepChip(id, text, cls = "") {
  $(id).textContent = text;
  $(id).className = `dv-chip${cls ? ` ${cls}` : ""}`;
}

/// 3 Groups (§1.2): Add people / Import a list, or what the list has and
/// the board. Hidden when the board can't be read (an older server).
function renderGroupsStep() {
  $("ck-groups").hidden = !board;
  if (!board) return;
  const box = $("d-groups");
  const people = board.people || 0;
  if (!people) {
    // Groups chosen at Plan a drive, no drivers yet (Chris's E2E 11/30:
    // E2-8): the groups said, not "Not started".
    stepChip("ck-groups-s", board.group_count ? groupsText(board.group_count) : "Not started");
    const card = el("div", "ck-g");
    card.append(el("p", "", "Sort your drivers into groups, each with a Lead and a Sweep. Drivers signed in to Carve see their group on the map. Used on every day of this drive."));
    const acts = el("div", "cd-acts");
    const add = el("button", "go ghost", "Add people");
    add.type = "button";
    add.id = "g-add-people";
    add.addEventListener("click", () => openImport({ driveId: drive.id, paste: true, onDone: done }));
    const imp = el("button", "go", "Import a list");
    imp.type = "button";
    imp.id = "g-import";
    imp.addEventListener("click", () => openImport({ driveId: drive.id, onDone: done }));
    acts.append(add, imp);
    card.append(acts);
    return box.replaceChildren(card);
  }
  stepChip("ck-groups-s", "Done", "ok");
  const card = el("div", "ck-g");
  const words = el("div", "");
  words.append(el("b", "", board.group_count ? groupsText(board.group_count) : "No groups yet"), el("p", "", boardLine(board)));
  const acts = el("div", "cd-acts");
  const open = el("a", "go", "Open groups");
  open.href = groupsUrl(drive.id);
  open.id = "g-open";
  const upd = el("button", "go ghost", "Update from a list");
  upd.type = "button";
  upd.addEventListener("click", () => openImport({ driveId: drive.id, update: true, onDone: done }));
  acts.append(open, upd);
  card.append(words, acts);
  box.replaceChildren(card);
}
const done = (b) => { location.href = groupsUrl(drive.id); return b; };

// ── The groups board (run groups §1.4) ──

function renderGroups() {
  if (!board) return status("The groups couldn't be read. Try again.");
  $("g-page").hidden = false;
  document.title = `Run groups · ${drive.name || "Drive"} | Carve`;
  $("g-back").textContent = `‹ ${drive.name || "Drive"}`;
  $("g-back").setAttribute("href", `/club/drive/?id=${encodeURIComponent(drive.id)}`);
  // Carve's board (set), and what's drawn while changes save (show).
  const show = (b) => {
    $("g-line").textContent = boardLine(b);
    $("g-add").disabled = b.group_count >= MOST_GROUPS;
  };
  const set = (b) => {
    board = b;
    renderBoard($("rg-board"), b, { driveId: drive.id, set, show, print: { drive, club: org?.name || "" } });
  };
  set(board);
  groupsTour();
  $("g-update").addEventListener("click", () => openImport({ driveId: drive.id, update: board.people > 0, onDone: set }));
  $("g-add").addEventListener("click", async () => {
    $("rg-said").textContent = "";
    try { set(await rpc("run_group_count_set", { p_drive_id: drive.id, p_count: groupsUp(board.group_count) })); }
    catch (failure) { $("rg-said").textContent = REFUSAL[failure.code] || failure.message; }
  });
}

/// The groups tour (Chris, 11/30; Final words): the board's first open in
/// this browser, or again from the drive page's Show me how (&tour).
export const GROUPS_TOUR = [
  { title: "Import your sign-up list", body: "Upload your sign-up export, such as MotorsportReg's. Carve matches the names to drivers." },
  { title: "Drag drivers into groups", body: "Set each group's Lead and Sweep the same way." },
  { title: "One link for every group", body: "Every group drives the same route link. Drivers signed in to Carve see their group on the map." },
];
function groupsTour() {
  const force = new URLSearchParams(location.search).has("tour");
  requestAnimationFrame(() => showTips("groups", [
    { ...GROUPS_TOUR[0], target: () => $("g-update") },
    { ...GROUPS_TOUR[1], target: () => document.querySelector("#rg-board .rg-group") },
    GROUPS_TOUR[2],
  ], { force }));
}

// ── Choose from your routes (Chris, 11/25) ──
// A pick goes on the day as it is (Chris, 11/25 evening: moved, not
// copied): the same route, so the maker's edits reach drivers and co-
// organizers edit it as any club route (drive_route_update). It's copied
// instead, as Duplicate copies, when it's on another drive already or
// follows someone else's link (a heart).

let library = null; // this organizer's saved routes, once asked
let onDrives = null; // the ids of theirs already on a live drive's day, once asked
let picking = null; // { day, n, several }
let ready = null; // a route made ready and not yet on its day: { from, rid, token }, used again on Try again

/// Their routes already on a day of a live drive, in the clubs they organize.
async function routesOnDrives() {
  const ids = new Set();
  const clubs = await myOrgs();
  const drives = (await Promise.all(clubs.map((o) => rpc("org_drives", { p_org_id: o.id }).catch(() => [])))).flat().filter(Boolean);
  const live = drives.filter((d) => d.status !== "cancelled" && (d.days || []).some((x) => x.routed));
  for (const list of await Promise.all(live.map((d) => rpc("drive_routes", { p_drive_id: d.id }).catch(() => [])))) {
    for (const r of list || []) ids.add(String(r.route_id).toLowerCase());
  }
  return ids;
}

/// Why a pick is copied, or "" when it goes on the day as it is.
const copiedBecause = (row) => onDrives?.has(String(row.id).toLowerCase()) ? "on another drive, so it's copied"
  : row.origin_route_id ? "saved from a link, so it's copied" : "";

async function openPick(day, n, several) {
  picking = { day, n, several };
  const replacing = !!day.routed;
  $("d-pick-h").textContent = replacing ? `Replace ${several ? `Day ${n}'s` : "the"} route` : "Choose from your routes";
  $("d-pick-line").textContent = replacing
    ? "The day's links open the route you pick, and drivers are told it changed. The route there now stays in your routes, but its link opens this day's route from now on."
    : "Your route goes on this day as it is. Changes you make to it reach drivers.";
  $("d-pick-said").textContent = "";
  $("d-pick-q").value = "";
  $("d-pick").showModal();
  if (!library || !onDrives) {
    $("d-pick-list").replaceChildren(el("li", "cd-pick-none", "Getting your routes…"));
    try {
      [library, onDrives] = await Promise.all([
        select("routes", `select=id,name,distance_meters,updated_at,origin_route_id&owner_id=eq.${encodeURIComponent(sessionUserId())}&deleted_at=is.null&order=updated_at.desc&limit=500`),
        routesOnDrives(),
      ]);
    } catch (failure) {
      library = onDrives = null;
      $("d-pick-list").replaceChildren();
      $("d-pick-said").textContent = failure.message || "Couldn't get your routes. Try again.";
      return;
    }
  }
  $("d-pick-q").hidden = libraryRows(library, "", day.route?.route_id).length < 7;
  drawPick();
}

function drawPick() {
  const { day, n } = picking;
  const rows = libraryRows(library, $("d-pick-q").value, day.route?.route_id);
  if (!rows.length) {
    const none = el("li", "cd-pick-none");
    if ($("d-pick-q").value.trim()) none.textContent = "No routes by that name.";
    else {
      none.append("You haven't saved a route yet. ");
      const plan = el("a", "textlink", "Plan a new route");
      plan.href = plannerUrl(drive.id, n);
      none.append(plan);
    }
    $("d-pick-list").replaceChildren(none);
    return;
  }
  $("d-pick-list").replaceChildren(...rows.map((r) => {
    const li = el("li");
    const b = el("button", "cd-pick-row");
    b.type = "button";
    // The distance a figure (Oxanium), the rest words.
    const { far, ago } = libraryParts(r, miles());
    const line = el("span");
    if (far) line.append(el("i", "", far));
    if (ago) line.append(far ? ` · ${ago}` : ago);
    b.append(el("b", "", r.name || "Untitled drive"), line);
    const why = copiedBecause(r);
    if (why) b.append(el("small", "", why[0].toUpperCase() + why.slice(1) + "."));
    b.addEventListener("click", () => pickRoute(r));
    li.append(b);
    return li;
  }));
}

/// The picked route on the day: itself, with its own link (a route has one
/// live link: shares_guard revokes the others), made if it has none; or,
/// when copiedBecause says, a copy as Duplicate makes one. A Replace later
/// retires the day's link, the maker's own too, and it follows the day (0091).
/// Route ▾ Remove from this day: asked once, then the day has no route; the
/// route stays in their routes.
async function removeRoute(day, n, several) {
  const off = await confirmRemove(n, several, async () => {
    await rpc("drive_day_routes_set", { p_day_id: day.id, p_routes: [] });
    [drive, routes] = await Promise.all([rpc("drive_get", { p_drive_id: drive.id }), rpc("drive_routes", { p_drive_id: drive.id }).then((x) => x || [])]);
  });
  if (!off) return;
  library = onDrives = null; // it's off a drive now
  await renderDrive();
  document.getElementById(`d-day-${n}`)?.scrollIntoView({ block: "start" });
}

async function pickRoute(row) {
  const { day, n } = picking;
  const buttons = [...$("d-pick-list").querySelectorAll("button")];
  for (const b of buttons) b.disabled = true;
  $("d-pick-said").textContent = "Adding it…";
  try {
    if (ready?.from !== row.id) {
      let token = newShareToken((k) => crypto.getRandomValues(new Uint8Array(k)));
      let rid = String(row.id).toLowerCase();
      if (!copiedBecause(row)) {
        const live = await select("shares", `select=token&route_id=eq.${encodeURIComponent(rid)}&revoked_at=is.null&limit=1`);
        if (live?.[0]?.token) token = live[0].token;
        else await insert("shares", [{ token, route_id: rid }]);
      } else {
        const owner = sessionUserId();
        const got = await select("routes", `select=payload&id=eq.${encodeURIComponent(row.id)}`);
        rid = crypto.randomUUID();
        const copy = owner && routeCopy(got?.[0]?.payload, { id: rid, token, ownerId: owner, copiedFrom: row.id });
        if (!copy) throw new Error("That route has no road to drive yet. Open it in the planner first.");
        // A copy is the club's: its maker's leave time and the link it follows stay theirs.
        delete copy.row.payload.leaveAt;
        delete copy.row.payload.followsShareToken;
        delete copy.row.payload.originRouteId;
        await insertCopy(copy.row);
        await insert("shares", [{ token, route_id: rid }]);
        // Its marker notes come across without asking: the organizer wrote them (Product, 11/30).
        await rpc("route_notes_copy", { p_from: String(row.id).toLowerCase(), p_to: rid, p_sources: ["marker"] }).catch(() => null);
      }
      ready = { from: row.id, rid, token };
    }
    await rpc("drive_day_routes_set", { p_day_id: day.id, p_routes: [{ route_id: ready.rid, share_token: ready.token, label: day.route?.label || "" }] });
    ready = null;
    [drive, routes] = await Promise.all([rpc("drive_get", { p_drive_id: drive.id }), rpc("drive_routes", { p_drive_id: drive.id }).then((x) => x || [])]);
    library = onDrives = null; // asked again next time: a copy is one of theirs now, a route on a drive
    $("d-pick").close();
    await renderDrive();
    document.getElementById(`d-day-${n}`)?.scrollIntoView({ block: "start" });
  } catch (failure) {
    for (const b of buttons) b.disabled = false;
    $("d-pick-said").textContent = failure.message || "Couldn't add the route. Try again.";
  }
}

function wire() {
  $("f-page").addEventListener("submit", submit);
  $("d-pick-q").addEventListener("input", () => picking && library && drawPick());
  // What to fix goes once they start fixing it.
  // The top line goes once something changes; a field's note once it's fixed.
  const changed = () => { if (!$("f-go").disabled) { $("f-said").textContent = ""; $("f-err").hidden = true; } };
  $("f-page").addEventListener("input", (e) => { changed(); if (e.target === $("f-name") && $("f-name").value.trim()) sayOn($("f-name"), ""); });
  $("f-page").addEventListener("change", changed);
  $("f-add-day").addEventListener("click", () => {
    const last = days[days.length - 1];
    // The day before's times, or the defaults.
    const meet = last?.meet || DEFAULT_MEET;
    days.push({ id: crypto.randomUUID(), date: last?.date ? addDays(last.date, 1) : "", meet, leave: last?.leave || leaveAfter(meet), leaveSet: !!last?.leaveSet });
    renderDays();
    $("f-days").lastElementChild?.querySelector("input")?.focus();
  });
  $("f-pr-yes").addEventListener("click", () => {
    prerun.on = true;
    $("f-said").textContent = "";
    $("f-err").hidden = true;
    // A week before the first day, never before today, to start with.
    if (!prerun.date && days[0]?.date) prerun.date = prerunDefault(days[0].date);
    renderPrerun();
  });
  $("f-pr-no").addEventListener("click", () => { prerun.on = false; renderPrerun(); $("f-said").textContent = ""; $("f-err").hidden = true; sayOn($("f-pr-date"), ""); });
  $("f-pr-date").addEventListener("change", (e) => { prerun.date = e.target.value; if (prerun.date) sayOn($("f-pr-date"), ""); });
  $("f-gr-up").addEventListener("click", () => { groupCount = groupsUp(groupCount); renderGroupCount(); });
  // 5 and 6: the count; the photo by a click or a drop; folding above them.
  $("f-about-in").addEventListener("input", () => { $("f-about-count").textContent = `${$("f-about-in").value.length} / 1000`; });
  $("f-photo-drop").addEventListener("click", () => $("f-photo-file").click());
  $("f-photo-file").addEventListener("change", () => { const f = $("f-photo-file").files[0]; $("f-photo-file").value = ""; takePhoto(f); });
  $("f-photo-drop").addEventListener("dragover", (e) => { e.preventDefault(); $("f-photo-drop").classList.add("over"); });
  $("f-photo-drop").addEventListener("dragleave", () => $("f-photo-drop").classList.remove("over"));
  $("f-photo-drop").addEventListener("drop", (e) => { e.preventDefault(); $("f-photo-drop").classList.remove("over"); takePhoto(e.dataTransfer?.files?.[0]); });
  $("f-photo-off").addEventListener("click", () => { photoUrl = null; renderPhoto(); });
  $("f-page").addEventListener("focusin", (e) => { if (e.target.closest("#f-about, #f-photo")) fold(); });
  $("f-gr-down").addEventListener("click", () => { groupCount = groupsDown(groupCount); renderGroupCount(); });
  pickOnTap($("f-pr-pick"), $("f-pr-date"));
  const menu = (open) => { $("d-menu").hidden = !open; $("d-more").setAttribute("aria-expanded", String(open)); };
  $("d-more").addEventListener("click", () => menu($("d-menu").hidden));
  document.addEventListener("click", (e) => { if (!e.target.closest(".cv-more")) menu(false); if (!e.target.closest(".cd-rmenu")) closeRouteMenus(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { menu(false); closeRouteMenus(); } });
  addEventListener("scroll", () => closeRouteMenus(), { passive: true });
  // Asked twice (drive-delete.js), then back to the club.
  $("d-delete").addEventListener("click", async () => {
    menu(false);
    if (await confirmDelete(drive)) location.href = `/club/?org=${encodeURIComponent(org.id)}`;
  });
  // ✎ Photo (in More on a phone): the drive's own photo, checked as route
  // photos are, then the hero again.
  $("d-photo").addEventListener("click", () => $("d-photo-file").click());
  $("d-photo-item").addEventListener("click", () => { menu(false); $("d-photo-file").click(); });
  $("d-photo-file").addEventListener("change", async () => {
    const f = $("d-photo-file").files[0];
    $("d-photo-file").value = "";
    if (!f) return;
    $("d-said").textContent = "Adding the photo…";
    try {
      const up = await uploadPhoto(f, sessionUserId());
      drive = { ...drive, ...(await rpc("drive_update", { p_drive_id: drive.id, p_patch: { photo_url: up.url } })) };
      $("d-said").textContent = "";
      renderDrive();
    } catch (failure) {
      $("d-said").textContent = failure.message || "Couldn't add the photo. Try again.";
    }
  });
  // About this drive: written here (or at Plan a drive), up to 1000.
  
  $("d-about-in").addEventListener("input", () => { $("d-about-count").textContent = `${$("d-about-in").value.length} / 1000`; });
  $("d-about-cancel").addEventListener("click", renderAbout);
  $("d-about-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("d-about-save").disabled = true;
    try {
      drive = { ...drive, ...(await rpc("drive_update", { p_drive_id: drive.id, p_patch: { description: $("d-about-in").value } })) };
      renderAbout();
    } catch (failure) {
      $("d-said").textContent = failure.message || "Couldn't save. Try again.";
    } finally {
      $("d-about-save").disabled = false;
    }
  });
}

if (typeof document !== "undefined" && $("d-page")) { wire(); start(); }
