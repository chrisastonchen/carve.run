// carve.run/reviews/?r=<a day's route link>: every review of the club's
// drives of that route (mockup Reviews), from the drive page's See all.
// Signed out too, with nobody named, as the server allows (0241, 0244).
import { SESSION_KEY, store } from "/assets/carve-session.js?v=9a2cb34985";
import { draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { climb, distance, duration, line, othersShown } from "/assets/app-data.js?v=e7a0bda6f4";
import { mountShell, shellClub } from "/assets/app-shell.js?v=d61f8dbeff";
import { coverOf } from "/assets/cover-album.js?v=fe479cb015";
import { signAlbum } from "/assets/photo-upload.js?v=9e5622b6f2";
import { linkRpc } from "/assets/club-api.js?v=7bd1db9778";
import { isOrganizer } from "/assets/app-drive-words.js?v=c99447175f";
import { NOT_YET, reviewCount } from "/assets/app-review-words.js?v=b7628f6979";
import { reviewBars, reviewItem } from "/assets/app-review-list.js?v=42716590f7";

const token = /^[0-9A-Za-z]{10}$/.exec(new URLSearchParams(location.search).get("r") || "")?.[0];
const box = document.getElementById("reviews");
const state = { drive: null, view: null, cover: "", first: null, rows: [], next: null, busy: false, failed: "" };

const ask = (cursor, limit) => linkRpc("drive_route_reviews", { p_token: token, p_cursor: cursor, p_limit: limit });

function routeCard() {
  const r = state.drive?.route;
  if (!r || state.drive.access?.state !== "open") return ""; // held back: nothing of the route
  const photo = state.view?.drive?.cover?.url || state.cover || coverOf(state.view, token)?.url; // the drive page's cover
  return html`<a class="card rvs-route" href="/${token}"><span class="rvs-pic">${url(photo) ? html`<img src="${url(photo)}" alt="">` : ""}</span><span class="rvs-w"><b>${r.name}</b><span>${line(r.distance_meters && distance(r.distance_meters), r.duration_seconds && duration(r.duration_seconds), r.climb_meters != null && climb(r.climb_meters * 3.28084))}</span></span>${icon("right", 16)}</a>`;
}
/// Everyone's; until the 2.0 apps are out, only their own to anyone but the club's organizers.
const all = () => othersShown(isOrganizer(state.drive, state.view));
function list(club) {
  const { first, rows } = state;
  if (!first.summary.reviews) return html`<p class="card rvs-none">No reviews yet.</p>`;
  if (!all()) return html`${rows.filter((r) => r.mine).map((r) => reviewItem(r, club))}<p class="card rvs-none">${NOT_YET}</p>`;
  return html`${reviewBars(first.summary)}${rows.map((r) => reviewItem(r, club))}${state.next ? "" : (first.organizer_reviews || []).filter((r) => !r.mine).map((r) => reviewItem(r, club))}${rest()}`;
}
function rest() {
  const total = state.first.summary.reviews;
  if (state.failed) return html`<p class="rvs-none card" role="alert">${state.failed}</p>${state.next ? html`<button type="button" class="more" data-more>Try again</button>` : ""}`;
  return state.next ? html`<button type="button" class="more" data-more${state.busy ? html` disabled` : ""}>See all ${reviewCount(total)}</button>` : "";
}
function paint() {
  const club = state.view?.club?.share_token;
  const name = state.drive?.drive_name;
  document.title = name ? `Reviews of ${name} | Carve` : "Reviews | Carve";
  draw(box, html`<div class="rvs">${name ? html`<a class="rvs-back" href="/${token}#reviews"><span class="circ">${icon("left", 19)}</span><span>${name}</span></a>` : ""}<h1 class="h1">Reviews</h1><div class="rvs-list">${routeCard()}${state.first ? list(club) : html`<p class="card rvs-none">${state.failed}</p>`}</div></div>`);
}

/// All the rest, fifty at a time. The server's place in the list is good for
/// half an hour: past that they're read from the top again.
async function more() {
  if (state.busy) return;
  state.busy = true;
  state.failed = "";
  const from = state.rows.length;
  paint();
  const read = async (rows, cursor) => {
    do {
      const page = await ask(cursor, 50);
      rows.push(...page.reviews);
      cursor = page.next_cursor || null;
    } while (cursor);
    return rows;
  };
  try {
    state.rows = await read([...state.rows], state.next).catch((failure) => { if (failure?.code === "bad_input") return read([], null); throw failure; });
    state.next = null;
  } catch { state.failed = "Couldn’t load the rest of the reviews."; }
  state.busy = false;
  paint();
  const next = box.querySelectorAll(".rv")[from];
  if (next) { next.tabIndex = -1; next.style.outline = "none"; next.focus({ preventScroll: true }); }
}

async function load() {
  const [reviews, drive, view] = await Promise.all([
    token ? ask(null, 20).catch((failure) => failure) : null,
    token ? linkRpc("route_drive", { p_share_token: token }).catch(() => null) : null,
    token ? linkRpc("drive_view", { p_token: token }).catch(() => null) : null,
  ]);
  // A cover from the album is private: its address is signed (app-drive.js coverFor).
  const path = String(view?.drive?.cover?.path || "").replace(/^album-photos\//, "");
  const cover = path && !view.drive.cover.url ? (await signAlbum([path]))[path] || "" : "";
  Object.assign(state, { drive, view, cover });
  if (reviews?.summary) Object.assign(state, { first: reviews, rows: reviews.reviews || [], next: reviews.next_cursor || null });
  // Not out yet, hidden, or not a drive's link: the server says only "not found".
  else state.failed = !reviews || reviews.code === "not_found" ? "These reviews aren’t available." : "Couldn’t load the reviews. Check your connection and try again.";
  paint();
  box.removeAttribute("aria-busy");
  if (view?.club?.share_token && document.documentElement.classList.contains("shell")) shellClub(view.club.share_token);
}

await window.carveHandoffDone; // the app's hand-off, being traded for a session
if (store.get(SESSION_KEY)?.refresh_token) mountShell({ key: "clubs", rail: true });
box.addEventListener("click", (e) => { if (e.target.closest?.("[data-more]")) more(); });
load();
