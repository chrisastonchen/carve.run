// The Terms and Privacy Policy changed with carve.run 2.0: a card at the top
// of a 2.0 page, in the page's own flow so it covers nothing, until it's
// closed, once in a browser (app-shell.js; its styles are app-shell.css's).
import { SESSION_KEY, store } from "/assets/carve-session.js?v=9a2cb34985";
import { draw, html, icon } from "/assets/app-ui.js?v=2f69c64595";
import { APPS_2_0 } from "/plan/club-flags.js?v=8";

export const SEEN = "carve.terms.seen";
/// The day they take effect, as the two pages say it. An account made since agreed to these.
const SINCE = "24 December 2026";
export const isNew = (user, since = SINCE) => Date.parse(user?.created_at || "") >= Date.parse(since);
export const said = (apps = APPS_2_0) => `Club members can now see each other, and drive reviews ${apps ? "are now public" : "become public with Carve\u00a02.0"}.`;

export function termsNotice() {
  if (/^\/club\/new\//.test(location.pathname)) return; // New Drive fills the window
  if (store.get(SEEN) || document.querySelector(".sh-terms") || isNew(store.get(SESSION_KEY)?.user)) return;
  const box = document.createElement("aside");
  box.className = "sh sh-terms";
  box.setAttribute("aria-label", "Terms and Privacy Policy");
  draw(box, html`<div><p>We’ve updated our <a href="/terms/">Terms</a> and <a href="/privacy/">Privacy Policy</a>. ${said()}</p><button type="button" class="sh-btn" aria-label="Close">${icon("x", 18)}</button></div>`);
  box.querySelector("button").addEventListener("click", () => { store.set(SEEN, true); box.remove(); });
  document.querySelector(".sh-bar").after(box);
}
