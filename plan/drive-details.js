// New drive in the planner (1.7.10; Chris 12/07; Route-First-Drives "The
// dialog", App-Club-Planning §1; mock boards 12, 13b, 14 and mobile 16):
// the drive's details as a dialog over the planner's map, in place of the
// Plan a drive page, and the "Drive details" card at the top of the panel
// with Edit Details.
//   - Name, When (Day N: date, meet, leave; + Add a day), About this drive
//     (optional), Photo (optional), the drive's Route Visibility (read-only);
//   - Start planning: the form's checks, then the caller's (drive_create_ok);
//     nothing is made here (App-Club-Planning 12/07: Day 1's Save makes the
//     drive, its days and its link at once, drive_create_with_route);
//   - ✕, Cancel or Escape on a new drive asks "Leave without creating this
//     drive?" (Keep editing, Leave); the details step can't be skipped.
// The pieces are the Plan a drive form's: club-time.js's selects, its checks
// and defaults (club-words.js), photo-upload.js.

import { timeSelects } from "/assets/club-time.js?v=02f4200f94";
import { DEFAULT_MEET, FREE_DRIVE, FREE_DRIVE_WORDS, TIME_MISSING, addDays, dayWhenProblem, formProblemAt, leaveAfter, lookColors, lookSrc, zoneNow } from "/assets/club-words.js?v=1a3ce6bfeb";
import { uploadPhoto } from "/assets/photo-upload.js?v=9e5622b6f2";
import { REG_WORDS, regProblem } from "/assets/registration-link.js?v=9e3fc1b900";
import { visibilityLine } from "/assets/new-drive-words.js?v=af1bb2bad8";
import { zonedInstant } from "/assets/drive-calendar.js?v=84996ad47c";

export const WORDS = {
  title: "New drive",
  editTitle: "Drive details",
  sub: (club) => `${club} · add these, then plan the route`,
  name: "Name",
  namePlaceholder: "Coastal Run to Carmel",
  when: "When",
  date: "Date",
  meet: "Meet",
  leave: "Leave",
  addDay: "+ Add a day",
  removeDay: (n) => `Remove Day ${n}`,
  about: "About this drive",
  aboutPlaceholder: "The plan for the day, the pace, where you'll end up…",
  aboutHint: "Shown on each day's route page.",
  optional: "Optional",
  photo: "Photo",
  photoDrop: "Drag a photo here, or choose one. Skip it and the route's photo is used.",
  photoChoose: "Choose a photo",
  photoChecking: "Checking the photo…",
  photoRemove: "Remove",
  visibility: "Route Visibility",
  // JM-9 (§8b): with the join model on (0223), upcoming drives show on the club's public page.
  visibilityPublic: "Upcoming drives are listed on your club's public page.",
  cancel: "Cancel",
  start: "Start planning",
  save: "Save",
  checking: "Checking…",
  leaveAsk: "Leave without creating this drive?",
  leaveLine: "The drive isn't created until its details are in. If you leave now, nothing is saved.",
  keepEditing: "Keep editing",
  leaveGo: "Leave",
  leaveEarly: "Leave is before meet.",
  card: "Drive details",
  edit: "Edit Details",
  aboutRow: "About",
};

const NAME_MOST = 80;
const ABOUT_MOST = 1000;

// ── Words ──

const dateOf = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const shortDate = (d) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/// When drivers first see the route (ms): Day 1's meet, in the drive's own
/// time zone, less its unlock hours, as the server counts it (route_access_mine);
/// null with no unlock or no Day 1 time yet. `vis`: new-drive-words.js's.
export function unlockAt(vis, day1, zone) {
  const before = Number(vis?.unlock) || 0;
  const m = /^\d{1,2}:\d{2}/.exec(day1?.meet || "");
  if (!before || !dateOf(day1?.date) || !m) return null;
  return zonedInstant(day1.date, m[0], zone || undefined) - before * 3_600_000;
}
/// When it's hidden again (ms): the end of the last day there plus the drive's
/// lock hours (drive_last_end); null with none.
export function lockAt(vis, days, zone) {
  const after = Number(vis?.lock) || 0;
  const last = (days || []).map((d) => d.date).filter(dateOf).sort().at(-1);
  if (!after || !last) return null;
  return zonedInstant(last, "24:00", zone || undefined) + after * 3_600_000;
}

/// A day on the card (board 13b): "Sat, Jan 9 · meet 9:00, leave 9:45".
export function cardDay(day) {
  const d = dateOf(day?.date);
  const t = (hhmm) => { const x = /^(\d{1,2}):(\d{2})/.exec(hhmm || ""); return x ? `${Number(x[1]) % 12 || 12}:${x[2]}` : ""; };
  const times = [t(day?.meet) && `meet ${t(day.meet)}`, t(day?.leave) && `leave ${t(day.leave)}`].filter(Boolean).join(", ");
  return { date: d ? shortDate(d) : "", times: times ? `· ${times}` : "" };
}

/// About's start on the card: its first line, up to 60 characters.
export const aboutStart = (text) => {
  const line = String(text || "").trim().split("\n")[0];
  return line.length > 60 ? `${line.slice(0, 58).trimEnd()}…` : line;
};

/// A new drive's first day: tomorrow, the default meet, leave half an hour after.
export function blankDetails(today = zoneNow(Date.now()).date) {
  // The date starts empty (Product 12/08, gate 2, as the apps): Start planning waits for one.
  return { name: "", days: [{ date: "", meet: DEFAULT_MEET, leave: leaveAfter(DEFAULT_MEET), leaveSet: false }], about: "", photoUrl: null, regUrl: "" };
}

/// What's wrong, first problem only: { text, at } (at: "name", or { day, field }).
export function detailsProblem(values, { zone, now = Date.now() } = {}) {
  const p = formProblemAt({ name: values.name, days: values.days, prerun: null, today: zoneNow(now, zone).date });
  if (p) return p;
  for (let i = 0; i < values.days.length; i++) {
    const d = values.days[i];
    if (!d.meet) return { text: TIME_MISSING.meet, at: { day: i, field: "meet" } };
    if (!d.leave) return { text: TIME_MISSING.leave, at: { day: i, field: "leave" } };
    const w = dayWhenProblem(d, { now, zone });
    if (w) return { text: w.text, at: { day: i, field: w.field === "date" ? "date" : "meet" } };
  }
  // The registration link (optional), as the server checks it (0198).
  const r = regProblem(values.regUrl);
  if (r) return { text: r, at: "reg" };
  return null;
}

// ── The dialog ──

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const button = (cls, text, onClick) => {
  const b = el("button", cls, text);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
};

/// The details dialog. `club`: { id, name, vis, join_mode, free } (`vis`: the
/// drive's Route Visibility); `values`: as blankDetails; `mode`: "new" (Start planning, leaving asks) or "edit"
/// (Save, closing keeps what was there); `check(values)`: the caller's, after
/// the form's own, → null when it's fine or the line to say; `userId()`: for
/// the photo. → the values (Start planning / Save) or null (Leave, or closed).
export function openDetails({ club, values, mode = "new", check = async () => null, userId = () => null, zone = Intl.DateTimeFormat().resolvedOptions().timeZone }) {
  const v = JSON.parse(JSON.stringify(values));
  const dlg = el("dialog", "dd");
  dlg.id = "dd";
  // The club's colour on Start planning / Save, its ink on it (Product 12/09, gate 2); a Carve green club keeps Carve's.
  const look = lookColors(club?.color);
  if (!look.carve) { dlg.style.setProperty("--dd-club", look.club); dlg.style.setProperty("--dd-club-ink", look.ink); }
  dlg.setAttribute("aria-labelledby", "dd-h");
  const head = el("header", "dd-head");
  const titles = el("div", "dd-titles");
  const h = el("h2", "", mode === "new" ? WORDS.title : WORDS.editTitle);
  h.id = "dd-h";
  titles.append(h, el("p", "dd-sub", mode === "new" ? WORDS.sub(club.name || "Your club") : club.name || ""));
  const x = button("dd-x", "");
  x.setAttribute("aria-label", "Close");
  x.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>';
  head.append(titles, x);

  const body = el("div", "dd-body");
  const err = el("p", "dd-err");
  err.id = "dd-err";
  err.setAttribute("role", "alert");
  err.hidden = true;

  // Name.
  const nameF = el("label", "dd-f");
  nameF.append(el("b", "", WORDS.name));
  const name = el("input", "dd-in");
  name.id = "dd-name";
  name.maxLength = NAME_MOST;
  name.placeholder = WORDS.namePlaceholder;
  name.autocomplete = "off";
  name.value = v.name;
  name.addEventListener("input", () => { v.name = name.value; mark(name, false); });
  nameF.append(name);

  // When.
  const whenF = el("div", "dd-f");
  whenF.setAttribute("role", "group");
  whenF.setAttribute("aria-labelledby", "dd-when-h");
  const whenH = el("b", "", WORDS.when);
  whenH.id = "dd-when-h";
  const rows = el("div", "dd-days");
  rows.id = "dd-days";
  const add = button("dd-add", WORDS.addDay, () => {
    const last = v.days[v.days.length - 1];
    const meet = last?.meet || DEFAULT_MEET;
    // Its date starts empty (Product 12/08, gate 2); a day picked before it fills it, a day on (the form's rule).
    v.days.push({ date: "", meet, leave: last?.leave || leaveAfter(meet), leaveSet: !!last?.leaveSet });
    drawDays();
    rows.lastElementChild?.querySelector("input")?.focus();
  });
  add.id = "dd-add";
  // The free drive's limits, once it's at 4 days (the form's line, 0156).
  const freeLine = el("p", "dd-said dd-free", FREE_DRIVE_WORDS.limits);
  freeLine.id = "dd-free";
  freeLine.hidden = true;
  whenF.append(whenH, rows, add, freeLine);
  /// Start planning (or Save) lights up once every day has its date.
  let syncGo = () => {};
  function drawDays() {
    queueMicrotask(() => syncGo());
    const several = v.days.length > 1;
    const hd = el("div", "dd-row dd-hd");
    hd.setAttribute("aria-hidden", "true");
    hd.append(el("span"), el("span", "", WORDS.date), el("span", "", WORDS.meet), el("span", "", WORDS.leave), el("span"));
    rows.replaceChildren(hd, ...v.days.map((d, i) => {
      const row = el("div", "dd-row");
      const date = el("input", "dd-in dd-date");
      date.type = "date";
      date.value = d.date;
      date.min = zoneNow(Date.now(), zone).date;
      if (i === 0 && club.free) date.max = addDays(date.min, FREE_DRIVE.leadDays);
      date.setAttribute("aria-label", several ? `Day ${i + 1} date` : "Date");
      date.addEventListener("change", () => {
        const before = v.days[i].date;
        v.days[i].date = date.value;
        mark(date, false);
        syncGo();
        // Later days follow a moved day, a day apart at least (the form's rule).
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return;
        for (let j = i + 1; j < v.days.length; j++) {
          if (v.days[j].date && !(before && v.days[j].date <= v.days[j - 1].date)) continue;
          v.days[j].date = addDays(v.days[j - 1].date, 1);
        }
        drawDays();
        drawVisibility();
      });
      const meet = timeSelects(d.meet, `${several ? `Day ${i + 1} meet` : "Meet"} time`);
      const leave = timeSelects(d.leave, `${several ? `Day ${i + 1} leave` : "Leave"} time`);
      meet.addEventListener("change", () => {
        v.days[i].meet = meet.value;
        mark(meet, false);
        // Leave follows Meet by half an hour until it's set by hand.
        if (meet.value && (!v.days[i].leaveSet || (v.days[i].leave && v.days[i].leave < meet.value))) {
          v.days[i].leave = leave.value = leaveAfter(meet.value);
          mark(leave, false);
        }
        if (i === 0) drawVisibility();
      });
      leave.addEventListener("change", () => {
        v.days[i].leave = leave.value;
        v.days[i].leaveSet = true;
        mark(leave, false);
      });
      // Their words for a phone, where the column heads aren't shown.
      const box = (cls, word, control) => { const b = el("label", `dd-cell ${cls}`); b.append(el("span", "dd-cl", word), control); return b; };
      row.append(el("span", "dd-dn", `Day ${i + 1}`), box("dd-c-date", WORDS.date, date), box("dd-c-meet", WORDS.meet, meet), box("dd-c-leave", WORDS.leave, leave));
      if (several) {
        const rm = button("dd-rm", "✕", () => {
          v.days.splice(i, 1);
          drawDays();
          drawVisibility();
        });
        rm.setAttribute("aria-label", WORDS.removeDay(i + 1));
        row.append(rm);
      } else row.append(el("span"));
      return row;
    }));
    // The free drive: 4 days at most (0156).
    add.hidden = club.free && v.days.length >= FREE_DRIVE.days;
    freeLine.hidden = !add.hidden;
  }

  // About this drive.
  const aboutF = el("label", "dd-f");
  const aboutH = el("b", "", WORDS.about);
  aboutH.append(el("small", "", WORDS.optional));
  const about = el("textarea", "dd-in dd-ta");
  about.id = "dd-about";
  about.maxLength = ABOUT_MOST;
  about.rows = 3;
  about.placeholder = WORDS.aboutPlaceholder;
  about.value = v.about || "";
  about.addEventListener("input", () => { v.about = about.value; });
  // Where it shows (Product 12/08, gate 2; the drive page is gone).
  aboutF.append(aboutH, about, el("p", "dd-said dd-hint", WORDS.aboutHint));

  // Registration link (Chris 12/07; Product's words): optional, https only.
  const regF = el("label", "dd-f");
  const regH = el("b", "", REG_WORDS.label);
  regH.append(el("small", "", WORDS.optional));
  const reg = el("input", "dd-in");
  reg.id = "dd-reg";
  reg.type = "url";
  reg.inputMode = "url";
  reg.autocomplete = "url";
  reg.spellcheck = false;
  reg.placeholder = REG_WORDS.placeholder;
  reg.value = v.regUrl || "";
  reg.addEventListener("input", () => { v.regUrl = reg.value; if (reg.classList.contains("bad")) mark(reg, false); });
  regF.append(regH, reg);

  // Photo.
  const photoF = el("div", "dd-f");
  const photoH = el("b", "", WORDS.photo);
  photoH.append(el("small", "", WORDS.optional));
  const file = el("input");
  file.type = "file";
  file.accept = "image/*";
  file.hidden = true;
  file.id = "dd-photo-file";
  const drop = button("dd-photo", "");
  drop.id = "dd-photo";
  const dropWords = el("span", "", WORDS.photoDrop);
  drop.append(el("b", "", "+"), dropWords);
  const picked = el("div", "dd-picked");
  const img = el("img");
  img.alt = "";
  const off = button("dd-link", WORDS.photoRemove, () => { v.photoUrl = null; drawPhoto(); });
  picked.append(img, off);
  const photoSaid = el("p", "dd-said");
  photoSaid.setAttribute("role", "status");
  photoF.append(photoH, drop, picked, photoSaid, file);
  drop.addEventListener("click", () => file.click());
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer?.files?.[0]); });
  file.addEventListener("change", () => { const f = file.files[0]; file.value = ""; take(f); });
  async function take(f) {
    if (!f) return;
    photoSaid.textContent = WORDS.photoChecking;
    try {
      v.photoUrl = (await uploadPhoto(f, userId())).url;
      photoSaid.textContent = "";
      drawPhoto();
    } catch (failure) {
      photoSaid.textContent = failure?.message || "Couldn't add the photo. Try again.";
    }
  }
  function drawPhoto() {
    drop.hidden = !!v.photoUrl;
    picked.hidden = !v.photoUrl;
    if (v.photoUrl) img.src = lookSrc(v.photoUrl);
  }

  // Route Visibility (read-only).
  const vis = el("div", "dd-vis");
  vis.id = "dd-vis";
  vis.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
  const visWords = el("div");
  vis.append(visWords);
  function drawVisibility() {
    visWords.replaceChildren(el("b", "", WORDS.visibility), el("span", "", visibilityLine(club.vis)));
    if (club.join_mode) visWords.append(el("p", "dd-vis-public", WORDS.visibilityPublic));
  }

  body.append(err, nameF, whenF, aboutF, regF, photoF, vis);
  const foot = el("footer", "dd-foot");
  const cancel = button("dd-link", WORDS.cancel);
  cancel.id = "dd-cancel";
  const go = button("dd-go", mode === "new" ? WORDS.start : WORDS.save);
  go.id = "dd-go";
  syncGo = () => { if (!go.dataset.busy) go.disabled = v.days.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d.date || "")); };
  if (mode === "new") go.insertAdjacentHTML("beforeend", '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>');
  foot.append(cancel, go);
  dlg.append(head, body, foot);
  document.body.append(dlg);
  drawDays();
  drawPhoto();
  drawVisibility();

  function mark(control, on, text = "") {
    control?.classList.toggle("bad", on);
    if (on) control?.setAttribute("aria-invalid", "true");
    else control?.removeAttribute("aria-invalid");
    if (!on && !body.querySelector(".bad")) { err.hidden = true; err.textContent = ""; }
    if (on) { err.textContent = text; err.hidden = false; }
  }
  function controlOf(at) {
    if (at === "name") return name;
    if (at === "reg") return reg;
    const row = rows.querySelectorAll(".dd-row:not(.dd-hd)")[at.day];
    if (!row) return null;
    return at.field === "date" ? row.querySelector(".dd-date") : row.querySelectorAll(".cd-tsel")[at.field === "leave" ? 1 : 0];
  }

  return new Promise((resolve) => {
    let answer = null;
    const finish = (out) => { answer = out; dlg.close(); };
    dlg.addEventListener("close", () => { dlg.remove(); resolve(answer); });
    const leaving = async () => {
      if (mode !== "new") return finish(null);
      if (await askLeave()) finish(null);
    };
    x.addEventListener("click", leaving);
    cancel.addEventListener("click", leaving);
    dlg.addEventListener("cancel", (e) => { if (e.target !== dlg) return; e.preventDefault(); leaving(); });
    go.addEventListener("click", async () => {
      v.name = name.value.trim();
      v.regUrl = reg.value.trim();
      reg.value = v.regUrl;
      for (const c of body.querySelectorAll(".bad")) mark(c, false);
      const p = detailsProblem(v, { zone });
      if (p) {
        const c = controlOf(p.at);
        mark(c, true, p.at?.field === "leave" && /before/.test(p.text) ? WORDS.leaveEarly : p.text);
        c?.querySelector?.("select")?.focus() || c?.focus?.();
        return;
      }
      go.disabled = true;
      go.dataset.busy = "1";
      const label = go.firstChild.textContent;
      go.firstChild.textContent = WORDS.checking;
      let said = null;
      try { said = await check(v); } catch (failure) { said = failure?.message || "Couldn't check the drive. Try again."; }
      delete go.dataset.busy;
      go.disabled = false;
      go.firstChild.textContent = label;
      if (said) { err.textContent = said; err.hidden = false; return; }
      finish(v);
    });
    dlg.showModal();
    // No button wears a ring as it opens (Chris, 11/25): an empty name has
    // the focus, else the dialog itself.
    if (!v.name) name.focus();
    else { dlg.tabIndex = -1; dlg.focus(); }
  });
}

/// Leave without creating this drive? (board 14) → true for Leave.
function askLeave() {
  const a = el("dialog", "dd-ask");
  a.setAttribute("role", "alertdialog");
  a.setAttribute("aria-labelledby", "dd-ask-h");
  const h = el("h3", "", WORDS.leaveAsk);
  h.id = "dd-ask-h";
  const row = el("div", "dd-ask-row");
  const leave = button("dd-leave", WORDS.leaveGo);
  leave.id = "dd-leave";
  const keep = button("dd-go", WORDS.keepEditing);
  keep.id = "dd-keep";
  row.append(leave, keep);
  a.append(h, el("p", "", WORDS.leaveLine), row);
  document.body.append(a);
  return new Promise((resolve) => {
    let out = false;
    leave.addEventListener("click", () => { out = true; a.close(); });
    keep.addEventListener("click", () => a.close());
    a.addEventListener("close", () => { a.remove(); resolve(out); });
    a.showModal();
    keep.focus();
  });
}

/// The Drive details card (board 13b, chosen): each day with its meet and
/// leave, About's start, and Edit Details. Route Visibility isn't on it (the
/// map's banner says it).
export function detailsCard(values, onEdit) {
  const card = el("section", "dd-card");
  card.id = "dd-card";
  card.setAttribute("aria-labelledby", "dd-card-h");
  const top = el("div", "dd-card-top");
  const h = el("h3", "", WORDS.card);
  h.id = "dd-card-h";
  const edit = button("dd-edit", WORDS.edit, onEdit);
  edit.id = "dd-edit";
  edit.insertAdjacentHTML("afterbegin", '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"></path><path d="m13 7 4 4"></path></svg>');
  top.append(h, edit);
  const dl = el("dl", "dd-kv");
  values.days.forEach((d, i) => {
    const c = cardDay(d);
    const dd = el("dd", "", c.date);
    if (c.times) dd.append(" ", el("span", "", c.times));
    dl.append(el("dt", "", `Day ${i + 1}`), dd);
  });
  if (aboutStart(values.about)) dl.append(el("dt", "", WORDS.aboutRow), el("dd", "", "").appendChild(el("span", "", aboutStart(values.about))).parentNode);
  card.append(top, dl);
  return card;
}

// ── A saved drive's details, for its card (Edit Details is its own page) ──

/// "8:00:00" or "08:00" → "08:00"; "" for none.
const hm = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ""); return m ? `${m[1].padStart(2, "0")}:${m[2]}` : ""; };

/// drive_get's drive as the card has it.
export function detailsOf(drive) {
  return {
    days: (drive?.days || []).map((d) => ({ date: d.date || "", meet: hm(d.meet), leave: hm(d.leave) })),
    about: drive?.description || "",
  };
}
