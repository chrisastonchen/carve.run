// Join a Club, carve.run/clubs/ (boards JoinClub, PhoneJoinClub): club_search
// by name or city and by make, near you when the browser's place is already
// known (nothing asks here), else the popular ones. Signed out too.
import { SESSION_KEY, store } from "/assets/carve-session.js?v=9a2cb34985";
import { clubMark, draw, html, icon } from "/assets/app-ui.js?v=6229a69078";
import { list, pills, row, search } from "/assets/app-cards.js?v=590e2fa29d";
import { knownPlace } from "/assets/app-place.js?v=37c46ea096";
import { mountShell } from "/assets/app-shell.js?v=634bf6d3af";
import { linkRpc } from "/assets/club-api.js?v=7bd1db9778";
import { clubSearch } from "/assets/club-search.js?v=21b4a0c1f1";
import { JOIN, at, chipFor, chipsWith, kept, parts, question, rowHref, rowLine, uncounted } from "/assets/app-join-words.js?v=d0802e99e0";

const box = document.getElementById("jn-page"); // not "join": the bar's own button
const first = document.getElementById("jn-first"); // the popular clubs in the page itself (clubs_list.mjs)
const state = { query: "", chip: chipFor(""), place: null, near: false, results: [], counts: new Map(), tokens: new Map() };
let asked = 0; // the newest question: an older one's answer is dropped
let counted = null; // home_page's counts, asked for once

const chips = () => pills(chipsWith(state.chip).map((c) => [c.key, c.label]), state.chip.key, "Clubs by make");
const clubRow = (r, grouped) => {
  const lead = clubMark(r, 48), name = html`${r.name}${r.verified ? html` <span role="img" aria-label="Verified">${icon("seal", 17)}</span>` : ""}`, sub = rowLine(r, state.counts, grouped);
  const to = rowHref(r, state.tokens);
  return to ? row(to, lead, name, sub, "") : html`<div class="rw">${lead}<span class="rw-m"><span class="rw-n">${name}</span><span class="rw-s">${sub}</span></span></div>`;
};
const startLine = () => html`<p class="jn-cant">${JOIN.cant} <a class="more" href="/club/?add=1">${JOIN.start}</a></p>`;
function paint({ failed = false } = {}) {
  const typed = state.query.trim();
  const shown = parts(state.results, state);
  // The live list takes the place of the page's own; when it can't be had,
  // that one is there under what's said.
  if (!failed) first?.remove();
  else if (first) first.style.animation = "none";
  draw(box.querySelector("#jn-list"), failed ? html`<p class="sec jn-said">${JOIN.failed} <button type="button" class="more" data-retry>${JOIN.again}</button></p>`
    : html`${shown.map((p) => html`<section class="jn-part"><h2 class="h2">${p.title}</h2>${list(p.rows.map((r) => clubRow(r, p.grouped)))}</section>`)}${shown.length ? "" : html`<p class="jn-said">${typed ? JOIN.none(typed) : JOIN.noneHere}</p>`}${typed || !shown.length ? startLine() : ""}`);
}

async function find() {
  const mine = ++asked;
  address();
  const { query, chip } = state;
  if (first) first.hidden = !!(query.trim() || chip.key); // it's the answer to neither
  const answer = await clubSearch(linkRpc, question(query, chip, state.place), () => mine === asked).catch((failure) => failure);
  if (mine === asked && uncounted(answer?.results || [])) await counts();
  if (mine !== asked) return;
  box.setAttribute("aria-busy", "false");
  if (answer instanceof Error) return paint({ failed: true });
  state.near = !!answer?.near;
  state.results = kept(answer?.results || [], chip);
  paint();
}
/// On a server before 0263: how many drives the clubs near you have coming up,
/// and their links, from Home's own answer. Waited for a second and a half, so
/// the list draws once; later than that, it's drawn again.
function counts() {
  if (!state.place) return null;
  return counted ||= (() => {
    let late = false;
    const all = linkRpc("home_page", { ...at(state.place), p_driven: null }).catch(() => null).then((home) => {
      for (const c of home?.clubs?.list || []) if (c.org_id) { state.counts.set(c.org_id, c.upcoming_drive_count || 0); if (c.share_token) state.tokens.set(c.org_id, c.share_token); }
      if (late && state.results.length) paint();
    });
    return Promise.race([all, new Promise((r) => setTimeout(() => { late = true; r(); }, 1500))]);
  })();
}

function pick(chip) {
  state.chip = chip;
  draw(box.querySelector("#jn-makes"), chips());
}
/// The words and the make, for a page read again (Back after joining one).
function address() {
  const to = new URL(location.href);
  for (const [key, value] of [["q", state.query.trim()], ["make", state.chip.key]]) if (value) to.searchParams.set(key, value); else to.searchParams.delete(key);
  history.replaceState(null, "", to);
}

async function start() {
  if (store.get(SESSION_KEY)?.refresh_token) mountShell({ key: "join" });
  else import("/assets/site-bar.js?v=c4c0e1518a");
  const asks = new URLSearchParams(location.search), want = asks.get("make") || "";
  state.query = (asks.get("q") || "").slice(0, 120);
  state.chip = chipFor(want) || chipFor("");
  draw(box, html`<div class="pg-in jn"><h1 class="h1">${JOIN.title}</h1>${search("jn-q", state.query, JOIN.search)}<div id="jn-makes">${chips()}</div><div id="jn-list" aria-live="polite"></div></div>`);
  if (first) box.firstElementChild.append(first);
  box.setAttribute("aria-busy", "true");
  const field = box.querySelector("#jn-q");
  let typing = 0;
  field.addEventListener("input", () => { state.query = field.value; clearTimeout(typing); typing = setTimeout(find, 220); });
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(typing); find(); } });
  box.querySelector("#jn-makes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    // Pressed again, a make lets go (the apps' chips).
    const key = b.dataset.pick === state.chip.key ? "" : b.dataset.pick;
    pick(key === state.chip.key ? state.chip : chipsWith(state.chip).find((c) => c.key === key));
    box.querySelector(`[data-pick="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    find();
  });
  box.querySelector("#jn-list").addEventListener("click", (e) => { if (e.target.closest("[data-retry]")) find(); });
  state.place = await knownPlace();
  if (want && state.chip.key !== want) {
    // A make the board has no chip for (an old link's ?make=corvette).
    const makes = await linkRpc("club_makes", {}).catch(() => null);
    pick(chipFor(want, (makes?.makes || []).map((m) => m.make)) || chipFor(""));
  }
  find();
}
start();
