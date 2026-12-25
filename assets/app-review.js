// Leave a Review (mockups ReviewRate, ReviewReasons, ReviewRoads, ReviewDone
// and the phone's): the app's ReviewFlowView as a window over the drive page,
// full screen on a phone. How was the drive? → What stood out? → Rate the
// roads → Thanks. The rating is saved as it's given, the rest as each step is
// left, so Skip, Back and Close keep what was given.
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { list, REASONS } from "/assets/app-cards.js?v=5e60585eac";
import { line } from "/assets/app-data.js?v=e7a0bda6f4";
import { openWindow, toast } from "/assets/app-window.js?v=566a3b8cff";
import { linkRpc, select, sessionUserId } from "/assets/club-api.js?v=7bd1db9778";
import { dayAndPart, driven, driveOf, driveToReview, FOR_ROAD, groups, listOf, onADay, organizersLine, PAST, RATINGS, reviewRow, roadLabel, roadsDriven, shownLine, summary, TITLE, toggled, VERB } from "/assets/app-review-words.js?v=b7628f6979";

const COLUMNS = "route_id,rating,road_reasons,day_reasons,note,roads,driven_at,shown_notice,updated_at";
const FAILED = "Couldn’t save your review. Check your connection and try again.";

/// The signed-in person's own drive and review of a route: { can, drive,
/// existing }. `can`: Leave a Review shows (half of it driven, or finished).
/// `drive`: the one a review is of. The apps keep a drive and its review
/// under the club's route or their own copy of it.
export async function myReview({ id, token }) {
  const me = sessionUserId().toLowerCase();
  if (!me || !id) return { can: false, drive: null, existing: null };
  const copies = await select("routes", `select=id&or=(origin_route_id.eq.${encodeURIComponent(id)}${token ? `,payload->>followsShareToken.eq.${encodeURIComponent(token)}` : ""})`);
  const ids = [...new Set([id, ...copies.map((c) => c.id)].map((x) => String(x).toLowerCase()))].join(",");
  const [drives, reviews] = await Promise.all([
    select("drive_activity", `select=route_id,ended_at,record&route_id=in.(${ids})&order=ended_at.desc&limit=200`),
    select("route_reviews", `select=${COLUMNS}&reviewer=eq.${me}&route_id=in.(${ids})&order=updated_at.desc&limit=1`),
  ]);
  const drive = driveToReview(drives);
  return { can: !!drive, drive: drive || driveOf(drives[0]), existing: reviews[0] || null };
}

/// The account's one review of the route, written whole.
async function put(row) {
  const token = await accessToken().catch(() => null);
  if (!token) throw Object.assign(new Error("Please sign in again."), { plain: true });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/route_reviews?on_conflict=route_id,reviewer`, {
    method: "POST", keepalive: true,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "content-type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(row),
  });
  if (response.status === 401) throw Object.assign(new Error("Please sign in again."), { plain: true });
  if (!response.ok) throw new Error(String(response.status));
}

let styled = null;
function style() {
  return styled ||= new Promise((done) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/assets/app-review.css?v=e2943866a7", onload: done, onerror: done });
    document.head.append(link);
  });
}

// ── The steps' parts ──
const down = (size) => html`<span class="lr-down">${icon("up", size)}</span>`;
const face = (rating, size, filled) => html`<span class="lr-face ${rating}">${rating === "love" ? icon(filled ? "heartf" : "heart", size) : rating === "like" ? icon(filled ? "upf" : "up", size) : filled ? html`<span class="lr-down">${icon("upf", size)}</span>` : down(size)}</span>`;
const pill = (reason, words, on, cls = "") => html`<button type="button" class="lr-pill ${cls}" data-reason="${reason}" aria-pressed="${on ? "true" : "false"}">${words}</button>`;
const round = (name, label, attr) => html`<button type="button" class="circ flat" ${attr} aria-label="${label}">${icon(name, 19)}</button>`;
const top = (n, of) => html`<div class="lr-top">${n > 1 ? round("left", "Back", html`data-back`) : html`<span></span>`}<span class="lr-dots" role="img" aria-label="Step ${n} of ${of}">${Array.from({ length: of }, (_, i) => html`<span${i < n ? html` class="on"` : ""}></span>`)}</span><span class="lr-end">${n > 1 ? html`<button type="button" class="more" data-skip>Skip</button>` : ""}${round("x", "Close", html`data-leave`)}</span></div>`;
const title = (words, cls = "") => html`<h2 class="h1 ${cls}" tabindex="-1">${words}</h2>`;
const main = (words) => html`<p class="dlg-err" role="alert" hidden></p><button type="button" class="btn lr-go" data-next>${words}</button>`;

/// Opens the review.
///   drive     their drive of the route: myReview()'s, or a drive_activity row
///   route     { id, token, name, photo, payload, days: ["2026-11-21"], zone }: the
///             day's route; its payload names the roads. The club drive's days and
///             zone, and the payload, are asked for by `token` when left out
///   existing  their route_reviews row, null for none; asked for when left out
///   rating    "love" | "like" | "dislike", given already (?review=): saved, and
///             the window opens on step 2
///   onSaved   told the review after each save: { rating, road_reasons, … }
let opening = false;
export async function openReview({ drive, route = {}, existing, rating, onSaved } = {}) {
  if (opening || document.querySelector("dialog.lr")) return;
  opening = true;
  try {
    // An earlier review is loaded before anything can be saved over it.
    const [mine, club, row, me] = await Promise.all([
      existing === undefined || !drive ? myReview(route) : null,
      route.days ? null : route.token ? linkRpc("route_drive", { p_share_token: route.token }).catch(() => null) : null,
      route.payload ? null : route.token ? linkRpc("redeem_share_token", { share_token: route.token }).then((r) => r?.[0]).catch(() => null) : null,
      select("profiles", `id=eq.${sessionUserId().toLowerCase()}&select=first_name`).then((r) => r?.[0]).catch(() => null),
      style(),
    ]);
    const mineDrive = !drive ? mine.drive : "ended_at" in drive && "covered" in drive ? drive : driveOf(drive);
    const kept = existing === undefined ? mine.existing : existing;
    if (!mineDrive && !kept) return toast("You can review a drive once you’ve driven it.");
    flow({
      drive: mineDrive, existing: kept, rating, onSaved, hasFirstName: !!me?.first_name?.trim(),
      route: { ...route, name: route.name || row?.name || mineDrive?.name || "", payload: route.payload || row?.payload, days: route.days || club?.days, zone: route.zone || club?.time_zone },
    });
  } catch (failure) {
    toast(failure?.code === "sign_in" ? failure.message : "Couldn’t open your review. Try again.");
  } finally { opening = false; }
}

function flow({ drive, route, existing, rating, onSaved, hasFirstName }) {
  const name = route.name || "this drive";
  const roads = drive ? roadsDriven(route.payload?.turnInstructions, drive.from, drive.to) : [];
  const steps = roads.length ? 3 : 2;
  const organizers = onADay(drive, route.days, route.zone);
  const review = existing ? { ...existing, route_id: existing.route_id || drive?.route_id, driven_at: existing.driven_at || drive?.ended_at, road_reasons: [...(existing.road_reasons || [])], day_reasons: [...(existing.day_reasons || [])], roads: (existing.roads || []).map((r) => ({ ...r, reasons: [...(r.reasons || [])] })), note: existing.note || "" }
    : { route_id: drive?.route_id, rating: null, road_reasons: [], day_reasons: [], note: "", roads: [], driven_at: drive?.ended_at };
  let step = "rate";
  let problem = "";

  // ── Saving, one at a time, the latest last ──
  let sent = existing ? JSON.stringify(reviewRow(review, drive, organizers)) : "";
  let queue = Promise.resolve(true);
  let shut = false;
  const say = (words) => {
    problem = words;
    const box = win.box.querySelector(".dlg-err");
    if (box) { box.textContent = words; box.hidden = !words; }
  };
  const save = () => (queue = queue.then(async () => {
    if (!review.rating) return true;
    const row = reviewRow(review, drive, organizers);
    const now = JSON.stringify(row);
    if (now === sent) { say(""); return true; }
    try { await put(row); } catch (failure) {
      const words = failure.plain ? failure.message : FAILED;
      if (shut) toast(words); else say(words);
      return false;
    }
    sent = now;
    review.shown_notice ||= row.shown_notice;
    say("");
    onSaved?.({ ...review, ...row });
    return true;
  }));

  // ── What each step draws ──
  const roadRow = (road, i) => {
    const mine = review.roads.find((r) => r.name === road.name);
    const button = (verdict, words) => html`<button type="button" class="lr-v ${verdict}" data-verdict="${verdict}" aria-label="${words}: ${road.name}" aria-pressed="${mine?.verdict === verdict ? "true" : "false"}">${verdict === "good" ? icon("up", 19) : down(19)}</button>`;
    return html`<div data-road="${i}"><div class="lr-road"><span class="lr-n">${i + 1}</span><span class="lr-w"><b>${road.name}</b><span>${driven(road.meters)} driven</span></span>${button("bad", "Bad")}${button("good", "Good")}</div>${mine ? html`<div class="lr-pills in">${FOR_ROAD[mine.verdict].map((k) => pill(k, roadLabel(k, mine.verdict), mine.reasons.includes(k), mine.verdict))}</div>` : ""}</div>`;
  };
  const DRAW = {
    rate: () => html`${top(1, steps)}<div class="lr-drive"><span class="lr-pic">${url(route.photo) ? html`<img src="${url(route.photo)}" alt="">` : ""}</span><span class="lr-w"><span>${line(drive ? dayAndPart(drive.ended_at, route.zone) : "", drive && drive.to > drive.from ? driven(drive.to - drive.from) : "")}</span><b>${name}</b></span></div>
${title("How was the drive?", "lr-how")}<div class="lr-rates">${RATINGS.map((r) => html`<button type="button" class="lr-rate" data-rate="${r}" aria-pressed="${review.rating === r ? "true" : "false"}">${face(r, 26, review.rating === r)}${TITLE[r]}</button>`)}</div>
<div class="lr-foot"><p class="dlg-err" role="alert" hidden></p><p>One tap saves your rating. The next steps are optional.</p><p class="small">${organizers ? organizersLine(hasFirstName, review.rating) : shownLine(review.rating)}</p></div>`,
    reasons: () => html`${top(2, steps)}<div class="lr-col"><div class="lr-said">${face(review.rating, 18, true)}<b>You ${VERB[review.rating]} ${name}</b></div>${title("What stood out?")}
${groups(review.rating).map(([words, reasons]) => html`<span class="lr-cap">${words}</span><div class="lr-pills" role="group" aria-label="${words}">${reasons.map((k) => pill(k, REASONS[k], review.road_reasons.includes(k) || review.day_reasons.includes(k)))}</div>`)}
<span class="lr-cap">ANYTHING ELSE? (OPTIONAL)</span><textarea class="lr-note" aria-label="Anything else?" maxlength="500" placeholder="Pull-outs are good, Alice’s at the top for coffee">${review.note}</textarea>${main(roads.length ? "Next" : "Send Review")}${rating && organizers ? html`<p class="lr-seen">${organizersLine(hasFirstName, rating)}</p>` : ""}</div>`,
    roads: () => html`${top(3, steps)}<div class="lr-col">${title("Rate the roads")}<p class="lr-p">The main roads you drove on this route. Rate any that stood out and skip the rest.</p>${list(roads.map(roadRow))}<p class="lr-p small">Roads you drove 2 miles or more on. Highways and the roads near where you started and finished aren’t listed.</p>${main("Send Review")}</div>`,
    done: () => html`<div class="lr-end">${round("x", "Close", html`data-leave`)}</div><div class="lr-thanks"><span class="lr-tick">${icon("check", 34)}</span>${title("Thanks for the review")}<p>Your review helps other drivers find good roads.</p></div>
<div class="card lr-sum"><div>${face(review.rating, 20, true)}<b>${PAST[review.rating]} ${name}</b><button type="button" class="more" data-edit>Edit</button></div>${summary(review) ? html`<span>${summary(review)}</span>` : ""}</div><button type="button" class="btn lr-go" data-leave>Done</button>`,
  };
  const show = (next) => {
    step = next;
    draw(win.box, DRAW[step]());
    win.box.scrollTop = 0;
    say(problem);
    // The new step is read out, and the keyboard goes on from its top.
    win.box.querySelector("h2").focus({ preventScroll: true });
  };

  // ── What's pressed ──
  const give = (r) => { review.rating = r; save(); show("reasons"); };
  async function next() {
    if (step === "reasons" && roads.length) { save(); return show("roads"); }
    // Sent again under the organizers' line: kept with it, changed or not.
    if (organizers && !review.shown_notice) sent = "";
    const buttons = [...win.box.querySelectorAll("[data-next], [data-skip]")];
    buttons.forEach((b) => { b.disabled = true; });
    const did = await save();
    if (shut) return;
    buttons.forEach((b) => { b.disabled = false; });
    if (did) show("done");
  }
  /// Close keeps what was given: once it's saved, or, told that it couldn't be, at the second press.
  let leaving = false;
  async function leave() {
    if (leaving || (problem && win.box.dataset.told)) return win.close();
    leaving = true;
    const did = await save();
    leaving = false;
    if (did) win.close(); else win.box.dataset.told = "1";
  }

  const win = openWindow(html``, { label: "Leave a Review", wide: 560, cls: "lr", onClose: () => { shut = true; save(); } });
  const { box } = win;
  box.addEventListener("cancel", (e) => { e.preventDefault(); leave(); });
  // A press outside leaves as Close does.
  box.addEventListener("click", (e) => { if (e.target === box) { e.stopImmediatePropagation(); if (outside) leave(); } }, true);
  let outside = false;
  box.addEventListener("pointerdown", (e) => { const b = box.getBoundingClientRect(); outside = e.target === box && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom); });
  box.addEventListener("input", (e) => { if (e.target.matches(".lr-note")) review.note = e.target.value; });
  box.addEventListener("click", (e) => {
    const at = (sel) => e.target.closest?.(sel);
    if (at("[data-leave]")) leave();
    else if (at("[data-rate]")) give(at("[data-rate]").dataset.rate);
    else if (at("[data-back]")) { save(); show(step === "roads" ? "reasons" : "rate"); }
    else if (at("[data-next], [data-skip]")) next();
    else if (at("[data-edit]")) show("rate");
    else if (at("[data-verdict]")) judge(at("[data-road]"), at("[data-verdict]").dataset.verdict);
    else if (at("[data-reason]")) {
      const button = at("[data-reason]"), reason = button.dataset.reason;
      const holder = at("[data-road]") ? review.roads.find((r) => r.name === roads[+at("[data-road]").dataset.road].name) : review;
      // An older app may have kept a pill in the other list: off takes it out of both.
      const on = button.getAttribute("aria-pressed") !== "true";
      if (holder !== review) holder.reasons = toggled(holder.reasons, reason);
      else for (const key of ["road_reasons", "day_reasons"]) if (on ? key === listOf(reason) : review[key].includes(reason)) review[key] = toggled(review[key], reason);
      button.setAttribute("aria-pressed", String(on));
    }
  });
  /// A road's thumb: the same one again takes it off.
  function judge(rowBox, verdict) {
    const road = roads[+rowBox.dataset.road];
    const before = review.roads.find((r) => r.name === road.name);
    const others = review.roads.filter((r) => r !== before);
    review.roads = before?.verdict === verdict ? others : [...others, { name: road.name.slice(0, 200), verdict, reasons: [], driven_meters: Math.round(road.meters) }];
    // In the order driven; a road an earlier review rated and this list hasn't got stays.
    const place = (r) => roads.findIndex((x) => x.name === r.name);
    review.roads.sort((a, b) => place(a) - place(b));
    draw(rowBox.parentElement, roadRow(road, +rowBox.dataset.road)).querySelector(`[data-verdict="${verdict}"]`).focus({ preventScroll: true });
  }

  if (RATINGS.includes(rating)) give(rating);
  else show("rate");
}
