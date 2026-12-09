// carve.run/club/settings/, club v2 (the wires' O2c): the club's name,
// its organizers, and the plan and billing moved here from Club home.
// Update card, Invoices and Cancel plan open Stripe's billing portal
// (org-billing). One plan (Chris, 11/10 afternoon): no Change plan, so
// Cancel plan is the only change. Billing is the owner's alone.

import { $, billing, myOrgs, rpc, signedIn } from "/assets/club-api.js?v=ed05725443";
import { organizersBox } from "/assets/club-organizers.js?v=6410afab17";
import { applyLook } from "/assets/club-look.js?v=deaa5677d5";
import { FREE_DRIVE_WORDS, billingLine, freeDrivePanel, onFreeDrive, trialStatus } from "/assets/club-words.js?v=faa9a64a58";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { clubDeleteWords } from "/assets/club-words.js?v=faa9a64a58";
import { confirmClubDelete } from "/assets/drive-delete.js?v=18e64c0c07";
import { forgetWho } from "/assets/who.js?v=814f91f535";

const status = (text) => { $("cp-status").textContent = text || ""; $("cp-status").hidden = !text; };
const isOwner = (o) => (typeof o?.owner === "boolean" ? o.owner : o?.role === "admin");

let org = null;
let plan = null; // org-billing's status

async function start() {
  // Signed in by the app's hand-off first, when there's one (this page's head; App Dev 12/09).
  await (window.carveHandoffDone || null);
  if (!(await signedIn())) {
    status("");
    $("o-signin").hidden = false;
    $("o-signin-go").addEventListener("click", () => window.carveSignIn?.({ returnTo: location.pathname + location.search }));
    return;
  }
  let orgs;
  try {
    orgs = await myOrgs();
  } catch (failure) {
    return status(failure.message);
  }
  const want = new URLSearchParams(location.search).get("org");
  org = orgs.find((o) => o.id === want) || orgs[0] || null;
  if (!org) return status("You don't organize a club yet.");
  status("");
  // The club's color here too (Chris, 11/26: its pages, the header too).
  applyLook(org);
  $("s-page").hidden = false;
  $("s-back").textContent = `‹ ${org.name}`;
  $("s-back").setAttribute("href", `/club/?org=${encodeURIComponent(org.id)}`);
  $("s-name").value = org.name;
  showContact();
  organizersBox("s-orgz", () => org, { removable: true }).load();
  wire();
  renderPlan();
  if (isOwner(org) && BY_TIER[org.tier]?.for === "organizers") {
    billing({ action: "status", org_id: org.id }).then((s) => { plan = s; renderPlan(); }).catch(() => {});
  }
}

function renderPlan() {
  const p = BY_TIER[org.tier];
  const on = p?.for === "organizers";
  const owner = isOwner(org);
  // No plan: its free drive (0156), and Start Club any time.
  const free = !on && onFreeDrive(org) ? freeDrivePanel(org) : null;
  $("s-plan-name").textContent = on ? `${p.name} · ${p.price}` : free ? FREE_DRIVE_WORDS.eyebrow : "No plan yet";
  // Billing's word, else the trial orgs_mine knows (a trial without Stripe).
  $("s-plan-line").textContent = on ? billingLine(plan?.trial_ends_at || plan?.renews_at ? plan : trialStatus(org)) : free ? free.text || free.done : "";
  $("s-start").hidden = on || !owner;
  $("s-start").setAttribute("href", `/club/?org=${encodeURIComponent(org.id)}&startclub`);
  $("s-billing").hidden = !on || !owner;
  $("s-cancel").hidden = !on || !owner || !!plan?.cancel_at_period_end;
  $("s-not-owner").hidden = owner;
  // Delete this club: the owner's, never on a plan (org-billing refuses one that had a plan or a trial), and no drives.
  const plain = !on && !org.trial_ends_at && !org.had_plan;
  $("s-delete").hidden = true;
  if (owner && plain) rpc("org_drives", { p_org_id: org.id }).then((d) => { $("s-delete").hidden = !(Array.isArray(d) && d.length === 0); }).catch(() => {});
  $("s-not-owner").textContent = "Only the club's owner can change the plan and billing.";
}

async function portal(button) {
  button.disabled = true;
  $("s-plan-said").textContent = "Opening Stripe…";
  try {
    const { url } = await billing({ action: "portal", org_id: org.id });
    location.href = url;
  } catch (failure) {
    $("s-plan-said").textContent = failure.message;
    button.disabled = false;
  }
}

// ── The club's contact (N-7, 0216; Product 12/09) ──
export const CONTACT_WORDS = {
  needed: (club) => `${club} needs a contact email. Add one so its receipts reach you.`,
  empty: "Add an email address first.",
  bad: "That email doesn't look right.",
};
/// Its contact; a club with none (its last contact's account went) says so above the field; the bell's
/// #contact opens it there.
function showContact() {
  $("s-contact").value = org.contact_email || "";
  $("s-contact-need").textContent = org.contact_needed ? CONTACT_WORDS.needed(org.name) : "";
  $("s-contact-need").hidden = !org.contact_needed;
  // The bell's #contact, or the apps' ?section=contact (their hand-off owns the fragment; as route-visibility).
  if (location.hash === "#contact" || new URLSearchParams(location.search).get("section") === "contact") setTimeout(() => { $("contact").scrollIntoView({ block: "center" }); $("s-contact").focus({ preventScroll: true }); }, 0);
}

function wire() {
  $("s-save").addEventListener("click", async () => {
    const name = $("s-name").value.trim();
    if (!name) return ($("s-club-said").textContent = "Add the name.");
    const contact = $("s-contact").value.trim();
    // An email always (none refused by Carve too); sent when it changed or the club has none.
    if (!contact) { $("s-contact").focus(); return ($("s-club-said").textContent = CONTACT_WORDS.empty); }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact) || /\.invalid$/i.test(contact)) { $("s-contact").focus(); return ($("s-club-said").textContent = CONTACT_WORDS.bad); }
    const patch = { name, ...(org.contact_needed || contact.toLowerCase() !== String(org.contact_email || "").toLowerCase() ? { contact_email: contact } : {}) };
    try {
      org = { ...org, ...(await rpc("org_update", { p_org_id: org.id, p_patch: patch })) };
      $("s-back").textContent = `‹ ${org.name}`;
      showContact();
      $("s-club-said").textContent = "Saved.";
    } catch (failure) {
      $("s-club-said").textContent = failure.message;
    }
  });
  for (const id of ["s-card", "s-invoices", "s-cancel"]) $(id).addEventListener("click", () => portal($(id)));
  $("s-delete").addEventListener("click", deleteClub);
}

if (typeof document !== "undefined" && $("s-page")) start();

/// Delete this club (0140; Club home's Start a club had it, 11/25): asked twice, the second saying
/// how many other organizers go with it; then Club home, without the club.
async function deleteClub() {
  const members = await rpc("org_members", { p_org_id: org.id }).catch(() => null);
  const others = (members?.members || []).filter((m) => !m.owner).length;
  const gone = await confirmClubDelete(clubDeleteWords(org.name, 0, others), () => billing({ action: "delete", org_id: org.id }));
  if (!gone) return;
  forgetWho();
  location.href = "/club/";
}
