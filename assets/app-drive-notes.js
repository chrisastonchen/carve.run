// Organizers' notes on the drive page's map (mockups DriveNoteHover …
// DriveNoteEdit; the web's own, Chris 12/21). Pointing at the route shows
// where a note would go, a click writes it; a note's pin or row opens it to
// change or delete. app-drive.js brings this in for organizers and draws the
// rows and pins; app-drive-map.js holds the dialog they share.
import { draw, html, icon } from "/assets/app-ui.js?v=2f69c64595";
import { toast } from "/assets/app-window.js?v=566a3b8cff";
import { linkRpc, rpc } from "/assets/club-api.js?v=7bd1db9778";
import { byline, mileWords } from "/assets/app-drive-words.js?v=c99447175f";
import { here } from "/assets/app-drive-map.js?v=ccc050a934";
import { LONGEST, WHERE, failedWords, lengthOf, nearestOn, noteTitle } from "/assets/app-drive-notes-words.js?v=2fcd08d8a4";

const sheet = new Promise((done) => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/assets/app-drive-notes.css?v=de493377c5", onload: done, onerror: done })));

// ── The server (0261) ──
const add = (at, text) => rpc("route_note_add", { p_share_token: here.token, p_lat: at.lat, p_lon: at.lon, p_text: text, p_drive_id: here.driveId, p_typed: true });
const edit = (id, text) => rpc("route_note_edit", { p_id: id, p_text: text });

/// The notes with the one just added: the server's list, which has its
/// author's name as every organizer sees it; without it, what's known here.
async function withAdded(got, text) {
  const list = (await linkRpc("route_notes_list", { p_share_token: here.token }).catch(() => null))?.notes;
  if (list?.some((n) => n.id === got.id)) return list;
  return [...here.notes, { source: "voice", marker_id: null, is_mine: true, hidden_for_me: false, author_name: "You", created_at: new Date().toISOString(), ...got, text }];
}

// ── The form ──
/// A new note at `at`, or `note`'s words to change. `save(text)` → a promise.
function form({ title, note = null, close, save }) {
  const node = document.createElement("form");
  node.className = "dn";
  node.noValidate = true;
  const by = note ? byline(note) : "";
  const button = html`<button type="submit" class="btn dn-save">Save</button>`, count = html`<span class="dn-n dn-left"></span>`;
  draw(node, html`<div class="dn-h"><h2 class="h1">${title}</h2><button type="button" class="circ flat" data-shut aria-label="Close">${icon("x", 16)}</button></div>${by ? html`<span class="dn-by">${by}</span>` : ""}<textarea aria-label="Note" maxlength="${LONGEST}"${note && matchMedia("(pointer: coarse)").matches ? "" : html` data-first`}></textarea>${WHERE ? html`<span class="dn-n dn-where">${WHERE}</span>` : ""}<p class="dn-err" role="alert" hidden></p>${note
    ? html`<div class="dn-c">${count}</div><div class="dn-two"><button type="button" class="btn quiet dn-del">Delete</button>${button}</div>`
    : html`<div class="dn-f">${count}${button}</div>`}`);
  const field = node.querySelector("textarea"), go = node.querySelector(".dn-save"), said = node.querySelector(".dn-err");
  const was = note?.text || "", now = () => field.value.trim();
  let busy = false;
  const look = () => { node.querySelector(".dn-left").textContent = `${lengthOf(field.value)}/${LONGEST}`; go.disabled = busy || !now(); };
  field.value = was;
  look();
  field.addEventListener("input", () => { said.hidden = true; look(); });
  here.typing = () => node.isConnected && (busy || (!!now() && now() !== was.trim()));
  node.querySelector(".dn-del")?.addEventListener("click", () => { if (!busy) here.drop(note.id); });
  node.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy || !now()) return;
    if (now() === was.trim()) return close(true);
    busy = field.readOnly = true;
    look();
    try { await save(now()); } catch (failure) {
      // Shut while it was being saved: said at the foot of the page.
      if (!node.isConnected) return toast(failedWords(failure));
      said.textContent = failedWords(failure);
      said.hidden = false;
    }
    busy = field.readOnly = false;
    look();
  });
  return node;
}

/// What a note's pin or row opens for an organizer.
function editor(item, close) {
  const { note } = item;
  // A review's note is its reviewer's words: read or deleted, not changed.
  if (note.source === "review") {
    const node = document.createElement("div");
    const by = byline(note);
    draw(node, html`<div class="dn-h"><h2 class="h1">${noteTitle(item)}</h2><button type="button" class="circ flat" data-shut aria-label="Close">${icon("x", 16)}</button></div>${by ? html`<span class="dn-by">${by}</span>` : ""}<p class="dn-t">${note.text}</p><div class="dn-two"><button type="button" class="btn quiet dn-del">Delete</button></div>`);
    node.querySelector(".dn-del").addEventListener("click", () => here.drop(note.id));
    return node;
  }
  const { map } = here;
  return form({ title: noteTitle(item), note, close, save: async (text) => {
    const got = await edit(note.id, text);
    if (here.map !== map) return;
    shutOwn(note.id);
    here.redraw(here.notes.map((n) => (n.id === note.id ? { ...n, text: got?.text ?? text } : n)), note.id, "nearest");
  } });
}
/// Shuts the dialog if it's still this note's.
const shutOwn = (id) => { if (here.items.some((i) => i.key === here.isOpen() && i.note?.id === id)) here.shut(); };

// ── Pointing at the route ──
export async function wireNotes() {
  const { map, line } = here;
  if (!map || map.takesNotes) return;
  map.takesNotes = true;
  await sheet;
  if (here.map !== map) return;
  here.editor = editor;
  const box = map.getContainer(), canvas = map.getCanvas();
  let pixels = null; // the line as the map shows it now
  let near = null; // the place under the pointer
  let shown = null; // { at, dot, pill }: the one drawn, a moment longer so the pointer can reach its button
  let leaving = 0;
  // A new note is Club's after the club's first drive (Chris 12/26).
  let lock = null;
  here.clubLock?.().then((found) => { lock = found; });
  const stay = () => { clearTimeout(leaving); leaving = 0; };
  const hide = () => { stay(); near = null; canvas.style.cursor = ""; shown?.pill.remove(); shown?.dot.remove(); shown = null; };
  const leave = () => { near = null; canvas.style.cursor = ""; if (shown && !leaving) leaving = setTimeout(hide, 400); };

  function point(at) {
    stay();
    near = at;
    canvas.style.cursor = "pointer";
    if (!shown) {
      const spot = document.createElement("span");
      spot.className = "dn-spot";
      spot.setAttribute("aria-hidden", "true");
      const node = document.createElement("button");
      node.type = "button";
      node.className = "dn-add";
      draw(node, html`${icon("plus", 18)}Add a note <span></span>${lock ? icon("lock", 14) : ""}`);
      node.addEventListener("click", () => write());
      shown = { dot: new here.maplibregl.Marker({ element: spot }).setLngLat([at.lon, at.lat]).addTo(map), pill: here.card(node, at, { cls: "add" }) };
    }
    shown.at = at;
    shown.dot.setLngLat([at.lon, at.lat]);
    shown.pill.setLngLat([at.lon, at.lat]);
    shown.pill.getElement().querySelector(".dn-add > span").textContent = mileWords(at.meters);
    here.tuck(shown.pill);
  }
  /// The form in the button's place; the dot stays under it.
  async function write() {
    if (lock) {
      const spot = shown;
      stay();
      lock = await here.clubLock(true); // it may have its plan by now
      if (shown !== spot) return;
    }
    if (lock) {
      hide();
      return void import("/assets/club-lock.js?v=b855f6c731").then((m) => m.openLock("notes", lock.org)).catch(() => toast("That didn’t open. Check your connection and try again."));
    }
    const { at, dot, pill } = shown;
    pill.remove();
    shown = null;
    hide();
    const title = noteTitle({ title: mileWords(at.meters) });
    const node = form({ title, close: here.shut, save: async (text) => {
      const got = await add(at, text), notes = await withAdded(got, text);
      if (here.map !== map) return;
      if (node.isConnected) here.shut();
      here.redraw(notes, got.id);
    } });
    here.show(at, node, { cls: "form", label: title, done: () => dot.remove() });
  }

  map.on("move", () => (pixels = null));
  map.on("resize", () => (pixels = null));
  map.on("movestart", hide);
  map.on("click", () => { if (near && shown && !here.isOpen()) write(); });
  box.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || e.buttons || here.isOpen()) return hide();
    if (shown?.pill.getElement().contains(e.target)) { near = null; return stay(); }
    if (e.target !== canvas) return hide();
    const at = box.getBoundingClientRect();
    pixels ||= line.points.map((p) => { const { x, y } = map.project(p); return [x, y]; });
    const found = nearestOn(pixels, line, e.clientX - at.left, e.clientY - at.top);
    if (found) point(found); else leave();
  });
  box.addEventListener("pointerleave", leave);
}
