// Settings, carve.run/settings/ (mockups SettingsAccount, SettingsClub,
// PhoneSettings): Account, and Club settings for the clubs they organize
// (?org=<club>&section=<part>; the older /club/settings/ and
// /profile/notifications/ lead here with theirs).
import { draw, html } from "/assets/app-ui.js?v=2f69c64595";
import { myOrgs } from "/assets/club-api.js?v=7bd1db9778";
import { enter, none, signIn } from "/assets/app-saved-in.js?v=5a04824947";
import { accountTab } from "/assets/app-settings-account.js?v=e8230d893b";
import { clubTab } from "/assets/app-settings-club.js?v=49191c4cb9";
import { settingsRoute, SETTINGS } from "/assets/app-settings-words.js?v=da60ada205";

const box = document.getElementById("settings");
const state = { orgs: null, tab: "account", org: "", section: "", turn: 0 };
const at = (sel) => box.querySelector(sel);

function frame() {
  // Club settings only for someone with a club to set.
  const tabs = state.orgs?.length || state.tab === "club" ? [["account", SETTINGS.account], ["club", SETTINGS.club]] : [];
  draw(box, html`<div class="pg-in set"><h1 class="h1">${SETTINGS.title}</h1>${tabs.length ? html`<div role="tablist" class="set-tabs" aria-label="${SETTINGS.title}">${tabs.map(([key, label]) => html`<button type="button" role="tab" id="tab-${key}" aria-controls="set-in" aria-selected="${key === state.tab ? "true" : "false"}" tabindex="${key === state.tab ? 0 : -1}" data-tab="${key}">${label}</button>`)}</div>` : html`<div class="set-gap"></div>`}<div id="set-in"${tabs.length ? html` role="tabpanel" aria-labelledby="tab-${state.tab}"` : ""}></div></div>`);
}
/// Its section's own block, once it's drawn: scrolled to, and its first control ready.
function reach(section) {
  const part = section && at(`[data-part="${section}"]`);
  if (!part) return;
  requestAnimationFrame(() => {
    part.scrollIntoView({ block: "start" });
    // An address asked for (the bell's "needs a contact email"): that field, not the name before it.
    ((section === "contact" && part.querySelector("[name=contact]")) || part.querySelector("input, button, a"))?.focus({ preventScroll: true });
  });
}
async function show(focus = false) {
  const turn = ++state.turn, alive = () => turn === state.turn;
  frame();
  if (focus) at(`[data-tab="${state.tab}"]`)?.focus({ preventScroll: true });
  const inside = at("#set-in"), section = state.section;
  state.section = "";
  inside.setAttribute("aria-busy", "true");
  try {
    if (state.tab === "club") {
      const org = state.orgs.find((o) => o.id === state.org) || state.orgs[0];
      if (!org) draw(inside, none(SETTINGS.noClub, "", html`<a class="btn" href="/club/?add=1">Start a Club</a>`));
      else await clubTab(inside, { orgs: state.orgs, org, alive, section,
        pick: (id) => { state.org = id; address(); show(); },
        changed: (next) => { state.orgs = state.orgs.map((o) => (o.id === next.id ? next : o)); state.org = next.id; } });
    } else await accountTab(inside, { alive });
    if (alive()) { inside.removeAttribute("aria-busy"); reach(section); }
  } catch (failure) {
    if (!alive()) return;
    inside.removeAttribute("aria-busy");
    if (failure?.code === "sign_in") signIn(inside, { title: failure.message });
    else draw(inside, none("", SETTINGS.failed, html`<button type="button" class="btn quiet" data-again>${SETTINGS.again}</button>`));
    state.section = section;
  }
}
const address = () => { try { history.replaceState(null, "", state.tab === "club" ? (state.org ? `/settings/?org=${encodeURIComponent(state.org)}` : "/settings/?tab=club") : "/settings/"); } catch { /* the page as it is */ } };
function turnTo(tab, focus) {
  if (tab === state.tab) return;
  Object.assign(state, { tab, section: "" });
  if (tab === "club" && !state.org) state.org = state.orgs?.[0]?.id || "";
  address();
  show(focus);
}

async function start() {
  // Signed in by the app's hand-off first, when there's one (this page's head).
  await (window.carveHandoffDone || null);
  if (!enter(box, "settings", SETTINGS.title, SETTINGS.signIn)) return;
  Object.assign(state, settingsRoute(location.search, location.hash));
  draw(box, html`<div class="pg-in set"><h1 class="h1">${SETTINGS.title}</h1><div class="set-gap"></div></div>`);
  box.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) turnTo(tab.dataset.tab, true);
    else if (e.target.closest("[data-again]")) load();
  });
  box.addEventListener("keydown", (e) => {
    if (!e.target.closest?.("[role=tablist]") || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    turnTo(state.tab === "club" ? "account" : "club", true);
  });
  // A link to a section on this page (the bell's), and Back.
  addEventListener("hashchange", () => { if (!location.hash) return; Object.assign(state, settingsRoute(state.org && state.tab === "club" ? `?org=${state.org}` : "", location.hash)); show(); });
  load();
}
async function load() {
  state.orgs = await myOrgs().catch(() => null);
  if (!state.orgs && state.tab === "club") { state.orgs = []; frame(); state.orgs = null; return draw(at("#set-in"), none("", SETTINGS.failed, html`<button type="button" class="btn quiet" data-again>${SETTINGS.again}</button>`)); }
  show();
}
start();
