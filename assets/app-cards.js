// The cards the 2.0 pages share: a drive's, a road's, a club's, a person's
// review; exactly the mockups' ("Carve web 2.0", lib.mjs). Each returns an
// html`` piece; wireCards(root) gives the buttons in it their work once.
import { avatar, clubMark, draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { climb, clock, countdown, dayWords, decode, distance, duration, line, meters, pathOf } from "/assets/app-data.js?v=e7a0bda6f4";
import { miniMap } from "/assets/app-mini.js?v=42f68c7f9d";

export const circle = (name, label, attrs = "", size = 40) => html`<button type="button" class="circ" aria-label="${label}"${size === 40 ? "" : html` style="width:${size}px;height:${size}px"`} ${attrs}>${icon(name, Math.round(size * 0.48))}</button>`;

/// A drive's card. { href, name, club, facts, photo, token, route: {key, points}, unlocks, small, draft, save, share, locked }.
/// `share`: what the Share window needs (app-share.js); `save`: the route's
/// link, for the heart. `unlocks`: when its route is out (the blurred map and
/// a countdown). `locked`: words in the countdown's place.
const kept = new Map(); // card id → its data, for its buttons and small map
let n = 0;
export function driveCard(d) {
  const id = `dc${++n}`;
  kept.set(id, d);
  const hidden = !!(d.unlocks || d.locked);
  const link = url(d.href);
  // The small map is in the link too, so a press on it opens the page.
  const small = d.route && !hidden ? html`<span class="dc-mini" data-mini hidden></span>` : "";
  const picture = hidden
    ? html`<span class="dc-veil" aria-hidden="true"></span><span class="dc-lock">${icon("lock", 22)}${d.unlocks ? html`<span>Route unlocks in</span><span class="fig" data-until="${d.unlocks}">${countdown(d.unlocks)}</span>` : html`<span>${d.locked}</span>`}</span>`
    : url(d.photo) ? html`<img src="${url(d.photo)}" alt=""${n > 2 ? html` loading="lazy"` : ""}>` : "";
  const inside = html`${picture}${small}`;
  return html`<article class="dc${d.small ? " small" : ""}" data-card="${id}"><div class="dc-pic"${d.h ? html` style="height:${d.h}px"` : ""}>${link ? html`<a href="${link}" tabindex="-1" aria-hidden="true">${inside}</a>` : inside}${d.draft ? html`<span class="dc-draft">Draft</span>` : html`<div class="dc-top">${d.share ? circle("share", `Share ${d.name}`, html`data-share`) : ""}${d.save && !hidden ? circle("heart", `Save ${d.name}`, html`data-save="${d.save}" aria-pressed="false"`) : ""}</div>`}</div><h3>${link ? html`<a href="${link}">${d.name}</a>` : d.name}</h3>${d.club ? html`<div class="dc-club">${clubMark(d.club, 20)}<span>${d.club.name}</span></div>` : ""}<span class="dc-f">${d.facts}</span></article>`;
}

/// A great road's card, from its catalog entry (app-data.js roads()).
export function roadCard(r, { small = false, h, liked } = {}) {
  const photo = r.photo || (r.token ? `/map/${encodeURIComponent(r.token)}.png` : ""); // no photo: its map, and no second one on it
  return driveCard({
    href: `/drives/${encodeURIComponent(r.slug)}/`, name: r.name, small, h, photo, save: r.token,
    route: r.road && r.photo ? { key: r.token, points: () => decode(r.road) } : null,
    share: { kind: "road", name: r.name, line: r.place, photo, token: r.token },
    facts: html`${line(r.place, liked)}<br>${line(distance(meters(r.miles)), duration(r.minutes * 60), climb(r.feet))}`,
  });
}
export const dayFacts = ({ meters: m, date, meet }) => line(m ? distance(m) : "", dayWords(date), meet ? `Meet ${clock(meet)}` : "");

/// A club near you: { key, name, color, logo_url, place, line, verified, state: join|requested|claim, href }.
export function clubCard(c, { hide = true } = {}) {
  const href = url(c.href);
  const act = c.state === "requested" ? html`<button type="button" class="btn off" disabled>Requested</button>`
    : c.state === "claim" ? html`<a class="btn line" href="${url(c.claim)}">Claim</a>` : html`<button type="button" class="btn" data-join="${c.key}">Join</button>`;
  return html`<article class="card cc" data-club="${c.key}">${hide ? html`<button type="button" class="cc-x" data-hide="${c.key}" aria-label="Hide ${c.name}">${icon("x", 14)}</button>` : ""}${clubMark(c, 52)}<span class="cc-n">${href ? html`<a href="${href}">${c.name}</a>` : c.name}${c.verified ? icon("seal", 17) : ""}</span><span class="cc-l first">${c.place}</span><span class="cc-l">${c.line}</span><div class="cc-go">${act}</div></article>`;
}

// ── Reviews ──
const VERDICTS = { love: ["Loved it", "heartf"], like: ["Liked it", "upf"], dislike: ["Didn’t like", "upf"] };
export const verdict = (rating) => (VERDICTS[rating] ? html`<span class="vd ${rating}">${icon(VERDICTS[rating][1], 13)}${VERDICTS[rating][0]}</span>` : "");
export const REASONS = {
  great_curves: "Great curves", great_views: "Great views", smooth_pavement: "Smooth pavement", good_stops: "Good stops", right_length: "Right length",
  rough_pavement: "Rough pavement", boring_stretches: "Boring stretches", confusing_turns: "Confusing turns", light_traffic: "Light traffic",
  lots_of_cyclists: "Lots of cyclists", heavy_traffic: "Heavy traffic", slow_drivers: "Slow drivers ahead", police_activity: "Police activity",
  great_weather: "Great weather", too_narrow: "Too narrow", unmarked: "Unmarked lanes",
};
export const chip = (words) => html`<span class="tag">${words}</span>`;
/// One review: { name, photo, color, href, rating, note, reasons, line }.
export const reviewCard = (r, extra = "") => html`<article class="card rv"><div class="rv-h">${avatar({ name: r.name, photo: r.photo, color: r.color }, 36)}${url(r.href) ? html`<a class="rv-n" href="${url(r.href)}">${r.name}</a>` : html`<span class="rv-n">${r.name}</span>`}${verdict(r.rating)}${(r.reasons || []).map((k) => (REASONS[k] ? chip(REASONS[k]) : ""))}</div>${r.note ? html`<p class="rv-t">${r.note}</p>` : ""}${r.line ? html`<span class="rv-l">${r.line}</span>` : ""}${extra}</article>`;

// ── Plain parts: a list of rows, a field, a switch, choice pills ──
export const list = (rows, cls = "") => html`<div class="card list ${cls}">${rows.map((r) => html`<div class="li">${r}</div>`)}</div>`;
/// A row that goes somewhere: a lead, a name, a line under it, and what's at its end.
export const row = (href, lead, name, sub, end = icon("right", 17)) => html`<a class="rw" href="${url(href)}">${lead}<span class="rw-m"><span class="rw-n">${name}</span>${sub ? html`<span class="rw-s">${sub}</span>` : ""}</span>${end ? html`<span class="rw-e">${end}</span>` : ""}</a>`;
export const lead = (name, size = 21) => html`<span class="rw-i">${icon(name, size)}</span>`;
export const field = (label, attrs, value = "") => html`<label class="fld">${label}<input ${attrs} value="${value}"></label>`;
export const toggle = (label, on, attrs = "") => html`<button type="button" class="sw" role="switch" aria-checked="${on ? "true" : "false"}" aria-label="${label}" ${attrs}><span></span></button>`;
export const pills = (choices, picked, name) => html`<div class="pills" role="group" aria-label="${name}">${choices.map(([key, label, count]) => html`<button type="button" class="pil" data-pick="${key}" aria-pressed="${key === picked ? "true" : "false"}">${label}${count != null ? html` <span>${count}</span>` : ""}</button>`)}</div>`;
export const search = (id, value = "", placeholder = "Find roads, clubs and places") => html`<label class="srch">${icon("search", 20)}<input id="${id}" type="search" enterkeyhint="search" autocomplete="off" aria-label="Search" placeholder="${placeholder}" value="${value}"></label>`;

// ── The buttons on a card ──
export async function wireCards(root) {
  for (const box of root.querySelectorAll("[data-card]:not([data-wired])")) {
    box.dataset.wired = "1";
    const d = kept.get(box.dataset.card);
    const mini = box.querySelector("[data-mini]");
    if (mini && d.route) miniMap(mini, d.route.key, d.route.points);
  }
  if (!root.dataset.cards) {
    root.dataset.cards = "1";
    root.addEventListener("click", onClick);
    setInterval(tick, 20_000);
  }
  if (!root.querySelector("[data-save]")) return;
  const { hearted } = await import("/assets/hearts.js?v=459befcfe4");
  const mine = await hearted();
  for (const b of root.querySelectorAll("[data-save]")) if (!b.disabled) setSaved(b, mine.has(b.dataset.save));
}
function setSaved(button, on) {
  if (button.getAttribute("aria-pressed") === String(on)) return;
  button.setAttribute("aria-pressed", String(on));
  button.setAttribute("aria-label", button.getAttribute("aria-label").replace(/^\S+/, on ? "Saved" : "Save"));
  draw(button, icon(on ? "heartf" : "heart", 19));
}
async function onClick(e) {
  const share = e.target.closest?.("[data-share]");
  const save = e.target.closest?.("[data-save]");
  const card = e.target.closest?.("[data-card]");
  if (share && card) { const { shareCard } = await import("/assets/app-share.js?v=27a8dc9706"); return shareCard(kept.get(card.dataset.card).share); }
  if (!save) return;
  const { heart, signedIn, unheart } = await import("/assets/hearts.js?v=459befcfe4");
  if (!signedIn()) { if (!window.carveSignIn?.({ join: true, returnTo: location.pathname + location.search })) location.href = "/plan/#sign-in"; return; }
  const on = save.getAttribute("aria-pressed") !== "true";
  setSaved(save, on);
  save.disabled = true;
  try { await (on ? heart : unheart)(save.dataset.save); } catch (failure) {
    setSaved(save, !on);
    const { toast } = await import("/assets/app-window.js?v=566a3b8cff");
    toast(failure.status || failure.plain ? failure.message : "Couldn't save that. Try again.");
  }
  save.disabled = false;
}
/// Countdowns move on by themselves; one that reaches its time says so, for the page to load again.
function tick() {
  for (const el of document.querySelectorAll("[data-until]")) {
    el.textContent = countdown(el.dataset.until);
    if (Date.parse(el.dataset.until) <= Date.now() && !el.dataset.out) { el.dataset.out = "1"; document.dispatchEvent(new CustomEvent("carve:route-out")); }
  }
}
/// A club drive's route, for its small map: asked for by its link when needed.
export async function routePoints(token) {
  const { linkRpc } = await import("/assets/club-api.js?v=7bd1db9778");
  const rows = await linkRpc("redeem_share_token", { share_token: token }).catch(() => null);
  return pathOf(rows?.[0]?.payload);
}
