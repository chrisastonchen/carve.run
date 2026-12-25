// A drive's album (Chris via Product, 11/25-26; 0141): one shared set of
// photos on the drive page and on its day links. Organizers add, and anyone
// signed in who opens one of its day links, at any time (0142; the server
// decides: drive_album's refusal). Anyone who can open the drive sees it;
// nobody sees who added which, only "yours".
// Your own you can delete; organizers hide any (the file stays); anyone
// signed in can report one, as route photos.
import { armReset, el, publicRpc, rpc, sessionUserId, signedIn, WORDS } from "/assets/club-api.js?v=7bd1db9778";
import { removePhoto, signAlbum, uploadPhoto } from "/assets/photo-upload.js?v=9e5622b6f2";
import { openImageView } from "/plan/street-view.js?v=8";
import { albumWords } from "/assets/club-words.js?v=e72691bedb";
import { count } from "/assets/site-events.js?v=a350325606";
import { WORDS as DRIVE_WORDS } from "/assets/drive-words.js?v=3e0361e00e";

// Grid or List (Chris, 11/30: the web drive page mirrors the app's), kept
// per browser as the app keeps it per phone.
const VIEW_KEY = "carve.album.view";
const savedView = () => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"; } catch { return "grid"; } };
const saveView = (v) => { try { localStorage.setItem(VIEW_KEY, v); } catch {} };

/// Draws the album into `box`, with `add` (a button) and `file` (a file
/// input) wired. Adding is the grid's first tile, a photo's size, "+ Add
/// Photos", for those who may add only (Chris, 11/30); `add` stays hidden
/// and the tile presses it. `where`: { driveId } for organizers, { token } for a link.
/// `onState` hears the album as it loads ({ photos, refusal, … }).
/// `layout: "plain"` (the club route page, 1.7.10; boards 7-9; Chris 12/07:
/// no day headings): one grid in the album's own order, three across, no
/// Grid | List, each photo opening the viewer on the whole album.
/// `layout: "mosaic"` (the club route page, Chris 12/09, option C): the
/// `cover` ({ url, credit, credit_url } or null) and the album in one
/// (drawMosaic), Add Photos under it; no line, no grid. The album photo marked
/// `cover` is the cover; `instead`: the cover when there's none (deleted or
/// hidden); onState's `cover`.
export async function renderAlbum({ box, add, file, where, onState, layout = "", cover = null, instead = null }) {
  let album = null;
  let busy = false;
  let coverIs = null; // the album photo `cover` shows, once the album's read
  let deleting = null; // the photo whose Delete is armed (asked twice, QA 11/27)
  let view = savedView();
  const ask = (name, body) => (sessionUserId() ? rpc(name, body) : publicRpc(name, body));
  async function load() {
    try {
      album = await ask("drive_album", { p_drive_id: where.driveId || null, p_token: where.token || null });
    } catch (failure) {
      album = null;
      box.replaceChildren(el("p", "dv-empty", failure?.code === "not_found" ? "This drive has no album." : "The album couldn't be loaded."));
      // The mosaic's cover stays, whatever the album says (not_found: its caller's join row).
      if (layout === "mosaic" && failure?.code !== "not_found") box.prepend(...[drawMosaic({ cover, layout: mosaicLayout(!!cover?.url, []), onCover: () => viewCover(cover) })].filter(Boolean));
      add.hidden = true;
      return;
    }
    if (!album) { box.replaceChildren(); add.hidden = true; return; }
    // Private photos (0160) come as paths: signed for this session, once a load.
    const signed = await signAlbum((album.photos || []).filter((p) => p.path && !p.url).map((p) => p.path));
    for (const p of album.photos || []) if (p.path && !p.url) p.url = signed[p.path] || "";
    const made = (album.photos || []).find((p) => p.cover && !p.hidden);
    if (!made) cover = cover?.source === "album" ? instead : cover;
    else if (made.url && (cover?.source !== "album" || (coverIs && coverIs !== made.id))) cover = { url: made.url, source: "album", opens: true };
    coverIs = made?.id || null;
    album.cover = cover;
    album.photos = (album.photos || []).filter((p) => p.url);
    // Newest first everywhere the album shows (DevOps 12/10; the apps too): the grid, the
    // viewer and the mosaic agree.
    album.photos = mosaicLayout(false, album.photos).all;
    draw();
    onState?.(album);
  }
  function draw(said = "", note = "") {
    const photos = album.photos || [];
    add.hidden = true;
    // (0223, §8b) Adding: a member, or someone who drove the route (can_add); the server says.
    const canAdd = !album.refusal && album.can_add !== false;
    if (layout === "mosaic") return drawCoverAlbum(said, canAdd, note);
    const words = albumWords(album);
    // No line under the header now (S6 off every album, Chris 12/09).
    const parts = [];
    if (photos.length && words.note) parts.push(el("p", "dv-note", note || words.note));
    if (!photos.length && (words.empty || words.note)) parts.push(el("p", "dv-note", words.empty || words.note));
    // Empty and you may add: Add Photos as the album's first tile all the
    // same, in the club's colour, no Grid | List (Chris, 11/30: as the app).
    if (!photos.length && canAdd) {
      const grid = el("div", "dv-album empty");
      grid.append(addTile());
      parts.push(grid);
    }
    if (photos.length && layout === "plain") {
      const grid = el("div", "dv-album plain");
      if (canAdd) grid.append(addTile());
      for (const p of photos) grid.append(tile(p, false, photos));
      parts.push(grid);
    } else if (photos.length) {
      parts.splice(1, 0, switcher());
      const grid = el("div", `dv-album${view === "list" ? " list" : ""}`);
      if (canAdd) grid.append(addTile());
      photos.forEach((p, i) => grid.append(tile(p, i === 0 && view === "grid")));
      parts.push(grid);
    }
    if (said) parts.push(el("p", "dv-said", said));
    box.replaceChildren(...parts);
  }
  // Grid | List, the one chosen pressed.
  function switcher() {
    const bar = el("div", "cv-chips dv-album-view");
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Album view");
    for (const v of ["grid", "list"]) {
      const b = el("button", "cv-chip dv-album-v", v === "grid" ? "Grid" : "List");
      b.type = "button";
      b.dataset.view = v;
      b.setAttribute("aria-pressed", String(view === v));
      b.addEventListener("click", () => {
        if (view === v) return;
        view = v;
        saveView(v);
        draw();
        box.querySelector(`.dv-album-v[data-view="${v}"]`)?.focus();
      });
      bar.append(b);
    }
    return bar;
  }
  // The cover and the album in one (option C): the mosaic, then Add Photos
  // (outlined, the club's colour) for anyone who can add; a photo or "+N"
  // opens the viewer on the album, newest first, at that photo.
  function drawCoverAlbum(said, canAdd, note = "") {
    const lay = mosaicLayout(!!cover?.url, album.photos, cover?.source === "album");
    // A hidden one marked as the grid marked it (0148): "Hidden" for organizers, "Hidden by the club's organizers" for its uploader.
    const credit = (p) => [p.hidden ? (album.organizer ? "Hidden" : "Hidden by the club's organizers") : "", photoCredit(p)].filter(Boolean).join(" · ");
    // The cover the viewer's first page, the album a swipe after it (Chris 12/10; the apps' 37074a512b): a
    // route photo's credit on the cover's page only, a drive's own with none; an album photo opened here
    // swipes back to it. The grid's viewer ("+N") is the album alone, as the apps'.
    // The cover one of the album's own: there, no page of its own (the apps' DriveAlbumViewer).
    const own = cover?.source === "album" ? lay.all.find((p) => p.cover) : null;
    const lead = lay.big === "cover" && !own ? 1 : 0;
    const at = (k) => (k < lead ? { src: cover.url, credit: cover.credit ? `Photo: ${cover.credit}` : "", actions: [] }
      : { src: lay.all[k - lead].url, credit: credit(lay.all[k - lead]), actions: viewerActions(lay.all[k - lead]) });
    const onPhoto = (p) => openImageView({ gallery: { size: lead + lay.all.length, index: lead + Math.max(0, lay.all.indexOf(p)), at } });
    const onCover = () => (own ? onPhoto(own) : lay.all.length ? openImageView({ gallery: { size: lead + lay.all.length, index: 0, at } }) : viewCover(cover));
    const parts = [drawMosaic({ cover, layout: lay, onPhoto, onMore: () => openGrid(), onCover })].filter(Boolean);
    if (canAdd) {
      const b = el("button", "dx-mos-add");
      b.type = "button";
      b.disabled = busy;
      b.append(plusIcon(), el("span", "", busy ? "Adding…" : "Add Photos"));
      b.addEventListener("click", () => add.click());
      parts.push(b);
    } else if (album.refusal === "full") {
      // At the cap: its one line in Add Photos' place (albumWords), or what
      // was just added and the cap, in its stead (as the grid had it).
      parts.push(el("p", "dv-note", note || albumWords(album).note));
    } else if (album.can_add === false && album.member === false) {
      // JM-10: in Add Photos' place; the page's Join control beside it (cover-album.js).
      parts.push(el("p", "dv-note dx-add-why", DRIVE_WORDS.addOrJoin));
    }
    if (said) parts.push(el("p", "dv-said", said));
    box.replaceChildren(...parts);
    if (gridDlg?.open) fillGrid(said);
  }
  // "+N" (Chris 12/10): the album's grid in a modal, as the Groups modal (its shell and
  // styles): "Drive album", its count, ✕ and Esc; three across, newest first, Add Photos
  // first for anyone who can add, hidden ones marked; a photo opens the viewer over it.
  let gridDlg = null;
  function fillGrid(said = "") {
    const photos = album?.photos || [];
    gridDlg.querySelector(".gm-line").textContent = photosCount(photos.length);
    const grid = el("div", "dv-album plain");
    if (!album.refusal && album.can_add !== false) grid.append(addTile());
    for (const p of photos) grid.append(tile(p, false, photos));
    const parts = [grid];
    if (album.refusal === "full") parts.push(el("p", "dv-note", albumWords(album).note));
    if (said) parts.push(el("p", "dv-said", said));
    gridDlg.querySelector(".gm-body").replaceChildren(...parts);
  }
  async function openGrid() {
    // Shown once its styles are in, never as a bare dialog (a first open on a phone).
    const loads = [];
    for (const href of ["/assets/club-refresh.css?v=29c7675e36", "/assets/groups-modal.css?v=7bc76bfc68"]) {
      const have = [...document.querySelectorAll("link[rel=stylesheet]")].find((l) => (l.getAttribute("href") || "").split("?")[0] === href.split("?")[0]);
      if (have) { if (!have.sheet) loads.push(new Promise((done) => { have.addEventListener("load", done, { once: true }); have.addEventListener("error", done, { once: true }); })); continue; }
      const css = el("link");
      css.rel = "stylesheet";
      css.href = href;
      loads.push(new Promise((done) => { css.onload = done; css.onerror = done; }));
      document.head.append(css);
    }
    await Promise.race([Promise.all(loads), new Promise((done) => setTimeout(done, 4000))]);
    gridDlg?.remove();
    const dlg = el("dialog", "gm dx-album-dlg");
    dlg.id = "dx-album-dlg";
    dlg.setAttribute("aria-labelledby", "dx-album-dlg-h");
    const head = el("header", "gm-head");
    const titles = el("div", "gm-titles");
    const h = el("h2", "", "Drive album");
    h.id = "dx-album-dlg-h";
    titles.append(h, el("p", "gm-line", ""));
    const x = el("button", "gm-x", "");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>';
    x.addEventListener("click", () => dlg.close());
    head.append(titles, x);
    dlg.append(head, el("div", "gm-body"));
    const back = document.activeElement;
    dlg.addEventListener("close", () => { dlg.remove(); if (gridDlg === dlg) gridDlg = null; back?.focus?.(); });
    gridDlg = dlg;
    fillGrid();
    document.body.append(dlg);
    dlg.showModal();
    x.focus();
  }
  // The first tile (a grid's) or row (a list's): + Add Photos.
  function addTile() {
    const b = el("button", "dv-ph-add");
    b.type = "button";
    b.disabled = busy;
    b.append(el("span", "dv-ph-add-plus", "+"), el("span", "dv-ph-add-t", busy ? "Adding…" : "Add Photos"));
    b.addEventListener("click", () => add.click());
    return b;
  }
  function tile(p, lead, flat = null) {
    const fig = el("figure", `dv-ph${lead ? " wide" : ""}${p.hidden ? " hidden" : ""}`);
    const a = el("a");
    a.href = p.url;
    a.target = "_blank";
    a.rel = "noopener";
    const img = el("img");
    img.alt = "";
    img.loading = "lazy";
    img.src = p.url;
    a.append(img);
    // Full screen in Carve's photo viewer, who and when in its bottom scrim
    // (Chris's app note, 12/01); the link stays for a new tab.
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      // The route page's album: the whole of it, from this one (boards 8, 9).
      if (flat) {
        const at = (k) => ({ src: flat[k].url, credit: photoCredit(flat[k]), actions: viewerActions(flat[k]) });
        return openImageView({ gallery: { size: flat.length, index: flat.indexOf(p), at } });
      }
      openImageView({ src: p.url, alt: "", credit: photoCredit(p), actions: viewerActions(p) });
    });
    fig.append(a);
    // Organizers see every hidden photo; its uploader sees their own, marked (0148, 11/27).
    if (p.hidden) fig.append(el("span", "dv-ph-tag", album.organizer ? "Hidden" : "Hidden by the club's organizers"));
    if (p.hidden) fig.classList.add("dv-ph-hidden");
    const acts = [];
    if (p.mine) acts.push([deleting === p.id ? "Delete for good" : "Delete", () => {
      if (deleting !== p.id) { deleting = p.id; return draw(); }
      deleting = null;
      return act(async () => { const r = await rpc("drive_album_delete", { p_photo_id: p.id }); count("Album Photo Removed", { how: "deleted" }); await removePhoto(r.url, sessionUserId()); });
    }, deleting === p.id]);
    if (album.organizer && !p.mine) acts.push([p.hidden ? "Show" : "Hide", () => act(() => rpc("drive_album_hide", { p_photo_id: p.id, p_hidden: !p.hidden }).then((r) => { if (!p.hidden) count("Album Photo Removed", { how: "hidden" }); return r; }))]);
    // Reported once already (photo_reports is one a person a photo): the same thanks (QA, 11/27).
    if (sessionUserId() && !p.mine && !album.organizer) acts.push(["Report", () => act(() => rpc("drive_album_report", { p_photo_id: p.id }).then((r) => { count("Album Photo Removed", { how: "reported" }); return r; }).catch((failure) => {
      if (/duplicate key|unique/i.test(`${failure?.code || ""} ${failure?.message || ""} ${failure?.details || ""}`)) return null;
      throw failure;
    }), "Thanks. Carve will take a look.")]);
    // The route page's small tiles: their actions are the viewer's ··· (board 7).
    if (acts.length && !flat) {
      const row = el("div", "dv-ph-acts");
      for (const [label, go, armed] of acts) {
        const b = el("button", "dv-ph-act", label);
        b.type = "button";
        b.addEventListener("click", go);
        if (armed) armReset(b, true, () => { deleting = null; draw(); });
        row.append(b);
      }
      fig.append(row);
    }
    return fig;
  }
  // The viewer's ··· (Chris's app change, 12/01): an organizer's Use as cover
  // first, as the 2.0 app, then the tile's actions by role, Delete asked twice
  // there too; each closes the viewer, then runs.
  function viewerActions(p) {
    const out = [];
    if (album.organizer && !p.hidden && !p.cover) out.push({ label: "Use as cover", run: () => act(() => rpc("drive_cover_set", { p_drive_id: album.drive_id || where.driveId, p_photo_id: p.id })) });
    if (p.mine) out.push({ label: "Delete", confirm: "Delete for good", danger: true, run: () => act(async () => { const r = await rpc("drive_album_delete", { p_photo_id: p.id }); count("Album Photo Removed", { how: "deleted" }); await removePhoto(r.url, sessionUserId()); }) });
    if (album.organizer && !p.mine) out.push({ label: p.hidden ? "Show" : "Hide", run: () => act(() => rpc("drive_album_hide", { p_photo_id: p.id, p_hidden: !p.hidden }).then((r) => { if (!p.hidden) count("Album Photo Removed", { how: "hidden" }); return r; })) });
    if (sessionUserId() && !p.mine && !album.organizer) out.push({ label: "Report", run: () => act(() => rpc("drive_album_report", { p_photo_id: p.id }).then((r) => { count("Album Photo Removed", { how: "reported" }); return r; }).catch((failure) => {
      if (/duplicate key|unique/i.test(`${failure?.code || ""} ${failure?.message || ""} ${failure?.details || ""}`)) return null;
      throw failure;
    }), "Thanks. Carve will take a look.") });
    return out;
  }
  async function act(fn, thanks = "") {
    try {
      await fn();
      if (thanks) { draw(thanks); return; }
      await load();
    } catch (failure) {
      draw(WORDS[failure?.code] || failure?.message || "That didn't work. Try again.");
    }
  }
  add.addEventListener("click", async () => {
    if (!(await signedIn())) return window.carveSignIn?.({ returnTo: location.pathname + location.search });
    file.click();
  });
  file.addEventListener("change", async () => {
    const picked = [...file.files];
    file.value = "";
    if (!picked.length) return;
    if (!album) await load(); // it couldn't be read before
    if (!album) return;
    // Only as many as there's room for: no photo checked past the cap (QA, 11/27).
    const room = Math.max(0, (album.most || 20) - (album.mine || 0));
    const files = picked.slice(0, room);
    const left = picked.length - files.length;
    if (!files.length) { draw(); return; }
    busy = true;
    let done = 0;
    let failed = 0;
    let said = "";
    for (const f of files) {
      draw(`Adding ${done + 1} of ${files.length}…`);
      try {
        const up = await uploadPhoto(f, sessionUserId(), { album: true });
        await rpc("drive_album_add", { p_drive_id: where.driveId || null, p_token: where.token || null, p_url: up.path, p_width: up.width, p_height: up.height });
        count("Album Photo Added");
        done++;
      } catch (failure) {
        // A refusal for the whole album (not a member, the album closed): its
        // own words, and no more tries. One photo that didn't make it: counted.
        if (failure?.code && failure.code !== "bad_input") { said = WORDS[failure.code] || failure.message || "A photo couldn't be added."; break; }
        failed++;
      }
    }
    busy = false;
    await load();
    if (!album) { box.append(el("p", "dv-said", said || uploadedWords(done, failed))); return; }
    // A pick capped to the room left: one line in place of the cap's (QA, 11/27).
    // Led as the rest (Product 12/01): "3 photos added. You've reached 20, …".
    if (!said && left && album?.refusal === "full") return draw("", [uploadedWords(done, 0), `You've reached ${album.most || 20}, the most for one driver.`].filter(Boolean).join(". "));
    if (!said && left) said = `Added ${files.length}. You had room for ${files.length} more, so ${left} ${left === 1 ? "wasn't" : "weren't"} added.`;
    // As the apps say it (Product 12/01, E9-5).
    if (!said) said = uploadedWords(done, failed);
    // At the cap, its one line (albumWords) says it all.
    if (said && album?.refusal !== "full") draw(said);
  });
  await load();
  return { reload: load };
}

/// The club route page's cover and album in one (Chris 12/09, option C; the
/// apps' ClubCoverAlbumLayout): the photos newest first, hidden ones left out
/// (the organizers', marked in the album); the big tile the cover, else the
/// newest photo, else none; beside it at most two; "+N" the photos not shown.
/// → { big: "cover" | a photo | null, side: [photos], more, shown: the
/// mosaic's photos newest first (the big one first when it's a photo), all:
/// every photo newest first, hidden ones too (the viewer's: the web's only
/// album on this page, so an uploader still reaches a hidden one of theirs) }.
/// `inAlbum`: the cover is the photo marked `cover`.
export function mosaicLayout(hasCover, photos, inAlbum = hasCover) {
  const time = (p) => { const t = Date.parse(p?.created_at || ""); return Number.isFinite(t) ? t : null; };
  const all = (photos || []).map((p, i) => [p, i]).filter(([p]) => p && p.url).sort(([a, i], [b, j]) => {
    const x = time(a), y = time(b);
    if (x !== null && y !== null && x !== y) return y - x;
    if (x !== null && y === null) return -1;
    if (x === null && y !== null) return 1;
    return i - j;
  }).map(([p]) => p);
  // The cover, when it's one of the album's (0235), isn't beside itself or in the +N.
  const shown = all.filter((p) => !p.hidden && !(hasCover && inAlbum && p.cover));
  const rest = shown.slice();
  const big = hasCover ? "cover" : rest.length ? rest.shift() : null;
  const side = rest.slice(0, 2);
  return { big, side, more: Math.max(0, rest.length - side.length), shown, all };
}

/// The mosaic itself: the big tile two thirds wide (the whole width with
/// nothing beside it), the side's photos stacked, "+N" over the lower one.
/// `locked` (not a member, or signed out; only with a cover): the side
/// the cover blurred and a lock, never anyone's photos. Null when there's
/// nothing to show.
export function drawMosaic({ cover = null, layout, locked = false, onPhoto = () => {}, onMore = null, onCover = () => {}, onLocked = null, lockedLabel = "" }) {
  if (!layout.big && !locked) return null;
  const box = el("div", "dx-mos");
  const lockedSide = locked && layout.big === "cover";
  if (!lockedSide && !layout.side.length) box.classList.add("solo");
  const open = (url, go) => {
    const a = el("a", "dx-mos-open");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    const img = el("img");
    img.alt = "";
    img.src = url;
    a.append(img);
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      go();
    });
    return a;
  };
  const bigTile = el("div", "dx-mos-big");
  if (layout.big === "cover" && cover.opens === false) {
    // The drive's own photo: shown, opens nothing (as the apps').
    const img = el("img");
    img.alt = "";
    img.src = cover.url;
    bigTile.append(img);
  } else if (layout.big === "cover") {
    bigTile.append(open(cover.url, onCover));
    if (cover.credit) {
      const credit = el(cover.credit_url ? "a" : "span", "dx-mos-credit", `Photo: ${cover.credit}`);
      if (cover.credit_url) { credit.href = cover.credit_url; credit.target = "_blank"; credit.rel = "noopener nofollow"; }
      bigTile.append(credit);
    }
  } else if (layout.big) {
    bigTile.append(open(layout.big.url, () => onPhoto(layout.big)));
  }
  box.append(bigTile);
  if (lockedSide) {
    const side = el("div", "dx-mos-lock");
    // The whole locked side is the join row's button (Product 12/11): a tap does what it does, and it reads as
    // it (its label); without one, a picture saying the album is the members'.
    if (onLocked) {
      side.setAttribute("role", "button");
      side.tabIndex = 0;
      side.setAttribute("aria-label", lockedLabel || DRIVE_WORDS.albumMembers);
      side.addEventListener("click", () => onLocked());
      side.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLocked(); } });
    } else {
      side.setAttribute("role", "img");
      side.setAttribute("aria-label", DRIVE_WORDS.albumMembers);
    }
    // The cover itself, heavily blurred and a little darkened, the white lock over it (Chris 12/10: not the
    // coloured blocks; the apps too): this viewer sees the cover already, never anyone's photos. It fails to
    // load: the side's neutral grey.
    const blur = el("img", "dx-mos-blur");
    blur.alt = "";
    blur.setAttribute("aria-hidden", "true");
    blur.decoding = "async";
    blur.addEventListener("error", () => blur.remove());
    blur.src = cover.url;
    side.append(blur, lockIcon());
    box.append(side);
    return box;
  }
  layout.side.forEach((p, i) => {
    const tile = el("div", `dx-mos-sm${layout.side.length === 1 ? " one" : ""}`);
    const more = i === 1 && layout.more > 0;
    // "+N" opens the album's grid (Chris 12/10), else the viewer at this photo.
    const a = open(p.url, () => (more && onMore ? onMore() : onPhoto(p)));
    if (more) a.append(el("span", "dx-mos-more", `+${layout.more}`));
    tile.append(a);
    box.append(tile);
  });
  return box;
}

const svg = (w, h, view, inner) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ width: w, height: h, viewBox: view, fill: "none", stroke: "currentColor", "aria-hidden": "true" })) s.setAttribute(k, v);
  s.innerHTML = inner;
  return s;
};
const plusIcon = () => svg(16, 16, "0 0 22 22", '<path d="M11 3v16M3 11h16" stroke-width="2.8" stroke-linecap="round"/>');
const lockIcon = () => svg(22, 26, "0 0 22 26", '<rect x="2" y="11" width="18" height="13" rx="3" stroke-width="2.4"/><path d="M6 11V7a5 5 0 0 1 10 0v4" stroke-width="2.4"/>');

/// The cover full screen, its credit under it, as the route's picture opens.
export function viewCover(cover) {
  if (!cover?.url) return;
  openImageView({ src: cover.url, alt: "", credit: cover.credit ? `Photo: ${cover.credit}` : "" });
}

/// "48 photos", "1 photo"; none: "".
export const photosCount = (n) => (n ? `${n} ${n === 1 ? "photo" : "photos"}` : "");

/// The viewer's line: who added it ("You" for your own; drive_album's `by`,
/// when the server sends it) and when: "Today 9:41 AM", "Sat 9:41 AM" this
/// past week, else "Nov 28" (as the apps; App Dev 12/01).
export function photoCredit(p, now = new Date()) {
  const who = p.mine ? "You" : (p.by || "");
  return [who, whenAdded(p.created_at, now)].filter(Boolean).join(" · ");
}
export function whenAdded(iso, now = new Date()) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return "";
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86400000);
  if (days === 0) return `Today ${time}`;
  if (days > 0 && days < 7) return `${at.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/// After adding photos (Product 12/01, E9-5; the apps' words): "5 photos
/// added" / "1 photo added"; any that didn't make it: "2 photos didn't
/// upload. Try adding them again." / "1 photo didn't upload. Try adding it again."
export function uploadedWords(done, failed) {
  if (failed) return failed === 1 ? "1 photo didn't upload. Try adding it again." : `${failed} photos didn't upload. Try adding them again.`;
  if (done) return done === 1 ? "1 photo added" : `${done} photos added`;
  return "";
}
