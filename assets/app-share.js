// Share, from any card or a drive's page (mockups ShareDrive, ShareLocked,
// PhoneShare): its picture and dates, a code to scan, the link.
import { draw, html, icon, onColor, url } from "/assets/app-ui.js?v=2f69c64595";
import { openWindow } from "/assets/app-window.js?v=566a3b8cff";
import { linkRpc } from "/assets/club-api.js?v=7bd1db9778";
import { daysOf, shareOf } from "/assets/app-drive-words.js?v=c99447175f";

function maker() {
  if (window.qrcode) return Promise.resolve(true);
  return new Promise((done) => {
    const script = document.createElement("script");
    script.src = "/plan/vendor/qrcode.js";
    script.onload = () => done(true);
    script.onerror = () => done(false);
    document.head.append(script);
  });
}

/// { kind: drive|road|club, name, line, photo, token, days, link, locked, listed, color }.
/// `days`: a drive with more than one route: [{ label, token }], a link each.
/// `locked`: the route isn't out, so the link is the club's page, and the
/// lock is on the club's `color`; `listed`: the drive is on that page for everyone.
export async function openShare({ kind = "drive", name, line, photo, token, days = [], link, locked = false, listed = true, color, onShared } = {}) {
  const links = days.length > 1 ? days.map((d) => ({ label: d.label, address: `https://carve.run/${d.token}` })) : [{ label: "", address: link || `https://carve.run/${token}` }];
  const picture = url(photo);
  const words = locked ? ["Scan to open the club in Carve", listed ? "Opens the club’s page, where this drive is listed." : "Opens the club’s page."]
    : kind === "club" ? ["Scan to open the club in Carve", ""] : ["Scan to open the route in Carve", ""];
  const code = ([title, more], { label, address }) => html`<div class="card shr-q"><span class="shr-qr" role="img" aria-label="QR code"></span><span class="shr-w"><b>${title}</b>${more ? html`<span>${more}</span>` : ""}</span></div>
<div class="shr-l"><input readonly aria-label="${label ? `Link, ${label}` : "Link"}" value="${address.replace(/^https:\/\//, "")}"><button type="button" class="btn big" data-copy>Copy Link</button></div>`;
  const { box } = openWindow(html`<div class="shr-h"><h2 class="h1">Share ${name}</h2><button type="button" class="circ flat" data-close aria-label="Close">${icon("x", 19)}</button></div>
<div class="shr"><div class="card shr-d"><span class="shr-p"${locked && /^#[0-9a-f]{6}$/i.test(color || "") ? html` style="background:${color};color:${onColor(color)}"` : locked ? "" : html` style="background:var(--a-soft)"`}>${locked ? icon("lock", 22) : picture ? html`<img src="${picture}" alt="">` : ""}</span><span class="shr-w"><b>${name}</b>${line ? html`<span>${line}</span>` : ""}</span></div>
${links.length > 1 ? links.map((l) => html`<div class="shr-day" role="group" aria-label="${l.label}">${code([l.label, words[0]], l)}</div>`) : code(words, links[0])}
${navigator.share ? html`<button type="button" class="btn line big wide shr-s" data-send>${icon("share", 18)}Share</button>` : ""}</div>`, { label: "Share" });
  box.querySelectorAll("[data-copy]").forEach((button, i) => button.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(links[i].address); button.textContent = "Copied"; onShared?.(); } catch { button.previousElementSibling.select(); button.textContent = "Copy didn’t work"; }
    setTimeout(() => { button.textContent = "Copy Link"; }, 1800);
  }));
  box.querySelector("[data-send]")?.addEventListener("click", () => { onShared?.(); navigator.share({ title: name, ...(links.length > 1 ? { text: links.map((l) => `${l.label}\n${l.address}`).join("\n\n") } : { url: links[0].address }) }).catch(() => {}); });
  const made = await maker();
  box.querySelectorAll(".shr-qr").forEach((at, i) => {
    try {
      if (!made) throw new Error("no maker");
      const code = window.qrcode(0, "M");
      code.addData(links[i].address);
      code.make();
      const size = code.getModuleCount();
      let d = "";
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
      draw(at, html`<svg viewBox="-2 -2 ${size + 4} ${size + 4}" width="128" height="128" shape-rendering="crispEdges" aria-hidden="true"><path fill="#1C1C1E" d="${d}"/></svg>`);
    } catch { at.remove(); }
  });
}

/// Share on a card. A club drive's card (`club`: its club) knows one day's
/// link and not who else can open it, so the drive is asked first; a kept
/// route's (`driveToken`: the drive's own link) then goes by the drive's name.
export async function shareCard({ club, driveToken, ...share }) {
  const rd = club && share.token ? await linkRpc("route_drive", { p_share_token: share.token }).catch(() => null) : null;
  if (!rd?.days?.length) return openShare(share);
  // A kept route's club comes without its page: its members' menu has that.
  if (!club.share_token) club = (await (await import("/assets/app-shell.js?v=d61f8dbeff")).clubsMine())?.find((c) => c.id === club.id) || club;
  return openShare(shareOf({ name: rd.drive_name || share.name, dates: rd.days.map((d) => d.date), photo: share.photo, token: share.token, driveToken: driveToken || share.token, days: daysOf(rd, null, { token: share.token }), open: true, access: rd.access, role: rd.role, club }));
}
