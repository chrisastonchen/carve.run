// The site's green bar, on every page that has it (the home page, the
// route pages; the planner wires its own): the phone's menu, Get the App by
// the visitor's phone, and the account — Sign in, or the planner's
// username with Sign out.

// A local preview may point at a test backend (a Supabase branch):
// localStorage "carve.dev.backend" = {"url": "https://<ref>.supabase.co",
// "key": "<publishable key>"}. Only on localhost, never on carve.run.
const DEV_BACKEND = (() => {
  try {
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? JSON.parse(localStorage.getItem("carve.dev.backend") || "null") : null;
  } catch {
    return null;
  }
})();
const SUPABASE_URL = DEV_BACKEND?.url || "https://uvaabajzkzupecemzsug.supabase.co";
const SUPABASE_KEY = DEV_BACKEND?.key || "sb_publishable_06nXswMcxyIj4PwTOb_0pg_3_IB5r0U";
export const SESSION_KEY = "carve.plan.session";

const $ = (id) => document.getElementById(id);

function readStore(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}


export const session = readStore(SESSION_KEY);
export const signedIn = !!session?.user?.id;

function wireBar() {
  const button = $("menu-btn");
  const sheet = $("sheet");
  if (button && sheet) {
    button.addEventListener("click", () => {
      const open = sheet.hidden;
      sheet.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
      // Its first item, a link or Plan › (Chris, 11/29).
      if (open) sheet.querySelector("a, button")?.focus();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || sheet.hidden) return;
      sheet.hidden = true;
      button.setAttribute("aria-expanded", "false");
      button.focus();
    });
  }
  if (/android/i.test(navigator.userAgent || "")) {
    document.querySelectorAll("[data-get-app]").forEach((a) => (a.href = "https://play.google.com/store/apps/details?id=run.carve.app"));
    document.querySelectorAll("[data-get-icon]").forEach((u) => u.setAttribute("href", "#i-android"));
  }
  const signIn = $("sign-in");
  const who = $("who");
  if (!signedIn) {
    if (signIn) signIn.hidden = false;
    // The home page's Join for free: the site's sign-in, under that name.
    const join = $("join");
    if (join) {
      join.hidden = false;
      join.addEventListener("click", (event) => {
        if (window.carveSignIn && window.carveSignIn({ join: true })) event.preventDefault();
      });
    }
    return;
  }
  drawWho(session);
}

let whoDrawn = false;
/// The account in the bar: at load, or in place when a sign-in arrives on a page drawn signed out (a #h=
/// hand-off traded after this module ran; Chris 12/11 on 8930: "Sign in" stayed over qa-chris's club home).
function drawWho(s) {
  const who = $("who");
  // A bar with no account in it (the /go/ ad pages' wordmark-only bar): this
  // module runs on import, so a throw here stopped home.js for anyone signed
  // in and left those pages blank below the hero (11/6).
  if (whoDrawn || !who || !$("who-name") || !s?.user?.id) return;
  whoDrawn = true;
  for (const id of ["sign-in", "join"]) if ($(id)) $(id).hidden = true;
  who.hidden = false;
  // The bar with no tabs has no phone menu either: a phone keeps the account, and its Sign out.
  if (who.closest(".bar.out")) who.classList.remove("wide-only");
  $("who-name").textContent = s.user.email ? s.user.email.split("@")[0] : "Account";
  $("who-btn")?.addEventListener("click", () => {
    const menu = $("who-menu");
    menu.hidden = !menu.hidden;
    $("who-btn").setAttribute("aria-expanded", String(!menu.hidden));
  });
  $("sign-out")?.addEventListener("click", async () => {
    // Asked first (the user, 2026-11-04): carve-site.js's dialog.
    $("who-menu").hidden = true;
    if (window.carveConfirmSignOut && !(await window.carveConfirmSignOut())) return;
    // …and who.js's hint of their clubs (Chris, 11/20).
    try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem("carve.who.hint"); } catch {}
    location.reload();
  });
  // Under the 2.0 menu this bar isn't seen, and the menu asks for the same.
  if (!document.documentElement.classList.contains("shell")) loadProfile(s);
}

/// The planner's account, as the planner shows it: username and picture.
async function loadProfile(session) {
  if (!(session.expires_at > Date.now() / 1000)) return;
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${session.user.id.toLowerCase()}&select=username,avatar_url`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` },
    });
    if (!response.ok) return;
    const profile = (await response.json())[0];
    if (!profile) return;
    if (profile.username) $("who-name").textContent = profile.username;
    const url = profile.avatar_url;
    if (url && /^https:\/\//.test(url)) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = url;
      $("avatar").replaceChildren(img);
    }
  } catch {
    // The name from the email stays.
  }
}

wireBar();

// Another account signed in after this page was drawn for one: on this page (the app's hand-off trades its code
// after this module has run; Chris 12/11: the earlier account's name and bell stayed over the new one's page), or
// in another tab (the sign-in is the browser's: Chris 12/11, a tab still showing qa-chris's club sent Start a club
// as the account another tab had switched to, and was refused). The page once more, as the new account, all of
// it, before anything else is sent as someone it doesn't show. The code is spent and out of the address already. A
// token refreshed for the same account changes nothing; a sign-in from signed out is drawn into the bar in place
// (drawWho), nothing reloaded, so a form being filled in keeps what's typed.
let drawnFor = session?.user?.id || null;
const otherAccount = () => {
  const now = readStore(SESSION_KEY);
  const id = now?.user?.id || null;
  if (drawnFor && id && id !== drawnFor) return location.reload();
  if (!drawnFor && id) {
    drawnFor = id;
    drawWho(now);
  }
};
window.addEventListener("carve:session", otherAccount);
window.addEventListener("storage", (e) => { if (e.key === SESSION_KEY || e.key === null) otherAccount(); });
