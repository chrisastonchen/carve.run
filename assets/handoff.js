// The app's Start a club, signed in (0186 web-handoff; Chris's option B,
// DevOps's rules, 12/01): the app opens carve.run/club/#h=<one-time code>.
// The page's first script (club/index.html's head) took the code out of
// the address at once and kept it in memory (window.__carveHandoff); here
// it's traded, once, for a magic-link token hash (web-handoff exchange),
// which /auth/v1/verify turns into this browser's session, kept as every
// sign-in on the site is (carve.plan.session). Signed in already as that
// account: the fresh session taken, silently (DevOps 12/09: the app's browser
// now keeps its sessions, and one kept may be dead, e.g. after the app's Sign
// Out). As another: ask first, never switch silently.
// Any failure: the page as it is, the usual sign-in, no detail.

import { realEmail, SESSION_KEY, SUPABASE_KEY, SUPABASE_URL, store } from "/assets/carve-session.js?v=9a2cb34985";
import { count } from "/assets/site-events.js?v=a350325606";

export const HANDOFF_WORDS = {
  heading: "Continue with the app's account?",
  line: (email) => `You're signed in here as ${email || "another account"}. The Carve app is signed in to a different account.`,
  switch: "Use the app's account",
  stay: "Stay signed in here",
};

const post = (path, body) => fetch(`${SUPABASE_URL}${path}`, {
  method: "POST",
  headers: { apikey: SUPABASE_KEY, "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function takeHandoff() {
  const code = window.__carveHandoff;
  delete window.__carveHandoff;
  if (!code) return false;
  // Counted once per code: how it ended (Chris's go via DevOps, 12/01).
  const ended = (result, value) => { count("App Handoff", { result }); return value; };
  try {
    const traded = await post("/functions/v1/web-handoff", { action: "exchange", code });
    if (!traded.ok) return ended("failed", false);
    const { token_hash: tokenHash, user_id: userId } = await traded.json();
    if (!tokenHash || !userId) return ended("failed", false);
    const now = store.get(SESSION_KEY);
    const current = now?.refresh_token ? String(now.user?.id || "").toLowerCase() : "";
    const same = !!current && current === String(userId).toLowerCase();
    if (current && !same && !(await askSwitch(realEmail(now.user?.email)))) return ended("kept", false);
    const verified = await post("/auth/v1/verify", { type: "magiclink", token_hash: tokenHash });
    // The same account and no fresh session: the one kept, as before.
    if (!verified.ok) return same ? ended("same", true) : ended("failed", false);
    const data = await verified.json();
    if (!data.access_token) return same ? ended("same", true) : ended("failed", false);
    store.set(SESSION_KEY, {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
      user: { id: data.user?.id, email: realEmail(data.user?.email) },
    });
    try { localStorage.removeItem("carve.who.hint"); } catch {}
    window.dispatchEvent(new Event("carve:session"));
    return ended(same ? "same" : "signed_in", true);
  } catch {
    return ended("failed", false);
  }
}

/// Signed in as someone else: which account to continue with (the club pages' .cd-dlg).
function askSwitch(email) {
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "cd-dlg";
    dlg.id = "handoff-dlg";
    dlg.setAttribute("aria-labelledby", "handoff-h");
    const h = document.createElement("h2");
    h.id = "handoff-h";
    h.textContent = HANDOFF_WORDS.heading;
    const p = document.createElement("p");
    p.textContent = HANDOFF_WORDS.line(email);
    const go = document.createElement("button");
    go.type = "button";
    go.className = "go";
    go.style.alignSelf = "stretch";
    go.textContent = HANDOFF_WORDS.switch;
    const stay = document.createElement("button");
    stay.type = "button";
    stay.className = "textlink";
    stay.textContent = HANDOFF_WORDS.stay;
    let answer = false;
    go.addEventListener("click", () => { answer = true; dlg.close(); });
    stay.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => { dlg.remove(); resolve(answer); }, { once: true });
    dlg.append(h, p, go, stay);
    // Inside the club page (main.cp), as its other dialogs, for their button styles.
    (document.querySelector("main.cp") || document.body).append(dlg);
    dlg.showModal();
    stay.focus();
  });
}
