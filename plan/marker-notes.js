// A marker's note in the planner (Chris, 11/30: notes on the route, one
// model; route_notes, 0162): one per marker, 140 characters, typed by the
// route's owner or the drive's organizers; drivers see it at the marker and
// hear it on the way. Kept on the plan (plan.markerNotes, so Undo and the
// draft have it) by the marker's key, and sent after each save
// (route_note_marker_set). The window is the planner's own sheet dialog.
// Pure parts for the tests (scripts/plan-tests/marker-notes.test.mjs).

export const MOST_NOTE = 140; // Chris's E2E 11/30, E3-10 (was 280; the apps' too)
export const WORDS = { add: "Add note", placeholder: "What's here?", save: "Save", cancel: "Cancel", remove: "Delete note" };

/// A marker's key: "start", "end", or a waypoint's or stop's id (lowercase).
export const markerKey = (role, point) => (role === "start" ? "start" : role === "end" || role === "dest" ? "end" : String(point?.id || "").toLowerCase());

/// The notes after Reverse the route: the start's and the end's trade
/// places with their ends (QA S2, 11/30); a waypoint's follows its id.
export function reversedNotes(notes = {}) {
  const out = { ...notes };
  delete out.start;
  delete out.end;
  if (notes.end) out.start = notes.end;
  if (notes.start) out.end = notes.start;
  return out;
}

/// A draft's notes brought back onto the route's notes now (QA S3, 11/30:
/// a restored draft lost its unsaved notes). `base`: the notes as they were
/// loaded when the draft was made; what the draft changed from those wins,
/// and anything else is the route's now (another organizer's since, kept).
export function mergeNotes(now = {}, base = {}, mine = {}) {
  const out = { ...now };
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
    const a = String(mine[k] || "").trim();
    if (a === String(base[k] || "").trim()) continue;
    if (a) out[k] = mine[k];
    else delete out[k];
  }
  return out;
}

/// The keys a plan has now (a loop has no end of its own).
export function presentKeys(plan, loops = false) {
  const keys = new Set();
  if (plan?.start) keys.add("start");
  for (const w of plan?.waypoints || []) if (w?.id) keys.add(String(w.id).toLowerCase());
  if (plan?.end && !loops) keys.add("end");
  return keys;
}

/// What to send after a save: each present marker whose note differs from
/// the last one sent ({ marker_id, text }, "" taking it off). A marker
/// that's gone needs nothing: the server drops its note with it.
export function notesToSend(now = {}, sent = {}, keys = new Set()) {
  const out = [];
  for (const k of new Set([...Object.keys(now), ...Object.keys(sent)])) {
    if (!keys.has(k)) continue;
    const a = String(now[k] || "").trim();
    const b = String(sent[k] || "").trim();
    if (a !== b) out.push({ marker_id: k, text: a });
  }
  return out.sort((x, y) => x.marker_id.localeCompare(y.marker_id));
}

/// route_notes_list's answer → { key: text } for marker notes.
export function markerNotesOf(list) {
  const out = {};
  for (const n of list?.notes || []) if (n?.source === "marker" && n.marker_id && typeof n.text === "string") out[n.marker_id] = n.text;
  return out;
}

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/// The note's window (the planner's sheet dialog): `title` the marker, the
/// note's text, its count, Save, Cancel and (when there is one) Delete note.
/// Resolves with the text to keep ("" to take it off), or null if cancelled.
export function editNote({ title, text = "" }) {
  return new Promise((resolve) => {
    const dlg = el("dialog", "sheet-dialog note-dialog");
    dlg.setAttribute("aria-labelledby", "note-dlg-title");
    const form = el("form");
    form.method = "dialog";
    const h = el("h2", "", title);
    h.id = "note-dlg-title";
    const box = el("textarea", "field note");
    box.rows = 4;
    // A note from before the limit (over 140) shows whole and can be cut
    // down; Save waits until it's 140 or under (E3-10).
    box.maxLength = Math.max(MOST_NOTE, text.length);
    box.placeholder = WORDS.placeholder;
    box.value = text;
    box.setAttribute("aria-label", title);
    const count = el("span", "save-count", `${text.length} / ${MOST_NOTE}`);
    count.setAttribute("aria-live", "polite");
    const fits = () => {
      const n = box.value.length;
      count.textContent = `${n} / ${MOST_NOTE}`;
      count.classList.toggle("over", n > MOST_NOTE);
      save.disabled = n > MOST_NOTE;
    };
    box.addEventListener("input", fits);
    const wrap = el("div", "save-note");
    wrap.append(box, count);
    // Legal's line for this sheet waits for the privacy batch (Product, 11/30): its place.
    const legal = el("p", "dim small note-legal");
    legal.hidden = true;
    const actions = el("div", "dialog-actions");
    const cancel = el("button", "pill grey", WORDS.cancel);
    cancel.type = "submit";
    cancel.value = "cancel";
    actions.append(cancel);
    if (text) {
      const remove = el("button", "pill grey", WORDS.remove);
      remove.type = "submit";
      remove.value = "remove";
      actions.append(remove);
    }
    const save = el("button", "pill green", WORDS.save);
    save.type = "submit";
    save.value = "save";
    actions.append(save);
    fits();
    form.append(h, wrap, legal, actions);
    dlg.append(form);
    document.body.append(dlg);
    dlg.addEventListener("close", () => {
      const v = dlg.returnValue;
      dlg.remove();
      resolve(v === "save" ? box.value.trim().slice(0, MOST_NOTE) : v === "remove" ? "" : null);
    });
    dlg.showModal();
    box.focus();
  });
}
