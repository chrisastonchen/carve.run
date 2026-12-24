// A club drive's day with no route yet, in the planner (Club-Drive-Drafts-Web §2, Chris 12/11: "no way to pick
// from existing saved routes on web for a club drive"; the apps' Your routes; the old drive page's "Choose from
// your routes", club-drive.js): "Plan it on the map, or start from one of your routes.", then YOUR ROUTES, a
// search, and the organizer's saved routes (picture, name, distance · time). A pick follows the apps' rule
// (App-Club-Planning §1, "Picked route"): a route of theirs on no other drive goes on the day as it is; one on
// another drive, or saved from someone's link, opens as their copy (the drive page's words say which). The
// planner shows it; Choose another goes back to the list.

import { libraryRows } from "/assets/club-words.js?v=1a3ce6bfeb";

export const PICK_WORDS = {
  lead: "Plan it on the map, or start from one of your routes.",
  head: "Your routes",
  search: "Search your routes",
  again: "Choose another",
  // The drive page's (club-drive.js), as they were.
  onDrive: "On another drive, so it's copied.",
  fromLink: "Saved from a link, so it's copied.",
  none: "No routes by that name.",
  empty: "You haven't saved a route yet.",
  getting: "Getting your routes…",
  failed: "Couldn't get your routes. Try again.",
};

/// Why a pick is copied, or "" when it goes on the day as it is.
export const copiedBecause = (row, onDrives) => onDrives?.has(String(row.id).toLowerCase()) ? PICK_WORDS.onDrive
  : row.origin_route_id ? PICK_WORDS.fromLink : "";

/// "48 mi · 1h 32m": the route's distance and time.
export function pickStats(row, miles = true) {
  const m = Number(row?.distance_meters) || 0;
  const far = m ? (miles ? `${Math.round(m / 1609.344)} mi` : `${Math.round(m / 1000)} km`) : "";
  const s = Number(row?.duration_seconds) || 0;
  const h = Math.floor(s / 3600), min = Math.round((s % 3600) / 60);
  const time = s ? (h ? `${h}h${min ? ` ${min}m` : ""}` : `${Math.max(1, min)}m`) : "";
  return [far, time].filter(Boolean).join(" · ");
}

/// The list in `box`. `load()` → { routes, onDrives, links } (links: route id → its live link); `pick(row, note)`
/// when one is chosen. → { show(on), picked(note), reset() }.
export function mountDayPick(box, { el, load, pick, miles = () => true }) {
  let data = null;
  let asking = null;
  box.replaceChildren();
  const lead = el("p", "dp-lead", PICK_WORDS.lead);
  const head = el("label", "eyebrow dp-head", PICK_WORDS.head);
  head.htmlFor = "dp-q";
  const q = el("input", "field dp-q");
  q.id = "dp-q";
  q.type = "search";
  q.placeholder = PICK_WORDS.search;
  q.autocomplete = "off";
  const list = el("ul", "dp-list");
  list.setAttribute("aria-label", PICK_WORDS.head);
  const said = el("p", "dim small dp-said");
  said.setAttribute("role", "status");
  const pickedBox = el("div", "dp-picked");
  pickedBox.hidden = true;
  const pickedNote = el("p", "small dp-note");
  const again = el("button", "pill grey small dp-again", PICK_WORDS.again);
  again.type = "button";
  pickedBox.append(pickedNote, again);
  const listBox = el("div", "dp-box");
  listBox.append(lead, head, q, list, said);
  box.append(listBox, pickedBox);

  const draw = () => {
    const rows = libraryRows(data?.routes || [], q.value);
    if (!rows.length) {
      list.replaceChildren(el("li", "dp-none", q.value.trim() ? PICK_WORDS.none : PICK_WORDS.empty));
      return;
    }
    list.replaceChildren(...rows.slice(0, 60).map((r) => {
      const li = el("li");
      const b = el("button", "dp-row");
      b.type = "button";
      const pic = el("span", "dp-pic");
      pic.setAttribute("aria-hidden", "true");
      const link = data.links.get(String(r.id).toLowerCase());
      if (link) {
        const img = el("img");
        img.alt = "";
        img.loading = "lazy";
        img.src = `/map/${link}.png`;
        img.addEventListener("error", () => img.remove(), { once: true });
        pic.append(img);
      }
      const words = el("span", "dp-words");
      words.append(el("b", "dp-name", r.name || "Untitled route"), el("span", "num dp-stats", pickStats(r, miles())));
      const why = copiedBecause(r, data.onDrives);
      if (why) words.append(el("small", "dp-why", why));
      b.append(pic, words);
      b.addEventListener("click", async () => {
        for (const x of list.querySelectorAll("button")) x.disabled = true;
        try {
          await pick(r, why, link || null);
        } catch (failure) {
          said.textContent = failure?.message || PICK_WORDS.failed;
        }
        for (const x of list.querySelectorAll("button")) x.disabled = false;
      });
      li.append(b);
      return li;
    }));
  };
  const ask = async () => {
    if (data) return draw();
    list.replaceChildren(el("li", "dp-none", PICK_WORDS.getting));
    said.textContent = "";
    asking ||= load().then((got) => { data = got; }).catch(() => { data = null; }).finally(() => { asking = null; });
    await asking;
    if (!data) {
      list.replaceChildren();
      said.textContent = PICK_WORDS.failed;
      return;
    }
    q.hidden = libraryRows(data.routes, "").length < 7;
    draw();
  };
  q.addEventListener("input", () => data && draw());

  return {
    /// The list, or nothing (a route on the day, planning begun).
    show(on) {
      box.hidden = !on && pickedBox.hidden;
      listBox.hidden = !on;
      if (on) ask();
    },
    /// A pick on the map: its line (copied, or none), and Choose another.
    picked(note, onAgain) {
      pickedNote.textContent = note || "";
      pickedNote.hidden = !note;
      pickedBox.hidden = false;
      listBox.hidden = true;
      box.hidden = false;
      again.onclick = () => { pickedBox.hidden = true; onAgain(); };
    },
    reset() {
      pickedBox.hidden = true;
    },
    /// Asked again next time (a pick is on a drive now).
    forget() { data = null; },
  };
}
