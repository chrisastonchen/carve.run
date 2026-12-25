// carve.run/<route token> is two pages: a club drive's day (the 2.0 drive
// page, app-drive.js) and any other shared route, which keeps its page as it
// was. The head of web/r/index.html asks here which, before either shows.
import { linkRpc } from "/assets/club-api.js?v=7bd1db9778";

const STYLES = ["/assets/app-shell.css?v=5ba31954a6", "/assets/app.css?v=a251de37fe", "/assets/app-drive.css?v=e3cfb4fa1b"];
const file = (href) => String(href || "").split("?")[0];
const parsed = () => (document.readyState === "loading" ? new Promise((done) => document.addEventListener("DOMContentLoaded", done, { once: true })) : null);

/// Whether `token` is a club drive's day; its page is on screen by then.
export async function clubDay(token) {
  // Signed in by the app's hand-off first, when there's one.
  await (window.carveHandoffDone || null);
  const day = await linkRpc("route_drive", { p_share_token: token });
  if (!day?.drive_id) return false;
  await parsed();
  document.documentElement.classList.add("app");
  await dress();
  const { openDrive } = await import("/assets/app-drive.js?v=0ee492658f");
  await openDrive({ token, day });
  return true;
}

/// The route page's own parts and styles make way for the 2.0 ones (the bar's stay).
async function dress() {
  for (const node of document.querySelectorAll("body > .rv, #printout, #gmaps-warning, #day-extras")) node.remove();
  const had = [...document.querySelectorAll('link[rel="stylesheet"]')];
  const loads = STYLES.filter((href) => !had.some((l) => file(l.getAttribute("href")) === file(href))).map((href) => new Promise((done) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: done, onerror: done });
    document.head.append(link);
  }));
  if (!had.some((l) => file(l.getAttribute("href")) === "/assets/site-bar.css?v=3b7c6ea404")) loads.push(new Promise((done) => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/assets/site-bar.css?v=3b7c6ea404", onload: done, onerror: done }))));
  await Promise.race([Promise.all(loads), new Promise((done) => setTimeout(done, 6000))]);
  const keep = [...STYLES, "/assets/site-bar.css?v=3b7c6ea404", "/plan/vendor/maplibre-gl.css"].map(file);
  for (const link of had) if (!keep.includes(file(link.getAttribute("href")))) link.remove();
}
