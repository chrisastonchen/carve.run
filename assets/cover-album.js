// The club route page's cover and album in one section (Chris 12/09, option
// C; Cover-Album-2026-12-09), for the open page (day-extras.js) and its
// locked and hidden pages (route-lock.js; Chris 12/10: "Drive photo albums
// should be visible before the route unlocks"): the cover two thirds wide,
// the album's two newest photos beside it, "+N" opening the album's grid,
// Add Photos under it for anyone who can add. Not in the club, or signed
// out: the cover with its side locked (never anyone's photos); the one join
// control is the club row's small pill (+ Join, or Request to Join and
// Requested), with one line under the row (Product 12/11, ML-1 to ML-3);
// joining redraws it in place as the members'.
import { SUPABASE_URL } from "/assets/carve-session.js?v=9a2cb34985";
import { PILL_WORDS, REQUEST_WORDS, WORDS as DRIVE_WORDS } from "/assets/drive-words.js?v=3e0361e00e";
import { count } from "/assets/site-events.js?v=a350325606";

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/// A photo Carve keeps (as the route page's own picture takes them): its
/// storage's route photos, or the site's own.
const carvePhoto = (url) => /^\/assets\//.test(url) || url.startsWith(`${SUPABASE_URL}/storage/v1/object/public/route-photos/`) || url.startsWith("https://carve.run/assets/");

/// The cover, as the apps (Chris 12/08, 12/09): the drive's own photo (an
/// organizer's upload) first, and with one the route's never shows; tapped,
/// it opens full screen as any photo (Chris 12/10), with no credit. Else the
/// route's photo (drive_view's day route
/// photo: its own upload, else Wikimedia's, with the credit), one Carve keeps;
/// never its map. Null: none.
export function coverOf(view, token) {
  const own = String(view?.drive?.photo_url || "").trim();
  if (own) return { url: own, source: "drive", opens: true };
  const days = view?.days || [];
  const kept = (ph) => !!ph?.url && ph.source !== "drive" && carvePhoto(ph.url);
  let photo = null;
  for (const d of days) for (const r of d.routes || []) if (!photo && r.share_token === token && kept(r.photo)) photo = r.photo;
  if (!photo) photo = (days[(view?.day || 1) - 1]?.routes || []).map((r) => r.photo).find(kept) || null;
  return photo ? { ...photo, opens: true } : null;
}

/// The album emails' link (carve.run/<code>#album; Chris 12/10, Product: the
/// mosaic and Add Photos in view, past a phone's Open in Carve), and the old
/// drive page's ?album the Worker's redirect carries: the section brought
/// into view once it's drawn, once a page.
let landed = false;
function landOnAlbum(sec) {
  if (landed || !(location.hash === "#album" || new URLSearchParams(location.search).has("album"))) return;
  landed = true;
  requestAnimationFrame(() => sec.scrollIntoView({ block: "center" }));
}

/// Fills `sec` for this day link: the members' mosaic (drive_album by the
/// token, 0160), or the join row. `onAlbum(album)` hears the album as it
/// loads (About this drive on the open page); `onNothing()` when there's
/// nothing to show (the caller takes the section away).
export async function fillCoverAlbum(sec, { token, drive, cover, signedIn, joinMode = null, orgId = null, onAlbum = () => {}, onNothing = () => {} }) {
  // The trigger drive-album.js wires to the file picker; the mosaic's own Add Photos presses it.
  const add = el("button", "dv-add");
  add.type = "button";
  add.hidden = true;
  const body = el("div");
  const file = el("input");
  file.type = "file";
  file.accept = "image/*";
  file.multiple = true;
  file.hidden = true;
  sec.replaceChildren(body, add, file);
  sec.hidden = false;
  const again = { token, drive, cover, joinMode, orgId, onAlbum, onNothing };
  // Signed out: the album's join row (Club-Search-Join §8).
  if (!signedIn) return joinRow(sec, body, again, false);
  const { renderAlbum } = await import("/assets/drive-album.js?v=fe8f665518");
  let read = false;
  let latest = null;
  await renderAlbum({ box: body, add, file, where: { token }, layout: "mosaic", cover,
    onState: (album) => { read = true; latest = album; onAlbum(album); } });
  // not_found (drive-album.js says "This drive has no album."): not in the club.
  if (!read && body.textContent.trim() === "This drive has no album.") return joinRow(sec, body, again, true);
  // Not read (offline, a failure): the cover alone, else nothing.
  if (!read) body.querySelector(".dv-empty")?.remove();
  if (!body.childElementCount) return onNothing();
  // (0223, §8b) An Open club's album, seen by a signed-in non-member: + Join on the club row (JM-10 is the album's).
  if (latest && latest.member === false) drawPill(sec, again, true);
  landOnAlbum(sec);
}

/// Where the pill and its line go: the club row (day-extras.js draws it once drive_view answers), else, on a page
/// without one (the locked and hidden pages, route-lock.js), the album section's top.
function clubRow() {
  return new Promise((done) => {
    const now = document.getElementById("dx-club-row");
    // There, or drive_view has answered without one, or a locked or hidden page (route-lock.js: no club row).
    if (now || window.__carveClubRowAsked || document.getElementById("rl-panel")) return done(now);
    const timer = setTimeout(() => done(document.getElementById("dx-club-row")), 6000);
    window.addEventListener("carve:clubrow", () => { clearTimeout(timer); done(document.getElementById("dx-club-row")); }, { once: true });
  });
}

/// The route page's one join control (Product 12/11, Chris on the app: "keep it to the small one only"; Club-Drawer-
/// Join §2): a small pill at the club row's end and one line under the row, for anyone not in the club. An Open club:
/// "+ Join", joined at once (signed out: sign-in first, then joined); an Approval club: "Request to Join", the request
/// sent, then "Requested", which opens the site's confirm to cancel it (Cancel Request / Not Now). The line (ML-1 to
/// ML-3, Legal): what joining shows. Joined: pill and line go, the album redrawn as the member's.
/// → { press, label } (the locked album side presses it).
async function drawPill(sec, again, signedIn) {
  const { token, joinMode } = again;
  const { JOIN_WORDS, joinOrSignIn, takePendingJoin, cancelRequest } = await import("/assets/join-step.js?v=323f75c673");
  const asks = joinMode === "approval";
  const club = String(again.drive?.club_name || "").trim() || "the club";
  const row = await clubRow();
  for (const n of document.querySelectorAll(".dx-joinpill, .dx-ml, .dx-ml-said")) n.remove();
  const pill = el("button", "dx-joinpill");
  pill.type = "button";
  const line = el("p", "dx-ml", asks ? PILL_WORDS.approval : signedIn ? PILL_WORDS.openIn : PILL_WORDS.openGuest);
  const said = el("p", "dx-ml-said", "");
  said.setAttribute("role", "status");
  let state = null;
  let orgId = again.orgId || null;
  const draw = (st) => {
    state = st || null;
    pill.disabled = false;
    pill.classList.toggle("on", st?.state === "pending");
    if (st?.state === "pending") pill.textContent = REQUEST_WORDS.requested;
    else if (st?.state === "declined" && st.again_after) {
      pill.textContent = REQUEST_WORDS.button;
      pill.disabled = true;
      said.textContent = REQUEST_WORDS.again(new Date(st.again_after).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
    } else pill.textContent = asks ? REQUEST_WORDS.button : PILL_WORDS.join;
    // The locked side reads as the pill does.
    sec.querySelector(".dx-mos-lock[role=button]")?.setAttribute("aria-label", pill.textContent);
  };
  draw(null);
  // Signed in on an Approval club: the request as it stands, and its club (0225: drive_view's request, the caller's).
  if (asks && signedIn) {
    import("/assets/club-api.js?v=7bd1db9778").then(({ linkRpc }) => linkRpc("drive_view", { p_token: token })).then((v) => {
      if (!v?.request) return;
      orgId = v.request.org_id || orgId;
      if (v.request.state !== "none") draw(v.request);
    }).catch(() => {});
  }
  const press = async () => {
    if (pill.disabled) return;
    said.textContent = "";
    if (state?.state === "pending") {
      const yes = await window.carveConfirm?.({ title: REQUEST_WORDS.requested, line: REQUEST_WORDS.requestedLine, no: DRIVE_WORDS.notNow, yes: REQUEST_WORDS.cancel });
      if (!yes || !orgId) return;
      pill.disabled = true;
      try { draw(await cancelRequest(orgId)); } catch { said.textContent = REQUEST_WORDS.failed; pill.disabled = false; }
      return;
    }
    pill.disabled = true;
    try {
      const joined = await joinOrSignIn(token);
      // (0223) An Approval club: the request, sent; Requested.
      if (joined?.state === "requested") {
        count("Club Join Requested", { via: "route_page" });
        orgId = joined.org_id || orgId;
        return draw(joined.request || { state: "pending" });
      }
      if (joined) {
        pill.remove(); line.remove(); said.remove();
        await fillCoverAlbum(sec, { ...again, signedIn: true });
        const back = el("p", "dx-join-said", `You joined ${club}.`);
        back.setAttribute("role", "status");
        sec.prepend(back);
        setTimeout(() => back.remove(), 6000);
        return;
      }
    } catch (failure) {
      said.textContent = JOIN_WORDS[failure.code] || DRIVE_WORDS.joinFailed;
    }
    pill.disabled = false;
  };
  pill.addEventListener("click", press);
  if (row) row.append(pill, line, said);
  else sec.prepend(pill, line, said);
  // Back from signing in, the join that waits goes through by itself.
  if (signedIn && takePendingJoin(token)) press();
  return { press, label: () => pill.textContent };
}

/// Not in the club (Club-Search-Join §8): the cover with its side locked (never anyone's photos), which presses the
/// club row's pill (Product 12/11); the pill and its line are the only join control.
async function joinRow(sec, body, again, signedIn) {
  const { cover } = again;
  const { drawMosaic, mosaicLayout } = await import("/assets/drive-album.js?v=fe8f665518");
  const pill = await drawPill(sec, again, signedIn);
  const mosaic = cover?.url ? drawMosaic({ cover, layout: mosaicLayout(true, []), locked: true, onLocked: () => pill.press(), lockedLabel: pill.label(),
    onCover: () => import("/plan/street-view.js?v=8").then((m) => m.openImageView({ src: cover.url, alt: "", credit: cover.credit ? `Photo: ${cover.credit}` : "" })) }) : null;
  body.replaceChildren(...[mosaic].filter(Boolean));
  // No cover: nothing in the album's place (the pill and its line are on the club row); joining fills it.
  sec.hidden = !mosaic && !!document.getElementById("dx-club-row");
  if (!mosaic) return;
  landOnAlbum(sec);
}
