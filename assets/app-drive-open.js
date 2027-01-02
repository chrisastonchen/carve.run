// carve.run/drive/<drive token>[?day=N]: on to the day's own page at its
// route link, when it has one that opens; else the day's page here.
import { linkRpc } from "/assets/club-api.js?v=7bd1db9778";
import { draw, html } from "/assets/app-ui.js?v=6229a69078";

const params = new URLSearchParams(location.search);
const token = [location.pathname.split("/").filter(Boolean)[1], params.get("t"), params.get("k")].find((t) => /^[A-Za-z0-9]{10,12}$/.test(t || "")) || "";
const asked = Number.parseInt(params.get("day") || "", 10);
const n = asked > 0 ? asked : 0;

/// The address's other parts, as they came.
function rest() {
  const kept = new URLSearchParams(location.search);
  for (const key of ["t", "k", "day"]) kept.delete(key);
  const text = kept.toString().replace(/=(?=&|$)/g, "");
  return (text ? `?${text}` : "") + location.hash;
}
function say(title, text, again, links = "") {
  document.getElementById("drive")?.remove();
  const main = Object.assign(document.createElement("main"), { id: "drive", className: "dp-none" });
  document.body.append(main);
  draw(main, html`<h1 class="h1">${title}</h1><p>${text}</p>${again ? html`<button type="button" class="btn acc" data-again>Try again</button>` : html`<a class="btn acc" href="/">Go to Home</a>`}${links}`);
  main.querySelector("[data-again]")?.addEventListener("click", () => location.reload());
}

async function open() {
  await (window.carveHandoffDone || null);
  if (!token) return location.replace("/");
  const link = await linkRpc("drive_link_route", { p_token: token, p_day: n || null });
  // A later day asked for with no route of its own answers the first that has one.
  if (link?.share_token && (!n || Number(link.day) === n)) return location.replace(`/${encodeURIComponent(link.share_token)}${rest()}`);
  const { openDrive } = await import("/assets/app-drive.js?v=195144f325");
  await openDrive({ driveToken: token, n });
}
open().catch(async (e) => {
  const gone = e?.message === "no drive";
  const { mountShell, siteLinks } = await import("/assets/app-shell.js?v=634bf6d3af");
  const inside = document.documentElement.classList.contains("shell");
  if (inside) mountShell({ key: "clubs", rail: true });
  const links = inside ? "" : siteLinks();
  gone ? say("This drive isn’t here", "Its link may have changed, or the drive was deleted.", false, links) : say("The drive couldn’t be loaded", "Check your connection and try again.", true, links);
});
