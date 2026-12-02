// A club's look, chosen (Chris via Product, 11/25-26; mock v13): the logo,
// the cover and the color, the same choices at Start a club (steps 2-4)
// and in Customize. `look` is { logo_url, cover_url, color } as stored (null
// for none: the first letter, Carve's coast, Carve green); `extra` the
// list's suggestions ({ logo_url, color }) and, in Customize, the club's
// own route photos. Uploads go through screen-photo (photo-upload.js).
import { el, sessionUserId } from "/assets/club-api.js?v=ab5108fda2";
import { CARVE_GREEN, DEFAULT_COVER, STOCK_COVERS, SWATCHES, clubTitle, lookColors, lookSrc } from "/assets/club-words.js?v=f1fe19520d";
import { logoInto } from "/assets/club-look.js?v=858994b899";
import { uploadPhoto } from "/assets/photo-upload.js?v=c7b700d355";

/// A file asked for, uploaded and checked: → its URL, or null when they
/// changed their mind. `say` shows progress and failures.
export function picker(input, say) {
  return () => new Promise((resolve) => {
    input.value = "";
    input.onchange = async () => {
      const f = input.files[0];
      if (!f) return resolve(null);
      say("Checking the photo…");
      try {
        const up = await uploadPhoto(f, sessionUserId());
        say("");
        resolve(up.url);
      } catch (failure) {
        say(failure.message || "Couldn't add the photo. Try again.");
        resolve(null);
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

/// Logo: the list's (picked for you when the club is on the list), an
/// upload, or none (the first letter).
export function drawLogo(box, look, { name, listLogo, uploaded, pick, change }) {
  const opts = [];
  const choose = (url) => { look.logo_url = url; change(); };
  if (listLogo) {
    const t = tile("lk-opt", look.logo_url === listLogo, "From Carve's club list", () => choose(listLogo));
    const img = el("img", "lk-lg");
    img.alt = "";
    img.src = lookSrc(listLogo);
    t.append(img, el("span", "", "From Carve's club list"));
    opts.push(t);
  } else {
    const t = tile("lk-opt", !look.logo_url, "Your club's first letter", () => choose(null));
    const letter = el("span", "lk-lg lk-letter");
    logoInto(letter, { name, color: look.color });
    t.append(letter, el("span", "", "First letter"));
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
  const up = tile("lk-opt", false, "Upload your own", async () => {
    const url = await pick();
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
  const choose = (url) => { look.cover_url = url; change(); };
  const up = tile("lk-cov lk-cov-up", false, "Upload a cover", async () => {
    const url = await pick();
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
