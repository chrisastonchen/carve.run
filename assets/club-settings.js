// carve.run/club/settings/, club v2 (the wires' O2c): the club's name,
// its organizers, and the plan and billing moved here from Club home.
// Update card, Invoices and Cancel plan open Stripe's billing portal
// (org-billing). One plan (Chris, 11/10 afternoon): no Change plan, so
// Cancel plan is the only change. Billing is the owner's alone.

import { $, billing, myOrgs, rpc, signedIn } from "/assets/club-api.js?v=ab5108fda2";
import { organizersBox } from "/assets/club-organizers.js?v=02d9e595e6";
import { applyLook } from "/assets/club-look.js?v=9d65adf566";
import { FREE_DRIVE_WORDS, billingLine, freeDrivePanel, onFreeDrive, trialStatus } from "/assets/club-words.js?v=2c43af3238";
import { BY_TIER } from "/assets/plans.js?v=eef8e362d6";

const status = (text) => { $("cp-status").textContent = text || ""; $("cp-status").hidden = !text; };
const isOwner = (o) => (typeof o?.owner === "boolean" ? o.owner : o?.role === "admin");

let org = null;
let plan = null; // org-billing's status

async function start() {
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

function wire() {
  $("s-save").addEventListener("click", async () => {
    const name = $("s-name").value.trim();
    if (!name) return ($("s-club-said").textContent = "Add the name.");
    try {
      org = { ...org, ...(await rpc("org_update", { p_org_id: org.id, p_patch: { name } })) };
      $("s-back").textContent = `‹ ${org.name}`;
      $("s-club-said").textContent = "Saved.";
    } catch (failure) {
      $("s-club-said").textContent = failure.message;
    }
  });
  for (const id of ["s-card", "s-invoices", "s-cancel"]) $(id).addEventListener("click", () => portal($(id)));
}

if (typeof document !== "undefined" && $("s-page")) start();
