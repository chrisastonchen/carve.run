// A drive's album (Chris via Product, 11/25-26; 0141): one shared set of
// photos on the drive page and on its day links. Organizers add, and anyone
// signed in who opens one of its day links, at any time (0142; the server
// decides: drive_album's refusal). Anyone who can open the drive sees it;
// nobody sees who added which, only "yours".
// Your own you can delete; organizers hide any (the file stays); anyone
// signed in can report one, as route photos.
import { armReset, el, publicRpc, rpc, sessionUserId, signedIn, WORDS } from "/assets/club-api.js?v=155cf57240";
import { removePhoto, signAlbum, uploadPhoto } from "/assets/photo-upload.js?v=5235892381";
import { openImageView } from "/plan/street-view.js?v=6";
import { albumWords } from "/assets/club-words.js?v=cb0b9e8cf0";
import { count } from "/assets/site-events.js?v=a350325606";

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
export async function renderAlbum({ box, add, file, where, onState }) {
  let album = null;
  let busy = false;
  let deleting = null; // the photo whose Delete is armed (asked twice, QA 11/27)
  let view = savedView();
  const ask = (name, body) => (sessionUserId() ? rpc(name, body) : publicRpc(name, body));
  async function load() {
    try {
      album = await ask("drive_album", { p_drive_id: where.driveId || null, p_token: where.token || null });
    } catch (failure) {
      album = null;
      box.replaceChildren(el("p", "dv-empty", failure?.code === "not_found" ? "This drive has no album." : "The album couldn't be loaded."));
      add.hidden = true;
      return;
    }
    if (!album) { box.replaceChildren(); add.hidden = true; return; }
    // Private photos (0160) come as paths: signed for this session, once a load.
    const signed = await signAlbum((album.photos || []).filter((p) => p.path && !p.url).map((p) => p.path));
    for (const p of album.photos || []) if (p.path && !p.url) p.url = signed[p.path] || "";
    album.photos = (album.photos || []).filter((p) => p.url);
    draw();
    onState?.(album);
  }
  function draw(said = "", note = "") {
    const photos = album.photos || [];
    add.hidden = true;
    const canAdd = !album.refusal;
    const words = albumWords(album);
    // One line under the header, every state (E2-6).
    const parts = [el("p", "dv-note dv-album-line", words.line)];
    if (photos.length && words.note) parts.push(el("p", "dv-note", note || words.note));
    if (!photos.length && (words.empty || words.note)) parts.push(el("p", "dv-note", words.empty || words.note));
    // Empty and you may add: Add Photos as the album's first tile all the
    // same, in the club's colour, no Grid | List (Chris, 11/30: as the app).
    if (!photos.length && canAdd) {
      const grid = el("div", "dv-album empty");
      grid.append(addTile());
      parts.push(grid);
    }
    if (photos.length) {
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
  // The first tile (a grid's) or row (a list's): + Add Photos.
  function addTile() {
    const b = el("button", "dv-ph-add");
    b.type = "button";
    b.disabled = busy;
    b.append(el("span", "dv-ph-add-plus", "+"), el("span", "dv-ph-add-t", busy ? "Adding…" : "Add Photos"));
    b.addEventListener("click", () => add.click());
    return b;
  }
  function tile(p, lead) {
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
    if (acts.length) {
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
  // The viewer's ··· (Chris's app change, 12/01): the tile's actions by role,
  // Delete asked twice there too; each closes the viewer, then runs.
  function viewerActions(p) {
    const out = [];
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
    if (!picked.length || !album) return;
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
