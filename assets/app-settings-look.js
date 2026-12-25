// Settings › Club settings › Customize: the club's cover and where it sits,
// its logo and its color, in a window; Save keeps them all.
import { draw, html, icon } from "/assets/app-ui.js?v=2f69c64595";
import { openWindow } from "/assets/app-window.js?v=566a3b8cff";
import { rpc, select } from "/assets/club-api.js?v=7bd1db9778";
import { drawCover, drawCoverPosition, drawLogo, picker } from "/assets/club-look-edit.js?v=0469627c50";
import { loadDirectory } from "/assets/club-names.js?v=72347666d4";
import { STOCK_COVERS } from "/assets/club-words.js?v=e72691bedb";
import { checkInk, COLORS, sameColor } from "/assets/app-start-words.js?v=2b7b7e4c49";
import { curly, SETTINGS } from "/assets/app-settings-words.js?v=da60ada205";

/// The club's own route photos for the cover (a few drives' routes).
const photosOf = async (id) => {
  const drives = await rpc("org_drives", { p_org_id: id }).catch(() => []);
  const lists = await Promise.all((drives || []).slice(0, 6).map((d) => rpc("drive_routes", { p_drive_id: d.id }).catch(() => [])));
  return [...new Set(lists.flat().map((r) => r?.payload?.photo?.url).filter(Boolean))].slice(0, 6);
};
/// `save(patch)` throws with words to show. → when the window has closed.
export function editLook(org, save) {
  return new Promise((done) => {
    const lk = { logo_url: org.logo_url || null, cover_url: org.cover_url || null, cover_y: org.cover_y ?? null, color: org.color || null };
    const own = lk.color; // a color that's none of the twelve stays on offer
    let photos = [], listed = null, busy = false;
    const { box, close } = openWindow(html`<h2 class="h1 dlg-t">Customize</h2><div class="lk"><section><h3 class="caps">COVER</h3><div class="lk-covers" data-cover></div><div class="lk-pos" data-pos></div></section><section><h3 class="caps">LOGO</h3><div class="lk-opts" data-logo></div></section><section><h3 class="caps">COLOR</h3><div class="lk-sws" role="group" aria-label="Color" data-color></div></section><p class="lk-said" role="status"></p><input type="file" accept="image/*" hidden></div><p class="dlg-err" role="alert" hidden></p><div class="dlg-two"><button type="button" class="btn quiet big" data-close>Cancel</button><button type="button" class="btn big" data-save>Save</button></div>`,
      { label: "Customize", wide: 600, onClose: done });
    const at = (sel) => box.querySelector(sel);
    const button = at("[data-save]"), err = at(".dlg-err");
    const pick = picker(at("input[type=file]"), (text) => { at(".lk-said").textContent = curly(text); }, (on) => { busy = on; button.disabled = on; });
    if (lk.cover_url && !STOCK_COVERS.some((c) => c.url === lk.cover_url)) lk.uploadedCover = lk.cover_url;
    const change = () => { err.hidden = true; paint(); };
    function paint() {
      const uploaded = lk.uploadedCover && !photos.includes(lk.uploadedCover) ? lk.uploadedCover : null;
      drawCover(at("[data-cover]"), lk, { routePhotos: photos, uploaded, pick, change });
      drawCoverPosition(at("[data-pos]"), lk, { change: () => {} });
      drawLogo(at("[data-logo]"), lk, { listLogo: listed?.logo_url, uploaded: lk.uploadedLogo || (lk.logo_url && lk.logo_url !== listed?.logo_url ? lk.logo_url : null), pick, change });
      const extra = [...new Set([own, listed?.color].filter((c) => /^#[0-9a-f]{6}$/i.test(c || "") && !COLORS.some((x) => sameColor(x, c))))];
      draw(at("[data-color]"), html`${[...extra.map((c) => [c, c === own ? "Your club’s current color" : "Your club’s color", c]), ...COLORS].map((c) => { const on = sameColor(c, lk.color) || c[0] === lk.color; return html`<button type="button" class="lk-sw" data-hex="${c[0]}" aria-label="${c[1]}" aria-pressed="${on ? "true" : "false"}" style="--c:${c[0]};color:${checkInk(c[0])}">${on ? icon("check", 20) : ""}</button>`; })}`);
    }
    paint();
    photosOf(org.id).then((list) => { photos = list; if (list.length && box.isConnected && !busy) paint(); }).catch(() => {});
    if (org.club_id) loadDirectory(select).then((dir) => { listed = dir.find((e) => e.link.club_id === org.club_id && (!org.region_id || e.link.region_id === org.region_id))?.link || null; if (listed && box.isConnected && !busy) paint(); }).catch(() => {});
    box.addEventListener("click", async (e) => {
      const color = e.target.closest?.("[data-hex]");
      if (color) { lk.color = color.dataset.hex; change(); at(`[data-hex="${lk.color}"]`).focus({ preventScroll: true }); return; }
      if (!e.target.closest?.("[data-save]") || busy) return;
      button.disabled = true;
      button.textContent = SETTINGS.saving;
      err.hidden = true;
      try {
        await save({ logo_url: lk.logo_url, cover_url: lk.cover_url, color: lk.color, ...("cover_y" in org ? { cover_y: lk.cover_url && Number.isFinite(lk.cover_y) ? lk.cover_y : null } : {}) });
        close();
      } catch (failure) {
        button.disabled = false;
        button.textContent = "Save";
        err.textContent = curly(failure.message || SETTINGS.notSaved);
        err.hidden = false;
      }
    });
  });
}
