// The site's bar and the phone's menu by who's looking (boards N3–N5;
// Chris 11/11): carve-site.js loads this on every page. The pages carry
// the signed-out bar (Plan · For Clubs · Explore · Events · Pricing ·
// Support); this draws it from who-words.js navFor for whoever's looking,
// signed out too (Plan ▾, Chris 11/12): Plan ▾ and My Clubs ▾ menus,
// Saved, Upgrade.
import { SESSION_CHANGED, who, whoHint, whoNow } from "/assets/who.js?v=9353132a2b";
import { SESSION_KEY } from "/assets/carve-session.js?v=9c9566882f";
import { currentKey, navFor } from "/assets/who-words.js?v=898f216c89";

const CSS = `
.bar .links .nav-m { position: relative; display: inline-flex; }
.bar .links .nav-b { display: inline-flex; align-items: center; gap: 4px; padding: 8px 12px; border: 0; border-radius: 999px; background: none; color: rgba(255,255,255,.86); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
.bar .links .nav-b:hover, .bar .links .nav-b[aria-expanded="true"] { color: #fff; background: rgba(255,255,255,.08); }
.bar .links .nav-b[aria-current="page"] { color: #fff; background: rgba(255,255,255,.16); }
.bar .links .nav-b svg { width: 13px; height: 13px; }
.bar .links .nav-pop { position: absolute; z-index: 60; left: 0; top: calc(100% + 8px); min-width: 300px; padding: 6px; border-radius: 14px; background: #161B18; box-shadow: 0 14px 36px rgba(0,0,0,.4); display: flex; flex-direction: column; }
.bar .links .nav-pop[hidden] { display: none; }
.bar .links .nav-pop a { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 9px; color: #EEF1EE; background: none; font-size: 15px; font-weight: 700; text-decoration: none; white-space: normal; }
.bar .links .nav-pop a:hover, .bar .links .nav-pop a:focus-visible { background: #1D2A22; outline: none; }
.bar .links .nav-pop a span { font-size: 13px; font-weight: 600; color: #9AA39D; }
.bar .links .nav-pop hr { border: 0; height: 1px; background: #2A332E; margin: 4px 6px; }
/* One line each, and room for them all from 700 px (QA, 11/12: My Clubs in two lines at 768). */
.bar .links a, .bar .links .nav-b { white-space: nowrap; }
@media (min-width: 700px) and (max-width: 1023px) {
  .bar .links { gap: 0; }
  .bar .links a, .bar .links .nav-b { padding-left: 9px; padding-right: 9px; font-size: 15px; }
}
@media (min-width: 700px) and (max-width: 859px) {
  .bar { padding-left: 16px; padding-right: 12px; gap: 8px; }
  .bar .brand { margin-right: 2px; }
  .bar .wordmark { width: 92px; height: 14px; }
  .bar .links a, .bar .links .nav-b { padding-left: 5px; padding-right: 5px; font-size: 14px; }
}
@media (min-width: 700px) and (max-width: 759px) {
  .bar .links a, .bar .links .nav-b { padding-left: 4px; padding-right: 4px; }
  .bar .who-btn { gap: 6px; padding-right: 8px; }
}
/* The phone's menu (Chris, 11/29): the top level, and a page of its own for
   Plan's and My Clubs' links. It scrolls when it's long; nothing in it shrinks. */
.sheet { overflow-y: auto; overscroll-behavior: contain; }
.sheet > * { flex: none; }
.sheet[data-drill] > :not(.sheet-panel) { display: none !important; }
.sheet .sheet-drill { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; box-sizing: border-box; padding: 16px 6px; border: 0; border-bottom: 1px solid rgba(255,255,255,.14); background: none; color: #fff; font: inherit; font-size: 22px; font-weight: 700; text-align: left; cursor: pointer; }
.sheet .sheet-drill svg, .sheet .sheet-back svg { width: 20px; height: 20px; flex: none; opacity: .8; }
.sheet .sheet-panel { display: flex; flex-direction: column; }
.sheet .sheet-back { align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; min-height: 44px; margin: 4px 0 0 -6px; padding: 0 12px 0 4px; border: 0; border-radius: 999px; background: none; color: rgba(255,255,255,.86); font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; }
.sheet .sheet-sub { padding: 16px 6px; font-size: 20px; font-weight: 700; }
.sheet .sheet-sub:has(.sheet-note) { display: flex; flex-direction: column; gap: 2px; }
.sheet .sheet-note { font-size: 14px; font-weight: 600; color: rgba(255,255,255,.68); }
.sheet .sheet-h { margin: 0; padding: 12px 6px 6px; border-bottom: 0; color: rgba(255,255,255,.7); font-size: 15px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; outline: none; }
@media not all and (prefers-color-scheme: dark) {
  .bar .links .nav-pop { background: #fff; box-shadow: 0 14px 36px rgba(0,0,0,.18); }
  .bar .links .nav-pop a { color: #15181C; }
  .bar .links .nav-pop a:hover, .bar .links .nav-pop a:focus-visible { background: #EEF5F0; }
  .bar .links .nav-pop a span { color: #5D636C; }
  .bar .links .nav-pop hr { background: #E4E3DE; }
}`;

const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';
/// The static items carve.run's pages carry, swapped for these.
const STATIC = new Set(["/plan/", "/club/", "/car-clubs/", "/drives/", "/events/", "/pricing/", "/support/", "/my-drives/", "/saved/"]);
const WIDE = new Set(["plan", "clubs", "events", "saved", "upgrade"]);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

function menuLink(item) {
  const a = el("a");
  a.href = item.href;
  a.setAttribute("role", "menuitem");
  a.append(item.label);
  if (item.note) a.append(el("span", "", item.note));
  return a;
}

let openMenu = null;
function close() {
  if (!openMenu) return;
  openMenu.pop.hidden = true;
  openMenu.button.setAttribute("aria-expanded", "false");
  openMenu = null;
}

function barItem(item, cur) {
  if (!item.menu) {
    const a = el("a", WIDE.has(item.key) ? "wide-only" : "", item.label);
    a.href = item.href;
    a.dataset.nav = item.key;
    if (item.key === cur) a.setAttribute("aria-current", "page");
    return a;
  }
  const wrap = el("div", `nav-m${WIDE.has(item.key) ? " wide-only" : ""}`);
  wrap.dataset.nav = item.key;
  const button = el("button", "nav-b", item.label);
  button.type = "button";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  if (item.key === cur) button.setAttribute("aria-current", "page");
  button.insertAdjacentHTML("beforeend", CHEV);
  const pop = el("div", "nav-pop");
  pop.setAttribute("role", "menu");
  pop.hidden = true;
  // A rule before the last item (for myself; + Add a club).
  item.menu.forEach((m, i) => {
    if (i === item.menu.length - 1 && i > 0) pop.append(el("hr"));
    pop.append(menuLink(m));
  });
  button.addEventListener("click", () => {
    const opening = pop.hidden;
    close();
    if (!opening) return;
    pop.hidden = false;
    button.setAttribute("aria-expanded", "true");
    openMenu = { pop, button };
    pop.querySelector("a")?.focus();
  });
  wrap.append(button, pop);
  return wrap;
}

const NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/// The phone's menu (Chris, 11/29: "cluttered"): the top level only, a
/// menu's links on a page of their own behind "Plan ›", "‹ Menu" back.
function sheetItems(items, cur) {
  const top = [];
  const pages = [];
  for (const item of items) {
    if (!item.menu) {
      const a = el("a", "", item.label);
      a.href = item.href;
      a.dataset.nav = item.key;
      if (item.key === cur) a.setAttribute("aria-current", "page");
      top.push(a);
      continue;
    }
    const id = `sheet-p-${item.key}`;
    const open = el("button", "sheet-drill", item.label);
    open.type = "button";
    open.dataset.nav = item.key;
    open.setAttribute("aria-expanded", "false");
    open.setAttribute("aria-controls", id);
    if (item.key === cur) open.setAttribute("aria-current", "page");
    open.insertAdjacentHTML("beforeend", NEXT);
    open.addEventListener("click", () => drill(item.key, { focus: true }));
    const page = el("div", "sheet-panel");
    page.id = id;
    page.dataset.nav = item.key;
    page.hidden = true;
    page.setAttribute("role", "group");
    page.setAttribute("aria-labelledby", `${id}-h`);
    const back = el("button", "sheet-back", "Menu");
    back.type = "button";
    back.setAttribute("aria-label", "Back to the menu");
    back.insertAdjacentHTML("afterbegin", BACK);
    back.addEventListener("click", () => undrill({ focus: true }));
    const head = el("h2", "sheet-h", item.label);
    head.id = `${id}-h`;
    head.tabIndex = -1;
    page.append(back, head, ...item.menu.map((m) => {
      const a = el("a", "sheet-sub", m.label);
      // A club's plan, as the desktop menu says it (QA, 11/11).
      if (m.note) a.append(el("span", "sheet-note", m.note));
      a.href = m.href;
      a.dataset.nav = item.key;
      return a;
    }));
    top.push(open);
    pages.push(page);
  }
  return [...top, ...pages];
}

/// Opens a menu's page in the phone's menu; its name takes the focus, so a
/// screen reader says where it is.
function drill(key, { focus = false } = {}) {
  const sheet = document.getElementById("sheet");
  const page = document.getElementById(`sheet-p-${key}`);
  if (!sheet || !page) return;
  sheet.dataset.drill = key;
  page.hidden = false;
  sheet.querySelector(`.sheet-drill[data-nav="${key}"]`)?.setAttribute("aria-expanded", "true");
  sheet.scrollTop = 0;
  if (focus) page.querySelector(".sheet-h")?.focus();
}

/// Back to the top level, the focus on the menu it came from.
function undrill({ focus = false } = {}) {
  const sheet = document.getElementById("sheet");
  const key = sheet?.dataset.drill;
  if (!key) return;
  delete sheet.dataset.drill;
  for (const page of sheet.querySelectorAll(".sheet-panel")) page.hidden = true;
  const open = sheet.querySelector(`.sheet-drill[data-nav="${key}"]`);
  open?.setAttribute("aria-expanded", "false");
  if (focus) open?.focus();
}

export function drawNav({ state, clubs, setup = [], members = [] }) {
  const items = navFor(state, clubs, setup, members);
  const cur = currentKey(location.pathname);
  document.querySelectorAll(".bar nav.links").forEach((nav) => nav.replaceChildren(...items.map((item) => barItem(item, cur))));
  const sheet = document.getElementById("sheet");
  if (sheet) {
    // Drawn again while a menu's page is open (Carve's answer after the
    // hint): that page stays open, the focus in it if it was.
    const drilled = sheet.dataset.drill;
    const inside = sheet.contains(document.activeElement);
    for (const n of [...sheet.children]) if (n.dataset.nav || STATIC.has(n.getAttribute("href"))) n.remove();
    sheet.prepend(...sheetItems(items, cur));
    if (drilled) {
      delete sheet.dataset.drill;
      if (document.getElementById(`sheet-p-${drilled}`)) drill(drilled, { focus: inside });
    }
  }
  document.documentElement.dataset.who = state;
}

let wired = false;
export function startNav() {
  if (!wired) {
    wired = true;
    const style = el("style");
    style.textContent = CSS;
    document.head.append(style);
    document.addEventListener("click", (e) => { if (openMenu && !e.target.closest(".nav-m")) close(); });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !openMenu) return;
      const button = openMenu.button;
      close();
      button.focus();
    });
    // Escape on a menu's page in the phone's menu: back to the top level
    // first (before the bar's own Escape shuts the menu).
    window.addEventListener("keydown", (e) => {
      const sheet = document.getElementById("sheet");
      if (e.key !== "Escape" || !sheet || sheet.hidden || !sheet.dataset.drill) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      undrill({ focus: true });
    }, true);
    // Shut (☰, Escape, a link, the bell): it opens at the top level next time.
    const sheet = document.getElementById("sheet");
    if (sheet) new MutationObserver(() => { if (sheet.hidden) undrill(); }).observe(sheet, { attributes: true, attributeFilter: ["hidden"] });
  }
  // Asked again when it changes on this page (a club paid for, who.js), when
  // the sign-in does (here, or in another tab), and drawn from the last ask
  // only: an earlier one for whoever was signed in before doesn't win.
  window.addEventListener("carve:who", () => ask());
  window.addEventListener(SESSION_CHANGED, () => ask());
  window.addEventListener("storage", (e) => { if (e.key === SESSION_KEY || e.key === null) ask(); });
  return ask();
}

let asks = 0;
/// Known in this tab, else a club member's clubs as this browser last heard
/// them (who.js), drawn at once; Carve's answer then confirms them.
function ask() {
  const n = ++asks;
  const known = whoNow() ?? whoHint();
  if (known) drawNav(known);
  return who().then((answer) => { if (n === asks) drawNav(answer); }).catch(() => {});
}

startNav();
