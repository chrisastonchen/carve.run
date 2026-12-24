// Where Home's roads, clubs and events are around: the browser's own place
// when it's allowed, a place picked on Explore, else roughly from the
// connection, then the time zone (Chris 12/20). Nothing asks on its own.
import { byTimeZone, countryName } from "/assets/app-zones.js?v=6a1fe120d7";
import { PLACE_KEY, guessPlace, store } from "/assets/where.js?v=5c9e34f7e8";

const here = (options) => new Promise((done, fail) => navigator.geolocation.getCurrentPosition((p) => done({ lat: p.coords.latitude, lon: p.coords.longitude, exact: true }), fail, options));
const quick = { enableHighAccuracy: false, timeout: 6000, maximumAge: 600_000 };

/// → { lat, lon, exact } or null when they haven't said where they are.
export async function knownPlace() {
  const allowed = await navigator.permissions?.query({ name: "geolocation" }).then((s) => s.state === "granted").catch(() => false);
  if (allowed) { const at = await here(quick).catch(() => null); if (at) return at; }
  const picked = store.get(PLACE_KEY);
  return picked && Number.isFinite(picked.lat) && !picked.guessed ? { lat: picked.lat, lon: picked.lon } : null;
}
/// Turn On Location was pressed. → the place; throws { code: 1 } when it's refused.
export const askPlace = () => here({ ...quick, timeout: 15000 });

/// Where the roads are from without a place: { lat, lon, heading }.
export async function anchor() {
  const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ""; } })();
  const byZone = byTimeZone(zone, (navigator.language || "").split("-")[1]);
  try {
    const r = await fetch("/where", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    const at = r.ok ? await r.json() : null;
    if (Number.isFinite(at?.lat) && Number.isFinite(at?.lon) && (at.city || at.region || at.country)) {
      const where = at.city ? `near ${at.city}` : at.region ? `in ${at.region}` : `in ${countryName(at.country)}`;
      return { lat: at.lat, lon: at.lon, heading: `Great roads ${where}` };
    }
  } catch { /* the guess below */ }
  const guess = await guessPlace().catch(() => null);
  if (guess) return { lat: guess.lat, lon: guess.lon, heading: guess.label && guess.label !== "you" ? `Great roads near ${guess.label}` : byZone?.heading || "Great roads" };
  return byZone;
}
