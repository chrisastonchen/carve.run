// carve.run/club/drive/report/?id=<drive>[&day=<n>]: the pre-drive report
// (O6b; 0101, Chris 11/12: the crew is anyone signed in who drives a day
// link inside the pre-drive window). A day at a time: the crew's reviews
// by road (no names); no stop times (0193, Chris 12/02). Organizers only: the
// server refuses anyone else (not_organizer).

import { $, el, myOrgs, rpc, signedIn } from "/assets/club-api.js?v=ab5108fda2";
import { dayText } from "/assets/club-words.js?v=f1fe19520d";
import { applyLook } from "/assets/club-look.js?v=858994b899";
import { dayReviews, dayTabs } from "/assets/club-report-words.js?v=805c8325f0";

const q = new URLSearchParams(location.search);
const status = (text) => { $("cp-status").textContent = text || ""; $("cp-status").hidden = !text; };

let drive = null; // drive_get
let reviews = []; // drive_prerun_reviews .reviews
// A load that failed (QA, 11/13: a 400 read as "No times yet" and hid a
// server bug): said, with Try again, never shown as an empty report.
let reviewsFailed = false;
let tabs = [];
let day = 1;

async function start() {
  if (!(await signedIn())) {
    status("");
    $("o-signin").hidden = false;
    $("o-signin-go").addEventListener("click", () => window.carveSignIn?.({ returnTo: location.pathname + location.search }));
    return;
  }
  const id = q.get("id");
  if (!id) return status("That report wasn't found.");
  try {
    drive = await rpc("drive_get", { p_drive_id: id });
  } catch (failure) {
    return status(failure.message);
  }
  if (!drive?.prerun) return status("This drive has no pre-drive.");
  // The club's color, the header too, as its other organizer pages (Chris,
  // 11/26). The page reads on without it.
  myOrgs().then((orgs) => applyLook(orgs.find((o) => o.id === drive.org_id) || null)).catch(() => {});
  const r = await loadReviews();
  // Anyone but an organizer: the server's refusal, said once for the page.
  if (r?.code === "not_organizer") return status("Only the club's organizers can see the pre-drive report.");
  const days = drive.days || [];
  tabs = dayTabs(days, drive.prerun.days_with_report || []);
  const asked = Number(q.get("day"));
  day = tabs.some((t) => t.n === asked) ? asked : (drive.prerun.days_with_report || [])[0] || 1;
  status("");
  $("r-page").hidden = false;
  $("r-drive").textContent = drive.name || "";
  $("r-line").textContent = `Pre-drive · ${dayText(drive.prerun.date)}`;
  $("r-back").setAttribute("href", `/club/drive/?id=${encodeURIComponent(drive.id)}`);
  $("r-back").textContent = `‹ ${drive.name || "The drive"}`;
  drawTabs();
  draw();
  wire();
}

/// Each load: null when it came back, else the failure.
async function loadReviews() {
  try {
    const answer = await rpc("drive_prerun_reviews", { p_drive_id: drive.id });
    reviews = Array.isArray(answer?.reviews) ? answer.reviews : [];
    reviewsFailed = false;
    return null;
  } catch (failure) {
    reviewsFailed = true;
    return failure;
  }
}
function drawTabs() {
  $("r-days").hidden = tabs.length < 2;
  $("r-days").replaceChildren(...tabs.map((t) => {
    const b = el("button", "cv-chip", t.label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(t.n === day));
    b.addEventListener("click", () => {
      day = t.n;
      // The day in the address, so a reload keeps it (no history entry).
      history.replaceState(null, "", `?id=${encodeURIComponent(drive.id)}&day=${day}`);
      drawTabs();
      draw();
    });
    return b;
  }));
}

function draw() {
  const dayId = tabs.find((t) => t.n === day)?.id;
  // Reviews.
  const list = reviewsFailed ? [] : dayReviews(reviews, day);
  $("r-reviews-err").hidden = !reviewsFailed;
  $("r-reviews-none").hidden = reviewsFailed || list.length > 0;
  $("r-reviews").replaceChildren(...list.map((r) => {
    const li = el("li", `r-review ${r.tone}`);
    li.append(el("p", "r-by", r.by));
    if (r.earlier) li.append(el("span", "r-earlier", r.earlier));
    li.append(el("b", "r-rating", r.rating));
    for (const road of r.roads) {
      const p = el("p", "r-road");
      p.append(el("span", `r-verdict ${road.good ? "good" : "bad"}`, road.good ? "Good" : "Not good"), el("b", "", road.name));
      if (road.reasons.length) p.append(el("span", "r-why", road.reasons.join(" · ")));
      li.append(p);
    }
    if (r.reasons.length) li.append(el("p", "r-why", r.reasons.join(" · ")));
    if (r.note) li.append(el("p", "r-note", `"${r.note}"`));
    return li;
  }));
}

function wire() {
  for (const [button, load] of [["r-reviews-retry", loadReviews]]) {
    $(button).addEventListener("click", async () => {
      $(button).disabled = true;
      await load();
      $(button).disabled = false;
      draw();
    });
  }

}

start();
