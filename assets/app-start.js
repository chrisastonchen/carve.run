// carve.run/club/, signed in (index.html's head decides; signed out it's the
// For Clubs page, club-load.js): Start a Club (?add=1, &claim=<slug>;
// mockups StartClub1, StartClub2, PhoneStartClub), a club's page by its id
// (?org=, app-club.js) with "Your club is ready" over it once made, an
// organizer's or member's invite (?invite=), and Stripe's return (?paid=1).
import { clubMark, draw, html, icon, onColor, url } from "/assets/app-ui.js?v=2f69c64595";
import { clubHref, mountShell } from "/assets/app-shell.js?v=d61f8dbeff";
import { toast } from "/assets/app-window.js?v=566a3b8cff";
import { field } from "/assets/app-cards.js?v=2c6cf1135a";
import { billing, ensureProfile, inviteSend, myOrgs, rpc, select, sessionEmail, sessionUserId, signedIn } from "/assets/club-api.js?v=7bd1db9778";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { loadDirectory } from "/assets/club-names.js?v=72347666d4";
import { clubSearch } from "/assets/club-search.js?v=21b4a0c1f1";
import { lookColors, lookSrc, onFreeDrive } from "/assets/club-words.js?v=e72691bedb";
import { payingEntry, tidyReturn } from "/assets/club-checkout.js?v=13a12b323e";
import { checkoutOff } from "/assets/club-pay.js?v=eabdbf5be5";
import { uploadPhoto } from "/assets/photo-upload.js?v=9e5622b6f2";
import { forgetWho } from "/assets/who.js?v=776469678f";
import { count, from as eventsFrom } from "/assets/site-events.js?v=a350325606";
import { SESSION_KEY } from "/assets/carve-session.js?v=9a2cb34985";
import { takeHandoff } from "/assets/handoff.js?v=4dc8a8998d";
import { clubPrice, isOwner, openReady, startCheckout } from "/assets/app-start-ready.js?v=ca9363675c";
import { checkInk, clubRoute, COLORS, createArgs, emailProblem, isSlug, longEnough, lookPatch, matchLine, matchName, readyKind, sameColor, START } from "/assets/app-start-words.js?v=2b7b7e4c49";
import { forgetInvite, inviteText, INVITE_WORDS, switchAccount, takeInvite } from "/assets/app-start-invite.js?v=ef4e002f24";

const onPlan = (o) => BY_TIER[o?.tier]?.for === "organizers";
const box = document.createElement("main");
box.id = "start";
box.className = "pg";
const inside = (piece, cls = "") => { draw(box, html`<div class="pg-in st ${cls}">${piece}</div>`); };
const $ = (sel) => box.querySelector(sel);
const address = (to) => { try { history.replaceState(null, "", to); } catch { /* the page as it is */ } };
const orgPage = (id) => `/club/?org=${encodeURIComponent(id)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/// A line in the page's place: loading, or what went wrong with a way on.
function note(text, { again = null, busy = false } = {}) {
  inside(html`<p class="st-note" role="status">${busy ? html`<span class="spin" aria-hidden="true"></span>` : ""}${text}</p>${again ? html`<button type="button" class="btn quiet" data-again>Try Again</button>` : ""}`);
  $("[data-again]")?.addEventListener("click", again);
}

// ── Opened from the app (?app=1, kept for this tab by the page's head): the
// start's end goes back to it, carve://club/started?org=<id>. ──
const APP_FLAG = "carve.club.from-app";
function backToApp(id) {
  try {
    if (!id || sessionStorage.getItem(APP_FLAG) !== "1") return false;
    sessionStorage.removeItem(APP_FLAG);
  } catch { return false; }
  location.href = `carve://club/started?org=${encodeURIComponent(id)}`;
  return true;
}

// ── Start a Club ──
const form = { step: 1, name: "", email: "", claim: null, match: null, cover: "", logo: "", color: "", going: {}, said: {}, busy: false };
let mine = [];
let title = "";
const dots = () => html`<span class="st-dots" role="img" aria-label="Step ${form.step} of 2">${[1, 2].map((i) => html`<span${i === form.step ? html` class="on"` : ""}></span>`)}</span>`;
const head = (words) => html`<div class="st-h"><h1 class="h1" tabindex="-1">${words}</h1>${dots()}</div>`;
const entryName = (e) => (e.club_name && e.kind === "region" ? `${e.club_name} · ${e.name}` : e.name);
const sameEntry = (a, b) => !!a && !!b && a.club_id === b.club_id && (a.region_id || null) === (b.region_id || null);

/// The club of that name in Carve's list, under the field.
function matchCard() {
  const m = form.match;
  if (!m) return "";
  const claimed = m.kind === "claim" && sameEntry(form.claim, m.entry);
  const end = m.kind === "taken" ? html`<a class="btn line" href="${orgPage(m.entry.org_id)}">View</a>`
    : claimed ? html`<button type="button" class="btn quiet" data-claim aria-pressed="true">${icon("check", 17)}Claimed</button>`
      : html`<button type="button" class="btn line" data-claim aria-pressed="false">Claim</button>`;
  return html`<div class="card st-match">${clubMark(m.entry, 48)}<span class="st-w"><b>${entryName(m.entry)}</b><span class="sec">${matchLine(m)}</span></span>${end}</div>${m.kind === "taken" ? (m.mine ? "" : html`<p class="st-s"><span>${START.taken}</span></p>`) : html`<p class="st-s"><span>${START.claimHint}</span></p>`}`;
}
const drawMatch = () => { const at = $("[data-match]"); if (at) draw(at, matchCard()); };

function step1() {
  form.step = 1;
  document.title = "Start a Club | Carve";
  inside(html`${title ? html`<p class="st-login">${title}</p>` : ""}${head(START.name)}<p class="st-p"><b>${START.lead}</b> ${START.rest(clubPrice())}</p>
<form novalidate>${field("Club name", html`name="club" maxlength="80" autocomplete="organization"`, form.name)}<div data-match aria-live="polite"></div>
${sessionEmail() ? "" : html`<div class="st-mail">${field("Your email", html`name="email" type="email" maxlength="120" autocomplete="email" placeholder="you@example.com"`, form.email)}<p class="st-s"><span>${START.emailHint}</span></p></div>`}
<p class="st-err" role="alert" hidden></p><button class="btn st-go">Continue</button></form>`, "st-one");
  const name = $("[name=club]"), email = $("[name=email]");
  const say = (text, at) => { const e = $(".st-err"); e.textContent = text; e.hidden = !text; if (text) at?.focus(); };
  drawMatch();
  let timer = 0, asked = 0;
  const look = async () => {
    const typed = name.value, turn = ++asked;
    if (!longEnough(typed)) { form.match = null; return drawMatch(); }
    const answer = await clubSearch(rpc, { p_query: typed.trim().slice(0, 80), p_limit: 30 }, () => turn === asked).catch(() => null);
    if (turn !== asked) return;
    form.match = matchName(typed, answer?.results || [], new Set(mine.map((o) => o.id))) || keptClaim(typed);
    drawMatch();
  };
  name.addEventListener("input", () => {
    form.name = name.value;
    say("");
    if (form.match && !matchName(name.value, [form.match.entry])) { form.match = null; drawMatch(); }
    clearTimeout(timer);
    timer = setTimeout(look, 300);
  });
  email?.addEventListener("input", () => { form.email = email.value; say(""); });
  $("form").addEventListener("click", (e) => {
    if (!e.target.closest("[data-claim]") || form.match?.kind !== "claim") return;
    form.claim = sameEntry(form.claim, form.match.entry) ? null : form.match.entry;
    drawMatch();
    $("[data-claim]").focus({ preventScroll: true });
  });
  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!name.value.trim()) return say(START.nameEmpty, name);
    const why = email ? emailProblem(email.value) : "";
    if (why) return say(why, email);
    // A claim holds while the name is still its name.
    if (form.claim && !matchName(name.value, [form.claim])) form.claim = null;
    form.name = name.value.trim();
    try { history.pushState({ look: true }, ""); } catch { /* no Back to step 1 */ }
    step2();
    scrollTo(0, 0);
    $("h1").focus({ preventScroll: true });
  });
  if (!form.name) name.focus({ preventScroll: true });
  else look();
}
const keptClaim = (typed) => (form.claim ? matchName(typed, [form.claim]) : null);

/// &claim=<slug> (a club card's Claim; ?club= from the apps and its page): its name filled in and claimed.
async function takeClaim(slug) {
  if (!isSlug(slug)) return;
  const list = await loadDirectory(select).catch(() => []);
  const link = (list.find((x) => x.link?.region_id === slug) || list.find((x) => !x.link?.region_id && x.link?.club_id === slug))?.link;
  if (!link) return;
  form.claim = { kind: link.region_id ? "region" : "club", club_id: link.club_id, region_id: link.region_id || null, name: link.region_name || link.club_name, club_name: link.region_id ? link.club_name : null, logo_url: link.logo_url, color: link.color };
  form.name = form.claim.name;
  form.match = { kind: "claim", entry: form.claim };
}

const photoBox = (kind, label, inner) => html`<button type="button" class="st-${kind}" data-add="${kind}" aria-label="${label}"${form.going[kind] ? html` aria-busy="true"` : ""}>${inner}${form.going[kind] ? html`<span class="st-up"><span class="spin" aria-hidden="true"></span></span>` : ""}</button>`;
function step2() {
  form.step = 2;
  const color = form.color || "#1D5B3A";
  const cover = url(lookSrc(form.cover)), logo = url(lookSrc(form.logo));
  inside(html`${head(START.look)}<p class="st-p two">${START.lookLine}</p>
<div class="st-cov">${photoBox("cover", cover ? "Change the cover photo" : "Add a cover photo", cover ? html`<img src="${cover}" alt="">` : html`<span>+ Add a cover photo</span>`)}${cover ? html`<button type="button" class="circ st-off" data-off="cover" aria-label="Remove the cover photo">${icon("x", 17)}</button>` : ""}</div>${form.said.cover ? html`<p class="st-err" role="alert">${form.said.cover}</p>` : ""}
<div class="st-logo">${photoBox("mark", logo ? "Change the logo" : "Add a logo", clubMark({ name: form.name, color, logo_url: form.logo }, 72))}<span class="st-w"><b>${form.name}</b><span class="st-adds"><button type="button" class="st-add" data-add="mark">${logo ? "Change the logo" : "+ Add a logo"}</button>${logo ? html`<button type="button" class="st-add sec" data-off="mark">Remove</button>` : ""}</span></span></div>${form.said.mark ? html`<p class="st-err" role="alert">${form.said.mark}</p>` : ""}
<div class="st-c"><span class="caps" id="st-colors">COLOR</span></div><div class="st-sw" role="group" aria-labelledby="st-colors">${COLORS.map((c) => { const on = sameColor(c, form.color); return html`<button type="button" data-color="${c[0]}" aria-label="${c[1]}" aria-pressed="${on ? "true" : "false"}" style="--c:${c[0]};color:${checkInk(c[0])}">${on ? icon("check", 22) : ""}</button>`; })}</div>
<p class="st-err" data-said role="alert"${form.said.make ? "" : html` hidden`}>${form.said.make || ""}</p><button type="button" class="btn st-go" data-make${form.busy || form.going.cover || form.going.mark ? html` disabled` : ""}>${form.busy ? "Making your club…" : "Create Club"}</button>`);
  box.firstElementChild.style.cssText = `--club:${color};--on:${onColor(color)};--club-l:${lookColors(color).textLight};--club-d:${lookColors(color).text}`;
}
const file = document.createElement("input");
file.type = "file";
file.accept = "image/*";
let filling = "";
function addPhoto(kind) { filling = kind; file.value = ""; file.click(); }
file.addEventListener("change", async () => {
  const kind = filling, photo = file.files[0];
  if (!photo) return;
  form.going[kind] = true;
  form.said[kind] = "";
  step2();
  try { form[kind === "mark" ? "logo" : "cover"] = (await uploadPhoto(photo, sessionUserId())).url; } catch (failure) { form.said[kind] = failure.message || "Couldn’t add the photo. Try again."; }
  form.going[kind] = false;
  if (form.step === 2) { step2(); $(`[data-add="${kind}"]`)?.focus({ preventScroll: true }); }
});
box.addEventListener("click", (e) => {
  const at = (sel) => e.target.closest?.(sel);
  if (form.step !== 2 || form.busy) return;
  if (at("[data-add]")) { const kind = at("[data-add]").dataset.add; if (!form.going[kind]) addPhoto(kind); }
  else if (at("[data-off]")) { form[at("[data-off]").dataset.off === "mark" ? "logo" : "cover"] = ""; step2(); }
  else if (at("[data-color]")) { form.color = at("[data-color]").dataset.color; step2(); $(`[data-color="${form.color}"]`).focus({ preventScroll: true }); }
  else if (at("[data-make]")) make();
});

// The browser's Back is the way back to the name; Forward, to the look.
addEventListener("popstate", () => {
  if (!$(".st-dots") || form.busy) return;
  if (!history.state?.look) step1();
  else if (form.name.trim()) step2();
});

async function make() {
  form.busy = true;
  form.said.make = "";
  step2();
  let org;
  try {
    // A profile first, so its organizer never shows blank.
    await ensureProfile().catch(() => false);
    org = await rpc("org_create", createArgs(form.name, sessionEmail() || form.email.trim(), form.claim));
  } catch (failure) {
    form.busy = false;
    form.said.make = failure.message;
    return step2();
  }
  count("Club Started", { from: eventsFrom() });
  const patch = lookPatch(form);
  let kept = true;
  if (Object.keys(patch).length) kept = await rpc("org_update", { p_org_id: org.id, p_patch: patch }).then(() => true, () => false);
  forgetWho();
  if (backToApp(org.id)) return;
  if (!kept) try { sessionStorage.setItem("carve.club.look-lost", "1"); } catch { /* not said */ }
  location.href = `${orgPage(org.id)}&ready`;
}

async function startPage({ claim, login }) {
  mountShell({ key: "start" });
  title = login ? START.login : "";
  const [orgs] = await Promise.all([myOrgs().catch(() => []), takeClaim(claim)]);
  mine = orgs;
  if (login && !claim && mine.some((o) => onPlan(o) || onFreeDrive(o))) return void location.replace(orgPage((mine.find(onPlan) || mine.find(onFreeDrive)).id));
  step1();
  showMyInvites();
}

// ── A club's page, by its id ──
async function clubPage(id, then) {
  mountShell({ key: "clubs", club: id });
  if (then) address(orgPage(id) + location.hash);
  const page = import("/assets/app-club.js?v=8671b80113").then((m) => { box.remove(); return m.mountClub({ org: id }); });
  page.catch(() => { document.body.append(box); note("Couldn’t open this club. Check your connection and try again.", { again: () => location.reload() }); });
  if (!then) return;
  const org = (await myOrgs().catch(() => [])).find((o) => o.id === id);
  if (!org || (then !== "ready" && onPlan(org))) return;
  if (then === "ready") {
    try { if (sessionStorage.getItem("carve.club.look-lost")) { sessionStorage.removeItem("carve.club.look-lost"); toast("Your club is made, but its look wasn’t saved. Add it in Club settings."); } } catch { /* not said */ }
    return openReady(org, { kind: org.free_drive_state === "open" ? "ready" : "none", made: true });
  }
  // The app's Upgrade (?pay): the owner's checkout at once.
  if (then === "pay" && isOwner(org) && !(await checkoutOff())) return startCheckout(org).catch((failure) => toast(failure.message));
  return openReady(org, { kind: readyKind(org) });
}

// ── Back from Stripe: nothing to press until the club is on its plan ──
async function paidPage(want) {
  mountShell({ key: "clubs", club: want });
  note("Finishing your payment…", { busy: true });
  // The entry isn't one being paid from any more: its mark would bring the wait back.
  const leave = () => { try { history.replaceState(null, ""); } catch { /* the address alone */ } location.replace(orgPage(want)); };
  const ready = async () => { const orgs = await myOrgs().catch(() => null); return !!orgs && onPlan(orgs.find((o) => o.id === want)); };
  const done = () => {
    // Counted once per paid return in this tab (a reload isn't a second payment).
    try {
      if (new URLSearchParams(location.search).has("paid") && sessionStorage.getItem("carve.checkout.counted") !== want) {
        sessionStorage.setItem("carve.checkout.counted", want);
        count("Checkout Completed", { plan: "club", from: eventsFrom() });
      }
    } catch { /* not counted */ }
    forgetWho();
    if (backToApp(want)) return;
    leave();
  };
  for (const end = Date.now() + 60000; Date.now() < end; await sleep(1500)) if (await ready()) return done();
  const s = await billing({ action: "status", org_id: want }).catch(() => undefined);
  if (s && !s.plan) return void leave(); // nothing was paid
  note("Stripe has your payment. Your club will be ready here in a minute or two.", { busy: true });
  while (!(await ready())) await sleep(5000);
  done();
}

// ── Invites: the link in the email, and any waiting for this address ──
async function answerInvite(accept, by) {
  if (accept) await ensureProfile().catch(() => false);
  let answer;
  try { answer = await inviteSend({ action: "answer", accept, ...by }); } catch (failure) { return { said: failure.message }; }
  return answer?.org_id ? { org: answer.org_id, role: answer.role || "organizer" } : { said: INVITE_WORDS[answer?.error] || INVITE_WORDS.not_found };
}
/// → false to go on to the club (accepted already, by this account).
async function invitePage(token) {
  mountShell({ key: "clubs" });
  let a = null;
  try { a = await rpc("org_invite_preview", { p_token: token }); } catch { /* said below */ }
  if (a?.error === "invite_used" && a.org_id) { forgetInvite(); location.replace(orgPage(a.org_id)); return; }
  if (!a) return note("Couldn’t reach Carve. Check your connection and try again.", { again: () => invitePage(token) });
  if (a.error && a.error !== "too_many") { forgetInvite(); return note(INVITE_WORDS[a.error] || INVITE_WORDS.not_found); }
  if (a.error) return note(INVITE_WORDS.too_many);
  const w = inviteText(a.role, a.name || "a club", a.inviter);
  const other = a.yours === false;
  inside(html`<div class="st-inv">${clubMark({ name: a.name, logo_url: a.logo_url, color: a.color }, 72)}<h1 class="h1" tabindex="-1">${w.heading}</h1><p class="st-p" data-line>${w.line}</p>${other ? html`<p class="st-s" data-for><span>This invite is for ${a.email}. You’re signed in as ${sessionEmail() || "another account"}.</span></p>` : ""}<p class="st-err" role="alert" hidden></p><div class="st-two" data-answer><button type="button" class="btn big" data-yes>${other ? "Accept With This Account" : "Accept"}</button><button type="button" class="btn quiet big" data-no>Decline</button></div>${other ? html`<button type="button" class="more" data-switch>Switch account</button>` : ""}</div>`);
  const answer = async (accept) => {
    for (const b of box.querySelectorAll("[data-answer] button")) b.disabled = true;
    const r = await answerInvite(accept, { token });
    if (r.said) {
      for (const b of box.querySelectorAll("[data-answer] button")) b.disabled = false;
      const e = $(".st-err"); e.textContent = r.said; e.hidden = false;
      return;
    }
    forgetInvite();
    if (accept) { forgetWho(); location.replace(orgPage(r.org)); return; }
    inside(html`<div class="st-inv"><h1 class="h1" tabindex="-1">${w.declined}</h1><p class="st-p">We’ve let the organizer know.</p><a class="btn quiet" href="/">Go to Home</a></div>`);
    $("h1").focus({ preventScroll: true });
  };
  $("[data-yes]").addEventListener("click", () => answer(true));
  $("[data-no]").addEventListener("click", () => answer(false));
  $("[data-switch]")?.addEventListener("click", switchAccount);
}
/// Invites waiting for this address, in case the email got lost, over the page.
async function showMyInvites() {
  const list = await rpc("org_invites_mine").catch(() => []);
  if (!Array.isArray(list) || !list.length || !box.isConnected || form.step !== 1) return 0;
  const rows = document.createElement("div");
  rows.className = "st-invs";
  rows.setAttribute("aria-label", "Invitations");
  draw(rows, html`${list.map((v, i) => html`<div class="card st-invr" data-i="${i}">${clubMark({ name: v.name, logo_url: v.logo_url, color: v.color }, 44)}<p>${inviteText(v.role, v.name, v.inviter).heading}</p><span class="st-two"><button type="button" class="btn" data-yes>Accept</button><button type="button" class="btn quiet" data-no>Decline</button></span><p class="st-err" role="alert" hidden></p></div>`)}`);
  rows.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-yes],[data-no]");
    if (!b) return;
    const row = b.closest("[data-i]"), v = list[+row.dataset.i], accept = b.matches("[data-yes]");
    for (const x of row.querySelectorAll("button")) x.disabled = true;
    const r = await answerInvite(accept, { org_id: v.org_id });
    if (r.said) { for (const x of row.querySelectorAll("button")) x.disabled = false; const p = row.querySelector(".st-err"); p.textContent = r.said; p.hidden = false; return; }
    if (accept) { forgetWho(); location.href = orgPage(r.org); return; }
    draw(row, html`<p>${inviteText(v.role, v.name).declined}.</p>`);
  });
  box.firstElementChild.prepend(rows);
  return list.length;
}

/// /club/ alone (the bar's old My club, the site's links): their club; an
/// invite to answer first; else Start a Club.
async function minePage() {
  mountShell({ key: "clubs" });
  note("Loading…", { busy: true });
  let orgs, clubs;
  try { [orgs, clubs] = await Promise.all([myOrgs(), rpc("clubs_mine").catch(() => [])]); } catch (failure) { return note(failure.message, { again: minePage }); }
  const org = orgs.find(onPlan) || orgs.find(onFreeDrive) || orgs[0];
  const club = (clubs || []).find((c) => c.id === org?.id) || org || clubs?.[0];
  if (await rpc("org_invites_mine").then((l) => Array.isArray(l) && l.length, () => 0)) {
    inside(club ? html`<a class="more" href="${clubHref(club)}">Go to ${club.name}</a>` : html`<a class="more" href="/club/?add=1">Start a club instead</a>`, "st-wait");
    return showMyInvites();
  }
  if (club) return void location.replace(clubHref(club));
  address("/club/?add=1");
  return startPage({ claim: "", login: false });
}

/// A Claim pressed signed out: kept by the page's head through signing in.
function keptSlug() {
  try { const slug = sessionStorage.getItem("carve.club.claim") || ""; sessionStorage.removeItem("carve.club.claim"); return slug; } catch { return ""; }
}

async function start() {
  // The signed-out page isn't this one; the hand-off's question goes on the body.
  document.querySelector("main.cp")?.classList.remove("cp");
  document.body.append(box);
  note(new URLSearchParams(location.search).has("paid") ? "Finishing your payment…" : "Loading…", { busy: true });
  await takeHandoff();
  tidyReturn();
  const invite = takeInvite();
  if (!(await signedIn())) {
    // The sign-in ended: the signed-out page. Kept but not answered for: no connection.
    if (!localStorage.getItem(SESSION_KEY)) return void location.reload();
    return note("Couldn’t reach Carve. Check your connection and try again.", { again: () => location.reload() });
  }
  await rpc("account_claim").catch(() => {});
  // Back to, or a reload of, the entry paid from: the wait, not the start.
  const org = new URLSearchParams(location.search).get("org");
  if (org && payingEntry()) return paidPage(org);
  const r = clubRoute(location.search, { invite: !!invite });
  if (r.page === "invite") return invitePage(invite);
  if (r.page === "paid") return paidPage(r.org);
  if (r.page === "go") return void location.replace(r.to);
  if (r.page === "club") return clubPage(r.org, r.then);
  if (r.page === "start") return startPage({ ...r, claim: r.claim || keptSlug() });
  return minePage();
}
start();
