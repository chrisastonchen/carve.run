// carve.run/club/<token> (Chris, 11/30: a club's own link; 0159 club_view):
// the club for whoever holds its link, built from Club home's parts (the
// cover band, the drive rows, the routes list) and the drive page's
// (the share unit, the confirm dialog).
//   - a guest (signed out, or not in the club): Past Drives (past drives
//     and the library's routes on no drive, past-drives.js), and upcoming drives as their photo,
//     name, date and description only (the server gives nothing more);
//     "Sign up or log in to join <club> and see each drive's route, meet time and album."; Sign up
//     or Log in joins (signed out: through sign-in and back, the join
//     waiting in the tab as the drive page's cover does).
//   - a member: the same with upcoming drives to their pages; ··· Share
//     club and Leave <club> (not the last organizer's).
//   - an organizer: their own Club home (/club/?org=).
// Leaving or joining clears the tab's kept answer (forgetWho), so the bar's
// My Clubs ▾ is right at once (Chris 12/08).

import "/assets/site-bar.js?v=7f4e88657d";
import { $, el, linkRpc, rpc, signedIn } from "/assets/club-api.js?v=ed05725443";
import { applyLook, coverOf, coverYOf, logoInto } from "/assets/club-look.js?v=deaa5677d5";
import { renderPast } from "/assets/past-drives.js?v=eb38a53ed7";
import { forgetWho } from "/assets/who.js?v=814f91f535";
import { confirmLeave } from "/assets/drive-delete.js?v=18e64c0c07";
import { JOIN_WORDS, joinOrSignIn, takePendingJoin } from "/assets/join-step.js?v=b07e892c2c";
import { CLUB_WORDS, clubShare, drivePath } from "/assets/drive-words.js?v=449171fdf9";
import { shareSheet } from "/assets/share-unit.js?v=650f92a055";
import { count } from "/assets/site-events.js?v=a350325606";

const params = new URLSearchParams(location.search);
// ?t= (404.html's hand-off), or the Worker's /club/<token> (F, 11/30).
const token = params.get("t") || (location.pathname.match(/^\/club\/([^/]+)\/?$/) || [])[1] || "";
const miles = /^en(-(US|GB))?$/i.test(navigator.language || "en-US");
let view = null;


const status = (text) => { $("cw-status").textContent = text || ""; $("cw-status").hidden = !text; };
const clubName = () => view.club.club_name ? [view.club.club_name, view.club.region_name].filter(Boolean).join(" · ") : view.club.name;
const shortName = () => view.club.region_name || view.club.name;

async function load() {
  return linkRpc("club_view", { p_token: token });
}

let inside = false; // signed in (a member or not)

async function start() {
  // Signed in by the app's hand-off first, when there's one (this page's head; App Dev 12/09): the club is read as them.
  await (window.carveHandoffDone || null);
  if (!/^[2-9a-km-np-zA-HJ-NP-Z]{12}$/.test(token)) return status("This link isn't a club's. Check it and try again.");
  try {
    view = await load();
  } catch (failure) {
    return status(failure?.code === "not_found" ? "This club isn't on Carve any more." : "The club couldn't be loaded. Check the connection and reload.");
  }
  // Back from Sign up or Log in: the join that waited, then the member's page.
  inside = await signedIn().catch(() => false);
  if (takePendingJoin(token) && view.role == null && inside) await join();
  if (view.role === "organizer") return location.replace(`/club/?org=${encodeURIComponent(view.org_id)}`);
  render();
}

function render() {
  applyLook(view.club);
  document.title = `${clubName()} | Carve`;
  $("cw-band").style.setProperty("--cover", `url("${coverOf(view.club).replace(/"/g, "%22")}")`);
  $("cw-band").style.setProperty("--cover-y", coverYOf(view.club));
  logoInto($("cw-logo"), view.club);
  $("cw-kicker").textContent = view.club.club_name && view.club.region_name ? view.club.club_name : "";
  $("cw-kicker").hidden = !$("cw-kicker").textContent;
  $("cw-title").textContent = view.club.region_name || view.club.name;
  const member = view.role === "member";
  $("cw-more-box").hidden = !member;
  $("cw-join").hidden = member;
  // A member's page has nothing beside the lists: they take the width.
  $("cw-side").hidden = member;
  if (!member) {
    // Signed in already: Join, not Sign up (QA S3, 11/30).
    $("cw-join-line").textContent = inside ? CLUB_WORDS.joinIn(shortName()) : CLUB_WORDS.join(shortName());
    $("cw-join-go").textContent = inside ? CLUB_WORDS.buttonIn : CLUB_WORDS.button;
    $("cw-join-fine").textContent = inside ? CLUB_WORDS.joiningIn : CLUB_WORDS.joining(shortName());
  }
  $("cw-leave").textContent = CLUB_WORDS.leave(shortName());
  $("cw-leave").hidden = !member;
  $("cw-share-item").textContent = CLUB_WORDS.share;
  const up = member ? (view.drives?.upcoming || []) : (view.upcoming || []);
  const past = member ? (view.drives?.past || []) : (view.past || []);
  rows("cw-up", up, member);
  // Past Drives (Chris via DevOps, 12/01): past drives and the library's
  // routes on no drive as cards; a guest's drive cards have no figures.
  $("cw-pd").hidden = !renderPast($("cw-pd-list"), { drives: past, routes: view.routes || [], sheet: $("cw-sheet"), miles, member });
  $("cw-page").hidden = false;
  status("");
}

/// The club's drive rows, as Club home's (v-drive-row: the date's chip, the
/// name and its line): to the drive's page where the viewer may open it.
function rows(id, list, linked) {
  $(id).hidden = !list.length;
  $(`${id}-list`).replaceChildren(...list.map((d) => {
    const li = el("li", "v-drive-row");
    const token_ = d.share_token || d.token;
    const a = el(linked && token_ ? "a" : "div", "v-drive");
    if (linked && token_) a.href = drivePath(token_);
    const thumb = el("span", "v-thumb");
    thumb.setAttribute("aria-hidden", "true");
    const photo = d.photo_url || d.cover?.url;
    if (photo) {
      const img = el("img", "v-thumb-img");
      img.alt = "";
      img.loading = "lazy";
      img.src = photo;
      img.addEventListener("error", () => { img.remove(); thumb.classList.remove("photo"); }, { once: true });
      thumb.classList.add("photo");
      thumb.append(img);
    }
    const first = d.first_day || (d.days || []).map((x) => x.date).filter(Boolean).sort()[0];
    const words = el("span", "v-drive-words");
    words.append(el("b", "", d.name || "A club drive"));
    if (d.description) words.append(el("span", "", String(d.description).split(/\n/)[0]));
    a.append(thumb, calendar(first), words);
    li.append(a);
    return li;
  }));
}

/// The date's chip, as Club home's (cl-cal sm).
function calendar(iso) {
  const box = el("span", "cl-cal sm");
  box.setAttribute("aria-hidden", "true");
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) { box.hidden = true; return box; }
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  box.append(el("span", "m", date.toLocaleDateString("en-US", { month: "short" }).toUpperCase()), el("span", "d num", String(date.getDate())));
  return box;
}

async function join() {
  $("cw-join-go").disabled = true;
  $("cw-join-said").textContent = "Joining…";
  try {
    if (await joinOrSignIn(token)) view = await load();
    $("cw-join-said").textContent = "";
  } catch (failure) {
    $("cw-join-said").textContent = JOIN_WORDS[failure.code] || "Couldn't join. Try again.";
  }
  $("cw-join-go").disabled = false;
}

function wire() {
  const menu = (open) => { $("cw-menu").hidden = !open; $("cw-more").setAttribute("aria-expanded", String(open)); };
  $("cw-more").addEventListener("click", (e) => { e.stopPropagation(); menu($("cw-menu").hidden); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".cv-more")) menu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
  $("cw-share-item").addEventListener("click", () => { menu(false); shareSheet($("cw-sheet"), clubShare(shortName(), token)); });
  $("cw-leave").addEventListener("click", async () => {
    menu(false);
    if (await confirmLeave(shortName(), () => rpc("club_leave", { p_org_id: view.org_id }))) {
      count("Club Left", { role: "member" });
      forgetWho(); // the bar's My Clubs ▾ without it (Chris 12/08: it stayed after leaving)
      view = await load().catch(() => view);
      render();
    }
  });
  $("cw-join-go").addEventListener("click", () => join().then(() => view.role && render()));
}

wire();
start();
