// The 2.0 menu, for whoever's signed in (spec "Shell"; Chris 12/21): 248 px
// with its labels from 1200 px, 76 px from 768 (and on drive pages at any
// desktop width: html.rail), a bar and a drawer on phones. carve-site.js
// mounts it over a page's own bar; a page of the 2.0 set has none.
import { SESSION_KEY, SUPABASE_KEY, SUPABASE_URL, accessToken, store } from "/assets/carve-session.js?v=9a2cb34985";
import { avatar, clubMark, draw, html, icon, wordmark } from "/assets/app-ui.js?v=6229a69078";

/// The menu as this browser last drew it, for the account it was drawn for:
/// drawn at once on the next page, then confirmed (as who.js's hint).
/// Signing out clears it (carve-site.js).
const KEPT = "carve.menu";
const SHUT = "carve.menu.shut";
const SESSION_CHANGED = "carve:session"; // who.js's

/// Which row a page is under.
export function pageKey(path = location.pathname, search = location.search) {
  if (path === "/" || path === "/index.html" || /^\/search\//.test(path)) return "home";
  if (/^\/clubs\//.test(path)) return "join";
  if (/^\/club\//.test(path) && /[?&]add=1/.test(search)) return "start";
  if (/^\/(club|drive|r)\//.test(path) || /^\/[0-9A-Za-z]{10}$/.test(path)) return "clubs";
  if (/^\/(plan|drafts)\//.test(path)) return "plan";
  if (/^\/saved\//.test(path)) return "saved";
  if (/^\/(activity|my-drives)\//.test(path)) return "activity";
  if (/^\/notifications\//.test(path)) return "bell";
  if (/^\/(settings|profile\/notifications)\//.test(path)) return "settings";
  if (/^\/(me|profile)\//.test(path)) return "me";
  return "";
}
/// The club a page is about (its id or its link's token), to light its row.
let clubHere = null;

export const clubHref = (club) => (club.share_token ? `/club/${encodeURIComponent(club.share_token)}` : `/club/?org=${encodeURIComponent(club.id)}`);
const isHere = (club) => !!clubHere && (club.id === clubHere || club.share_token === clubHere);
const cur = (on) => (on ? html` aria-current="page"` : "");
const badge = (n) => (n ? html`<span class="sh-n">${n > 99 ? "99+" : n}</span>` : "");

const state = { clubs: [], me: { name: "", photo: "" }, unread: 0, key: "" };
const shut = () => { try { return JSON.parse(localStorage.getItem(SHUT) || "[]"); } catch { return []; } };

const bell = (n, on) => html`<a class="sh-bell" href="/notifications/" aria-label="${n ? `Notifications, ${n} new` : "Notifications"}"${cur(on)}>${icon("bell", 23)}${badge(n)}</a>`;
const item = (href, lead, label, on) => html`<a class="sh-i" href="${href}"${cur(on)}>${lead}<span>${label}</span></a>`;
const sub = (href, lead, label, on) => html`<a class="sh-s${lead ? "" : " bare"}" href="${href}"${cur(on)}>${lead}<span>${label}</span></a>`;
const lead = (name) => html`<span class="lead">${icon(name, 20)}</span>`;

/// The rows from Home to Activity, in the wide menu and the phone's drawer.
function rows(where) {
  const { clubs, key } = state;
  const closed = shut();
  const clubsOpen = !closed.includes("clubs");
  const meOpen = !closed.includes("me");
  const id = (k) => `sh-${where}-${k}`;
  return html`${item("/", icon("home", 24), "Home", key === "home")}
<button type="button" class="sh-i" data-fold="clubs" aria-expanded="${clubsOpen ? "true" : "false"}" aria-controls="${id("clubs")}"${key === "clubs" && !clubs.some(isHere) ? html` aria-current="true"` : ""}>${icon("flag", 24)}<span>My Clubs</span><span class="sh-chev" style="flex:none">${icon("chev", 16)}</span></button>
<div class="sh-subs" id="${id("clubs")}"${clubsOpen ? "" : html` hidden`}>${clubs.map((c) => sub(clubHref(c), clubMark(c, 24), c.name, isHere(c)))}${sub("/clubs/", lead("search"), "Join a Club", key === "join")}${sub("/club/?add=1", lead("plus"), "Start a Club", key === "start")}</div>
${item("/plan/", icon("plan", 24), "Plan", key === "plan")}
<div class="sh-split">${item("/profile/", avatar(state.me, 24), "Me", key === "me")}<button type="button" class="sh-chev" data-fold="me" aria-label="Saved and Activity" aria-expanded="${meOpen ? "true" : "false"}" aria-controls="${id("me")}">${icon("chev", 16)}</button></div>
<div class="sh-subs" id="${id("me")}"${meOpen ? "" : html` hidden`}>${sub("/saved/", "", "Saved", key === "saved")}${sub("/activity/", "", "Activity", key === "activity")}</div>`;
}
const settings = () => item("/settings/", icon("gear", 24), "Settings", state.key === "settings");

const railLink = (href, lead_, label, on) => html`<a class="sh-r" href="${href}"${cur(on)}>${lead_}${label}</a>`;
const railMenu = (k, lead_, label, on) => html`<button type="button" class="sh-r" data-fly="${k}" aria-haspopup="true" aria-expanded="false"${on ? html` aria-current="true"` : ""}>${lead_}${label}</button>`;
function rail() {
  const { key } = state;
  return html`<div class="sh-top">${wordmark(56)}</div>${bell(state.unread, key === "bell")}
${railLink("/", icon("home", 24), "Home", key === "home")}${railMenu("clubs", icon("flag", 24), "My Clubs", ["clubs", "join", "start"].includes(key))}${railLink("/plan/", icon("plan", 24), "Plan", key === "plan")}${railMenu("me", avatar(state.me, 24), "Me", ["me", "saved", "activity"].includes(key))}${railLink("/settings/", icon("gear", 24), "Settings", key === "settings")}`;
}
const fly = {
  clubs: () => html`${state.clubs.map((c) => html`<a href="${clubHref(c)}"${cur(isHere(c))}>${clubMark(c, 26)}<span class="nm">${c.name}</span></a>`)}${state.clubs.length ? html`<hr>` : ""}<a class="wide" href="/clubs/">${icon("search", 20)}Join a Club</a><a class="wide" href="/club/?add=1">${icon("plus", 20)}Start a Club</a>`,
  me: () => html`<a href="/profile/"><span class="lead">${avatar(state.me, 26)}</span><span class="nm">${state.me.name || "Me"}</span></a><a href="/saved/"><span class="lead">${icon("heart", 22)}</span>Saved</a><a href="/activity/"><span class="lead">${icon("clock", 22)}</span>Activity</a>`,
};

// ── Coming Back ──
// A page the browser kept is read again when something was saved since, here or in another tab.
const SAVED = "carve.saved";
const lastSave = () => { try { return localStorage.getItem(SAVED); } catch { return null; } };
let seen = null; // the last one this page knows of
let typed = null; // the field last typed in
/// Whether a request only asks. One not known here counts as a save: the page is read once more, no harm.
/// (notifications_read too: only the bell's number, asked for anyway. A club's plan has one address for all it does: `body` says which.)
const ASKS = /\/rpc\/(\w+_(mine|get|view|list|page|ok|hidden|board|roads|drives?|members|people|person|requests|makes|reviews|album|preview|search|settings|versions|timings|waitlists)|drive_routes|drive_link_route|(notifications|club_ask)_count|notifications_read|redeem_share_token|join_step|org_book)$/;
export const onlyAsks = (url, method = "GET", body = "") => /\/org-billing$/.test(url) ? /"action":"(status|preview)"/.test(body) : method === "GET" || method === "HEAD" || !/\/(rest|storage)\/v1\//.test(url) || /\/object\/sign\//.test(url) || ASKS.test(url.split("?")[0]);
/// Read again: to where it was scrolled, as its lists grow long enough for it; not once they've moved it themselves.
const AT = "carve.at";
function whereItWas() {
  let at = null;
  try { at = JSON.parse(sessionStorage.getItem(AT)); sessionStorage.removeItem(AT); } catch { /* from the top */ }
  if (at?.[0] !== location.href || !at[1]) return;
  const moves = ["wheel", "touchstart", "mousedown", "keydown"];
  const grown = new ResizeObserver(() => { scrollTo({ top: at[1], behavior: "instant" }); if (scrollY > at[1] - 2) stop(); });
  const stop = () => { grown.disconnect(); clearTimeout(late); for (const m of moves) removeEventListener(m, stop, true); };
  const late = setTimeout(stop, 6000);
  for (const m of moves) addEventListener(m, stop, true);
  grown.observe(document.body);
}
function watchSaves() {
  whereItWas();
  seen = lastSave();
  const send = window.fetch;
  window.fetch = (url, options) => {
    if (String(url).startsWith(SUPABASE_URL) && !onlyAsks(String(url), options?.method, options?.body)) try { localStorage.setItem(SAVED, seen = String(Math.random())); } catch { /* not kept: as it was */ }
    return send(url, options);
  };
  document.addEventListener("input", (e) => { if (e.target.matches?.("textarea, input:not([type=search], [type=checkbox], [type=radio], [type=file])")) typed = e.target; }, true);
  window.addEventListener("pagehide", () => { hideFly(); setDrawer(false); });
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    if (signedInAs() !== (state.me.id || null)) return again();
    // What's typed and still there isn't lost for it.
    if (lastSave() !== seen && !stays() && !typed?.getClientRects().length) {
      try { sessionStorage.setItem(AT, JSON.stringify([location.href, scrollY])); } catch { /* from the top */ }
      return again();
    }
    if (state.key !== "bell") countBell();
  });
}

/// Signed out, a page drawn by script ends with the site's other pages, as the pages that carry them.
export const siteLinks = () => html`<nav class="site-links" aria-label="Site"><a href="/plan/">Plan</a><a href="/drives/">Explore</a><a href="/events/">Events</a><a href="/car-clubs/">For Clubs</a><a href="/pricing/">Pricing</a><a href="/support/">Support</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a></nav>`;

let root = null;
function build() {
  root = document.createElement("div");
  root.className = "sh";
  root.id = "shell";
  draw(root, html`<nav class="sh-nav" aria-label="Main"><div class="sh-head"><a href="/" aria-label="Carve home" style="display:flex">${wordmark(98)}</a><span data-bell></span></div><div data-rows="nav" style="display:contents"></div><div class="sh-foot" data-settings></div></nav>
<nav class="sh-rail" aria-label="Main"></nav>
<header class="sh-bar"><button type="button" class="sh-btn" id="sh-menu" aria-label="Menu" aria-expanded="false" aria-controls="sh-drawer">${icon("menu", 24)}</button><a href="/" aria-label="Carve home" style="display:flex">${wordmark(88)}</a><span class="grow"></span><span data-bell></span></header>
<div class="sh-drawer" id="sh-drawer" hidden><nav class="sh-panel" aria-label="Main"><div class="sh-ph">${wordmark(92)}<button type="button" class="sh-btn" id="sh-shut" aria-label="Close menu">${icon("x", 22)}</button></div><div data-rows="drawer" style="display:contents"></div><div class="sh-foot"><div data-settings></div><a class="btn sh-open" id="sh-open" href="https://apps.apple.com/app/id6808087716" data-get-app>Open in Carve</a></div></nav></div>`);
  // The phone's bar sticks, so it heads the page itself; the rest is fixed.
  document.body.prepend(root.querySelector(".sh-bar"));
  document.querySelector(".sh-bar").classList.add("sh");
  document.body.prepend(root);
  strip();
  // An Android phone's own store (as site-bar.js, for what's on the page before it).
  if (/android/i.test(navigator.userAgent || "")) root.querySelector("#sh-open").href = "https://play.google.com/store/apps/details?id=run.carve.app";
  wire();
}

/// A phone's strip above the page is its bar's green; a page with no bar (a wide window, a drive's page) keeps its own.
function strip() {
  const bar = document.querySelector(".sh-bar")?.getClientRects().length;
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    m.dataset.own ??= m.content;
    m.content = !bar ? m.dataset.own : /dark/.test(m.media) ? "#0C2419" : "#123524";
  }
}
const all = (sel) => [...document.querySelectorAll(`.sh ${sel}, .sh${sel}`)];
function paint() {
  for (const box of all("[data-rows]")) draw(box, rows(box.dataset.rows));
  for (const box of all("[data-settings]")) draw(box, settings());
  for (const box of all("[data-bell]")) draw(box, bell(state.unread, state.key === "bell"));
  const open = openFly;
  draw(root.querySelector(".sh-rail"), rail());
  openFly = null;
  if (open) showFly(open, false);
}

// ── What My Clubs and Me open in the narrow menu ──
let openFly = null;
function hideFly(focus = false) {
  if (!openFly) return;
  const button = root.querySelector(`[data-fly="${openFly}"]`);
  openFly = null;
  root.querySelector(".sh-fly")?.remove();
  button?.setAttribute("aria-expanded", "false");
  if (focus) button?.focus();
}
function showFly(key, focus = true) {
  const railBox = root.querySelector(".sh-rail");
  const button = railBox.querySelector(`[data-fly="${key}"]`);
  hideFly();
  openFly = key;
  button.setAttribute("aria-expanded", "true");
  const box = document.createElement("div");
  box.className = "sh-fly";
  draw(box, fly[key]());
  railBox.append(box);
  // Level with its button, moved up when it would run off the page.
  const top = button.offsetTop;
  box.style.top = `${Math.max(12, Math.min(top, innerHeight - box.offsetHeight - 12))}px`;
  if (focus && button.matches(":focus-visible")) box.querySelector("a")?.focus();
}

// ── The phone's drawer ──
const drawer = () => root.querySelector("#sh-drawer");
function setDrawer(open) {
  const button = document.getElementById("sh-menu");
  if (drawer().hidden === !open) return;
  drawer().hidden = !open;
  button.setAttribute("aria-expanded", String(open));
  document.documentElement.style.overflow = open ? "hidden" : "";
  for (const n of document.body.children) if (n !== root) n.inert = open;
  (open ? root.querySelector("#sh-shut") : button).focus({ preventScroll: true });
}

function wire() {
  document.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const flyButton = target?.closest("[data-fly]");
    if (flyButton) return openFly === flyButton.dataset.fly ? hideFly() : showFly(flyButton.dataset.fly);
    if (openFly && !target?.closest(".sh-fly")) hideFly();
    if (target?.closest("#sh-menu")) return setDrawer(true);
    if (target?.closest("#sh-shut") || target?.id === "sh-drawer") return setDrawer(false);
    const fold = target?.closest("[data-fold]");
    if (fold && root.contains(fold)) {
      const closed = new Set(shut());
      const key = fold.dataset.fold;
      if (!closed.delete(key)) closed.add(key);
      try { localStorage.setItem(SHUT, JSON.stringify([...closed])); } catch {}
      const where = fold.closest("[data-rows]").dataset.rows;
      paint();
      root.querySelector(`[data-rows="${where}"] [data-fold="${key}"]`)?.focus();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (openFly) hideFly(true);
    else if (!drawer().hidden) setDrawer(false);
  });
  matchMedia("(min-width: 768px)").addEventListener("change", (m) => { if (m.matches) setDrawer(false); strip(); });
}

// ── Whose menu: clubs, name and picture, the bell ──
async function call(path, options = {}) {
  const token = await accessToken().catch(() => null);
  if (!token) return null;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { cache: "no-store", ...options, headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
  return response.ok ? response.json() : null;
}
const keep = () => { try { localStorage.setItem(KEPT, JSON.stringify({ me: state.me, clubs: state.clubs, unread: state.unread })); } catch {} };
async function loadMe(id) {
  const row = (await call(`profiles?id=eq.${encodeURIComponent(id.toLowerCase())}&select=username,display_name,first_name,last_name,avatar_url`).catch(() => null))?.[0];
  if (!row || state.me.id !== id) return;
  const full = [row.first_name, row.last_name].map((n) => String(n || "").trim()).filter(Boolean).join(" ");
  state.me = { id, name: full || row.display_name || row.username || "", photo: row.avatar_url || "" };
  changed();
}
/// The clubs they're in, organizers' first (clubs_mine, 0233).
let clubsAsked = null;
/// As Carve answered, for a page that lists them too (null: it didn't).
export const clubsMine = async () => { const clubs = await clubsAsked; return Array.isArray(clubs) ? clubs : null; };
async function loadClubs(id) {
  const clubs = await (clubsAsked = call("rpc/clubs_mine", { method: "POST", body: "{}" }).catch(() => null));
  if (!Array.isArray(clubs) || state.me.id !== id) return;
  state.clubs = clubs.map((c) => ({ id: c.id, name: c.name || "", logo_url: c.logo_url || "", color: c.color || "", share_token: c.share_token || "", role: c.role || "" }));
  changed();
}
let drawn = "";
/// Drawn again only when something differs, so a row in use keeps its focus.
function changed() {
  keep();
  const now = JSON.stringify([state.clubs, state.me, state.unread]);
  if (now !== drawn) { drawn = now; paint(); }
}
let counted = 0;
export async function countBell() {
  counted = Date.now();
  const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
  const answer = await call("rpc/notifications_count", { method: "POST", body: JSON.stringify(zone ? { p_tz: zone } : {}) }).catch(() => null);
  if (answer) setUnread(answer.unread ?? 0);
}
export function setUnread(n) {
  if (state.unread === n) return;
  state.unread = n;
  changed();
}

const signedInAs = () => store.get(SESSION_KEY)?.user?.id || null;
/// The sign-in ended, or another account's took its place (here, in another
/// tab, or elsewhere: carve-session.js): the page once more, for whoever it's
/// for now. Not New Drive's form, where what's typed isn't saved yet: its menu
/// stays, and its Save says to sign in. Only a page that had someone's menu
/// goes, so one that's signed out never repeats it.
const stays = () => /^\/club\/new\//.test(location.pathname) && !!document.querySelector(".nd-form");
/// What the page says meanwhile (it was refused) isn't shown.
/// At the top it opens anew, not where it was scrolled to: the signed-out bar is taller than none.
function again() {
  document.documentElement.classList.add("again");
  if (scrollY < 1 && !location.hash && !history.state) location.replace(location.href);
  else location.reload();
}
let asked = 0;
function load() {
  const id = signedInAs();
  if (state.me.id && id !== state.me.id && !stays()) return again();
  if (!id) return state.me.id ? undefined : unmount();
  asked = Date.now();
  const kept = (() => { try { return JSON.parse(localStorage.getItem(KEPT) || "null"); } catch { return null; } })();
  const mine = kept?.me?.id === id;
  state.me = mine ? kept.me : { id, name: "", photo: "" };
  state.clubs = mine && Array.isArray(kept.clubs) ? kept.clubs : [];
  state.unread = mine && state.key !== "bell" ? Number(kept.unread) || 0 : 0;
  drawn = JSON.stringify([state.clubs, state.me, state.unread]);
  paint();
  loadMe(id);
  loadClubs(id);
  if (state.key !== "bell") countBell();
}

/// That the Terms and Privacy Policy changed: once in this browser, on the 2.0 pages.
function terms() {
  if (!document.documentElement.classList.contains("app") || document.querySelector(".sh-terms")) return;
  import("/assets/app-terms-notice.js?v=0038bb947f").then((m) => m.termsNotice()).catch(() => {});
}
/// Puts the menu on the page. `club`: the club it's about, by id or link.
export function mountShell({ key = pageKey(), rail: narrow = false, club = null } = {}) {
  state.key = key;
  clubHere = club;
  document.documentElement.classList.add("shell");
  document.documentElement.classList.toggle("rail", narrow || document.documentElement.classList.contains("rail"));
  if (!root) {
    build();
    window.addEventListener("carve:who", load);
    window.addEventListener(SESSION_CHANGED, load);
    window.addEventListener("storage", (e) => { if (e.key === SESSION_KEY || e.key === null) load(); });
    document.addEventListener("carve:notifications-read", () => setUnread(0));
    document.addEventListener("carve:notifications-changed", countBell);
    watchSaves();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - counted > 60_000) countBell(); });
  }
  // Mounted again as the page finds out what it is: asked for a moment ago.
  if (state.me.id && state.me.id === signedInAs() && Date.now() - asked < 5000) paint();
  else load();
  terms();
}
/// The page turns out to be about this club.
export function shellClub(club) { clubHere = club; if (root) paint(); }
function unmount() {
  document.documentElement.classList.remove("shell");
}
