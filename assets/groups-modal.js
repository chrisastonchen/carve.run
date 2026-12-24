// Groups, from the club route page (1.7.10; Chris 12/07; board 15, mobile
// board 16 screens 5-6; Route-First-Drives "Groups"): today's run groups
// board (run-groups.js) in a modal, full-screen on a phone, opened by the
// organizer's Groups box or carve.run/<day link>?groups (the apps' web view).
//   - "Not in a group" first, then one column per group with its Lead and
//     Sweep slots; drag a name to a group or onto a slot;
//   - tick several: drag them, press a group's number, or Move to… ▾; Clear;
//   - Import drivers ▾ (Upload a file, Paste a list), Auto-arrange (Product
//     12/07: the loose names evenly into the groups), + Add a group;
//   - on a phone, each name's Move: "Move <name> to…" (each group, New
//     group, Make Lead of…, Make Sweep of…, Not in a group);
//   - Remove groups (asks), Done.

import { el, rpc } from "/assets/club-api.js?v=7bd1db9778";
import { renderBoard, openImport, openAddPerson, moveTo, ticked, clearTicks, autoArrange, arrangePlan, placedLine, boardShown, removeGroups, setGroups, settled } from "/assets/run-groups.js?v=063462687b";
import { GROUPS_TOUR } from "/assets/run-groups-words.js?v=e73409786f";

const MOST_GROUPS = 15;
const COPY = {
  title: "Groups",
  line: (drive, n, day) => `${drive} · ${n} ${n === 1 ? "driver" : "drivers"}${day ? ` · Day ${day}` : ""}`,
  importDrivers: "Import drivers",
  print: "Print",
  upload: "Upload a file",
  paste: "Paste a list",
  arrange: "Auto-arrange",
  noGroups: "Add a group first",
  allPlaced: "Everyone's in a group",
  addGroup: "+ Add a group",
  addPerson: "+ Add a person",
  selected: (n) => `${n} selected`,
  selectHow: "Drag them to a group, press a group's number, or",
  moveTo: "Move to…",
  clear: "Clear",
  notInGroup: "Not in a group",
  group: (n) => `Group ${n}`,
  note: "Drag drivers between groups, or onto a Lead or Sweep. Tick several to move them together.",
  early: " Leads and sweeps see the route early, like organizers.",
  done: "Done",
  remove: "Remove groups",
  removeAsk: "Remove all groups? Everyone goes back to Not in a group, and the Leads and Sweeps are cleared.",
  removeGo: "Remove groups",
  keep: "Keep them",
  moveWho: (name) => `Move ${name} to…`,
  newGroup: "New group",
  drivers: (n) => `${n} ${n === 1 ? "driver" : "drivers"}`,
  makeLead: (n) => `Make Lead of Group ${n}`,
  makeSweep: (n) => `Make Sweep of Group ${n}`,
  cancel: "Cancel",
};

const groupsUp = (n) => Math.min(MOST_GROUPS, Math.max(2, n + 1));

/// The modal for a drive's groups; resolves when it's closed.
/// `print`: { drive: { name, days: [{ date, meet, leave }] }, club } for Print,
/// the drive page's printed sheet (Product 12/09: Print back). `say(words)`: the
/// page's own line, when it can't open or a save is refused after it's shut.
/// `onBoard(board)`: each board it draws, one answered after it's shut too.
export async function openGroups({ driveId, driveName, day, print = null, say = () => {}, onBoard = () => {} }) {
  for (const href of ["/assets/club-refresh.css?v=29c7675e36", "/assets/run-groups.css?v=c863c2fb70", "/assets/groups-modal.css?v=7bc76bfc68", "/plan/tour.css?v=2"]) {
    if ([...document.querySelectorAll("link[rel=stylesheet]")].some((l) => (l.getAttribute("href") || "").split("?")[0] === href.split("?")[0])) continue;
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = href;
    document.head.append(css);
  }
  let board, only;
  // What an earlier window is still saving first, so this one opens on what it leaves.
  await settled(driveId);
  // Organizers only: its leads and sweeps don't see the route (0251).
  try { [board, only] = await Promise.all([rpc("run_group_board", { p_drive_id: driveId }), rpc("drive_get", { p_drive_id: driveId }).then((d) => d?.route_visibility?.audience === "organizers", () => false)]); } catch { say("Couldn’t open Groups. Try again."); return; }

  const dlg = el("dialog", "gm");
  dlg.id = "gm";
  dlg.setAttribute("aria-labelledby", "gm-h");
  const head = el("header", "gm-head");
  const h = el("h2", "", COPY.title);
  h.id = "gm-h";
  const line = el("p", "gm-line", "");
  const x = el("button", "gm-x", "");
  x.type = "button";
  x.setAttribute("aria-label", "Close");
  x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>';
  const titles = el("div", "gm-titles");
  titles.append(h, line);
  head.append(titles, x);

  // The toolbar.
  const tools = el("div", "gm-tools");
  const imp = el("button", "gm-btn", `${COPY.importDrivers} ▾`);
  imp.type = "button";
  imp.setAttribute("aria-haspopup", "menu");
  imp.setAttribute("aria-expanded", "false");
  const impMenu = el("div", "gm-menu");
  impMenu.setAttribute("role", "menu");
  impMenu.hidden = true;
  const impItem = (text, paste) => {
    const b = el("button", "gm-mi", text);
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.addEventListener("click", () => { impMenu.hidden = true; imp.setAttribute("aria-expanded", "false"); openImport({ driveId, paste, update: (boardShown(box)?.people || 0) > 0, onDone: set }); });
    return b;
  };
  impMenu.append(impItem(COPY.upload, false), impItem(COPY.paste, true));
  imp.addEventListener("click", () => { impMenu.hidden = !impMenu.hidden; imp.setAttribute("aria-expanded", String(!impMenu.hidden)); });
  const impWrap = el("div", "gm-pop");
  impWrap.append(imp, impMenu);
  imp.id = "gm-import";
  const arrange = el("button", "gm-btn", COPY.arrange);
  arrange.type = "button";
  arrange.id = "gm-arrange";
  const arrangeWhy = el("span", "gm-why", "");
  const add = el("button", "gm-btn", COPY.addGroup);
  add.type = "button";
  add.id = "gm-add";
  // Print (Product 12/09: back, as a secondary button; the drive page's
  // printed sheet, unchanged: run-groups.js printSetup shows and wires it).
  const prt = el("button", "gm-btn", COPY.print);
  prt.type = "button";
  prt.id = "g-print";
  prt.hidden = true;
  // + Add a person (Chris 12/09; Native-Group-Management §5.1), beside + Add a group.
  const addPerson = el("button", "gm-btn", COPY.addPerson);
  addPerson.type = "button";
  addPerson.id = "gm-add-person";
  addPerson.addEventListener("click", () => openAddPerson({ box }));
  tools.append(impWrap, arrange, arrangeWhy, add, addPerson, prt);

  // The ticked names' bar.
  const sel = el("div", "gm-sel");
  sel.hidden = true;
  const selN = el("b", "", "");
  const moveBtn = el("button", "gm-btn", `${COPY.moveTo} ▾`);
  moveBtn.type = "button";
  moveBtn.id = "gm-moveto";
  moveBtn.setAttribute("aria-haspopup", "menu");
  const moveMenu = el("div", "gm-menu");
  moveMenu.setAttribute("role", "menu");
  moveMenu.hidden = true;
  const moveWrap = el("div", "gm-pop");
  moveWrap.append(moveBtn, moveMenu);
  const clear = el("button", "gm-link", COPY.clear);
  clear.type = "button";
  sel.append(selN, el("span", "gm-how", COPY.selectHow), moveWrap, clear);

  const said = el("p", "rg-said");
  said.id = "rg-said";
  said.setAttribute("role", "status");
  const box = el("div", "gm-board");
  box.id = "gm-board";
  const foot = el("footer", "gm-foot");
  const remove = el("button", "gm-link danger", COPY.remove);
  remove.type = "button";
  remove.id = "gm-remove";
  const done = el("button", "go gm-done", COPY.done);
  done.type = "button";
  foot.append(el("p", "gm-note", COPY.note + (only ? "" : COPY.early)), remove, done);

  const body = el("div", "gm-body");
  body.append(tools, sel, said, box);
  dlg.append(head, body, foot);
  document.body.append(dlg);

  // The board: Carve's (set), and what's drawn while changes save (show).
  const show = (b) => {
    onBoard(b);
    const people = (b.entries || []).length;
    line.textContent = COPY.line(driveName || "Drive", people, day);
    add.disabled = b.group_count >= MOST_GROUPS;
    remove.hidden = !b.group_count;
    const plan = arrangePlan(b);
    arrange.disabled = !!plan.reason;
    arrangeWhy.textContent = plan.reason === "no_groups" ? COPY.noGroups : plan.reason === "none" ? COPY.allPlaced : "";
    // Move to…: no group, then each group.
    moveMenu.replaceChildren(...[0, ...Array.from({ length: b.group_count }, (_, i) => i + 1)].map((n) => {
      const m = el("button", "gm-mi", n ? COPY.group(n) : COPY.notInGroup);
      m.type = "button";
      m.setAttribute("role", "menuitem");
      m.addEventListener("click", () => { moveMenu.hidden = true; moveTo(box, ticked(box), n || null); });
      return m;
    }));
  };
  const onSelect = (ids) => {
    sel.hidden = !ids.length;
    selN.textContent = COPY.selected(ids.length);
  };
  const set = (b) => {
    board = b;
    renderBoard(box, b, { driveId, set, show, tell: say, select: true, onSelect, onMove: openMove, print: print || { drive: { name: driveName, days: [] }, club: "" } });
  };
  set(board);

  moveBtn.addEventListener("click", () => { moveMenu.hidden = !moveMenu.hidden; });
  clear.addEventListener("click", () => clearTicks(box));
  arrange.addEventListener("click", () => {
    const plan = autoArrange(box);
    if (plan.moves.length) said.textContent = placedLine(plan.moves.length, plan.groups);
  });
  add.addEventListener("click", async () => {
    said.textContent = "";
    await setGroups(box, groupsUp(boardShown(box)?.group_count || 0));
  });
  remove.addEventListener("click", () => ask(COPY.removeAsk, COPY.removeGo, async () => {
    said.textContent = "";
    remove.disabled = true;
    await removeGroups(box);
    remove.disabled = false;
  }));

  // A group's number moves the ticked names there (Route-First 12/07).
  dlg.addEventListener("keydown", (e) => {
    if (e.target.matches?.("input:not([type=checkbox]), textarea, select")) return;
    const ids = ticked(box);
    if (!ids.length || !/^[0-9]$/.test(e.key)) return;
    const n = Number(e.key);
    const count = boardShown(box)?.group_count || 0;
    if (n > count) return;
    e.preventDefault();
    moveTo(box, ids, n || null);
  });

  function openMove(entry) {
    const b = boardShown(box);
    const sheet = el("dialog", "gm-sheet");
    sheet.setAttribute("aria-labelledby", "gm-sheet-h");
    const sh = el("h3", "", COPY.moveWho(entry.name));
    sh.id = "gm-sheet-h";
    sheet.append(sh);
    const opt = (text, act, on = false, sub = "") => {
      const o = el("button", `gm-opt${on ? " on" : ""}`, text);
      // Each group's size beside it (board 16, screen 6).
      if (sub) o.append(el("small", "gm-opt-n", sub));
      o.type = "button";
      o.addEventListener("click", async () => { sheet.close(); await act(); });
      sheet.append(o);
    };
    const groups = Array.from({ length: b.group_count }, (_, i) => i + 1);
    const size = (n) => (b.entries || []).filter((x) => x.group === n).length;
    for (const n of groups) opt(COPY.group(n), () => moveTo(box, [entry.id], n), entry.group === n && !entry.role, COPY.drivers(size(n)));
    if (b.group_count < MOST_GROUPS) opt(COPY.newGroup, async () => {
      if (await setGroups(box, groupsUp(b.group_count))) moveTo(box, [entry.id], boardShown(box).group_count);
    });
    for (const n of groups) opt(COPY.makeLead(n), () => moveTo(box, [entry.id], n, "lead"), entry.group === n && entry.role === "lead");
    for (const n of groups) opt(COPY.makeSweep(n), () => moveTo(box, [entry.id], n, "sweep"), entry.group === n && entry.role === "sweep");
    opt(COPY.notInGroup, () => moveTo(box, [entry.id], null), entry.group == null);
    const cancel = el("button", "gm-link", COPY.cancel);
    cancel.type = "button";
    cancel.addEventListener("click", () => sheet.close());
    sheet.append(cancel);
    sheet.addEventListener("close", () => sheet.remove());
    document.body.append(sheet);
    sheet.showModal();
  }

  function ask(text, go, act) {
    const a = el("dialog", "gm-ask");
    const yes = el("button", "go danger", go);
    yes.type = "button";
    const no = el("button", "gm-link", COPY.keep);
    no.type = "button";
    const row = el("div", "gm-ask-row");
    row.append(yes, no);
    a.append(el("p", "", text), row);
    yes.addEventListener("click", async () => { a.close(); await act(); });
    no.addEventListener("click", () => a.close());
    a.addEventListener("close", () => a.remove());
    document.body.append(a);
    a.showModal();
    no.focus();
  }

  return new Promise((resolve) => {
    const close = () => { dlg.close(); };
    x.addEventListener("click", close);
    done.addEventListener("click", close);
    dlg.addEventListener("close", () => { document.getElementById("rg-print")?.remove(); dlg.remove(); resolve(boardShown(box) || board); });
    dlg.showModal();
    // The groups tour, the sheet's first open in this browser (Product 12/09;
    // the drive page's, the same three steps): over the sheet, in it.
    import("/plan/tour.js?v=6").then(({ showTips }) => requestAnimationFrame(() => showTips("groups", [
      { ...GROUPS_TOUR[0], target: () => document.getElementById("gm-import") },
      { ...GROUPS_TOUR[1], target: () => dlg.querySelector(".rg-group") },
      GROUPS_TOUR[2],
    ], { host: dlg }))).catch(() => {});
  });
}
