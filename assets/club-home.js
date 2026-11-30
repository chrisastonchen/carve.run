// carve.run/club/, club v2 (the wires' O1, O2 and O2b; Chris, 11/9 night).
// Signed in with no club, or a club with no plan: Start a club (Club's
// card, one name, Start free trial: org-billing's Checkout with the
// 30-day trial; one plan since Chris's 11/10 afternoon). With a plan: Club home, its drives (Upcoming and Past,
// each Draft, Ready or Completed), its organizers and a link to Club
// settings. No price here, and no member or driver lists.

import { $, billing, el, inviteSend, myOrgs, publicRpc, rpc, select, sessionEmail, sessionUserId, signedIn } from "/assets/club-api.js?v=ab5108fda2";
import { clubTitle, lookSrc, clubDeleteWords, firstSteps, initials, nextCard, welcomeLine, planCards, priceText, renewalTerms, rowLine, shapeSvg, splitHome, statusChip, trialDays, trialMeter, trialStatus } from "/assets/club-words.js?v=b2e82d803a";
import { coverInto } from "/assets/cover.js?v=2aaf1a8688";
import { confirmClubDelete, confirmDelete } from "/assets/drive-delete.js?v=b621e64321";
import { organizersBox } from "/assets/club-organizers.js?v=19f1a91340";
import { FINISH_SETUP, billsToday, unfinished } from "/assets/who-words.js?v=63b40f62a6";
import { hideIntro, showIntro } from "/assets/club-intro.js?v=602f4ac048";
import { forgetWho } from "/assets/who.js?v=7f6eff3a19";
import { BY_TIER, PLANS } from "/assets/plans.js?v=a1e99a533b";
import { listMatch, loadDirectory, wireNames } from "/assets/club-names.js?v=72347666d4";
import { applyLook, coverOf, logoInto } from "/assets/club-look.js?v=5a0ad6b0e5";
import { drawColor, drawCover, drawLogo, drawPreview, picker } from "/assets/club-look-edit.js?v=80e09154d9";
import { openCheckout, payingEntry, tidyReturn } from "/assets/club-checkout.js?v=acdc7fe3ae";

const status = (text) => { $("cp-status").textContent = text || ""; $("cp-status").hidden = !text; };
const isOwner = (o) => (typeof o?.owner === "boolean" ? o.owner : o?.role === "admin");
const onPlan = (o) => BY_TIER[o?.tier]?.for === "organizers";
const CLUB_TIERS = [...PLANS.filter((p) => p.for === "organizers").map((p) => p.tier), "group"];

let orgs = [];
let org = null;
const box = organizersBox("v-orgz", () => org, { avatars: initials, onData: (members, cap) => {
  organizers = members.length;
  orgCap = cap?.limit ?? orgCap;
  // Their initials in circles, not their emails (Chris via Product, 11/26).
  $("v-avs").replaceChildren(...members.slice(0, 6).map((m) => el("i", "", initials(m.name || m.email))));
  meta();
  homeSteps();
} });
let orgCap = 5; // the plan's organizers, once org_members says
let organizers = null; // the club's organizers, once org_members answers
let driveCount = null; // the club's live drives, once org_drives answers
// Miles in the US and the UK, as the planner's usesMiles.
const miles = () => /^en(-(US|GB))?$/i.test(navigator.language || "en-US");
/// The organizer's pages are dark (club flow mock v11); For Clubs keeps its own look.
const dash = (on, glow = false) => {
  const main = document.querySelector("main.cp");
  main?.classList.toggle("cv-dash", on);
  main?.classList.toggle("cd-glow", on && glow);
};

// ── An organizer's invite link (carve.run/club/?invite=<token>; App Dev's
// 0096, Chris 11/11): read once, off the address at once, kept in this
// tab's sessionStorage through any sign-in (Apple, Google, the email
// code), claimed after it. Never logged; analytics sends the path only. ──
const INVITE_KEY = "carve.club.invite";
export const INVITE_WORDS = {
  not_found: "This invite link doesn't work. Ask the organizer who invited you to send a new one.",
  invite_used: "This invite was already accepted. Sign in to open the club.",
  invite_expired: "This invite has expired. Ask the organizer who invited you to send a new one.",
  invite_declined: "You declined this invite. If you change your mind, ask the organizer who invited you to send a new one.",
  answer_needed: "This invite link doesn't work. Ask the organizer who invited you to send a new one.",
  too_many: "Too many tries. Try again in an hour.",
};

function takeInvite() {
  const params = new URLSearchParams(location.search);
  const raw = params.get("invite");
  if (raw !== null) {
    params.delete("invite");
    const rest = params.toString();
    try { history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : "") + location.hash); } catch {}
    if (/^[0-9a-f]{64}$/.test(raw)) try { sessionStorage.setItem(INVITE_KEY, raw); } catch {}
  }
  try { return sessionStorage.getItem(INVITE_KEY); } catch { return null; }
}
const forgetInvite = () => { try { sessionStorage.removeItem(INVITE_KEY); } catch {} };

/// Accept or decline (0121), by the invite's link or the club (the
/// portal's list): org-invite-send answers as this account and tells the
/// inviter. → { org, accepted } or { said }.
async function answerInvite(accept, { token = null, orgId = null } = {}) {
  let answer;
  try {
    answer = await inviteSend({ action: "answer", accept, ...(token ? { token } : { org_id: orgId }) });
  } catch (failure) {
    return { said: failure.message };
  }
  if (answer?.org_id) return { org: answer.org_id, accepted: !!answer.accepted || !!answer.already, name: answer.name };
  return { said: INVITE_WORDS[answer?.error] || INVITE_WORDS.not_found };
}

/// Ends this sign-in, so the invite's own address can sign in (the token kept in the tab).
function switchAccount() {
  let session = null;
  try { session = JSON.parse(localStorage.getItem("carve.plan.session") || "null"); localStorage.removeItem("carve.plan.session"); localStorage.removeItem("carve.who.hint"); } catch {}
  const done = () => location.reload();
  setTimeout(done, 3000);
  if (session?.access_token) fetch("https://uvaabajzkzupecemzsug.supabase.co/auth/v1/logout", { method: "POST", headers: { apikey: "sb_publishable_06nXswMcxyIj4PwTOb_0pg_3_IB5r0U", Authorization: `Bearer ${session.access_token}` } }).then(done, done);
  else done();
}

/// Signed out: For Clubs (F1). Start your free trial signs in, then O1;
/// Log in signs in, then their Club home (or O1 with a line, no club).
function showSignIn() {
  status("");
  dash(false);
  showIntro({
    // Back from sign-in straight to Start a club, not For Clubs again (QA, 11/11).
    start: () => window.carveSignIn?.({ returnTo: "/club/?start=1" }),
    login: () => window.carveSignIn?.({ returnTo: "/club/?login=1" }),
  });
}

/// Signed out with an invite (Chris 11/12): "You're invited to <Club> on
/// Carve", one line, Create free account and Log in (the site's sign-in,
/// back to /club/, where the claim runs). No price, no trial. A token that
/// won't claim says why, and is dropped, with Log in alone (an organizer who
/// joined already, tapping the email again; QA 11/12); one the preview
/// can't check (too many tries, no connection) keeps the page without the
/// name.
async function showInvite(token) {
  status("");
  $("o-signin").hidden = true;
  const answer = await publicRpc("org_invite_preview", { p_token: token });
  const dead = answer?.error && answer.error !== "too_many";
  if (dead) forgetInvite();
  const club = answer?.name || "a club";
  $("o-invite-h").textContent = `You're invited to organize ${club}`;
  $("o-invite-line").textContent = `Sign in or sign up to accept the invitation to be an organizer for ${club}.`;
  $("o-invite-h").hidden = dead;
  $("o-invite-line").hidden = dead;
  $("o-invite-join").hidden = dead;
  $("o-invite-said").textContent = dead ? INVITE_WORDS[answer.error] || INVITE_WORDS.not_found : "";
  $("o-invite-said").hidden = !dead;
  $("o-invite-join").onclick = () => window.carveSignIn?.({ join: true, returnTo: "/club/" });
  $("o-invite-login").onclick = () => window.carveSignIn?.({ returnTo: "/club/" });
  $("o-invite").hidden = false;
}

/// Signed in with an invite (0121): who invited you, Accept or Decline;
/// another address than the invite's says so, with Switch account, and
/// may still accept (Chris, 11/16: Apple sign-ins have no address).
/// → true when the page is this; false to go on to the club (accepted already).
async function showAccept(token) {
  status("");
  $("o-signin").hidden = true;
  let answer = null;
  try { answer = await rpc("org_invite_preview", { p_token: token }); } catch {}
  // Accepted already, by this account: straight to the club.
  if (answer?.error === "invite_used" && answer.org_id) {
    forgetInvite();
    try { history.replaceState(null, "", `/club/?org=${encodeURIComponent(answer.org_id)}`); } catch {}
    return false;
  }
  const club = answer?.name || "a club";
  const dead = !!answer?.error && answer.error !== "too_many";
  if (dead) forgetInvite();
  const said = (text) => { $("o-invite-said").textContent = text; $("o-invite-said").hidden = !text; };
  $("o-invite-h").textContent = answer?.inviter ? `${answer.inviter} invited you to organize ${club}` : `You're invited to organize ${club}`;
  $("o-invite-line").textContent = "Organizers plan the club's drives on the web and share one link for each day.";
  $("o-invite-h").hidden = dead;
  $("o-invite-line").hidden = dead;
  $("o-invite-go").hidden = true;
  $("o-invite-answer").hidden = dead || !answer;
  const other = answer?.yours === false;
  $("o-invite-for").hidden = !other || dead;
  $("o-invite-for").textContent = other ? `This invite is for ${answer.email}. You're signed in as ${sessionEmail() || "another account"}.` : "";
  $("o-invite-switch").hidden = !other || dead;
  $("o-invite-accept").textContent = other ? "Accept with this account" : "Accept";
  said(dead ? INVITE_WORDS[answer.error] || INVITE_WORDS.not_found : answer ? "" : "Couldn't reach Carve. Check the connection and try again.");
  $("o-invite-switch").onclick = switchAccount;
  const go = async (accept) => {
    $("o-invite-accept").disabled = $("o-invite-decline").disabled = true;
    const r = await answerInvite(accept, { token });
    $("o-invite-accept").disabled = $("o-invite-decline").disabled = false;
    if (r.said) return said(r.said);
    forgetInvite();
    if (accept) {
      forgetWho(); // a new club for the bar's menus
      location.replace(`/club/?org=${encodeURIComponent(r.org)}`);
      return;
    }
    $("o-invite-answer").hidden = $("o-invite-for").hidden = $("o-invite-switch").hidden = true;
    $("o-invite-line").hidden = true;
    $("o-invite-h").textContent = `You declined the invitation to organize ${club}`;
    said("We've let the organizer know.");
  };
  $("o-invite-accept").onclick = () => go(true);
  $("o-invite-decline").onclick = () => go(false);
  $("o-invite").hidden = false;
  return true;
}

/// The portal's pending invites for this address (0121): Accept / Decline each.
async function showMyInvites() {
  let list = [];
  try { const got = await rpc("org_invites_mine"); if (Array.isArray(got)) list = got; } catch {}
  const box = $("v-invites");
  box.replaceChildren(...list.map((inv) => {
    const row = el("div", "cv-invite-row");
    const words = el("p", "", inv.inviter ? `${inv.inviter} invited you to organize ${inv.name}` : `You're invited to organize ${inv.name}`);
    const accept = el("button", "go", "Accept");
    const decline = el("button", "go ghost", "Decline");
    accept.type = decline.type = "button";
    const said = el("p", "cv-invite-said");
    const go = async (yes) => {
      accept.disabled = decline.disabled = true;
      const r = await answerInvite(yes, { orgId: inv.org_id });
      if (r.said) { accept.disabled = decline.disabled = false; said.textContent = r.said; return; }
      if (yes) { forgetWho(); location.replace(`/club/?org=${encodeURIComponent(r.org)}`); return; }
      row.replaceChildren(el("p", "", `You declined the invitation to organize ${inv.name}.`));
    };
    accept.addEventListener("click", () => go(true));
    decline.addEventListener("click", () => go(false));
    const buttons = el("div", "cv-invite-go");
    buttons.append(accept, decline);
    row.append(words, buttons, said);
    return row;
  }));
  box.hidden = !list.length;
}

/// For Clubs once per visit for an account with no club (an Individual
/// account, say): its trial button opens O1 here.
let introSeen = false;

/// ?start=1 (Start your free trial, back from sign-in): Start a club, not
/// For Clubs again; read once and taken off the address.
function takeStart() {
  const params = new URLSearchParams(location.search);
  if (!params.has("start")) return false;
  params.delete("start");
  const rest = params.toString();
  try { history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : "") + location.hash); } catch {}
  return true;
}

async function start() {
  document.querySelector("main.cp")?.classList.add("cv");
  tidyReturn();
  const invite = takeInvite();
  const starting = takeStart();
  if (starting) introSeen = true;
  if (!(await signedIn())) {
    if (invite) return showInvite(invite);
    showSignIn();
    // Here to start a club, signed out (pricing's Start your free trial in a
    // new tab, say): the sign-in over For Clubs at once, then Start a club.
    if (starting) window.carveSignIn?.({ returnTo: "/club/?start=1" });
    return;
  }
  await rpc("account_claim").catch(() => {});
  // An invite to answer (0121): its page first, unless it's this account's already.
  if (invite && (await showAccept(invite))) return;
  wire();
  // Back from paying (Stripe's return with ?paid, or Back to or a reload of
  // the entry paid from): no step of Start a club until the club's on its
  // plan (Chris's purchase, 11/17), then Welcome from Stripe, home otherwise.
  const fromStripe = new URLSearchParams(location.search).has("paid");
  if (fromStripe || payingEntry()) {
    await settlePaid();
    if (!fromStripe) try { history.replaceState(null, "", location.href); } catch {}
  }
  await load();
  showMyInvites();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/// "Finishing your payment…" and nothing to press while Stripe's word
/// reaches the club (the webhook, usually seconds); done once it's on its
/// plan. After a minute org-billing asks Stripe: a plan there, the wait goes
/// on, said; none (nothing was paid), the page as it is, ?paid off.
async function settlePaid() {
  const want = new URLSearchParams(location.search).get("org");
  for (const v of ["v-start", "v-home", "v-welcome"]) $(v).hidden = true;
  dash(true);
  status("Finishing your payment…");
  const ready = async () => {
    try { orgs = await myOrgs(); } catch { return false; }
    return !want || onPlan(orgs.find((o) => o.id === want));
  };
  // On its plan: the bar and the next page ask again (who.js), no sign-out needed.
  for (const end = Date.now() + 60000; Date.now() < end; await sleep(1500)) if (await ready()) return forgetWho();
  const s = await billing({ action: "status", org_id: want }).catch(() => undefined);
  if (s && !s.plan) {
    try { history.replaceState(null, "", `/club/?org=${encodeURIComponent(want)}`); } catch {}
    return;
  }
  status("Stripe has your payment. Your club will be ready here in a minute or two.");
  while (!(await ready())) await sleep(5000);
  forgetWho();
}

async function load(prefer) {
  try {
    orgs = await myOrgs();
  } catch (failure) {
    return status(failure.message);
  }
  status("");
  const want = prefer || new URLSearchParams(location.search).get("org") || org?.id;
  // + Add a club (My Clubs ▾, board N5): Start a club, for a new one.
  const adding = !prefer && new URLSearchParams(location.search).has("add") && !want;
  org = adding ? null : orgs.find((o) => o.id === want) || orgs.find(onPlan) || orgs[0] || null;
  // A club on a plan has its home; otherwise, start one (or start its plan).
  const home = !!org && onPlan(org);
  const login = new URLSearchParams(location.search).has("login");
  // No club at all, and not here to add one or after Log in: For Clubs first.
  if (!org && !adding && !login && !introSeen) {
    introSeen = true;
    $("v-start").hidden = true;
    $("v-home").hidden = true;
    dash(false);
    return showIntro({ start: () => { hideIntro(); dash(true, true); $("v-start").hidden = false; renderStart(); $("v-start").scrollIntoView?.({ block: "start" }); } });
  }
  // Logged in from For Clubs with no club: O1, saying so (F1).
  $("v-login-note").hidden = !(login && !org);
  $("v-welcome").hidden = true;
  // Back from Checkout, the plan on: Welcome (mock v11), once.
  if (home && new URLSearchParams(location.search).has("paid")) return showWelcome();
  // The club's color on its pages, the header too (Chris, 11/26); none while starting one.
  applyLook(home ? org : null);
  const custom = home && new URLSearchParams(location.search).has("customize");
  $("v-custom").hidden = !custom;
  $("v-start").hidden = home;
  $("v-home").hidden = !home || custom;
  dash(true, !home);
  if (!home) return renderStart();
  if (custom) return renderCustom();
  renderHome();
}

// ── First steps: Welcome after checkout, then Club home until done (mock v11) ──

/// Get the app has no server data (DevOps, 11/13): opening Get ticks it, per account.
const APP_KEY = () => `carve.club.app.${sessionUserId() || "me"}`;
const gotApp = () => { try { return localStorage.getItem(APP_KEY()) === "1"; } catch { return false; } };
/// Whether this account has used the app (0122, DevOps 11/16: a website
/// can't see installed apps, the account's own events can): asked once a
/// visit; unknown (an older server, no answer) is no.
let hasApp = false;
let appAsked = null;
function askAppUse() {
  appAsked ??= rpc("my_app_use").then((a) => { hasApp = !!(a?.ios || a?.android); homeSteps(); }).catch(() => {});
  return appAsked;
}
const planHref = () => `/club/drive/?org=${encodeURIComponent(org.id)}`;

/// The steps into `list`: a number (a tick once done), the words, the action.
function drawSteps(list, data) {
  list.replaceChildren(...firstSteps({ ...data, gotApp: gotApp(), hasApp }).map((step, i) => {
    const li = el("li", `cd-step step-${step.key}${step.done ? " done" : ""}`);
    const num = el("span", "cd-num", step.done ? "✓" : String(i + 1));
    num.setAttribute("aria-hidden", "true");
    const words = el("span", "cd-step-words");
    words.append(el("b", "", step.title), el("span", "", step.line));
    if (step.done) words.append(el("span", "visually-hidden", "Done."));
    let act = null;
    if (!step.action) {
      // Nothing to press (the app's used already).
    } else if (step.key === "plan") {
      act = el("a", "go", step.action);
      act.href = planHref();
    } else {
      act = el("button", "go ghost", step.action);
      act.type = "button";
      act.addEventListener("click", step.key === "app" ? openGet : inviteNow);
    }
    li.append(num, words, ...(act ? [act] : []));
    return li;
  }));
}

/// The steps on Club home, until all three are done.
function homeSteps() {
  if (!org || $("v-home").hidden || driveCount === null || organizers === null) return;
  const data = { drives: driveCount, organizers, cap: orgCap };
  askAppUse();
  const all = firstSteps({ ...data, gotApp: gotApp(), hasApp }).every((s) => s.done);
  $("v-steps-box").hidden = all;
  // Once the steps go, Get the app stays as a quiet line (Chris, 11/13),
  // unless they have it (DevOps, 11/16).
  $("v-getapp").hidden = !all || hasApp;
  if (!all) drawSteps($("v-steps"), data);
}

/// Get: the app's code and stores; opening it ticks the step.
function openGet() {
  try { localStorage.setItem(APP_KEY(), "1"); } catch {}
  const box = $("v-get-qr");
  if (!box.firstChild && window.qrcode) {
    const code = window.qrcode(0, "M");
    code.addData("https://carve.run/get/?ct=club-welcome");
    code.make();
    box.innerHTML = code.createSvgTag({ cellSize: 1, margin: 0, scalable: true });
  }
  $("v-get").showModal?.();
  if (!$("v-welcome").hidden) welcomeSteps(); else homeSteps();
}

/// Invite: Club home's organizers, the email box open.
function inviteNow() {
  if (!$("v-welcome").hidden) {
    $("v-welcome").hidden = true;
    $("v-home").hidden = false;
    dash(true);
    renderHome();
  }
  $("v-orgz-add").click();
  $("v-orgz-email").scrollIntoView?.({ block: "center" });
}

let welcome = { drives: 0, organizers: 1, cap: 5 };
function welcomeSteps() { drawSteps($("v-welcome-steps"), welcome); }

/// Welcome to Carve Club (mock v11): the club is ready, the trial's end,
/// three steps. The address loses ?paid, so a reload is Club home.
async function showWelcome() {
  status("");
  dash(true, true);
  $("v-start").hidden = true;
  $("v-home").hidden = true;
  $("v-welcome").hidden = false;
  try { history.replaceState(null, "", `/club/?org=${encodeURIComponent(org.id)}`); } catch {}
  $("v-welcome-h").textContent = `${org.name} is ready.`;
  $("v-welcome-line").textContent = welcomeLine(trialStatus(org));
  if (isOwner(org)) billing({ action: "status", org_id: org.id }).then((s) => { if (s?.trial_ends_at) $("v-welcome-line").textContent = welcomeLine(s); }).catch(() => {});
  welcomeSteps();
  const [drives, members] = await Promise.all([rpc("org_drives", { p_org_id: org.id }).catch(() => []), rpc("org_members", { p_org_id: org.id }).catch(() => null)]);
  welcome = { drives: Array.isArray(drives) ? drives.filter((d) => d.status !== "cancelled").length : 0, organizers: members?.members?.length || 1, cap: members?.organizer_cap?.limit ?? 5 };
  welcomeSteps();
}

// ── Start a club (O1) ──

function renderStart() {
  // The plan on top (O1 redesign, Chris 11/12): its name and price, and
  // what it has in one plain row, from plans.js.
  const club = planCards(PLANS)[0];
  if (club) {
    $("v-price").textContent = `Carve ${club.name} · ${club.price}`;
    $("v-perks").textContent = ["Offline navigation", ...club.lines].join(" · ");
  }
  $("v-trial-chip").textContent = `First ${trialDays(BY_TIER.club)} days free`;
  // A club made already, with no plan yet (Checkout left): its name stays.
  if (org && !$("v-name").value) $("v-name").value = org.name;
  // Finishing setup: the look it has; the list match asked again at Next.
  look = org ? { logo_url: org.logo_url || null, cover_url: org.cover_url || null, color: org.color || null } : { logo_url: null, cover_url: null, color: null };
  link = org?.club_id ? { club_id: org.club_id, region_id: org.region_id || null, club_name: org.club_name || null, region_name: org.region_name || null, logo_url: org.logo_url || null, color: org.color || null } : null;
  step = 1;
  for (const k of [1, 2, 3, 4]) $(`v-step-${k}`).hidden = k !== 1;
  [...$("v-prog").children].forEach((i, k) => i.classList.toggle("on", k < 1));
  // …and its owner can delete it (Chris, 11/25 night), quietly, under the terms.
  $("v-delete").hidden = !(org && org.owner === true && unfinished(org, CLUB_TIERS));
  nameTyped();
  $("v-start-changed").hidden = true;
  setTimeout(() => $("v-name").focus({ preventScroll: true }), 0);
  // No second trial: a club sharing an organizer with one that had a plan
  // is billed today (board N5; 0058's org_trial_used, 0090's had_plan). A
  // guess for the first paint: a club made already asks org-billing, whose
  // answer is Checkout's own (Legal, 11/11).
  // The had-a-plan reason only for a new club, where orgs_mine's plans are
  // this account's own clubs; a club made already may have had its trial
  // used by another organizer, so it gets the plain line (Product, 11/11).
  const others = billsToday(orgs.filter((o) => o.id !== org?.id), CLUB_TIERS);
  hadPlan = !org && others;
  const guess = !(others || !!org?.trial_used);
  showTerms({ trial: guess, terms: renewalTerms(BY_TIER.club, guess) });
  if (org) preview().then((answer) => answer && showTerms(answer)).catch(() => {});
  // Individual bought in a store (apex_mine's store, 0064; never a club's
  // grant): Club covers it, and it's cancelled in the store (board O1, v45).
  rpc("apex_mine").then((a) => { $("v-individual").hidden = a?.store !== true; }).catch(() => {});
}

/// What the page says beside the button: a trial or billed today, and the
/// renewal terms. `shown` is what the organizer last saw.
let shown = null;
/// A new club, and this account's other club had a plan: the note says so.
/// Any other reason for no trial (another organizer, the region's club)
/// gets the plain line.
let hadPlan = false;
function showTerms({ trial, terms, amount }) {
  shown = !!trial;
  // The price from plans.js, so a price change follows the runbook in one place; org-billing's when it says.
  const price = Number.isFinite(amount) ? priceText(amount / 100) : Number.isFinite(BY_TIER.club?.year) ? priceText(BY_TIER.club.year) : "";
  // A trial: the chip. None: the note, in the chip's place.
  $("v-trial-chip").hidden = !trial;
  $("v-trial-note").hidden = !!trial;
  $("v-trial-note").textContent = trial ? ""
    : `No free trial${hadPlan ? ", because you've had a Club plan before" : " for this club"}. You'll be billed ${price} today, and you can cancel any time.`;
  // The price is on the line under it (Chris, 11/16: was "Start Club for $499").
  $("v-start-go").textContent = trial ? "Start free trial" : "Start Club";
  $("v-terms").textContent = terms || renewalTerms(BY_TIER.club, trial);
}

/// Delete this club (0140, through org-billing): asked twice, the second
/// saying how many drives and other organizers go with it; then where
/// someone with no club lands (or their other club).
async function deleteClub() {
  const [drives, members] = await Promise.all([
    rpc("org_drives", { p_org_id: org.id }).catch(() => []),
    rpc("org_members", { p_org_id: org.id }).catch(() => null),
  ]);
  const others = (members?.members || []).filter((m) => !m.owner).length;
  const words = clubDeleteWords(org.name, Array.isArray(drives) ? drives.length : 0, others);
  const gone = await confirmClubDelete(words, () => billing({ action: "delete", org_id: org.id }));
  if (!gone) return;
  forgetWho(); // the bar's My Clubs ▾ without it
  location.href = "/club/";
}

/// The button waits for a name (O1 redesign); Enter starts it as a press does.
const nameTyped = () => {
  const empty = !$("v-name").value.trim();
  $("v-next-1").disabled = empty;
  $("v-start-go").disabled = empty;
};

// ── Start a club's look (Chris via Product, 11/25-26; mock v13) ──

let step = 1;
/// The logo, cover and color chosen (or the club's own, finishing setup).
let look = { logo_url: null, cover_url: null, color: null };
/// The list entry the name is (club, region, logo, color), once Next asks.
let link = null;
let dirAsked = null;
const directory = () => (dirAsked ??= loadDirectory(select).catch((e) => { dirAsked = null; throw e; }));
const sayStart = (t) => { $("v-start-said").textContent = t; $("v-start-said").classList.remove("err"); };
const pickLook = picker($("v-look-file"), sayStart);

/// A step of four: the progress, the step's choices, its heading focused.
async function goStep(n) {
  if (n > 1 && !$("v-name").value.trim()) return;
  if (n === 2 && step === 1) {
    // The list match decides the ready answers: its logo, its color.
    const was = link;
    link = listMatch(await directory().catch(() => []), $("v-name").value);
    if (link && (!was || was.logo_url !== link.logo_url) && (!look.logo_url || look.logo_url === was?.logo_url)) look.logo_url = link.logo_url || look.logo_url;
    if (link?.color && (!look.color || look.color === was?.color)) look.color = link.color;
    if (!link && was) { if (look.logo_url === was.logo_url) look.logo_url = null; if (look.color === was.color) look.color = null; }
  }
  step = n;
  for (const k of [1, 2, 3, 4]) $(`v-step-${k}`).hidden = k !== n;
  [...$("v-prog").children].forEach((i, k) => i.classList.toggle("on", k < n));
  sayStart("");
  drawStep();
  const h = { 2: "v-logo-h", 3: "v-cover-h", 4: "v-color-h" }[n];
  if (h) $(h).focus({ preventScroll: true });
  else $("v-name").focus({ preventScroll: true });
}
function drawStep() {
  const name = $("v-name").value.trim();
  const preview = { name, club_name: link?.region_id ? link.club_name : null, region_name: link?.region_id ? link.region_name : null };
  if (step === 2) drawLogo($("v-logo-opts"), look, { name, listLogo: link?.logo_url, uploaded: look.uploadedLogo, pick: pickLook, change: drawStep });
  if (step === 3) drawCover($("v-covers"), look, { uploaded: look.uploadedCover, pick: pickLook, change: drawStep });
  if (step === 4) {
    drawColor($("v-swatches"), look, { listColor: link?.color, change: drawStep });
    drawPreview($("v-preview"), look, preview);
  }
}

/// What the club keeps of the steps: its look, and the list match (a club
/// that never had a plan; 0141's org_update). A server without 0141 says
/// no, and Checkout goes on without them.
async function saveLook() {
  const patch = { logo_url: look.logo_url || null, cover_url: look.cover_url || null, color: look.color || null };
  if ((org.club_id || null) !== (link?.club_id || null) || (org.region_id || null) !== (link?.region_id || null)) {
    patch.club_id = link?.club_id || null;
    patch.region_id = link?.region_id || null;
  }
  try {
    org = { ...org, ...(await rpc("org_update", { p_org_id: org.id, p_patch: patch })) };
  } catch {}
}

// ── Customize (✎ Customize on the cover; mock v13) ──

let routePhotos = null;
async function renderCustom() {
  const said = (t) => { $("v-custom-said").textContent = t; };
  const pick = picker($("v-c-file"), said);
  const lk = { logo_url: org.logo_url || null, cover_url: org.cover_url || null, color: org.color || null };
  let listed = null;
  if (org.club_id) {
    const dir = await directory().catch(() => []);
    listed = dir.find((e) => e.link.club_id === org.club_id && (!org.region_id || e.link.region_id === org.region_id))?.link || null;
  }
  // The club's own route photos for the cover (a few drives' routes).
  routePhotos ??= rpc("org_drives", { p_org_id: org.id }).then(async (drives) => {
    const lists = await Promise.all((drives || []).slice(0, 6).map((d) => rpc("drive_routes", { p_drive_id: d.id }).catch(() => [])));
    return [...new Set(lists.flat().map((r) => r?.payload?.photo?.url).filter(Boolean))].slice(0, 6);
  }).catch(() => []);
  const photos = await routePhotos;
  const save = async () => {
    draw();
    said("Saving…");
    try {
      org = { ...org, ...(await rpc("org_update", { p_org_id: org.id, p_patch: { logo_url: lk.logo_url, cover_url: lk.cover_url, color: lk.color } })) };
      applyLook(org);
      said("Saved");
    } catch (failure) {
      said(failure.message || "Couldn't save. Try again.");
    }
  };
  const draw = () => {
    drawLogo($("v-c-logo"), lk, { name: org.name, listLogo: listed?.logo_url, uploaded: lk.uploadedLogo || (lk.logo_url && lk.logo_url !== listed?.logo_url ? lk.logo_url : null), pick, change: save });
    drawColor($("v-c-color"), lk, { listColor: listed?.color, change: save });
    drawCover($("v-c-cover"), lk, { routePhotos: photos, uploaded: lk.uploadedCover, pick, change: save });
  };
  $("v-custom-h").textContent = `${clubTitle(org).name}'s look`;
  draw();
}

/// org-billing's word on this club's Checkout: {trial, terms, amount, …}.
const preview = () => billing({ action: "preview", org_id: org.id, plan: "club", interval: "year" });

/// Words when Checkout would differ from what the page said (Product, 11/11).
export const TERMS_CHANGED = {
  today: "No free trial for this club. Check the price below and press again.",
  trial: (days) => `This club gets a ${days}-day free trial. Check the terms below and press again.`,
};

async function startTrial() {
  const say = (t, err = false) => { $("v-start-said").textContent = t; $("v-start-said").classList.toggle("err", err); };
  // Checkout would differ from what the page said: above the question.
  const changed = (t) => { $("v-start-changed").textContent = t; $("v-start-changed").hidden = !t; };
  changed("");
  const name = $("v-name").value.trim();
  if (!name) return say("Add your club's name.");
  $("v-start-go").disabled = true;
  say("Opening checkout…");
  try {
    // One club per name typed; Checkout cancelled and tried again keeps it.
    if (!org) {
      // A list match links the club and its region (Chris via Product, 11/26).
      org = await rpc("org_create", { p_kind: link?.club_id ? "club" : "group", p_name: name, p_contact_email: sessionEmail() || null, p_club_id: link?.club_id || null, p_region_id: link?.region_id || null });
      history.replaceState(null, "", `/club/?org=${org.id}`);
    } else if (org.name !== name) {
      org = { ...org, ...(await rpc("org_update", { p_org_id: org.id, p_patch: { name } })) };
    }
    await saveLook();
    // Checkout only on the terms the organizer saw: when org-billing says
    // otherwise, the page says what it will be, and waits for another press.
    const answer = await preview().catch(() => null);
    if (answer && !!answer.trial !== shown) {
      showTerms(answer);
      say("");
      changed(answer.trial ? TERMS_CHANGED.trial(trialDays(BY_TIER.club)) : TERMS_CHANGED.today);
      $("v-start-go").disabled = false;
      return;
    }
    // Checkout on this page (Chris, 11/15); Back leaves the club made.
    const ask = (ui) => billing({ action: "checkout", org_id: org.id, plan: "club", interval: "year", ...(ui ? { ui } : {}) });
    forgetWho({ paying: true }); // a new club for the bar's menus, once it's paid
    await openCheckout({ ask, title: `Carve Club for ${org.name}`, terms: $("v-terms").textContent, from: $("v-start-go"), onBack: () => nameTyped() });
    say("");
  } catch (failure) {
    say(failure.message, true);
    $("v-start-go").disabled = false;
  }
}

// ── Club home (O2, O2b) ──

function renderHome() {
  const plan = BY_TIER[org.tier];
  // The cover, the logo, the parent club over the region (or the club's own name).
  const t = clubTitle(org);
  $("v-title").textContent = t.name;
  $("v-kicker").textContent = t.kicker;
  $("v-kicker").hidden = !t.kicker;
  logoInto($("v-logo"), org);
  $("v-band").style.setProperty("--cover", `url("${coverOf(org).replace(/"/g, "%22")}")`);
  $("v-customize").setAttribute("href", `/club/?org=${encodeURIComponent(org.id)}&customize`);
  $("v-orgz-manage").setAttribute("href", `/club/settings/?org=${encodeURIComponent(org.id)}`);
  organizers = null;
  driveCount = null;
  upcomingCount = null;
  meta();
  // The trial's quiet meter from orgs_mine at once; billing's word when it has one.
  trialPanel(plan, trialStatus(org));
  $("v-pick-row").hidden = orgs.length < 2;
  $("v-pick").replaceChildren(...orgs.map((o) => {
    // One to finish setting up says so (setupOf, who-words.js).
    const option = el("option", "", unfinished(o, CLUB_TIERS) ? `${o.name} · ${FINISH_SETUP}` : o.name);
    option.value = o.id;
    option.selected = o.id === org.id;
    return option;
  }));
  // A drive belongs to the club it was planned from (Product, 11/9).
  const planHref = `/club/drive/?org=${encodeURIComponent(org.id)}`;
  $("v-new").setAttribute("href", planHref);
  $("v-empty-new").setAttribute("href", planHref);
  $("v-settings").href = `/club/settings/?org=${encodeURIComponent(org.id)}`;
  // The trial's days left: org-billing's, the owner's to read.
  if (isOwner(org)) billing({ action: "status", org_id: org.id }).then((s) => { if (s?.trial_ends_at || s?.renews_at) trialPanel(plan, s); }).catch(() => {});
  loadDrives();
  box.load();
}

/// The cover's line: "3 drives coming up · 5 organizers", each once it's
/// known; the side's organizer count with their initials (no emails).
let upcomingCount = null;
function meta() {
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const parts = [upcomingCount !== null ? `${n(upcomingCount, "drive", "drives")} coming up` : "", organizers !== null ? n(organizers, "organizer", "organizers") : ""].filter(Boolean);
  $("v-meta").replaceChildren(...parts.flatMap((t, i) => (i ? [el("span", "", "·"), el("span", "", t)] : [el("span", "", t)])));
  $("v-orgz-n").textContent = organizers !== null ? String(organizers) : "";
}

function trialPanel(plan, s) {
  const m = trialMeter(plan, s);
  $("v-eyebrow").textContent = m.label;
  $("v-meter").hidden = m.used === null;
  if (m.used !== null) $("v-meter-bar").style.width = `${m.used}%`;
  $("v-trial-line").textContent = m.text;
  $("v-trial-line").hidden = !m.text;
}

/// Route shapes for at most this many list rows (DevOps, 11/13): one
/// drive_routes call each; the rest show no shape.
const ROW_SHAPES = 5;

async function loadDrives() {
  $("v-drives-said").textContent = "";
  let drives;
  try {
    drives = await rpc("org_drives", { p_org_id: org.id });
    if (!Array.isArray(drives)) drives = [];
  } catch (failure) {
    $("v-drives-said").textContent = failure.message;
    return;
  }
  // Which days have a route: the server's `routed` (asked of App Dev, A),
  // else each drive's routes, kept for the shapes too.
  const fetched = new Map();
  if (!drives.every((d) => (d.days || []).every((x) => typeof x.routed === "boolean"))) {
    await Promise.all(drives.map(async (d) => {
      const list = await rpc("drive_routes", { p_drive_id: d.id }).catch(() => []);
      fetched.set(d.id, list || []);
      const days = new Set((list || []).map((r) => r.day_id));
      d.days = (d.days || []).map((x) => ({ ...x, routed: days.has(x.id) }));
    }));
  }
  const routesFor = (d) => (fetched.has(d.id) ? Promise.resolve(fetched.get(d.id)) : rpc("drive_routes", { p_drive_id: d.id }).catch(() => []));
  const { upcoming, past } = splitHome(drives);
  driveCount = upcoming.length + past.length;
  upcomingCount = upcoming.length;
  meta();
  homeSteps();
  const none = !driveCount;
  $("v-empty").hidden = !none;
  // One Plan a drive: the empty state's, not the band's too (QA, 11/11).
  $("v-new").hidden = none;
  $("v-up").hidden = none;
  $("v-past").hidden = !past.length;
  const [next, ...later] = upcoming;
  $("v-next").hidden = !next;
  $("v-next-h").hidden = !next;
  $("v-later-h").hidden = !later.length;
  $("v-up-none").hidden = !!next;
  // The next drive's days with their times, and every row's routes (the
  // first few), at once.
  const rows = [...later, ...past];
  // The rows' own photos too (drive_get; org_drives doesn't say them), for the photo order.
  const shown = rows.slice(0, ROW_SHAPES);
  const [full, nextRoutes, ...rest] = await Promise.all([
    next ? rpc("drive_get", { p_drive_id: next.id }).catch(() => null) : null,
    next ? routesFor(next) : [],
    ...shown.map(routesFor),
    ...shown.map((d) => rpc("drive_get", { p_drive_id: d.id }).then((x) => x?.photo_url || null).catch(() => null)),
  ]);
  const routesOf = new Map(shown.map((d, i) => [d.id, rest[i] || []]));
  const photoOf = new Map(shown.map((d, i) => [d.id, rest[shown.length + i] || null]));
  if (next) nextUp({ ...next, ...(full || {}), days: mergeDays(next.days, full?.days) }, nextRoutes || []);
  $("v-up-list").replaceChildren(...later.map((d) => row(d, routesOf.get(d.id), photoOf.get(d.id))));
  $("v-past-list").replaceChildren(...past.map((d) => row(d, routesOf.get(d.id), photoOf.get(d.id))));
}

/// org_drives' days (with routed) and drive_get's (with the times).
const mergeDays = (brief = [], full = []) => brief.map((d) => ({ ...(full || []).find((x) => x.id === d.id), ...d }));

/// A drive's picture, in the photo order (Chris via Product, 11/26), as the
/// drive page's hero: the route's own photo, then the drive's, then the
/// Wikimedia one (or the satellite view), once on screen (cover.js). With
/// no route, the drive's photo, else the box as it is. The Next card and
/// the rows under it (Chris, 11/27).
function photoInto(box, payload, drivePhoto) {
  const photo = payload?.photo?.url || "";
  const own = /\/route-photos\//.test(photo) && !/\/route-photos\/commons\//.test(photo);
  if (payload) return coverInto(box, !own && drivePhoto ? { ...payload, photo: { url: lookSrc(drivePhoto) } } : payload);
  if (!drivePhoto) return;
  const img = el("img", "cv-photo");
  img.alt = "";
  img.decoding = "async";
  img.src = lookSrc(drivePhoto);
  box.classList.remove("none");
  box.classList.add("cv-cover", "cv-cover-photo");
  box.replaceChildren(img);
}

/// A row's picture in that order: { url, credit? } or null.
export function rowPhoto(payload, drivePhoto) {
  const photo = payload?.photo?.url || "";
  const own = /\/route-photos\//.test(photo) && !/\/route-photos\/commons\//.test(photo);
  if (own) return { url: photo };
  if (drivePhoto) return { url: lookSrc(drivePhoto) };
  if (photo) return { url: photo, credit: payload.photo.credit || "Wikimedia Commons" };
  return null;
}

/// The next drive's card (mock v11): its route's shape, the status chip, the
/// name, when, the stat strip, how far planned, Plan Day N and Share Day N.
function nextUp(d, routes) {
  const c = nextCard(d, routes, { miles: miles() });
  const card = $("v-next");
  const shape = el("a", "cd-shape");
  shape.href = `/club/drive/?id=${encodeURIComponent(d.id)}`;
  shape.setAttribute("aria-label", `Open ${d.name || "the drive"}`);
  const shown = c.shapeDay >= 0 ? routes.filter((r) => r.day_id === d.days[c.shapeDay].id).sort((a, b) => a.position - b.position)[0]?.payload : null;
  const svg = shown ? shapeSvg(shown) : "";
  if (svg) shape.innerHTML = svg; // numbers and our colours only (shapeSvg)
  else shape.classList.add("none");
  photoInto(shape, svg ? shown : null, d.photo_url);
  const body = el("div", "cd-next-body");
  const name = el("h3", "");
  const link = el("a", "", d.name || "Untitled drive");
  link.href = `/club/drive/?id=${encodeURIComponent(d.id)}`;
  name.append(link);
  const count = el("div", "cd-count");
  count.append(...c.count.map((x) => { const box = el("div"); box.append(el("b", "", x.n), el("span", "", x.label)); return box; }));
  const bar = el("div", "cd-prog");
  const track = el("div", "cd-bar");
  const fill = el("i");
  fill.style.width = `${c.progress.pct}%`;
  track.append(fill);
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-valuenow", String(c.progress.pct));
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-label", "Days planned");
  bar.append(track, el("small", "", c.progress.text));
  const acts = el("div", "cd-acts");
  for (const a of c.acts) {
    const b = el("a", a.primary ? "go" : "go ghost", a.text);
    b.href = a.kind === "plan" ? `/plan/?drive=${encodeURIComponent(d.id)}&day=${a.day}` : `/${encodeURIComponent(a.token)}?club=${encodeURIComponent(d.id)}&day=${a.day}`;
    acts.append(b);
  }
  body.append(calendar(d.days), el("span", `cd-chip ${c.chip.tone}`, c.chip.text), name, el("p", "cd-when", c.when));
  if (c.count.length) body.append(count);
  body.append(bar, acts);
  card.replaceChildren(shape, body, more(d));
}

/// A drive's first day as a calendar leaf (mock v13): the month in the
/// club's color, the day large, the weekday (not on a row's small one).
function calendar(days, small = false) {
  const first = (days || []).map((x) => x.date).filter(Boolean).sort()[0];
  const box = el("span", `cl-cal${small ? " sm" : ""}`);
  box.setAttribute("aria-hidden", "true");
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(first || "");
  if (!m) { box.hidden = true; return box; }
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  box.append(el("span", "m", date.toLocaleDateString("en-US", { month: "short" }).toUpperCase()), el("span", "d num", String(date.getDate())));
  if (!small) box.append(el("span", "wd", date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase()));
  return box;
}

function row(d, routes, drivePhoto = null) {
  const li = el("li");
  const a = el("a", "v-drive");
  a.href = `/club/drive/?id=${encodeURIComponent(d.id)}`;
  const thumb = el("span", "v-thumb");
  thumb.setAttribute("aria-hidden", "true");
  const first = (routes || []).slice().sort((x, y) => x.position - y.position)[0];
  const chip = statusChip(d);
  const svg = first ? shapeSvg(first.payload, { pins: false, muted: chip.tone === "done" }) : "";
  if (svg) thumb.innerHTML = svg; // numbers and our colours only (shapeSvg)
  const words = el("span", "v-drive-words");
  words.append(el("b", "", d.name || "Untitled drive"), el("span", "", rowLine(d.days, routes || [], miles())));
  // The Next card's photo order (Chris, 11/27): the route's own, the drive's,
  // Wikimedia (credited under the line); with none, the route's line as before.
  const pick = rowPhoto(first?.payload, drivePhoto);
  if (pick) {
    const img = el("img", "v-thumb-img");
    img.alt = "";
    img.decoding = "async";
    img.loading = "lazy";
    img.src = pick.url;
    img.addEventListener("error", () => { img.remove(); thumb.classList.remove("photo"); }, { once: true });
    thumb.classList.add("photo");
    thumb.append(img);
    if (pick.credit) words.append(el("small", "v-credit", `Photo: ${pick.credit}`));
  }
  a.append(thumb, calendar(d.days, true), words, el("span", `cd-chip ${chip.tone}`, chip.text));
  li.className = "v-drive-row";
  li.append(a, more(d));
  return li;
}

/// A drive's ⋯ (Chris, 11/10): Duplicate, the new-drive form filled from it;
/// Delete drive, asked twice (Chris, 11/25 night; drive-delete.js). The
/// menu floats over the page, placed under the button (or over it, near the
/// window's foot), so the drive's card can't cut it off (Chris, 11/25 night);
/// a scroll closes it.
function more(d) {
  const box = el("div", "cv-more");
  const btn = el("button", "cv-more-btn", "⋯");
  btn.type = "button";
  btn.setAttribute("aria-haspopup", "menu");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-label", `More for ${d.name || "this drive"}`);
  const menu = el("div", "cv-menu cv-menu-float");
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  const copy = el("a", "", "Duplicate");
  copy.setAttribute("role", "menuitem");
  copy.href = `/club/drive/?copy=${encodeURIComponent(d.id)}`;
  const gone = el("button", "", "Delete drive");
  gone.type = "button";
  gone.setAttribute("role", "menuitem");
  gone.addEventListener("click", async () => {
    closeMenus();
    if (await confirmDelete(d)) await loadDrives();
  });
  menu.append(copy, gone);
  btn.addEventListener("click", () => {
    const open = menu.hidden;
    closeMenus();
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (!open) return;
    const at = btn.getBoundingClientRect();
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = `${Math.max(16, Math.min(at.right - w, innerWidth - w - 16))}px`;
    menu.style.top = `${at.bottom + 6 + h <= innerHeight - 8 ? at.bottom + 6 : Math.max(8, at.top - 6 - h)}px`;
    copy.focus({ preventScroll: true });
  });
  box.append(btn, menu);
  return box;
}

function closeMenus() {
  for (const m of document.querySelectorAll("#v-home .cv-menu")) m.hidden = true;
  for (const b of document.querySelectorAll("#v-home .cv-more-btn")) b.setAttribute("aria-expanded", "false");
}

function wire() {
  $("v-start-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (step < 4) { if (!$(`v-next-${step}`).disabled) goStep(step + 1); return; }
    if (!$("v-start-go").disabled) startTrial();
  });
  $("v-getapp-go").addEventListener("click", openGet);
  $("v-delete").addEventListener("click", deleteClub);
  $("v-name").addEventListener("input", nameTyped);
  // Names from the club directory as it's typed (Chris via Product, 11/13).
  wireNames($("v-name"), $("v-names"), directory);
  // Start a club's steps (11/26): Next, Back, and Enter on the name as Next.
  for (const n of [1, 2, 3]) $(`v-next-${n}`).addEventListener("click", () => goStep(n + 1));
  for (const b of document.querySelectorAll(".o1-back")) b.addEventListener("click", () => goStep(Number(b.dataset.back)));
  $("v-customize").addEventListener("click", (e) => { e.preventDefault(); history.pushState(null, "", `/club/?org=${encodeURIComponent(org.id)}&customize`); load(org.id); });
  $("v-custom-back").addEventListener("click", (e) => { e.preventDefault(); history.pushState(null, "", `/club/?org=${encodeURIComponent(org.id)}`); load(org.id); });
  // Back and forward between Club home and Customize (nothing else: Checkout keeps its own history).
  addEventListener("popstate", () => {
    if (!org || !onPlan(org)) return;
    if (new URLSearchParams(location.search).has("customize") === $("v-custom").hidden) load(org.id);
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#v-home .cv-more")) closeMenus(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenus(); });
  addEventListener("scroll", () => closeMenus(), { passive: true });
  $("v-pick").addEventListener("change", (e) => {
    history.replaceState(null, "", `/club/?org=${e.target.value}`);
    load(e.target.value);
  });
}

start();
