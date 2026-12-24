// For Clubs (Sales and Marketing's layout, Chris's yes 11/12): /club/'s page
// for someone with no club yet, signed out or signed in. The price and the
// maths come from plans.js, so a price change follows the runbook in one
// place; a club's first drive is free, no card (0156; Product's lines). The clips play only while on screen, muted and
// inline; the posters alone for reduced motion or Save-Data.

import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { FREE_DRIVE_WORDS, priceText } from "/assets/club-words.js?v=1a3ce6bfeb";

const $ = (id) => document.getElementById(id);

/// The page's numbers: "$499 a year after your first drive, which is free.",
/// the button, "Your club's first drive is free. No card needed.", and 100
/// drivers each on Individual against Club (Chris, 11/11). Pure, for the tests.
export const DRIVERS = 100;
export function introNumbers(plans = BY_TIER) {
  const club = plans.club || {};
  const solo = plans.solo || {};
  const price = Number.isFinite(club.year) ? priceText(club.year) : "";
  const cents = Number.isFinite(solo.year) ? Math.round(solo.year * 100) * DRIVERS : null;
  return {
    price: price ? `${price} a year after your first drive, which is free.` : "",
    trial: "",
    go: FREE_DRIVE_WORDS.startGo,
    then: FREE_DRIVE_WORDS.startLine,
    many: cents == null ? "" : `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`,
    club: price,
  };
}
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
let watching = null;

/// Each clip plays while it's on screen, and stops when it isn't.
function clips() {
  if (watching || still() || !("IntersectionObserver" in window)) return;
  watching = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      if (isIntersecting) target.play?.().catch(() => {});
      else target.pause?.();
    }
  }, { threshold: 0.25 });
  for (const video of document.querySelectorAll(".fc-clip")) watching.observe(video);
}

/// Smart planning's pins grow in turn once the map is 40% in view, once a
/// page view (club-intro.css .fc-anim). Reduced motion: shown at once.
function pins() {
  const map = $("fc-map");
  if (!map || map.classList.contains("fc-anim") || still() || !("IntersectionObserver" in window)) return;
  map.classList.add("fc-anim");
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    map.classList.add("on");
    seen.disconnect();
  }, { threshold: 0.4 });
  seen.observe(map);
}

/// Shows the page. `start`: the trial buttons (sign-in first, or O1). Its
/// Log in line gave way to Find Your Club (board 7b, Chris 12/08): a link,
/// nothing to wire; signing in is the bar's.
export function showIntro({ start }) {
  const n = introNumbers();
  for (const [id, text] of [["f1-price", n.price], ["f1-trial", n.trial], ["fc-then", n.then], ["f1-many", n.many], ["f1-club", n.club], ["o-signin-go", n.go], ["o-signin-go2", n.go]]) if (text && $(id)) $(id).textContent = text;
  if (!n.trial && $("f1-trial")) $("f1-trial").hidden = true;
  $("o-signin").hidden = false;
  for (const id of ["o-signin-go", "o-signin-go2"]) $(id).onclick = start;
  clips();
  pins();
}

export function hideIntro() {
  $("o-signin").hidden = true;
  for (const video of document.querySelectorAll(".fc-clip")) video.pause?.();
}
