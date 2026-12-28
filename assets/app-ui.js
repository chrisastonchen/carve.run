// carve.run 2.0's shared parts (Chris 12/21: every page looks exactly like
// the mockups, "Carve web 2.0"): its icons, buttons, avatars, club marks and
// the `html` tag the 2.0 pages are written with. Styles: app.css.

/// Text into markup. Everything put into an html`` template is escaped,
/// other html`` pieces and arrays of them excepted; null, undefined and
/// false put in nothing.
class Markup { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const piece = (v) => (v == null || v === false || v === true ? "" : v instanceof Markup ? v.s : Array.isArray(v) ? v.map(piece).join("") : esc(v));
export const html = (strings, ...values) => new Markup(strings.reduce((out, s, i) => out + s + (i < values.length ? piece(values[i]) : ""), ""));
/// Markup of our own, never anything a person typed.
const own = (s) => new Markup(s);
/// Puts an html`` piece in `box`; nothing ("") empties it.
export function draw(box, markup) {
  if (!markup) { box.textContent = ""; return box; }
  if (!(markup instanceof Markup)) throw new TypeError("draw() takes html``");
  box.innerHTML = markup.s;
  return box;
}
/// An address for href or src: this site's or https, else nothing (a
/// "javascript:" one in stored data never runs).
export const url = (v) => (typeof v === "string" && (/^\/(?!\/)/.test(v) || /^https:\/\//i.test(v)) ? v : "");
/// A picture that doesn't load leaves its box's own grey, never the browser's
/// broken-picture mark (a route's map, someone's photo since taken down).
globalThis.document?.addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement && !e.target.alt) e.target.style.visibility = "hidden"; }, true);

// ── Icons ──
const HOME = "M7.68,20.88 L7.34,20.86 L6.65,20.70 L6.01,20.39 L5.45,19.95 L5.01,19.39 L4.70,18.75 L4.54,18.06 L4.53,11.43 L4.58,10.96 L4.74,10.49 L5.01,10.08 L5.16,9.90 L10.07,5.07 L10.54,4.71 L11.09,4.44 L11.69,4.31 L12.31,4.31 L12.91,4.44 L13.46,4.71 L13.93,5.07 L18.84,9.90 L19.07,10.17 L19.26,10.49 L19.42,10.96 L19.48,11.43 L19.48,17.72 L19.40,18.41 L19.16,19.08 L18.78,19.68 L18.28,20.18 L17.68,20.56 L17.01,20.80 L16.32,20.88 Z M16.28,19.12 L16.77,19.04 L17.19,18.81 L17.51,18.46 L17.69,18.02 L17.73,17.68 L17.73,11.46 L17.69,11.28 L17.59,11.13 L12.74,6.35 L12.44,6.14 L12.00,6.04 L11.56,6.14 L11.26,6.35 L6.41,11.13 L6.31,11.28 L6.28,11.46 L6.28,17.68 L6.36,18.17 L6.59,18.59 L6.94,18.91 L7.38,19.09 L7.72,19.12 Z M7.72,20.00 L7.73,12.80 L7.95,11.86 L8.33,11.33 L8.86,10.95 L9.80,10.73 L14.20,10.73 L15.14,10.95 L15.67,11.33 L16.05,11.86 L16.27,12.80 L16.27,20.00 L14.53,20.00 L14.53,12.80 L14.43,12.57 L14.20,12.47 L9.80,12.47 L9.57,12.57 L9.47,12.80 L9.47,20.00 Z M9.47,13.53 L14.53,13.53 L14.53,15.28 L9.47,15.28 Z M9.47,16.32 L14.53,16.32 L14.53,18.07 L9.47,18.07 Z";
const FLAG = "M4.582,5.247 L4.744,4.715 L5.173,4.363 L5.539,4.290 L6.497,4.290 L6.497,19.923 L6.335,20.455 L5.906,20.807 L5.539,20.880 L5.173,20.807 L4.744,20.455 L4.582,19.923 Z M6.018,4.290 L18.141,4.290 L18.630,4.387 L19.044,4.664 L19.321,5.078 L19.418,5.566 L19.418,13.303 L19.321,13.791 L19.044,14.205 L18.630,14.482 L18.141,14.579 L6.018,14.579 Z M7.693,12.984 L7.760,13.205 L7.939,13.352 L8.092,13.383 L17.822,13.383 L18.044,13.315 L18.191,13.136 L18.221,12.984 L18.221,5.885 L18.154,5.664 L17.975,5.517 L17.822,5.486 L8.092,5.486 L7.870,5.554 L7.723,5.733 L7.693,5.885 Z M7.693,5.486 L10.325,5.486 L10.325,8.118 L7.693,8.118 Z M12.957,5.486 L15.589,5.486 L15.589,8.118 L12.957,8.118 Z M10.325,8.118 L12.957,8.118 L12.957,10.751 L10.325,10.751 Z M15.589,8.118 L18.221,8.118 L18.221,10.751 L15.589,10.751 Z M7.693,10.751 L10.325,10.751 L10.325,13.383 L7.693,13.383 Z M12.957,10.751 L15.589,10.751 L15.589,13.383 L12.957,13.383 Z";
const LOCK = "M7 10V7.5a5 5 0 0110 0V10h.5A1.5 1.5 0 0119 11.5v8a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19.5v-8A1.5 1.5 0 016.5 10zm2 0h6V7.5a3 3 0 00-6 0z";
const SEAL = ["M12 2l2.6 2 3.2-.3 1.1 3 2.7 1.8-.9 3.1.9 3.1-2.7 1.8-1.1 3-3.2-.3L12 21.2l-2.6-2-3.2.3-1.1-3-2.7-1.8.9-3.1-.9-3.1 2.7-1.8 1.1-3 3.2.3z", "M8 11.8l2.8 2.7L16 9.3"];
const WORDMARK = "M263.244 45C255.625 45 249.684 43.1143 245.42 39.3429C241.156 35.5143 239.023 29.9143 239.023 22.5429C239.023 15.1143 241.156 9.51429 245.42 5.74286C249.684 1.91429 255.625 0 263.244 0H284.564C289.567 0 293.377 1.2 295.992 3.6C298.664 5.94286 300 9.31429 300 13.7143C300 22.6857 294.855 27.1714 284.564 27.1714H252.327C253.521 32.4857 257.16 35.1429 263.244 35.1429H297.783V45H263.244ZM263.244 9.85714C257.388 9.85714 253.777 12.3429 252.413 17.3143H283.967C285.104 17.3143 285.986 16.9714 286.611 16.2857C287.293 15.6 287.634 14.6571 287.634 13.4571C287.634 11.0571 286.412 9.85714 283.967 9.85714H263.244Z M195.678 44.5716L177.172 0.428711H190.135L204.462 34.6287H208.726L223.054 0.428711H236.017L217.51 44.5716H195.678Z M126.217 44.5716V0.428711H159.818C164.764 0.428711 168.403 1.68585 170.734 4.20014C173.065 6.65728 174.231 9.91442 174.231 13.9716V23.143H161.694V15.5144C161.694 12.0859 159.989 10.3716 156.577 10.3716H138.753V44.5716H126.217Z M71.6933 44.5716C67.0881 44.5716 63.5631 43.4001 61.1183 41.0573C58.6735 38.7144 57.4512 35.3716 57.4512 31.0287C57.4512 26.743 58.6735 23.4287 61.1183 21.0859C63.5631 18.743 67.0881 17.5716 71.6933 17.5716H104.442V15.5144C104.442 12.0287 102.736 10.2859 99.3247 10.2859H63.1651V0.428711H102.565C107.739 0.428711 111.406 1.62871 113.567 4.02871C115.727 6.37157 116.808 9.68585 116.808 13.9716V44.5716H71.6933ZM73.9106 34.7144H104.442V27.4287H73.9106C72.8304 27.4287 71.9776 27.7716 71.3522 28.4573C70.7836 29.0858 70.4993 29.943 70.4993 31.0287C70.4993 32.1144 70.7836 33.0001 71.3522 33.6858C71.9776 34.3716 72.8304 34.7144 73.9106 34.7144Z M24.2201 45C16.6016 45 10.6603 43.1143 6.39616 39.3429C2.13205 35.5143 0 29.9143 0 22.5429C0 15.1143 2.13205 9.51429 6.39616 5.74286C10.6603 1.91429 16.6016 0 24.2201 0H52.7897V9.85714H24.2201C20.5246 9.85714 17.6818 10.8857 15.6919 12.9429C13.7589 15 12.7923 18.2 12.7923 22.5429C12.7923 26.8286 13.7589 30 15.6919 32.0571C17.6818 34.1143 20.5246 35.1429 24.2201 35.1429H53.6425V45H24.2201Z";
const LINES = {
  trash: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 10.5v5.5M14 10.5v5.5",
  dup: "M9 9h11v11H9zM15 9V4H4v11h5",
  plan: "M6 20.5a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM18 7.9a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM8.2 18.3H15a3.2 3.2 0 000-6.4H9a3.1 3.1 0 010-6.2h6.8",
  me: "M12 11.5a4 4 0 100-8 4 4 0 000 8zM4.5 20.5a7.5 7.5 0 0115 0",
  gear: "M12 15.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM18.25 13.25l1.6 1.2-1.8 3.1-1.9-.7a7.6 7.6 0 01-2 1.2l-.35 2h-3.6l-.35-2a7.6 7.6 0 01-2-1.2l-1.9.7-1.8-3.1 1.6-1.2a7.7 7.7 0 010-2.5l-1.6-1.2 1.8-3.1 1.9.7a7.6 7.6 0 012-1.2l.35-2h3.6l.35 2a7.6 7.6 0 012 1.2l1.9-.7 1.8 3.1-1.6 1.2a7.7 7.7 0 010 2.5z",
  bell: "M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 20.5a2 2 0 004 0",
  search: "M10.8 17.3a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.6 15.6L20.5 20.5",
  share: "M12 3v12M8 7l4-4 4 4M5 12v7a1 1 0 001 1h12a1 1 0 001-1v-7",
  heart: "M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z",
  chev: "M6 9l6 6 6-6",
  right: "M9 5l7 7-7 7",
  left: "M15 5l-7 7 7 7",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M18 6L6 18",
  clock: "M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM12 7.5V12l3 2",
  sun: "M12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  people: "M9 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14.5a6.5 6.5 0 013.5 5.5",
  addp: "M9 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M19 8v6M16 11h6",
  map: "M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5zM9 4v13.5M15 6.5V20",
  up: "M7 10v10H4V10zM7 10l4-7c1.6 0 2.6 1.2 2.1 3L12.4 9H18a2 2 0 012 2.3l-1.2 6.2A2 2 0 0116.8 19H7",
  car: "M4 16v-4l2-5.5a1.5 1.5 0 011.4-1h9.2a1.5 1.5 0 011.4 1L20 12v4zM4 12h16M6.5 16v2.5M17.5 16v2.5M7 14h.01M17 14h.01",
  dl: "M12 4v11M7 10l5 5 5-5M5 20h14",
  print: "M7 9V4h10v5M7 17H4.5v-6A1.5 1.5 0 016 9.5h12a1.5 1.5 0 011.5 1.5v6H17M7 14h10v6H7z",
  pin: "M12 21s-6.5-6-6.5-11a6.5 6.5 0 0113 0c0 5-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  cal: "M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.8a2.8 2.8 0 100-5.6 2.8 2.8 0 000 5.6z",
  photo: "M4 5.5h16v13H4zM4 15l5-4.5 4 3.5 3-2.5 4 3.5",
  menu: "M4 7h16M4 12h16M4 17h16",
  pencil: "M4 20l1-4L16.5 4.5l3 3L8 19z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  star: "M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z",
  link: "M14 5h5v5M19 5l-8 8M11 6H6a1.5 1.5 0 00-1.5 1.5v10A1.5 1.5 0 006 19h10a1.5 1.5 0 001.5-1.5V13",
};
const FILLED = { home: HOME, flag: FLAG, lock: LOCK, heartf: LINES.heart, upf: LINES.up };

/// An icon at `size` px, in the text's color.
export function icon(name, size = 20) {
  const at = `class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"`;
  if (name === "dots") return own(`<svg ${at} fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`);
  if (name === "seal") return own(`<svg ${at}><path d="${SEAL[0]}" fill="#1F9D57"/><path d="${SEAL[1]}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
  if (FILLED[name]) return own(`<svg ${at} fill="currentColor"><path d="${FILLED[name]}"/></svg>`);
  if (!LINES[name]) throw new Error(`no icon ${name}`);
  return own(`<svg ${at} fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${LINES[name]}"/></svg>`);
}
export const wordmark = (width = 96) => own(`<svg class="wm" width="${width}" height="${Math.round(width * 0.15)}" viewBox="0 0 300 45" role="img" aria-label="Carve"><path fill="currentColor" d="${WORDMARK}"/></svg>`);

// ── People and clubs ──
/// The apps' colors and letters for someone with no picture (ProfileAvatar.swift).
const PALETTE = ["#7A4FD0", "#0E9384", "#C2417B", "#B7791F", "#4456C7", "#5B8C2A"];
export function letters(name) {
  const trimmed = String(name || "").trim();
  let words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 2) words = trimmed.split(/[_.-]/).filter(Boolean);
  return words.slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "?";
}
export function colorForName(name) {
  let seed = 0;
  for (let i = 0; i < String(name || "").length; i++) seed = (seed * 31 + String(name).charCodeAt(i)) & 0xffff;
  return PALETTE[seed % PALETTE.length];
}
/// By the account's id, as the apps color the signed-in person.
export function colorForId(id) {
  const hex = String(id || "").replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/i.test(hex)) return colorForName(id);
  let sum = 0;
  for (let i = 0; i < 32; i += 2) sum += parseInt(hex.slice(i, i + 2), 16);
  return PALETTE[sum % PALETTE.length];
}
export function avatar({ name, photo, color, id } = {}, size = 40) {
  const src = url(photo);
  const at = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px;background:${/^#[0-9a-f]{6}$/i.test(color || "") ? color : id ? colorForId(id) : colorForName(name)}`;
  return html`<span class="av" aria-hidden="true" style="${at}">${src ? html`<img src="${src}" alt="">` : letters(name)}</span>`;
}

/// Black or white on a club's color, whichever reads.
export function onColor(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  if (!m) return "#fff";
  const [r, g, b] = m.slice(1).map((x) => { const v = parseInt(x, 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (1.05) / (l + 0.05) >= 3 ? "#fff" : "#1C1C1E";
}
const SKIP = new Set(["of", "the", "and", "club", "&", "inc", "inc.", "ltd", "ltd."]);
export function monogram(name) {
  const words = String(name || "").split(/[\s-]+/).filter((w) => w && !SKIP.has(w.toLowerCase()) && /^\p{L}/u.test(w));
  return words.slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || [...String(name || "C").trim()][0]?.toUpperCase() || "C";
}
/// A club's logo, or its letters on its color.
export function clubMark({ name, logo_url: logo, color } = {}, size = 20) {
  const bg = /^#[0-9a-f]{6}$/i.test(color || "") ? color : "#1D5B3A";
  const src = url(logo);
  const at = `width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.24)}px;font-size:${Math.round(size * 0.42)}px;background:${src ? "transparent" : bg};color:${onColor(bg)}`;
  return html`<span class="mark" aria-hidden="true" style="${at}">${src ? html`<img src="${src}" alt="">` : monogram(name)}</span>`;
}
