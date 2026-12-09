// carve.run/club/, club v2 (the wires' O1, O2 and O2b; Chris, 11/9 night).
// Signed in with no club, or a club with no plan: Start a club (Club's
// card, one name: its first drive free with no card (0156), else Start
// Club's Checkout; one plan since Chris's 11/10 afternoon). With a plan: Club home, its drives (Upcoming and Past,
// each Draft, Ready or Completed), its organizers and a link to Club
// settings. No price here, and no member or driver lists.

import { $, billing, el, ensureProfile, inviteSend, myOrgs, publicRpc, rpc, select, sessionEmail, signedIn } from "/assets/club-api.js?v=ed05725443";
import { FREE_DRIVE_WORDS, UPGRADE_WORDS, clubTerms, clubTitle, lookSrc, clubDeleteWords, freeDrivePanel, organizersLine, startHead, nextCard, onFreeDrive, priceText, rowLine, shapeSvg, splitHome, statusChip, trialMeter, trialStatus, STOCK_COVERS, organizerInitials } from "/assets/club-words.js?v=faa9a64a58";
import { askUpgrade } from "/assets/upgrade-dialog.js?v=226eb7e796";
import { coverInto } from "/assets/cover.js?v=2aaf1a8688";
import { confirmClubDelete, confirmDelete, confirmLeave } from "/assets/drive-delete.js?v=18e64c0c07";
import { CLUB_WORDS, clubShare } from "/assets/drive-words.js?v=449171fdf9";
import { shareSheet } from "/assets/share-unit.js?v=650f92a055";
import { organizersBox } from "/assets/club-organizers.js?v=6410afab17";
import { membersBox } from "/assets/club-members.js?v=5797c31bbd";
import { libraryBox } from "/assets/club-library.js?v=b1d15a1ebb";
import { FINISH_SETUP, unfinished } from "/assets/who-words.js?v=898f216c89";
import { hideIntro, showIntro } from "/assets/club-intro.js?v=b2ef2505af";
import { forgetWho } from "/assets/who.js?v=814f91f535";
import { BY_TIER, PLANS } from "/assets/plans.js?v=b09e29c7f1";
import { listMatch, loadDirectory, wireNames } from "/assets/club-names.js?v=72347666d4";
import { applyLook, coverOf, coverYOf, logoInto } from "/assets/club-look.js?v=deaa5677d5";
import { drawColor, drawCover, drawCoverPosition, drawLogo, drawPreview, picker } from "/assets/club-look-edit.js?v=8c315fc1ba";
import { payingEntry, tidyReturn } from "/assets/club-checkout.js?v=13a12b323e";
import { checkoutOff, clubPreview, payClub as payShared } from "/assets/club-pay.js?v=8c669f0ed6";
import { count, from as eventsFrom } from "/assets/site-events.js?v=a350325606";

const status = (text) => { $("cp-status").textContent = text || ""; $("cp-status").hidden = !text; };
const isOwner = (o) => (typeof o?.owner === "boolean" ? o.owner : o?.role === "admin");
const onPlan = (o) => BY_TIER[o?.tier]?.for === "organizers";
const CLUB_TIERS = [...PLANS.filter((p) => p.for === "organizers").map((p) => p.tier), "group"];

let orgs = [];
let org = null;
const box = organizersBox("v-orgz", () => org, { avatars: organizerInitials, onData: (members, cap) => {
  organizers = members.length;
  orgCap = cap?.limit ?? orgCap;
  // Their initials in circles, not their emails (Chris via Product, 11/26);
  // with no name, the address's first letter (E1-10).
  $("v-avs").replaceChildren(...members.slice(0, 6).map((m) => el("i", "", organizerInitials(m))));
  meta();
  stage();
} });
let orgCap = 5; // the plan's organizers, once org_members says
// Members, and Routes once it has one, only once the club has a drive (E1-9).
const members = membersBox(() => org, { gate: () => driveCount > 0 });
// From the Library once the club has a drive, its tour book to start when it has no routes (Chris, 12/01).
/// The club's past drives, for Past Drives (each with its first day).
let pastDrives = [];
const library = libraryBox(() => org, { miles: () => miles(), gate: () => driveCount > 0, past: () => pastDrives, sheet: () => $("v-club-sheet") });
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

/// An invite's words by its role (0143): organizers organize, members join
/// (Chris's join line, 11/26).
export const JOIN_LINE = "See the club's drives and routes. Add and view your photos to the drive's album.";
export function inviteWords(role, club, inviter = null) {
  const member = role === "member";
  const verb = member ? "join" : "organize";
  return {
    heading: inviter ? `${inviter} invited you to ${verb} ${club}` : `You're invited to ${verb} ${club}`,
    signedOut: member ? `Sign in or sign up to join ${club} on Carve.` : `Sign in or sign up to accept the invitation to be an organizer for ${club}.`,
    line: member ? JOIN_LINE : "Organizers plan the club's drives on the web and share one link for each day.",
    declined: `You declined the invitation to ${verb} ${club}`,
    joined: `You joined ${club}`,
    joinedLine: "Open Carve on your phone to see the club's drives and routes.",
  };
}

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
  // Accepting: a profile first, so the club never shows them blank (Product, 11/30).
  if (accept) await ensureProfile().catch(() => false);
  try {
    answer = await inviteSend({ action: "answer", accept, ...(token ? { token } : { org_id: orgId }) });
  } catch (failure) {
    return { said: failure.message };
  }
  if (answer?.org_id) return { org: answer.org_id, accepted: !!answer.accepted || !!answer.already, name: answer.name, role: answer.role || "organizer" };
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
  const w = inviteWords(answer?.role, club);
  $("o-invite-h").textContent = w.heading;
  $("o-invite-line").textContent = w.signedOut;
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
  const w = inviteWords(answer?.role, club, answer?.inviter);
  $("o-invite-h").textContent = w.heading;
  $("o-invite-line").textContent = w.line;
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
    if (accept && r.role !== "member") {
      forgetWho(); // a new club for the bar's menus
      location.replace(`/club/?org=${encodeURIComponent(r.org)}`);
      return;
    }
    $("o-invite-answer").hidden = $("o-invite-for").hidden = $("o-invite-switch").hidden = true;
    // A member's club is in the app (the Club tab); the web's club page is the organizers'.
    $("o-invite-line").hidden = !accept;
    $("o-invite-line").textContent = accept ? w.joinedLine : "";
    $("o-invite-h").textContent = accept ? w.joined : w.declined;
    said(accept ? "" : "We've let the organizer know.");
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
    const iw = inviteWords(inv.role, inv.name, inv.inviter);
    const words = el("p", "", iw.heading);
    const accept = el("button", "go", "Accept");
    const decline = el("button", "go ghost", "Decline");
    accept.type = decline.type = "button";
    const said = el("p", "cv-invite-said");
    const go = async (yes) => {
      accept.disabled = decline.disabled = true;
      const r = await answerInvite(yes, { orgId: inv.org_id });
      if (r.said) { accept.disabled = decline.disabled = false; said.textContent = r.said; return; }
      if (yes && r.role !== "member") { forgetWho(); location.replace(`/club/?org=${encodeURIComponent(r.org)}`); return; }
      row.replaceChildren(el("p", "", yes ? `${iw.joined}. ${iw.joinedLine}` : `${iw.declined}.`));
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
    // Opened from the app: the club on its plan, back to the app's Club home.
    const paid = new URLSearchParams(location.search).get("org");
    if (paid && onPlan(orgs.find((o) => o.id === paid)) && backToApp(paid)) return;
  }
  await load();
  showMyInvites();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/// Opened from the app's Club tab (?app=1; App Dev and Product, 12/01): the
/// club start's end goes back to the app, carve://club/started?org=<id>,
/// which the app's overlay (ASWebAuthenticationSession, Chrome's Auth Tab)
/// takes quietly and closes on. club/index.html's first script keeps the
/// flag for this tab (sessionStorage), through sign-in and Stripe's return.
/// A normal browser: no flag, the club's home as before.
const APP_FLAG = "carve.club.from-app";
const fromApp = () => { try { return sessionStorage.getItem(APP_FLAG) === "1"; } catch { return false; } };
function backToApp(id) {
  if (!id || !fromApp()) return false;
  try { sessionStorage.removeItem(APP_FLAG); } catch {}
  location.href = `carve://club/started?org=${encodeURIComponent(id)}`;
  return true;
}

/// "Finishing your payment…" and nothing to press while Stripe's word
/// reaches the club (the webhook, usually seconds); done once it's on its
/// plan. After a minute org-billing asks Stripe: a plan there, the wait goes
/// on, said; none (nothing was paid), the page as it is, ?paid off.
async function settlePaid() {
  const want = new URLSearchParams(location.search).get("org");
  for (const v of ["v-start", "v-home"]) $(v).hidden = true;
  dash(true);
  status("Finishing your payment…");
  const ready = async () => {
    try { orgs = await myOrgs(); } catch { return false; }
    return !want || onPlan(orgs.find((o) => o.id === want));
  };
  // On its plan: the bar and the next page ask again (who.js), no sign-out needed.
  // Counted once per paid return in this tab (a reload of ?paid isn't a second payment).
  const done = () => {
    try {
      if (!new URLSearchParams(location.search).has("paid") || sessionStorage.getItem("carve.checkout.counted") === want) return;
      sessionStorage.setItem("carve.checkout.counted", want || "");
    } catch {}
    count("Checkout Completed", { plan: "club", from: eventsFrom() });
  };
  for (const end = Date.now() + 60000; Date.now() < end; await sleep(1500)) if (await ready()) { done(); return forgetWho(); }
  const s = await billing({ action: "status", org_id: want }).catch(() => undefined);
  if (s && !s.plan) {
    try { history.replaceState(null, "", `/club/?org=${encodeURIComponent(want)}`); } catch {}
    return;
  }
  status("Stripe has your payment. Your club will be ready here in a minute or two.");
  while (!(await ready())) await sleep(5000);
  done();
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
  // A club on a plan has its home, and so does one on its free drive (to
  // make, ahead or done; 0156); otherwise, start one (or start its plan).
  const home = !!org && (onPlan(org) || onFreeDrive(org));
  const login = new URLSearchParams(location.search).has("login");
  // No club at all, and not here to add one or after Log in: For Clubs first. Opened from the app's
  // Start a club (?app=1): straight to Start a club, signed in by the hand-off (Chris 12/02, via App Dev).
  if (!org && !adding && !login && !fromApp() && !introSeen) {
    introSeen = true;
    $("v-start").hidden = true;
    $("v-home").hidden = true;
    dash(false);
    return showIntro({ start: () => { hideIntro(); dash(true, true); $("v-start").hidden = false; renderStart(); $("v-start").scrollIntoView?.({ block: "start" }); } });
  }
  // Logged in from For Clubs with no club: O1, saying so (F1).
  $("v-login-note").hidden = !(login && !org);
  // Back from Checkout, the plan on: the club's home (Chris, 11/27: no
  // separate Welcome page; E2E 11/30, E1-6: no "is ready" line). The
  // address loses ?paid.
  if (home && new URLSearchParams(location.search).has("paid")) try { history.replaceState(null, "", `/club/?org=${encodeURIComponent(org.id)}`); } catch {}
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
  // Start Club asked for from Plan a drive (a second drive, the free drive's limits).
  if (new URLSearchParams(location.search).has("startclub")) {
    try { history.replaceState(null, "", `/club/?org=${encodeURIComponent(org.id)}`); } catch {}
    // Settings' Start Club asks at any point before a plan; Plan a drive only once the free drive is made.
    if (!onPlan(org)) upgradeNow();
  }
  // Straight to Start Club's checkout (?pay; the app's upgrade sheet's Upgrade, Chris 12/01): the
  // owner's checkout at once, paying ends as any club start (carve://club/started from the app);
  // another organizer, the dialog saying to ask the owner.
  if (new URLSearchParams(location.search).has("pay")) {
    try { history.replaceState(null, "", `/club/?org=${encodeURIComponent(org.id)}`); } catch {}
    if (!onPlan(org)) checkoutOff().then((off) => { if (isOwner(org) && !off) payNow(); else upgradeNow(); });
  }
}

// ── What Club home shows (Product's E1 spec, Chris's E2E 11/30: E1-7 to E1-9) ──

/// Before the first drive: planning it (#v-empty) and the plan panel, nothing
/// else. With a drive: the drives, Routes once it has one, Organizers and
/// Members. First steps and Get the app are gone from this page; each
/// drive's own steps are its page's "Before the drive".
function stage() {
  const any = driveCount > 0;
  $("v-orgz-box").hidden = !any;
  members.show();
  library.show();
  // Only you so far: how to add organizers, no circles; with more, their circles.
  const one = organizers === 1;
  $("v-orgz-one").hidden = !one;
  $("v-avs").hidden = one;
  if (one) $("v-orgz-line").textContent = organizersLine(organizers, orgCap);
}

// ── Start a club (O1) ──

function renderStart() {
  // A club made already, with no plan yet (Checkout left): its name stays.
  if (org && !$("v-name").value) $("v-name").value = org.name;
  // Finishing setup: the look it has; the list match asked again at Next.
  look = org ? { logo_url: org.logo_url || null, cover_url: org.cover_url || null, cover_y: org.cover_y ?? null, color: org.color || null } : { logo_url: null, cover_url: null, cover_y: null, color: null };
  link = org?.club_id ? { club_id: org.club_id, region_id: org.region_id || null, club_name: org.club_name || null, region_name: org.region_name || null, logo_url: org.logo_url || null, color: org.color || null } : null;
  step = 1;
  for (const k of [1, 2, 3, 4]) $(`v-step-${k}`).hidden = k !== 1;
  [...$("v-prog").children].forEach((i, k) => i.classList.toggle("on", k < 1));
  // …and its owner can delete it (Chris, 11/25 night), quietly, under the terms.
  $("v-delete").hidden = !(org && org.owner === true && unfinished(org, CLUB_TIERS));
  nameTyped();
  $("v-email-box").hidden = !askEmail();
  $("v-start-changed").hidden = true;
  setTimeout(() => $("v-name").focus({ preventScroll: true }), 0);
  // The free first drive (0156): a new club is made with no card, unless
  // this account's other clubs had a plan or a free drive (then Start Club,
  // charged today); a club made already that has none starts its plan.
  const others = orgs.filter((o) => o.id !== org?.id && o.role !== "member");
  free = org ? onFreeDrive(org) : !others.some((o) => o.had_plan || onPlan(o) || ["planned", "done"].includes(o.free_drive_state));
  showTerms({ free });
  if (org && !free) preview().then((answer) => answer && showTerms({ free, ...answer })).catch(() => {});
  // Individual bought in a store (apex_mine's store, 0064; never a club's
  // grant): Club covers it, and it's cancelled in the store (board O1, v45).
  rpc("apex_mine").then((a) => { $("v-individual").hidden = a?.store !== true; }).catch(() => {});
}

/// What the page says beside the button: a new club's free first drive (no
/// card), or Start Club with the card step's terms (Legal 2a), from
/// org-billing's preview once it answers.
let free = true;
function showTerms({ free: isFree, terms, amount }) {
  // The price from plans.js, so a price change follows the runbook in one place; org-billing's when it says.
  const cents = Number.isFinite(amount) ? amount : Number.isFinite(BY_TIER.club?.year) ? Math.round(BY_TIER.club.year * 100) : null;
  // The header: one paragraph, its first sentence bold (Product, E1-1).
  const head = startHead(isFree, cents !== null ? priceText(cents / 100) : "");
  $("v-trial-note").textContent = head.lead;
  $("v-head-rest").textContent = head.rest;
  $("v-start-go").textContent = isFree ? FREE_DRIVE_WORDS.startGo : FREE_DRIVE_WORDS.startClub;
  $("v-terms").hidden = isFree;
  $("v-terms").textContent = isFree ? "" : terms || (cents !== null ? clubTerms(cents) : "");
  // Opened from the app with the checkout off (0188): no price, no terms, no Start Club; the line instead.
  if (!isFree) checkoutOff().then((off) => {
    if (!off) return;
    $("v-trial-note").textContent = UPGRADE_WORDS.needsClub;
    $("v-head-rest").textContent = "";
    $("v-terms").hidden = true;
    $("v-start-go").hidden = true;
  });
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

/// An account with no email of its own (0214: a stand-in reads as none): the
/// club's contact is asked for in step 1 (Product 12/09, Legal N-6).
const askEmail = () => !org && !sessionEmail();
const EMAIL_WORDS = { empty: "Add an email address first.", bad: "That email doesn't look right." };
/// The email typed, or why it won't do (said, and focused).
function typedEmail() {
  const v = $("v-email").value.trim();
  const why = !v ? EMAIL_WORDS.empty : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || /\.invalid$/i.test(v) ? EMAIL_WORDS.bad : null;
  if (!why) return v;
  $("v-start-said").textContent = why;
  $("v-start-said").classList.add("err");
  $("v-email").focus({ preventScroll: true });
  return null;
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
let look = { logo_url: null, cover_url: null, cover_y: null, color: null };
/// The list entry the name is (club, region, logo, color), once Next asks.
let link = null;
let dirAsked = null;
const directory = () => (dirAsked ??= loadDirectory(select).catch((e) => { dirAsked = null; throw e; }));
const sayStart = (t) => { $("v-start-said").textContent = t; $("v-start-said").classList.remove("err"); };
/// A photo uploading and being checked (Chris, 11/27): the step's buttons wait.
let uploading = false;
function holdStep(on) {
  uploading = on;
  for (const b of $("v-start-form").querySelectorAll(".o1-foot button")) {
    if (on) { b.dataset.held = b.disabled ? "off" : "on"; b.disabled = true; }
    else if (b.dataset.held) { b.disabled = b.dataset.held === "off"; delete b.dataset.held; }
  }
}
const pickLook = picker($("v-look-file"), sayStart, holdStep);

/// A step of four: the progress, the step's choices, its heading focused.
async function goStep(n) {
  if (uploading || (n > 1 && !$("v-name").value.trim())) return;
  if (n === 2 && step === 1) {
    if (askEmail() && !typedEmail()) return;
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
  // The color chosen paints the steps as it will the club's pages (Chris,
  // 11/27: every button, not only some).
  applyLook({ color: look.color });
  const name = $("v-name").value.trim();
  const preview = { name, club_name: link?.region_id ? link.club_name : null, region_name: link?.region_id ? link.region_name : null };
  if (step === 2) drawLogo($("v-logo-opts"), look, { name, listLogo: link?.logo_url, uploaded: look.uploadedLogo, pick: pickLook, change: drawStep });
  if (step === 3) {
    drawCover($("v-covers"), look, { uploaded: look.uploadedCover, pick: pickLook, change: drawStep });
    drawCoverPosition($("v-cover-pos"), look, { change: () => {} });
  }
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
  // Where the cover sits, on a server with 0149 (orgs_mine says cover_y).
  if ("cover_y" in org) patch.cover_y = look.cover_url && Number.isFinite(look.cover_y) ? look.cover_y : null;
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
  const lk = { logo_url: org.logo_url || null, cover_url: org.cover_url || null, cover_y: org.cover_y ?? null, color: org.color || null };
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
  // A cover of its own (not Carve's stock nor a route photo): "Your upload", picked (QA, 11/27).
  if (lk.cover_url && !STOCK_COVERS.some((c) => c.url === lk.cover_url) && !photos.includes(lk.cover_url)) lk.uploadedCover = lk.cover_url;
  // redraw: false from the position frame, so it keeps the focus between arrow keys.
  const save = async ({ redraw = true } = {}) => {
    if (redraw) draw();
    said("Saving…");
    try {
      const patch = { logo_url: lk.logo_url, cover_url: lk.cover_url, color: lk.color };
      if ("cover_y" in org) patch.cover_y = lk.cover_url && Number.isFinite(lk.cover_y) ? lk.cover_y : null;
      org = { ...org, ...(await rpc("org_update", { p_org_id: org.id, p_patch: patch })) };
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
    drawCoverPosition($("v-c-pos"), lk, { change: () => save({ redraw: false }) });
  };
  $("v-custom-h").textContent = `${clubTitle(org).name}'s look`;
  draw();
}

/// org-billing's word on this club's Checkout: {trial, terms, amount, …}.
const preview = () => clubPreview(org);

/// Start a club (the last step): made, with its look, then its home and
/// Welcome when its first drive is free (no card, 0156); otherwise Start
/// Club's Checkout.
async function startClub() {
  const say = (t, err = false) => { $("v-start-said").textContent = t; $("v-start-said").classList.toggle("err", err); };
  $("v-start-changed").hidden = true;
  const name = $("v-name").value.trim();
  if (!name) return say("Add your club's name.");
  // A new club's contact: the account's email, or the one asked for.
  const contact = org ? null : askEmail() ? typedEmail() : sessionEmail();
  if (!org && !contact) return;
  if (!free && (await checkoutOff())) return say(UPGRADE_WORDS.needsClub);
  $("v-start-go").disabled = true;
  say(free ? "Making your club…" : "Opening checkout…");
  try {
    // One club per name typed; Checkout cancelled and tried again keeps it.
    if (!org) {
      // A profile first, so its organizer never shows blank (Product, 11/30).
      await ensureProfile().catch(() => false);
      // A list match links the club and its region (Chris via Product, 11/26).
      org = await rpc("org_create", { p_kind: link?.club_id ? "club" : "group", p_name: name, p_contact_email: contact, p_club_id: link?.club_id || null, p_region_id: link?.region_id || null });
      history.replaceState(null, "", `/club/?org=${org.id}`);
      count("Club Started", { from: eventsFrom() });
    } else if (org.name !== name) {
      org = { ...org, ...(await rpc("org_update", { p_org_id: org.id, p_patch: { name } })) };
    }
    await saveLook();
    if (onFreeDrive(org)) {
      // Its first drive is free: its home, as after Checkout (no Welcome
      // page since 11/27), from the top (Chris, E2E 11/30: E1-4; Start a
      // club was scrolled down to its last step).
      forgetWho();
      say("");
      // Opened from the app: the club made, back to the app's Club home.
      if (backToApp(org.id)) return;
      await load(org.id);
      return window.scrollTo(0, 0);
    }
    // None for this club after all (the server's word): Start Club, as said.
    if (free) { free = false; showTerms({ free }); }
    if (await checkoutOff()) { say(UPGRADE_WORDS.needsClub); $("v-start-go").disabled = false; return; }
    await payClub({ from: $("v-start-go"), onBack: () => nameTyped() });
    say("");
  } catch (failure) {
    say(failure.message, true);
    $("v-start-go").disabled = false;
  }
}

/// Start Club's Checkout on this page (club-pay.js, shared with the drive form).
const payClub = ({ from, onBack = () => {} }) => payShared({ org, from, onBack });

/// Keep planning drives (Chris 12/01, option B): a club with no plan whose
/// free drive is made asks for Club in a dialog (upgrade-dialog.js), in
/// place of the inline Start Club box; Upgrade opens Start Club's checkout.
const needsClub = () => !!org && !onPlan(org) && org.free_drive_state !== "open";
function upgradeNow() {
  // Only the club's owner can pay (org-billing's not_owner): another organizer is told to ask them.
  return checkoutOff().then((off) => askUpgrade({ owner: isOwner(org), off, from: eventsFrom(), upgrade: () => payNow() }));
}
const payNow = () => payClub({ from: $("v-new"), onBack: () => {} }).catch((failure) => status(failure.message));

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
  $("v-band").style.setProperty("--cover-y", coverYOf(org));
  $("v-customize").setAttribute("href", `/club/?org=${encodeURIComponent(org.id)}&customize`);
  $("v-orgz-manage").setAttribute("href", `/club/settings/?org=${encodeURIComponent(org.id)}`);
  organizers = null;
  driveCount = null;
  upcomingCount = null;
  meta();
  // The trial's quiet meter from orgs_mine at once; billing's word when it
  // has one. No plan: its free drive's line, and Start Club once it's done.
  const paid = onPlan(org);
  if (paid) trialPanel(plan, trialStatus(org));
  else {
    const f = freeDrivePanel(org);
    $("v-eyebrow").textContent = f.label;
    $("v-meter").hidden = true;
    // After the free drive, its line in the panel (spec §7, back with the
    // dialog, DevOps 12/01): "<drive> was your free drive. Start Club to plan
    // your next one." and Start Club, opening Keep planning drives.
    $("v-trial-line").textContent = f.text || f.done;
    $("v-trial-line").hidden = !(f.text || f.done);
    $("v-free-start").hidden = !f.done;
  }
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
  if (paid && isOwner(org)) billing({ action: "status", org_id: org.id }).then((s) => { if (s?.trial_ends_at || s?.renews_at) trialPanel(plan, s); }).catch(() => {});
  loadDrives();
  box.load();
  members.load();
  library.load();
  clubMore();
}

/// ··· Share club and Leave <club> (Chris, 11/30): clubs_mine (0160) has the
/// club's link and whether this is its last organizer (no Leave then); on
/// a server before it, no ···.
let clubLinks = null;
async function clubMore() {
  // Customize is in it (Chris, 12/01), so ··· is always there; Share club
  // and Leave once the club's link is known.
  $("v-club-more-box").hidden = false;
  $("v-club-share").hidden = true;
  $("v-club-leave").hidden = true;
  const at = org.id;
  const mine = await rpc("clubs_mine").catch(() => null);
  if (org?.id !== at) return;
  clubLinks = Array.isArray(mine) ? mine.find((c) => c.id === at && c.share_token) || null : null;
  if (!clubLinks) return;
  const name = clubTitle(org).name;
  $("v-club-share").hidden = false;
  $("v-club-leave").textContent = CLUB_WORDS.leave(name);
  $("v-club-leave").hidden = clubLinks.last_organizer !== false;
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
  $("v-free-start").hidden = true;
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
  stage();
  const none = !driveCount;
  $("v-empty").hidden = !none;
  // One Plan a drive: the empty state's, not the band's too (QA, 11/11).
  $("v-new").hidden = none;
  $("v-up").hidden = none;
  const [next, ...later] = upcoming;
  $("v-next").hidden = !next;
  $("v-next-h").hidden = !next;
  $("v-later-h").hidden = !later.length;
  $("v-up-none").hidden = !!next;
  // The next drive's days with their times, and every row's routes (the
  // first few), at once.
  // Past drives are Past Drives' cards (Chris via DevOps, 12/01), newest first.
  pastDrives = past.map((d) => ({ ...d, first_day: (d.days || []).map((x) => x.date).filter(Boolean).sort()[0] || null }))
    .sort((a, b) => String(b.first_day || "").localeCompare(String(a.first_day || "")));
  library.show();
  const rows = later;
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
/// name, when, the stat strip, a day still to plan, Plan Day N and Open.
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
  // Chris, 12/01: no pill, no progress bar; a day still without a route in one plain line.
  const left = c.progress.text ? el("p", "cd-left", c.progress.text) : null;
  const acts = el("div", "cd-acts");
  for (const a of c.acts) {
    const b = el("a", a.primary ? "go" : "go ghost", a.text);
    if (a.kind === "plan") b.href = `/plan/?drive=${encodeURIComponent(d.id)}&day=${a.day}`;
    else {
      // Open: the drive's page (one link for every day), the tools page till its link is known.
      b.href = `/club/drive/?id=${encodeURIComponent(d.id)}`;
      rpc("club_drive", { p_drive_id: d.id }).then((f) => { if (f?.share_token) b.href = `/drive/${encodeURIComponent(f.share_token)}`; }).catch(() => {});
    }
    acts.append(b);
  }
  body.append(calendar(d.days), name, el("p", "cd-when", c.when));
  if (c.count.length) body.append(count);
  if (left) body.append(left);
  body.append(acts);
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
  // No status pill (Chris, 12/01); a day still without a route said in one plain line, coming drives only.
  const ds = d.days || [];
  const open = chip.tone === "done" ? -1 : ds.findIndex((x) => !x.routed);
  if (open >= 0) words.append(el("small", "v-left", ds.length > 1 ? `Day ${open + 1} needs a route` : "Needs a route"));
  a.append(thumb, calendar(d.days, true), words);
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
  // Duplicate is another drive: with the free drive made and no plan, Keep planning drives (Chris 12/01).
  copy.addEventListener("click", (e) => { if (!needsClub()) return; e.preventDefault(); closeMenus(); upgradeNow(); });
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

function wireClubMore() {
  const menu = (open) => { $("v-club-menu").hidden = !open; $("v-club-more").setAttribute("aria-expanded", String(open)); };
  $("v-club-more").addEventListener("click", (e) => { e.stopPropagation(); const open = $("v-club-menu").hidden; closeMenus(); menu(open); });
  document.addEventListener("click", (e) => { if (!e.target.closest("#v-club-more-box")) menu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
  $("v-club-share").addEventListener("click", () => { menu(false); shareSheet($("v-club-sheet"), clubShare(clubTitle(org).name, clubLinks.share_token)); });
  $("v-club-leave").addEventListener("click", async () => {
    menu(false);
    if (await confirmLeave(clubTitle(org).name, () => rpc("club_leave", { p_org_id: org.id }), { organizer: true })) {
      count("Club Left", { role: "organizer" });
      forgetWho(); // the bar's My Clubs ▾ without it (Chris 12/08: it stayed after leaving)
      location.replace("/club/");
    }
  });
}

function wire() {
  wireClubMore();
  // No plan, its free drive made: another drive asks for Club (0156).
  $("v-free-start").addEventListener("click", () => upgradeNow());
  for (const id of ["v-new", "v-empty-new"]) {
    $(id).addEventListener("click", (e) => {
      if (!needsClub()) return;
      e.preventDefault();
      upgradeNow();
    });
  }

  $("v-start-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (step < 4) { if (!$(`v-next-${step}`).disabled) goStep(step + 1); return; }
    if (!$("v-start-go").disabled) startClub();
  });
  $("v-delete").addEventListener("click", deleteClub);
  $("v-name").addEventListener("input", nameTyped);
  // Names from the club directory as it's typed (Chris via Product, 11/13).
  wireNames($("v-name"), $("v-names"), directory);
  // Start a club's steps (11/26): Next, Back, and Enter on the name as Next.
  for (const n of [1, 2, 3]) $(`v-next-${n}`).addEventListener("click", () => goStep(n + 1));
  for (const b of document.querySelectorAll(".o1-back")) b.addEventListener("click", () => goStep(Number(b.dataset.back)));
  $("v-customize").addEventListener("click", (e) => { e.preventDefault(); $("v-club-menu").hidden = true; history.pushState(null, "", `/club/?org=${encodeURIComponent(org.id)}&customize`); load(org.id); });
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
