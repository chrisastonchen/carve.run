// A street view, full screen over the planner (Chris approved Product's
// mock v4, 11/13): MapillaryJS (vendor/mapillary, MIT), loaded only the
// first time one is opened. The place's name and the capture date ("Over
// 3 yrs old" after it when it is), ‹ Back and Forward › along the same
// capture run with where it is in it, the credit with a link to the image
// on Mapillary, "360° · drag to look around" on a panorama, ✕ and Esc to
// close (focus kept inside, and given back). The token is Mapillary's
// client token, from the planner's photos answer; it's never in web/.

const VENDOR = "/plan/vendor/mapillary/";
const SECONDS_OLD = 3 * 365.25 * 86400;
let loading = null;

/// MapillaryJS, once: its script and stylesheet. → window.mapillary.
function load() {
  if (window.mapillary) return Promise.resolve(window.mapillary);
  loading ||= new Promise((done, fail) => {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: `${VENDOR}mapillary.css?v=412` });
    document.head.append(css);
    const js = Object.assign(document.createElement("script"), { src: `${VENDOR}mapillary.js?v=412`, async: true });
    js.onload = () => (window.mapillary ? done(window.mapillary) : fail(new Error("no viewer")));
    js.onerror = () => { loading = null; fail(new Error("couldn't load")); };
    document.head.append(js);
  });
  return loading;
}

/// "Jun 10, 2023" and whether it's over 3 years old.
export function dateOf(ms, now = Date.now()) {
  if (!Number.isFinite(ms)) return { text: "", old: false };
  return { text: new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }), old: (now - ms) / 1000 > SECONDS_OLD };
}

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/// The image ids of a capture run, in order (Mapillary's image_ids).
async function runOf(sequenceId, token) {
  try {
    const res = await fetch(`https://graph.mapillary.com/image_ids?sequence_id=${encodeURIComponent(sequenceId)}`, { headers: { Authorization: `OAuth ${token}` } });
    const ids = res.ok ? ((await res.json()).data || []).map((x) => String(x.id)) : [];
    return ids.length ? ids : null;
  } catch {
    return null;
  }
}

/// A Commons thumbnail at Commons's standard widths (it serves 960, 1280
/// and 1920, not 1600): a srcset for the screen; null for another URL.
export function commonsSizes(thumb) {
  const m = /^(https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^/?#]+\/)\d+px-([^/?#]+)/.exec(String(thumb || ""));
  if (!m) return null;
  return [960, 1280, 1920].map((w) => `${m[1]}${w}px-${m[2]} ${w}w`).join(", ");
}

/// The shell both viewers share: the stage, the name, ✕, Esc and Tab kept
/// inside, focus given back. → { box, stage, head, said, shut }.
function shell(label, place, closeLabel, back, onShut = () => {}) {
  const box = el("div", "sv");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", label);
  const stage = el("div", "sv-stage");
  const head = el("div", "sv-head");
  head.append(el("b", "", place));
  const close = el("button", "sv-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", closeLabel);
  const said = el("p", "sv-said");
  said.setAttribute("role", "status");
  box.append(stage, el("div", "sv-top"), el("div", "sv-bottom"), head, close);
  const shut = () => {
    document.removeEventListener("keydown", keys, true);
    onShut();
    box.remove();
    document.body.classList.remove("sv-open");
    if (back && document.contains(back)) back.focus();
  };
  // Esc closes; Tab stays inside.
  function keys(e) {
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation();
      // An open ··· menu closes first, the viewer on the next Escape (QA, 12/01).
      const open = box.querySelector(".sv-menu:not([hidden])");
      if (open) { open.hidden = true; const more = box.querySelector(".sv-more"); more?.setAttribute("aria-expanded", "false"); more?.focus(); return; }
      shut(); return;
    }
    if (e.key !== "Tab") return;
    const stops = [...box.querySelectorAll("button:not([disabled]), a[href]")];
    if (!stops.length) return;
    const first = stops[0], last = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener("keydown", keys, true);
  close.addEventListener("click", shut);
  // Over an open modal dialog (the album grid, 12/10), inside it: a modal sits in the
  // top layer, above anything added to the body.
  const host = () => { try { return document.querySelector("dialog:modal") || document.body; } catch { return document.body; } };
  return { box, stage, head, close, said, shut, show: () => { host().append(box); document.body.classList.add("sv-open"); close.focus(); } };
}

/// A Commons photo full screen (Chris, 11/15: not Commons's file page), in
/// the street view's shell: the larger picture, the place's name, "Photo:
/// <author> · <licence>" with the licence linking to the file's page on
/// Commons (a new tab), ✕ and Esc. `back`: what has the focus after.
export function openPhotoView({ place, photo, back = document.activeElement }) {
  const v = shell(`Photo: ${place}`, place, "Close the photo", back);
  v.box.classList.add("sv-photo");
  const img = el("img", "sv-img");
  img.alt = place;
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  const sizes = commonsSizes(photo.thumb);
  img.addEventListener("load", () => v.box.classList.add("in"));
  // A size Commons won't make: the thumbnail the card had; none: said.
  img.addEventListener("error", () => {
    if (img.srcset) { img.removeAttribute("srcset"); img.src = photo.thumb; return; }
    img.remove();
    v.said.textContent = "Couldn't open the photo.";
  });
  if (sizes) { img.sizes = "100vw"; img.srcset = sizes; }
  img.src = photo.thumb;
  v.stage.append(img);
  const credit = el("div", "sv-credit", `Photo: ${photo.author ? `${photo.author} · ` : ""}`);
  const licence = el("a", "", photo.licence || "Wikimedia Commons");
  licence.href = photo.link;
  licence.target = "_blank";
  licence.rel = "noopener";
  credit.append(licence);
  v.box.append(credit, v.said);
  v.show();
  return { close: v.shut };
}

/// Any picture full screen in the same shell (Chris's app note, 12/01: the
/// drive album's photos): `src` large, `title` on top (may be empty), and
/// `credit`, the bottom scrim's line (the uploader and when). ✕ and Esc.
/// On a page without plan.css, its stylesheet first.
/// `gallery` (the drive album, boards 8 and 9): { size, index, at(i) → { src,
/// credit, actions, label } } steps through photos: "12 of 48" and the
/// photo's day on top, ‹ › and ← → (round from the last to the first), and on
/// a phone a swipe (the next one peeking in), a swipe down closing.
export function openImageView({ src, alt = "", title = "", credit = "", actions = null, back = document.activeElement, gallery = null }) {
  if (gallery) return openGallery({ gallery, back });
  // Shown once its styles are in, never unstyled (a slow phone).
  let styled = Promise.resolve();
  if (!document.querySelector('link[href^="/plan/plan.css"], link[href^="/plan/photo-view.css"]')) {
    const css = el("link");
    css.rel = "stylesheet";
    css.href = "/plan/photo-view.css?v=1";
    styled = new Promise((done) => { css.onload = done; css.onerror = done; });
    document.head.append(css);
  }
  // An album photo's own actions (Chris's app change, 12/01): ✕ top left, ··· top right.
  if (actions?.length && !document.querySelector('link[href^="/plan/photo-actions.css"]')) {
    const css2 = el("link");
    css2.rel = "stylesheet";
    css2.href = "/plan/photo-actions.css?v=1";
    const had = styled;
    styled = Promise.all([had, new Promise((done) => { css2.onload = done; css2.onerror = done; })]);
    document.head.append(css2);
  }
  const v = shell(title || alt || "Photo", title, "Close the photo", back);
  v.box.classList.add("sv-photo");
  const img = el("img", "sv-img");
  img.alt = alt;
  img.decoding = "async";
  img.addEventListener("load", () => v.box.classList.add("in"));
  img.addEventListener("error", () => { img.remove(); v.said.textContent = "Couldn't open the photo."; });
  img.src = src;
  v.stage.append(img);
  if (credit) v.box.append(el("div", "sv-credit", credit));
  v.box.append(v.said);
  // ··· with the photo's actions (`actions`: [{ label, confirm?, run }]): one
  // with `confirm` asks again first, its label changing; any closes the viewer, then runs.
  if (actions?.length) {
    v.box.classList.add("sv-album");
    const box = el("div", "sv-more-box");
    const more = el("button", "sv-more", "···");
    more.type = "button";
    more.setAttribute("aria-haspopup", "menu");
    more.setAttribute("aria-expanded", "false");
    more.setAttribute("aria-label", "More for this photo");
    const menu = el("div", "sv-menu");
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    const toggle = (open) => { menu.hidden = !open; more.setAttribute("aria-expanded", String(open)); };
    more.addEventListener("click", (e) => { e.stopPropagation(); toggle(menu.hidden); });
    v.box.addEventListener("click", (e) => { if (!e.target.closest(".sv-more-box")) toggle(false); });
    for (const a of actions) {
      const b = el("button", `sv-menu-item${a.danger ? " danger" : ""}`, a.label);
      b.type = "button";
      b.setAttribute("role", "menuitem");
      let armed = false;
      b.addEventListener("click", () => {
        if (a.confirm && !armed) { armed = true; b.textContent = a.confirm; return; }
        v.shut();
        a.run();
      });
      menu.append(b);
    }
    box.append(more, menu);
    v.box.append(box);
  }
  styled.then(() => v.show());
  return { close: v.shut };
}

/// Opens the viewer on `imageId`. `back`: what has the focus after.
export async function openStreetView({ place, imageId, token, back = document.activeElement }) {
  let viewer = null;
  const v = shell(`Street view: ${place}`, place, "Close the street view", back, () => { try { viewer?.remove(); } catch {} });
  const { box, stage, said, shut } = v;
  const when = el("span", "sv-date");
  v.head.append(when);
  const steps = el("div", "sv-steps");
  const prev = el("button", "", "‹ Back");
  prev.type = "button";
  prev.setAttribute("aria-label", "Step back along the road");
  const pos = el("span", "sv-pos");
  const next = el("button", "", "Forward ›");
  next.type = "button";
  next.setAttribute("aria-label", "Step forward along the road");
  steps.append(prev, pos, next);
  const credit = el("div", "sv-credit", "© Mapillary contributors · CC BY-SA · ");
  const on = el("a", "", "View on Mapillary ↗");
  on.target = "_blank";
  on.rel = "noopener";
  on.href = `https://www.mapillary.com/app/?pKey=${encodeURIComponent(imageId)}`;
  credit.append(on);
  const pano = el("div", "sv-360", "360° · drag to look around");
  pano.hidden = true;
  box.append(steps, credit, pano, said);
  v.show();

  let run = null;
  let at = imageId;
  const place_ = () => {
    const i = run ? run.indexOf(at) : -1;
    pos.textContent = run && i >= 0 ? `${i + 1} of ${run.length}` : "";
    prev.disabled = !run || i <= 0;
    next.disabled = !run || i < 0 || i >= run.length - 1;
    on.href = `https://www.mapillary.com/app/?pKey=${encodeURIComponent(at)}`;
  };
  const step = (by) => {
    const i = run ? run.indexOf(at) : -1;
    const to = run?.[i + by];
    if (to) viewer.moveTo(to).catch(() => {});
  };
  prev.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  place_();

  try {
    const mly = await load();
    if (!box.isConnected) return;
    viewer = new mly.Viewer({ accessToken: token, container: stage, component: { cover: false, sequence: false, attribution: false, bearing: false, zoom: false, direction: false } });
    viewer.on("image", async (e) => {
      const image = e.image;
      at = String(image.id);
      const d = dateOf(image.capturedAt);
      when.textContent = d.text;
      if (d.old) {
        when.append(" · ");
        when.append(el("span", "sv-old", "Over 3 yrs old"));
      }
      const spherical = image.cameraType === "spherical" || image.cameraType === "equirectangular";
      pano.hidden = !spherical;
      box.classList.toggle("pano", spherical);
      if (!run && image.sequenceId) run = await runOf(image.sequenceId, token);
      place_();
    });
    // The image itself, so a missing one is said, not a blank screen.
    await viewer.moveTo(imageId);
  } catch {
    box.classList.add("failed");
    said.textContent = "Couldn't open the street view.";
    steps.hidden = true;
  }
  return { close: shut };
}


const HINT_KEY = "carve.album.swipe-hint";
/// The album's viewer (openImageView's `gallery`): the same shell, one photo
/// at a time, its ··· its own.
function openGallery({ gallery, back }) {
  const sheets = [["/plan/photo-view.css?v=1", 'link[href^="/plan/plan.css"], link[href^="/plan/photo-view.css"]'],
    ["/plan/photo-actions.css?v=1", 'link[href^="/plan/photo-actions.css"]'], ["/plan/photo-gallery.css?v=1", 'link[href^="/plan/photo-gallery.css"]']];
  const loads = [];
  for (const [href, have] of sheets) {
    if (document.querySelector(have)) continue;
    const css = el("link");
    css.rel = "stylesheet";
    css.href = href;
    loads.push(new Promise((done) => { css.onload = done; css.onerror = done; }));
    document.head.append(css);
  }
  let i = Math.max(0, Math.min(gallery.size - 1, gallery.index || 0));
  // ✕, Esc or a swipe down: the arrow keys go with it.
  const v = shell("Photo viewer", "", "Close the photo", back, () => document.removeEventListener("keydown", arrows));
  v.box.classList.add("sv-photo", "sv-album", "sv-gallery");
  const img = el("img", "sv-img");
  img.alt = "";
  img.decoding = "async";
  img.addEventListener("load", () => v.box.classList.add("in"));
  img.addEventListener("error", () => { v.said.textContent = "Couldn't open the photo."; });
  const peek = el("img", "sv-peek");
  peek.alt = "";
  peek.setAttribute("aria-hidden", "true");
  v.stage.append(img, peek);
  const count = el("span", "sv-count");
  const day = el("small", "sv-day");
  v.head.replaceChildren(count, day);
  const creditBox = el("div", "sv-credit");
  const prev = el("button", "sv-nav prev");
  prev.type = "button";
  prev.setAttribute("aria-label", "Previous photo");
  prev.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
  const next = el("button", "sv-nav next");
  next.type = "button";
  next.setAttribute("aria-label", "Next photo");
  next.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M9 5l7 7-7 7"></path></svg>';
  const keysHint = el("p", "sv-keys", "Use ← → to move between photos");
  const more = el("div", "sv-more-box");
  v.box.append(creditBox, prev, next, keysHint, v.said, more);
  const single = gallery.size < 2;
  prev.hidden = next.hidden = keysHint.hidden = single;
  // The phone's first open: how to move and close (board 9).
  let seen = true;
  try { seen = !!localStorage.getItem(HINT_KEY); localStorage.setItem(HINT_KEY, "1"); } catch {}
  if (!seen && !single) {
    const tip = el("div", "sv-swipe-hint");
    tip.append(el("b", "", "‹ Swipe for more ›"), el("span", "", "Swipe down or tap ✕ to close"));
    v.box.append(tip);
  }
  const wrap = (k) => (k + gallery.size) % gallery.size;
  function show(k) {
    i = wrap(k);
    const item = gallery.at(i);
    v.said.textContent = "";
    v.box.classList.remove("in");
    img.style.transform = "";
    img.src = item.src;
    count.textContent = `${i + 1} of ${gallery.size}`;
    day.textContent = item.label || "";
    creditBox.textContent = item.credit || "";
    drawMore(item.actions || []);
  }
  // ··· with this photo's actions (as openImageView's).
  function drawMore(actions) {
    more.replaceChildren();
    more.hidden = !actions.length;
    if (!actions.length) return;
    const btn = el("button", "sv-more", "···");
    btn.type = "button";
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "More for this photo");
    const menu = el("div", "sv-menu");
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    const toggle = (open) => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
    btn.addEventListener("click", (e) => { e.stopPropagation(); toggle(menu.hidden); });
    for (const a of actions) {
      const b = el("button", `sv-menu-item${a.danger ? " danger" : ""}`, a.label);
      b.type = "button";
      b.setAttribute("role", "menuitem");
      let armed = false;
      b.addEventListener("click", () => {
        if (a.confirm && !armed) { armed = true; b.textContent = a.confirm; return; }
        shut();
        a.run();
      });
      menu.append(b);
    }
    more.append(btn, menu);
  }
  v.box.addEventListener("click", (e) => { if (!e.target.closest(".sv-more-box")) { const m = more.querySelector(".sv-menu"); if (m) m.hidden = true; } });
  prev.addEventListener("click", () => show(i - 1));
  next.addEventListener("click", () => show(i + 1));
  function arrows(e) {
    if (single || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); show(i - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); show(i + 1); }
  }
  document.addEventListener("keydown", arrows);
  const shut = v.shut;
  // A finger: sideways moves (the next peeking in at the edge), down closes.
  let from = null;
  v.stage.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    from = { x: e.clientX, y: e.clientY, way: null };
  });
  v.stage.addEventListener("pointermove", (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    from.way ||= Math.abs(dx) > 8 || Math.abs(dy) > 8 ? (Math.abs(dx) > Math.abs(dy) ? "side" : "down") : null;
    if (from.way === "side" && !single) {
      img.style.transform = `translateX(${dx}px)`;
      const k = wrap(dx < 0 ? i + 1 : i - 1);
      if (peek.dataset.k !== String(k)) { peek.dataset.k = String(k); peek.src = gallery.at(k).src; }
      peek.style.transform = `translateX(calc(${dx < 0 ? "100%" : "-100%"} + ${dx}px))`;
      peek.classList.add("on");
    }
    if (from.way === "down" && dy > 0) img.style.transform = `translateY(${dy}px)`;
  });
  const end = (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y, way = from.way;
    from = null;
    peek.classList.remove("on");
    peek.style.transform = "";
    if (way === "side" && Math.abs(dx) > 60 && !single) return show(dx < 0 ? i + 1 : i - 1);
    if (way === "down" && dy > 90) return shut();
    img.style.transform = "";
  };
  v.stage.addEventListener("pointerup", end);
  v.stage.addEventListener("pointercancel", end);
  show(i);
  Promise.all(loads).then(() => v.show());
  return { close: shut, show };
}
