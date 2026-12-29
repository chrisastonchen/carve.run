// Tips by email for a new account, as the apps have it (Chris, 11/11): in the
// US on by default; anywhere else, only for someone who ticks the
// box. The server keeps the first answer only (email_prefs_set, 0098).
import { zoneCountries } from "/assets/where.js?v=4f0d709413";

/// The country carve.run's edge sees ("US"), and whether it's surely the US:
/// the browser's own time zone has to agree, so a VPN never decides for them.
export async function country() {
  try {
    const text = await (await fetch("/cdn-cgi/trace", { cache: "no-store", signal: AbortSignal.timeout(4000) })).text();
    const code = /^loc=([A-Z]{2})$/m.exec(text)?.[1] || null;
    return { code, us: code === "US" && zoneCountries().includes("US") };
  } catch {
    return { code: null, us: false }; // off carve.run, or offline
  }
}

/// What goes to email_prefs_set; null: they weren't asked, nothing to keep.
export function emailChoice({ code, us }, ticked) {
  if (us) return { p_marketing_opt_in: true, p_source: "us-default", p_country: "US" };
  if (typeof ticked !== "boolean") return null;
  return { p_marketing_opt_in: ticked, p_source: "signup", p_country: code === "US" ? null : code };
}

export async function keepEmailChoice(rpc, ticked) {
  const choice = emailChoice(await country(), ticked);
  if (choice) await rpc("email_prefs_set", choice);
}
