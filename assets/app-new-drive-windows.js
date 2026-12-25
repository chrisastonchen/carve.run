// New Drive's windows: Choose a route and Route Visibility (mockups
// ChooseRoute, RouteVisibility, PhoneRouteVisibility), and the ask before
// leaving with something typed.
import { draw, html, icon } from "/assets/app-ui.js?v=2f69c64595";
import { miniMap } from "/assets/app-mini.js?v=27ebe396dd";
import { openWindow } from "/assets/app-window.js?v=566a3b8cff";
import { copyOk, idOf, lineFor, readRoutes, routesOnDrives, savedRows } from "/assets/app-new-drive-routes.js?v=9dba1fb13e";
import { AUDIENCES, HOURS, WORDS, appSays, copyReason, copyWords, lockOption, routeFacts, savedRoutes, unlockOption, visibilityHelp } from "/assets/new-drive-words.js?v=437b907757";

/// Over the map and the panel, beside the menu: a click on the menu shuts it too.
function over(body, { cls = "", ...o }) {
  const w = openWindow(body, { ...o, cls: `nd-w ${cls}` });
  const root = document.documentElement.classList;
  root.add("nd-over");
  const since = performance.now(); // not the click that opened it
  const aside = (e) => { if (e.timeStamp > since && !w.box.contains(e.target)) w.close(); };
  document.addEventListener("click", aside);
  // Before the window gives the focus back: what had it may be hidden till then.
  w.box.addEventListener("close", () => { document.removeEventListener("click", aside); root.remove("nd-over"); }, { capture: true, once: true });
  return w;
}
const top = (title) => html`<div class="nd-wh"><button type="button" class="circ nd-back" data-close aria-label="Back">${icon("left", 19)}</button><h1 class="h1">${title}</h1><button type="button" class="circ flat" data-close aria-label="Close">${icon("x", 19)}</button></div>`;

// ── Choose a route ──
let kept = null; // { rows, on, no }: the saved ones, on a drive, not for one
async function load() {
  // Which are on a drive is only a line under each here: without it, what was last known, or no line.
  const [rows, on] = await Promise.all([savedRows(), routesOnDrives().catch(() => kept?.on || new Set())]);
  const ids = savedRoutes(rows).map((r) => idOf(r.id));
  const ok = await copyOk(ids);
  return { rows, on, no: new Set(ok ? ids.filter((id) => !ok.has(id)) : []) };
}
/// The server refused this one for a drive.
export const refuse = (id) => kept?.no.add(idOf(id));

/// A refusal in `p`. Signed out meanwhile: with a Sign in that opens in a new tab, so what's typed here stays and Save works after.
export function sayWrong(p, text) {
  p.textContent = text;
  p.hidden = !text;
  if (text === WORDS.signInAgain) p.append(" ", Object.assign(document.createElement("a"), { href: "/plan/#sign-in", target: "_blank", rel: "noopener", textContent: WORDS.signInBtn }));
}

/// `current`: the day's route now. `use(pick)` puts one on the day; `plan()`
/// is Plan a New Route.
export function chooseRoute({ current = null, use, plan }) {
  const { box, close } = over(html`${top("Choose a route")}<button type="button" class="btn line nd-plan" data-plan>${icon("plan", 19)}Plan a New Route</button><label class="srch">${icon("search", 20)}<input type="search" aria-label="Search your saved routes" placeholder="Search your saved routes" autocomplete="off"></label><div class="nd-rows"></div><p class="dlg-err" role="alert" hidden></p><button type="button" class="btn nd-go" data-use disabled>Use This Route</button>`, { label: "Choose a route", wide: 540, cls: "nd-pick" });
  const [list, typed, said, go] = [".nd-rows", "input", ".dlg-err", "[data-use]"].map((s) => box.querySelector(s));
  let picked = current ? idOf(current) : null, busy = false;
  const say = (text) => sayWrong(said, text);
  const none = (text) => draw(list, html`<p class="nd-none">${text}</p>`);
  const paint = () => {
    const rows = savedRoutes(kept.rows, typed.value).slice(0, 200);
    const free = rows.filter((r) => !kept.no.has(idOf(r.id)));
    if (!free.some((r) => idOf(r.id) === picked)) picked = free[0] ? idOf(free[0].id) : null;
    go.disabled = busy || !picked;
    if (!rows.length) return none(typed.value.trim() ? WORDS.noMatch : WORDS.noRoutes);
    draw(list, html`${rows.map((r) => {
      const id = idOf(r.id), no = kept.no.has(id), on = id === picked;
      const why = no ? WORDS.unusable : copyWords(copyReason(r, kept.on));
      return html`<button type="button" class="nd-row" data-id="${id}" aria-pressed="${String(on)}"${no ? html` disabled` : ""}><span class="nd-th"><span hidden></span></span><span class="nd-rw"><b>${r.name || "Untitled route"}</b><span>${routeFacts(r)}</span>${why ? html`<span>${why}</span>` : ""}</span>${on ? icon("check", 22) : ""}</button>`;
    })}`);
    for (const b of list.children) miniMap(b.querySelector(".nd-th > span"), b.dataset.id, () => lineFor(b.dataset.id));
  };
  typed.addEventListener("input", () => { if (kept) paint(); });
  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    if (!b || b.disabled || busy) return;
    for (const was of list.querySelectorAll('[aria-pressed="true"]')) { was.setAttribute("aria-pressed", "false"); was.querySelector(":scope > .ic")?.remove(); }
    picked = b.dataset.id;
    b.setAttribute("aria-pressed", "true");
    b.insertAdjacentHTML("beforeend", String(icon("check", 22)));
    go.disabled = false;
    say("");
  });
  list.addEventListener("dblclick", (e) => { if (e.target.closest("[data-id]")) go.click(); });
  go.addEventListener("click", async () => {
    busy = go.disabled = true;
    say("");
    try {
      const pick = (await readRoutes([picked])).get(picked);
      if (!pick?.payload) throw new Error(WORDS.routeGone);
      close();
      use(pick);
    } catch (failure) {
      busy = go.disabled = false;
      say(failure.message || WORDS.routesFailed);
    }
  });
  box.querySelector("[data-plan]").addEventListener("click", () => { close(); plan(); });
  if (kept) paint(); else none(WORDS.gettingRoutes);
  load().then((got) => { kept = got; if (box.open && !busy) paint(); }, (failure) => { if (!kept) { draw(list, ""); say(failure.message || WORDS.routesFailed); } });
}

// ── Route Visibility ──
/// `vis`: { who, unlock, lock }; `days` and `zone`: for the real dates. `done(vis)`.
export function chooseVisibility({ vis, days, zone, done }) {
  const now = { ...vis };
  const pick = (name, label, words) => html`<label class="li"><span>${label}</span><select data-hours="${name}">${HOURS.map((h) => html`<option value="${h ?? ""}"${(now[name] ?? null) === h ? html` selected` : ""}>${words(h)}</option>`)}</select></label>`;
  const { box, close } = over(html`${top("Route Visibility")}<span class="caps" id="nd-who">WHO CAN SEE THE ROUTE</span><div class="card list nd-who" role="radiogroup" aria-labelledby="nd-who">${AUDIENCES.map(([key, name, line]) => html`<div class="li"><label><input type="radio" name="who" data-who="${key}"${now.who === key ? html` checked` : ""}><span><b>${name}</b><span>${line}</span></span></label></div>`)}</div><div class="nd-when-b"><span class="caps">WHEN</span><div class="card list nd-hours">${pick("unlock", "Before the Drive", unlockOption)}${pick("lock", "After the Drive", lockOption)}</div><p class="nd-help"></p><p class="nd-help">Organizers always see the route. This is for this drive only.</p></div><p class="nd-help nd-app"></p><button type="button" class="btn nd-go" data-done>Done</button>`, { label: "Route Visibility", wide: 520, cls: "nd-vis-w" });
  const paint = () => {
    box.querySelector(".nd-when-b").hidden = now.who === "organizers";
    box.querySelector(".nd-help").textContent = visibilityHelp(now, days, zone);
    const app = box.querySelector(".nd-app");
    app.textContent = appSays(now);
    app.hidden = !app.textContent;
  };
  box.addEventListener("change", (e) => {
    if (e.target.name === "who") now.who = e.target.dataset.who;
    if (e.target.dataset.hours) now[e.target.dataset.hours] = Number(e.target.value) || null;
    paint();
  });
  box.querySelector("[data-done]").addEventListener("click", () => { close(); done(now); });
  paint();
}

// ── Leaving ──
/// Two choices and Cancel (one, with no `drop`). `save` and `discard` run with
/// the buttons off; what they throw is said and the window stays.
/// → "save" | "drop" | null.
export function askKeep({ title, line = "", keep, drop, save, discard }) {
  return new Promise((done) => {
    let answer = null;
    const { box, close } = openWindow(html`<h2 class="h1 dlg-t">${title}</h2>${line ? html`<p class="dlg-p">${line}</p>` : ""}<p class="dlg-err" role="alert" hidden></p><div class="nd-three"><button type="button" class="btn big" data-keep>${keep}</button>${drop ? html`<button type="button" class="btn quiet big nd-red" data-drop>${drop}</button>` : ""}<button type="button" class="btn quiet big" data-close>Cancel</button></div>`,
      { label: title, wide: 400, alert: true, cls: "ask nd-ask", onClose: () => done(answer) });
    const buttons = [...box.querySelectorAll("button")];
    box.addEventListener("cancel", (e) => { if (buttons[0].disabled) e.preventDefault(); });
    const on = (sel, name, run) => box.querySelector(sel)?.addEventListener("click", async () => {
      for (const b of buttons) b.disabled = true;
      try { await run?.(); answer = name; close(); } catch (failure) {
        for (const b of buttons) b.disabled = false;
        sayWrong(box.querySelector(".dlg-err"), failure?.message || WORDS.draftFailed);
      }
    });
    on("[data-drop]", "drop", discard);
    on("[data-keep]", "save", save);
  });
}
