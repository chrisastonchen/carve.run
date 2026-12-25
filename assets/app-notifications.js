// Notifications, carve.run/notifications/ (boards Notifications,
// PhoneNotifications): the account's feed (notifications_mine) with what's
// new first. Opening it marks what it shows as read, as the bell's pane did,
// and tells the menu. A request to join and an invitation are answered here.
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { clubMark, draw, html, url } from "/assets/app-ui.js?v=2f69c64595";
import { list } from "/assets/app-cards.js?v=5e60585eac";
import { setUnread } from "/assets/app-shell.js?v=d61f8dbeff";
import { rpc } from "/assets/club-api.js?v=7bd1db9778";
import { dayLinkOf } from "/assets/day-one-link.js?v=a104e5f826";
import { enter, none, signIn } from "/assets/app-saved-in.js?v=5a04824947";
import { signAlbum } from "/assets/photo-upload.js?v=9e5622b6f2";
import { NOTES, answered, joined, refusal, words } from "/assets/app-notifications-words.js?v=37c9f56b23";

const box = document.getElementById("notifications");
const PAGE = 30;
const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
const state = { items: [], more: false };
const links = new Map(); // a drive's id → its page, once Carve says
const feedPage = (before = null) => rpc("notifications_mine", { p_before: before, p_limit: PAGE, p_tz: zone });
const plain = (failure) => (/^Couldn't reach/.test(failure.message) ? NOTES.offline : NOTES.failed);
const tell = (name) => document.dispatchEvent(new CustomEvent(name));

// ── The rows ──
const album = new Map(); // a cover that's a private album photo: its path → its signed address, "" when it won't open
const mark = (item) => clubMark(item.org || { name: item.drive?.club || "Carve" }, 44);
function picture(item, w) {
  const { url: address, path } = item.drive?.photo || {};
  const photo = url(address || album.get(path));
  if (w.picture !== "drive" || (!photo && (!path || album.has(path)))) return mark(item);
  return photo ? html`<span class="nt-p"><img src="${photo}" alt=""></span>` : html`<span class="nt-p" data-album="${path}"></span>`;
}
/// The album photos among them, signed for this account and put in their places.
const signing = new Set(); // asked for, not answered: never asked twice; a request that failed is asked again at the next drawing
async function signPhotos() {
  const boxes = () => [...box.querySelectorAll("[data-album]")];
  const waiting = [...new Set(boxes().map((n) => n.dataset.album))].filter((path) => !album.has(path) && !signing.has(path));
  if (!waiting.length) return;
  for (const path of waiting) signing.add(path);
  const got = await signAlbum(waiting).catch(() => ({}));
  const signed = Object.keys(got).length ? got : null; // none at all: it couldn't be asked
  for (const path of waiting) { signing.delete(path); if (signed) album.set(path, signed[path] || ""); }
  for (const n of boxes()) {
    const item = state.items.find((i) => i.id === n.closest(".nt").dataset.id);
    const made = document.createElement("span");
    // One that couldn't be asked for has the club's mark till then.
    const failed = !signed && waiting.includes(n.dataset.album);
    if (album.has(n.dataset.album) || failed) { draw(made, failed ? mark(item) : picture(item, { picture: "drive" })); n.replaceWith(made.firstElementChild); }
  }
}
const ACTS = { request: [["approve", "Approve"], ["decline", "Decline"]], invite: [["join", "Join"], ["ignore", "Ignore"]] };
function row(item) {
  const w = words(item);
  const inside = html`<span class="nt-dot${item.unread ? " on" : ""}"></span>${picture(item, w)}<span class="nt-w">${item.unread ? html`<span class="nt-sr">New: </span>` : ""}${w.title.map((t) => (t.b ? html`<b>${t.b}</b>` : t))}<br><span class="sec nt-s">${item.said || w.sub}</span></span>`;
  const to = url((w.drive && links.get(w.drive) ? links.get(w.drive) + w.at : "") || w.to);
  const act = item.said ? "" : w.act;
  return html`<div class="nt" data-id="${item.id}">${to ? html`<a class="nt-r" href="${to}"${w.drive ? html` data-drive="${w.drive}" data-at="${w.at}"` : ""}>${inside}</a>` : html`<div class="nt-r">${inside}</div>`}${act ? html`<div class="nt-b" role="group" aria-label="${w.title.map((t) => t.b || t).join("")}">${ACTS[act].map(([key, label], i) => html`<button type="button" class="btn${i ? " quiet" : ""}" data-act="${key}">${label}</button>`)}</div>` : ""}<p class="nt-e" role="status" hidden></p></div>`;
}
function paint() {
  const fresh = state.items.filter((i) => i.unread), rest = state.items.filter((i) => !i.unread);
  const group = (name, items) => (items.length ? html`<section class="nt-g"><h2 class="nt-c">${name}</h2>${list(items.map(row))}</section>` : "");
  draw(box.querySelector("#nt-list"), state.items.length
    ? html`${group(NOTES.fresh, fresh)}${group(NOTES.earlier, rest)}${state.more ? html`<button type="button" class="btn line nt-more" data-more>${NOTES.more}</button>` : ""}<p class="nt-e" id="nt-said" role="status" hidden></p>`
    : none(NOTES.emptyTitle, NOTES.empty));
  signPhotos();
}
/// Before 0263 the items don't have each drive's page, its first day's route link: asked for (drive_link_route).
async function findDrives() {
  const ids = new Set(state.items.map((i) => words(i).drive).filter((id) => id && !links.has(id)));
  await Promise.all([...ids].map(async (id) => {
    const to = await dayLinkOf(id);
    links.set(id, to || "");
    if (to) for (const a of box.querySelectorAll(`[data-drive="${CSS.escape(id)}"]`)) a.href = to + a.dataset.at;
  }));
}

// ── Reading ──
function add(answer) {
  const got = answer?.items || [];
  state.items.push(...got.filter((i) => words(i) && !state.items.some((x) => x.id === i.id)));
  state.oldest = got.at(-1)?.at || state.oldest;
  state.more = got.length >= PAGE;
  return got;
}
async function load() {
  const at = box.querySelector("#nt-list");
  draw(at, html``);
  box.setAttribute("aria-busy", "true");
  const answer = await feedPage().catch((failure) => failure);
  box.setAttribute("aria-busy", "false");
  if (answer instanceof Error) {
    if (answer.code === "sign_in") return signIn(at, { title: answer.message });
    draw(at, none("", plain(answer), html`<button type="button" class="btn quiet" data-again>${NOTES.again}</button>`));
    return;
  }
  state.items = [];
  const got = add(answer);
  setUnread(Number(answer?.unread) || 0);
  paint();
  findDrives();
  // Read up to the newest shown; the menu's bell goes to none. The rows stay under NEW for this visit.
  if (got.some((i) => i.unread)) rpc("notifications_read", { p_through: got[0].at }).then(() => tell("carve:notifications-read")).catch(() => {});
}
async function more(button) {
  button.disabled = true;
  const answer = await feedPage(state.oldest).catch((failure) => failure);
  if (answer instanceof Error) {
    button.disabled = false;
    const said = box.querySelector("#nt-said");
    said.textContent = answer.code === "sign_in" ? answer.message : plain(answer);
    said.hidden = false;
    return;
  }
  const had = new Set(state.items.map((i) => i.id));
  add(answer);
  paint();
  findDrives();
  const next = state.items.find((i) => !had.has(i.id));
  if (next) at(next.id)?.querySelector("a, button")?.focus({ preventScroll: true });
}

// ── Answering ──
const at = (id) => box.querySelector(`[data-id="${CSS.escape(id)}"]`);
/// The keyboard was on this row: its pressed button, waiting, has let go of it.
const held = (li) => !!li && (li.contains(document.activeElement) || document.activeElement === document.body);
function drop(item) {
  const all = [...box.querySelectorAll(".nt")], i = all.findIndex((n) => n.dataset.id === item.id);
  const next = all[i + 1]?.dataset.id || all[i - 1]?.dataset.id;
  const had = held(all[i]);
  state.items = state.items.filter((x) => x !== item);
  paint();
  if (had && next) at(next)?.querySelector("a, button")?.focus({ preventScroll: true });
}
/// Join or Ignore, as the one invited (org-invite-send tells who asked).
async function answerInvite(item, accept) {
  const token = await accessToken().catch(() => null);
  if (!token) throw Object.assign(new Error(), { code: "sign_in" });
  const response = await fetch(`${SUPABASE_URL}/functions/v1/org-invite-send`, {
    method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "answer", accept, org_id: item.org?.id }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) throw Object.assign(new Error(), { code: response.status === 401 ? "sign_in" : data?.error || "" });
}
async function act(button) {
  const li = button.closest(".nt"), item = state.items.find((i) => i.id === li.dataset.id), key = button.dataset.act;
  const said = li.querySelector(".nt-e");
  // An answered row's words take its buttons' place; the focus goes to its link.
  const done = (text) => { const had = held(li); item.said = text; paint(); if (had) at(item.id)?.querySelector("a")?.focus({ preventScroll: true }); };
  for (const b of li.querySelectorAll("[data-act]")) b.disabled = true;
  said.hidden = true;
  const wrong = (text) => { for (const b of li.querySelectorAll("[data-act]")) b.disabled = false; said.textContent = text; said.hidden = false; button.focus(); };
  if (key === "approve" || key === "decline") {
    try {
      const answer = await rpc("club_request_answer", { p_request: item.data.id, p_approve: key === "approve" });
      // The first answer stands: another organizer's comes back with who.
      item.data = { ...item.data, status: answer?.status || (key === "approve" ? "approved" : "declined") };
      done(answer?.already ? answered(answer) : answered({ status: item.data.status }));
      tell("carve:notifications-changed");
    } catch (failure) { wrong(failure.code === "sign_in" ? failure.message : NOTES.answerFailed); }
    return;
  }
  try {
    await answerInvite(item, key === "join");
    if (key === "join") { done(joined(item)); window.dispatchEvent(new Event("carve:who")); } else drop(item);
    tell("carve:notifications-changed");
  } catch (failure) {
    const why = refusal(failure.code);
    if (why.over) { done(why.said); tell("carve:notifications-changed"); } else wrong(why.said);
  }
}

function start() {
  if (!enter(box, "bell", NOTES.title, NOTES.signIn)) return;
  draw(box, html`<div class="pg-in nt-in"><h1 class="h1">${NOTES.title}</h1><div id="nt-list"></div></div>`);
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.matches("[data-act]")) act(b);
    else if (b?.matches("[data-more]")) more(b);
    else if (b?.matches("[data-again]")) load();
  });
  load();
}
start();
