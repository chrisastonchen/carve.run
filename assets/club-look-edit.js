// A club's look, chosen (Chris via Product, 11/25-26; mock v13): the logo,
// the cover and the color, the same choices at Start a club (steps 2-4)
// and in Customize. `look` is { logo_url, cover_url, color } as stored (null
// for none: the first letter on the pages, Carve's coast, Carve green); `extra` the
// list's suggestions ({ logo_url, color }) and, in Customize, the club's
// own route photos. Uploads go through screen-photo (photo-upload.js).
import { el, sessionUserId } from "/assets/club-api.js?v=ed05725443";
import { CARVE_GREEN, DEFAULT_COVER, STOCK_COVERS, SWATCHES, clubTitle, lookColors, lookSrc } from "/assets/club-words.js?v=faa9a64a58";
import { coverYOf, logoInto } from "/assets/club-look.js?v=deaa5677d5";
import { uploadPhoto } from "/assets/photo-upload.js?v=5d342e561b";

/// A file asked for, uploaded and checked: → its URL, or null when they
/// changed their mind. `say` shows progress and failures; `busy(on)` is
/// told while a photo uploads and is checked (Chris, 11/27: the step's
/// Next waits), and the tile pressed (`from`) spins meanwhile.
export function picker(input, say, busy = () => {}) {
  return (from = null) => new Promise((resolve) => {
    input.value = "";
    input.onchange = async () => {
      const f = input.files[0];
      if (!f) return resolve(null);
      say("Checking the photo…");
      busy(true);
      from?.classList.add("lk-busy");
      from?.setAttribute("aria-busy", "true");
      try {
        const up = await uploadPhoto(f, sessionUserId());
        say("");
        resolve(up.url);
      } catch (failure) {
        say(failure.message || "Couldn't add the photo. Try again.");
        resolve(null);
      } finally {
        from?.classList.remove("lk-busy");
        from?.removeAttribute("aria-busy");
        busy(false);
      }
    };
    input.click();
  });
}

function tile(cls, on, label, onClick) {
  const b = el("button", `${cls}${on ? " on" : ""}`);
  b.type = "button";
  b.setAttribute("aria-pressed", String(on));
  b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  return b;
}

/// Logo: the list's (picked for you when the club is on the list), or an
/// upload. No "First letter" choice (Chris, E2E 11/30: E1-2); a club with
/// neither still shows its first letter on its pages (logoInto).
export function drawLogo(box, look, { listLogo, uploaded, pick, change }) {
  const opts = [];
  const choose = (url) => { look.logo_url = url; change(); };
  if (listLogo) {
    const t = tile("lk-opt", look.logo_url === listLogo, "From Carve's club list", () => choose(listLogo));
    const img = el("img", "lk-lg");
    img.alt = "";
    img.src = lookSrc(listLogo);
    t.append(img, el("span", "", "From Carve's club list"));
    opts.push(t);
  }
  if (uploaded) {
    const t = tile("lk-opt", look.logo_url === uploaded, "Your upload", () => choose(uploaded));
    const img = el("img", "lk-lg");
    img.alt = "";
    img.src = lookSrc(uploaded);
    t.append(img, el("span", "", "Your upload"));
    opts.push(t);
  }
  const up = tile("lk-opt lk-opt-up", false, "Upload your own", async () => {
    const url = await pick(up);
    if (url) { look.uploadedLogo = url; choose(url); }
  });
  const plus = el("span", "lk-lg lk-up", "+");
  up.append(plus, el("span", "", "Upload your own"), el("small", "", "PNG or JPG, square"));
  opts.push(up);
  box.replaceChildren(...opts);
}

/// Cover: an upload, the club's own route photos (Customize), or Carve's
/// stock (coast, the default; desert; forest).
export function drawCover(box, look, { routePhotos = [], uploaded, pick, change }) {
  const current = look.cover_url || DEFAULT_COVER;
  // A new cover starts centered (0149 centers one saved without a position).
  const choose = (url) => { if (url !== look.cover_url) look.cover_y = null; look.cover_url = url; change(); };
  const up = tile("lk-cov lk-cov-up", false, "Upload a cover", async () => {
    const url = await pick(up);
    if (url) { look.uploadedCover = url; choose(url); }
  });
  up.append(el("b", "", "+ Upload"), el("small", "", "Wide photos work best"));
  const photos = [...new Set([uploaded, ...routePhotos].filter(Boolean))].map((url) => ({ url, name: url === uploaded ? "Your upload" : "" }));
  const items = [...photos, ...STOCK_COVERS].map(({ url, name }) => {
    const t = tile("lk-cov", current === url, name || "A photo from your routes", () => choose(url));
    t.style.backgroundImage = `url("${lookSrc(url).replace(/"/g, "%22")}")`;
    if (name) t.append(el("span", "", name));
    return t;
  });
  box.replaceChildren(up, ...items);
}

/// Where the cover sits (Chris, 11/27): the chosen cover in a frame the
/// club page's shape; dragged up or down (or arrow keys) it sets
/// look.cover_y, 0 its top at the top to 1 its bottom at the bottom.
/// `change` once a drag or key ends. A photo with nothing to move (as wide
/// as the frame or wider) says so.
export function drawCoverPosition(box, look, { change }) {
  const url = lookSrc(look.cover_url || DEFAULT_COVER);
  const frame = el("div", "lk-pos-frame");
  frame.tabIndex = 0;
  frame.setAttribute("role", "slider");
  frame.setAttribute("aria-label", "Where the cover sits: drag up or down");
  frame.setAttribute("aria-valuemin", "0");
  frame.setAttribute("aria-valuemax", "100");
  frame.style.backgroundImage = `url("${url.replace(/"/g, "%22")}")`;
  const hint = el("span", "lk-pos-hint", "Drag to move the photo up or down");
  frame.append(hint);
  const note = el("p", "lk-pos-note");
  box.replaceChildren(el("p", "lk-pos-lbl", "Position"), frame, note);
  let y = Number.isFinite(look.cover_y) ? look.cover_y : 0.5;
  let range = 0; // px of photo above and below the frame, together
  const show = () => {
    frame.style.backgroundPosition = `50% ${Math.round(y * 1000) / 10}%`;
    frame.setAttribute("aria-valuenow", String(Math.round(y * 100)));
    frame.setAttribute("aria-valuetext", y < 0.34 ? "Top of the photo" : y > 0.66 ? "Bottom of the photo" : "Middle of the photo");
  };
  const measure = (img) => {
    const w = frame.clientWidth, h = frame.clientHeight;
    range = img.naturalWidth ? Math.max(0, (w * img.naturalHeight) / img.naturalWidth - h) : 0;
    frame.classList.toggle("lk-pos-still", range < 2);
    note.textContent = range < 2 ? "This photo already fills the frame top to bottom." : "";
  };
  const img = new Image();
  img.onload = () => measure(img);
  img.src = url;
  // The frame's width follows the page: measured again with it (and gone with the frame).
  new ResizeObserver(() => img.complete && measure(img)).observe(frame);
  const set = (v) => { y = Math.min(1, Math.max(0, v)); look.cover_y = Math.round(y * 1000) / 1000; show(); };
  let from = null;
  frame.addEventListener("pointerdown", (e) => {
    if (range < 2) return;
    from = { py: e.clientY, y };
    frame.setPointerCapture(e.pointerId);
    frame.classList.add("lk-pos-drag");
    e.preventDefault();
  });
  // Dragging the photo down shows more of its top: y falls.
  frame.addEventListener("pointermove", (e) => { if (from) set(from.y - (e.clientY - from.py) / range); });
  const end = () => { if (!from) return; from = null; frame.classList.remove("lk-pos-drag"); change(); };
  frame.addEventListener("pointerup", end);
  frame.addEventListener("pointercancel", end);
  frame.addEventListener("keydown", (e) => {
    const step = { ArrowUp: -0.05, ArrowDown: 0.05, Home: -1, End: 1 }[e.key];
    if (step === undefined || range < 2) return;
    e.preventDefault();
    set(y + step);
  });
  frame.addEventListener("keyup", (e) => { if (["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key) && range >= 2) change(); });
  show();
}

/// The swatches' names for screen readers (Product 12/01: the first five as
/// the apps; the other seven proposed by Web Dev, on the copy list to confirm).
const SWATCH_NAMES = {
  "#6FD39A": "Carve green", "#2F6FD6": "Blue", "#E0A12E": "Gold", "#8C6BD8": "Purple", "#D8DDE0": "Silver",
  "#1E3A8A": "Navy", "#B3162B": "Red", "#8F0E1E": "Maroon", "#E2561B": "Orange", "#9C7A1C": "Bronze", "#0B5D1E": "Racing green", "#5C5C62": "Slate",
};

/// Color: the list's first, then Carve's twelve. No hex (Chris, 12/01: "too
/// prone to error and bad UIs"); a club whose color isn't one of these keeps
/// it, first and picked, as its current color, till a swatch is chosen.
export function drawColor(box, look, { listColor, change }) {
  const current = (look.color || CARVE_GREEN).toUpperCase();
  const offered = [...new Set([listColor, ...SWATCHES].filter(Boolean).map((c) => c.toUpperCase()))];
  const kept = /^#[0-9A-F]{6}$/.test(current) && !offered.includes(current) ? current : null;
  const row = el("div", "lk-sws");
  for (const c of kept ? [kept, ...offered] : offered) {
    // Read aloud as names, never hex (Product, 12/01; QA S3; as the apps).
    const name = c === kept ? "Your club's current color" : c === listColor?.toUpperCase() ? "Your club's color" : SWATCH_NAMES[c] || "A color";
    const t = tile("lk-sw", current === c, name, () => { look.color = c; change(); });
    t.style.background = c;
    row.append(t);
  }
  box.replaceChildren(row, el("p", "lk-swl", listColor ? "First: your club's color from Carve's list." : "Pick one."));
}

/// The preview (step 4): the cover, the logo (its first letter on the color) and the name.
export function drawPreview(box, look, org) {
  const t = clubTitle(org);
  const colors = lookColors(look.color);
  box.style.backgroundImage = `url("${lookSrc(look.cover_url || DEFAULT_COVER).replace(/"/g, "%22")}")`;
  box.style.backgroundPosition = `50% ${coverYOf({ cover_url: look.cover_url, cover_y: look.cover_y })}`;
  const logo = el("span", "cl-logo lk-pv-logo");
  logoInto(logo, { ...org, logo_url: look.logo_url, color: look.color });
  const words = el("div", "lk-pv-words");
  if (t.kicker) words.append(el("span", "cl-kick", t.kicker));
  words.append(el("b", "lk-pv-name", t.name));
  // No "+ Plan a drive" in the preview: it wasn't a real button (Chris 12/01, via DevOps).
  const inner = el("div", "lk-pv-in");
  inner.append(logo, words);
  box.replaceChildren(inner);
}
