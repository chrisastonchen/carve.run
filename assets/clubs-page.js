// A club that's only in the catalog, carve.run/clubs/<slug> (1.7.10; Chris
// 12/08, mock board 7d; club_catalog_page and club_ask_count, 0206). The
// slug comes as ?s= (Join a Club's rows link here) or as the path
// (/clubs/<slug>, which 404.html hands here). A catalog entry a Carve club
// stands for goes to that club's page. Its logo (Chris 12/08; 0209), initials
// only when there's none.
// Claim this club: Start a club with this club picked (/club/?add=1&club=
// <slug>; signed out, the sign-in first, as /club/ does). Ask
// the organizer: the phone's share sheet, else a dialog with the message,
// Copy message and Email; Carve sends nothing; each use counted per club.

import "/assets/site-bar.js?v=c14147a8ac";
import { $, linkRpc } from "/assets/club-api.js?v=7bd1db9778";
import { initials } from "/assets/clubs-find.js?v=5541263059";

export const PAGE_WORDS = {
  notYet: (club) => `${club} isn't on Carve yet.`,
  sendTo: (club) => `Send this to whoever runs ${club}'s drives.`,
  message: (link) => `Could our club plan its drives on Carve? Drivers get Carve Apex free on the club's drives, and the club's first drive is free.\n${link}`,
  subject: "Our club's drives on Carve",
  copied: "Copied. Paste it to your organizer.",
  copyFailed: "Couldn't copy it. Select the message and copy it.",
  missing: "This club isn't in Carve's list. Find it again from Join a Club.",
  failed: "The club couldn't be loaded. Check the connection and reload.",
};

const params = new URLSearchParams(location.search);
const fromPath = (location.pathname.match(/^\/clubs\/([a-z0-9][a-z0-9-]{0,95})\/?$/) || [])[1];
const slug = (params.get("s") || (fromPath !== "club" ? fromPath : "") || "").toLowerCase();
const PHONE = "(max-width: 699px), (pointer: coarse)";
let page = null;

const link = () => `https://carve.run/clubs/${slug}`;
const count = (how) => linkRpc("club_ask_count", { p_slug: slug, p_how: how }).catch(() => null);

/// "bmwccagg.org" from the website.
export function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function status(text) {
  $("cg-status").textContent = text || "";
  $("cg-status").hidden = !text;
}

function render() {
  const name = page.name;
  document.title = `${name} | Carve`;
  const av = $("cg-av");
  const fallback = () => {
    av.replaceChildren(document.createTextNode(initials(page.short_name && page.kind === "club" ? page.short_name : name).slice(0, 3)));
    if (/^#[0-9a-f]{6}$/i.test(page.color || "")) { av.style.background = page.color; av.classList.add("tinted"); }
  };
  if (page.logo_url) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = page.logo_url;
    img.addEventListener("error", fallback, { once: true });
    av.replaceChildren(img);
    av.classList.add("logo");
  } else fallback();
  $("cg-name").textContent = name;
  $("cg-sub").textContent = [page.club_name, page.place].filter(Boolean).join(" · ");
  $("cg-sub").hidden = !$("cg-sub").textContent;
  $("cg-st").textContent = PAGE_WORDS.notYet(name);
  // Start a club with this club picked (?club=<slug>: the apps' way too).
  $("cg-claim").href = `/club/?add=1&club=${encodeURIComponent(slug)}`;
  const dom = page.site ? domainOf(page.site) : "";
  $("cg-web").hidden = !dom;
  if (dom) { $("cg-web").href = page.site; $("cg-dom").textContent = `${dom} ›`; }
  $("cg-card").hidden = false;
  $("cg-fine").hidden = false;
  status("");
}

async function ask() {
  const text = PAGE_WORDS.message(link());
  // A phone: its own share sheet, as the app.
  if (navigator.share && window.matchMedia(PHONE).matches) {
    try {
      await navigator.share({ text });
      count("share");
    } catch { /* closed without sharing */ }
    return;
  }
  $("cg-dlg-line").textContent = PAGE_WORDS.sendTo(page.name);
  $("cg-msg").textContent = text;
  $("cg-mail").href = `mailto:?subject=${encodeURIComponent(PAGE_WORDS.subject)}&body=${encodeURIComponent(text)}`;
  $("cg-dlg-said").textContent = "";
  $("cg-dlg").showModal();
  $("cg-copy").focus();
}

function wire() {
  $("cg-ask").addEventListener("click", () => ask());
  $("cg-x").addEventListener("click", () => $("cg-dlg").close());
  $("cg-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("cg-msg").textContent);
      $("cg-dlg-said").textContent = PAGE_WORDS.copied;
      count("copy");
    } catch {
      $("cg-dlg-said").textContent = PAGE_WORDS.copyFailed;
    }
  });
  $("cg-mail").addEventListener("click", () => { count("email"); });
}

async function main() {
  wire();
  if (!/^[a-z0-9][a-z0-9-]{0,95}$/.test(slug)) return status(PAGE_WORDS.missing);
  try {
    page = await linkRpc("club_catalog_page", { p_slug: slug });
  } catch (failure) {
    return status(failure?.code === "not_found" ? PAGE_WORDS.missing : PAGE_WORDS.failed);
  }
  // A Carve club stands for it: that club's page.
  if (page?.carve) return location.replace(`/club/view/?id=${encodeURIComponent(page.carve)}`);
  render();
}

main();
