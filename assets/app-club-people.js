// The people parts of a club's page: Members, one member's profile
// (mockups Members, Profile) and the requests to join, for organizers.
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { avatar, draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { list, verdict } from "/assets/app-cards.js?v=5e60585eac";
import { inMiles, isoToday, othersShown, shortDay } from "/assets/app-data.js?v=e7a0bda6f4";
import { rpc } from "/assets/club-api.js?v=7bd1db9778";
import { signAlbum } from "/assets/photo-upload.js?v=9e5622b6f2";
import { REQUESTS_WORDS } from "/assets/club-requests.js?v=a8c1cabcaa";
import { CLUB, carName, figures, memberLine, ownerOf, reviewLine } from "./app-club-words.js";

const SHOWN = 6; // members before "Show all"
const again = html`<button type="button" class="btn quiet" data-again>Try Again</button>`;
const backTo = (words) => html`<div class="cb-back"><button type="button" class="circ" data-back aria-label="Back">${icon("left", 19)}</button><span>${words}</span></div>`;
const page = (width, back, body) => html`<div class="cb-in" style="max-width:${width}px">${backTo(back)}${body}</div>`;
const note = (words, more = "") => html`<div class="cb-note"><p>${words}</p>${more}</div>`;
const title = (words) => html`<h1 class="h1" tabindex="-1" data-head>${words}</h1>`;

/// Members: organizers, then everyone else. `at.person(key)`: a profile's address.
let whole = false; // "Show all" stays pressed on the way back from a profile
export async function membersView(box, { org, club, at, alive }) {
  const frame = (body) => draw(box, page(640, club.name, html`${title("Members")}${body}`));
  frame(html`<div class="cb-wait" aria-busy="true"></div>`);
  let all;
  try { all = await rpc("club_people", { p_org: org }); } catch { if (alive()) frame(note(CLUB.peopleFailed, again)); return; }
  if (!alive()) return;
  const person = (p, sub) => html`<a class="cb-person" href="${at.person(p.person)}" data-go>${avatar({ name: p.name, photo: p.avatar_url }, 40)}<span><b>${p.name || "Member"}</b>${sub ? html`<span>${sub}</span>` : ""}</span></a>`;
  const organizers = all?.organizers || [], members = all?.members || [], owner = ownerOf(organizers);
  const total = members.length.toLocaleString("en-US"); // the organizers have their own list
  const more = !whole && members.length > SHOWN;
  const show = () => {
    const rows = (whole ? members : members.slice(0, SHOWN)).map((p) => person(p));
    frame(html`<div class="cb-groups">${organizers.length ? html`<section><h2 class="caps">ORGANIZERS</h2>${list(organizers.map((p) => person(p, p === owner ? "Owner" : "Organizer")))}</section>` : ""}${members.length ? html`<section><h2 class="caps">MEMBERS · ${total}</h2>${list(!whole && more ? [...rows, html`<button type="button" class="more" data-all>Show all ${total}</button>`] : rows)}</section>` : ""}</div>`);
    box.querySelector("[data-all]")?.addEventListener("click", () => { whole = true; show(); box.querySelectorAll("a.cb-person")[organizers.length + SHOWN]?.focus({ preventScroll: true }); });
  };
  show();
}

/// Clubmates' car photos, private: signed for this session, as album photos are.
async function signCars(paths) {
  const token = paths.length ? await accessToken().catch(() => null) : null;
  if (!token) return {};
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/garage-photos`, {
    method: "POST", headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ paths, expiresIn: 3600 }),
  }).catch(() => null);
  const said = r?.ok ? await r.json().catch(() => []) : [];
  return Object.fromEntries((Array.isArray(said) ? said : []).filter((x) => x?.path && x.signedURL && !x.error).map((x) => [x.path, `${SUPABASE_URL}/storage/v1${x.signedURL}`]));
}
const link = (href, words) => (href ? html`<a href="${href}">${words}</a>` : words);
const driveAt = (d, end) => (d?.token ? `/drive/${encodeURIComponent(d.token)}${end}` : "");

/// One member, as clubmates see them.
export async function personView(box, { org, club, organizer, person, alive }) {
  const frame = (body) => draw(box, page(760, "Members", body));
  frame(html`<div class="cb-wait" aria-busy="true"></div>`);
  let p;
  try { p = await rpc("club_person", { p_org: org, p_person: person }); } catch (failure) {
    if (alive()) frame(failure?.code === "not_found" ? note(CLUB.noPerson) : note("Couldn’t load this profile. Try again.", again));
    return;
  }
  if (!alive()) return;
  if (!p) return frame(note(CLUB.noPerson));
  const cars = p.garage || [], photos = p.photos || [];
  // "Didn't like" stays with the road's organizers, as in the app; all of them do until the 2.0 apps are out.
  const shown = othersShown(organizer), reviews = shown ? (p.reviews || []).filter((r) => r.rating !== "dislike") : [];
  const [car, album] = await Promise.all([signCars(cars.map((c) => c.photo_path).filter(Boolean)), signAlbum(photos.map((x) => x.path).filter(Boolean)).catch(() => ({}))]);
  if (!alive()) return;
  const shots = photos.map((x) => ({ src: url(x.url) || url(album[x.path]), drive: x.drive })).filter((x) => x.src);
  const part = (name, body) => html`<section class="cb-part"><h2 class="h2">${name}</h2>${body}</section>`;
  const carRow = (c) => html`<div class="cb-car"><span>${url(c.photo_url) || car[c.photo_path] ? html`<img src="${url(c.photo_url) || car[c.photo_path]}" alt="Their car">` : icon("car", 26)}</span><span><b>${carName(c)}</b>${c.year ? html`<span>${c.year}</span>` : ""}</span></div>`;
  frame(html`<div class="cb-who">${avatar({ name: p.name, photo: p.avatar_url }, 96)}<h1 class="h1" tabindex="-1" data-head>${p.name || "Member"}</h1><span>${memberLine(club.name, p.member_since)}</span></div>
<div class="cb-figs${shown ? "" : " three"}">${figures(p.stats || {}, inMiles(), shown).map(([n, label]) => html`<div class="card"><span class="fig">${n}</span><span>${label}</span></div>`)}</div>
<div class="cb-parts">${cars.length ? part("Garage", list(cars.map(carRow))) : ""}${reviews.length ? part("Reviews", html`<div class="cb-revs">${reviews.map((r) => html`<article class="card cb-rev"><div>${verdict(r.rating)}<b>${link(r.route?.token ? `/${encodeURIComponent(r.route.token)}#reviews` : "", r.route?.name || "A road")}</b></div>${r.note ? html`<p>${r.note}</p>` : ""}${reviewLine(r) ? html`<span>${reviewLine(r)}</span>` : ""}</article>`)}</div>`) : ""}${shots.length ? part("Photos", html`<div class="cb-shots">${shots.map((x) => { const pic = html`<img src="${x.src}" alt="${x.drive?.name ? `Photo from ${x.drive.name}` : "Photo"}" loading="lazy">`; return driveAt(x.drive, "#album") ? html`<a href="${driveAt(x.drive, "#album")}">${pic}</a>` : html`<span>${pic}</span>`; })}</div>`) : ""}${reviews.length || shots.length ? "" : note(shown ? CLUB.nothingYet : CLUB.noPhotos)}</div>`);
}

/// Requests to join (organizers): approve or decline each; the answer stays on its row.
export async function requestsView(box, { org, club, alive, answered }) {
  const frame = (body) => draw(box, page(640, club.name, html`${title(REQUESTS_WORDS.title)}${body}`));
  frame(html`<div class="cb-wait" aria-busy="true"></div>`);
  let rows;
  try { rows = ((await rpc("club_requests", { p_org: org }))?.requests || []).filter((r) => r.status === "pending"); } catch { if (alive()) frame(note(CLUB.requestsFailed, again)); return; }
  if (!alive()) return;
  if (!rows.length) return frame(note(CLUB.noRequests));
  frame(html`<div class="cb-groups">${list(rows.map((r) => html`<div class="cb-person cb-ask" data-ask="${r.id}">${avatar({ name: r.name }, 40)}<span><b>${r.name}</b><span data-said>${REQUESTS_WORDS.asked(shortDay(isoToday(undefined, Date.parse(r.asked_at))))}</span></span><span class="cb-acts"><button type="button" class="btn quiet" data-answer="no" aria-label="${`Decline ${r.name}`}">${REQUESTS_WORDS.decline}</button><button type="button" class="btn" data-answer="yes" aria-label="${`Approve ${r.name}`}">${REQUESTS_WORDS.approve}</button></span></div>`))}<p class="cb-fine">${REQUESTS_WORDS.again}</p></div>`);
  let left = rows.length;
  for (const row of box.querySelectorAll("[data-ask]")) row.addEventListener("click", async (e) => {
    const button = e.target.closest("[data-answer]");
    if (!button) return;
    const said = row.querySelector("[data-said]"), both = row.querySelectorAll("button");
    for (const b of both) b.disabled = true;
    said.classList.remove("bad");
    try {
      const got = await rpc("club_request_answer", { p_request: row.dataset.ask, p_approve: button.dataset.answer === "yes" });
      const yes = got.status === "approved";
      said.textContent = got.already ? (yes ? REQUESTS_WORDS.approvedBy : REQUESTS_WORDS.declinedBy)(got.answered_by || "another organizer") : yes ? REQUESTS_WORDS.approved : REQUESTS_WORDS.declined;
      row.querySelector(".cb-acts").remove();
      row.tabIndex = -1;
      row.focus({ preventScroll: true });
      answered({ left: --left, approved: yes && !got.already });
    } catch {
      said.textContent = "Couldn’t answer it. Try again.";
      said.classList.add("bad");
      said.setAttribute("role", "alert");
      for (const b of both) b.disabled = false;
      button.focus();
    }
  });
}
