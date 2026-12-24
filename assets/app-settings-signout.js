// Sign out, everywhere it's asked for in 2.0: this browser's session, and
// what the pages keep here for the account; Carve ends the sign-in too.
import { SESSION_KEY, SUPABASE_KEY, SUPABASE_URL } from "/assets/carve-session.js?v=9a2cb34985";

/// The menu's clubs and name, Recently viewed and searches, the clubs hidden on Home, the first name (12/22), the site bar's hint.
export const KEPT = ["carve.menu", "carve.recent", "carve.home.hidden", "carve.first-name", "carve.who.hint"];
const drop = (store, keys) => { for (const k of keys) try { store.removeItem(k); } catch { /* private mode */ } };

export async function signOut({ to = "/" } = {}) {
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { /* none */ }
  drop(localStorage, [SESSION_KEY, ...KEPT]);
  drop(sessionStorage, ["carve.who"]);
  // A slow answer doesn't hold the page up.
  if (session?.access_token) {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` }, signal: AbortSignal.timeout?.(3000) }).catch(() => {});
  }
  location.href = to;
}
