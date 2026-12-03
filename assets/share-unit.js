// The route page's share unit, for the drive and club pages (Chris, 11/30:
// a drive's or a club's Share looks the same as a route's; only the title,
// line and link differ). The same markup as carve.run/<token>'s (r/index.html:
// .scan with the code and its words, then .paste.link with Copy link) and
// the same code: quiet zone 3, error correction Q, Carve's icon in a hole in
// the middle (r/index.html qrSVG), its modules from the vendored generator.
// share-unit.css carries the planner's styles for it (plan.css .scan, .qr,
// .paste, .pill), for pages that don't load plan.css.

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/// The code for `text` as SVG, drawn as the route page draws it; null when
/// the generator isn't there.
export function qrSVG(text) {
  let code;
  try {
    code = window.qrcode(0, "Q");
    code.addData(text);
    code.make();
  } catch {
    return null;
  }
  const n = code.getModuleCount();
  const quiet = 3, size = n + quiet * 2;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  let hole = Math.round(n * 0.25);
  if (hole % 2 !== n % 2) hole++;
  const at = quiet + (n - hole) / 2;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "qr");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("aria-hidden", "true");
  // Numbers and our own icon only.
  svg.innerHTML =
    `<defs><clipPath id="qr-icon"><rect x="${at + 0.6}" y="${at + 0.6}" width="${hole - 1.2}" height="${hole - 1.2}" rx="${hole * 0.22}"/></clipPath></defs>` +
    `<rect width="${size}" height="${size}" fill="#fff"/>` +
    `<path d="${path}" fill="#15181C" shape-rendering="crispEdges"/>` +
    `<rect x="${at}" y="${at}" width="${hole}" height="${hole}" rx="${hole * 0.26}" fill="#fff"/>` +
    `<image href="/assets/icon-128.png?v=87d1534580" x="${at + 0.6}" y="${at + 0.6}" width="${hole - 1.2}" height="${hole - 1.2}" clip-path="url(#qr-icon)"/>`;
  return svg;
}

/// The unit: { title, line, link } → [the scan block, the link with Copy
/// link], in a .su wrapper's place. `label`: the link box's name for screen
/// readers ("The drive's link"). `onShared`: called when it's copied.
export function shareUnit({ title, line, link, label, onShared = null }) {
  const scan = el("div", "scan");
  const top = el("div", "scan-top");
  const qr = el("div", "qr");
  qr.setAttribute("role", "img");
  qr.setAttribute("aria-label", `QR code for ${link}`);
  const svg = qrSVG(link);
  if (svg) qr.append(svg); else qr.hidden = true;
  const words = el("div");
  words.append(el("b", "", title));
  if (line) words.append(el("span", "dim", line));
  top.append(qr, words);
  scan.append(top);
  const paste = el("div", "paste link");
  const input = el("input");
  input.readOnly = true;
  input.value = link.replace(/^https:\/\//, "");
  input.setAttribute("aria-label", label);
  const copy = el("button", "pill green", "Copy link");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(link); copy.textContent = "Copied"; onShared?.(); } catch { input.select(); copy.textContent = "Copy didn't work"; }
    setTimeout(() => { copy.textContent = "Copy link"; }, 1800);
  });
  paste.append(input, copy);
  return [scan, paste];
}

/// Share as a sheet (phones, and the club page's ··· Share club): the same
/// unit in `dlg`, the phone's own share first where it has one, then Done.
/// `onShared`: called when it's copied or shared, or the sheet shows its code.
export function shareSheet(dlg, { title, line, link, label, name, onShared = null }) {
  const body = el("div", "su");
  body.append(...shareUnit({ title, line, link, label, onShared }));
  const row = el("div", "cd-del-row");
  if (navigator.share) {
    const share = el("button", "go", "Share");
    share.type = "button";
    share.addEventListener("click", () => { onShared?.(); navigator.share({ title: name, url: link }).catch(() => {}); });
    row.append(share);
  }
  const close = el("button", "textlink", "Done");
  close.type = "button";
  close.addEventListener("click", () => dlg.close());
  row.append(close);
  dlg.replaceChildren(body, row);
  // The sheet itself takes the focus, not the link's field (its ring, and
  // the link scrolled to its end); Tab still reaches everything.
  dlg.tabIndex = -1;
  dlg.showModal();
  dlg.focus();
  onShared?.();
}
