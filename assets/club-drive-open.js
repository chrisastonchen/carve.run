// carve.run/club/drive/, the organizers' old drive page: links people have
// (the apps' own, emails, notifications) go on to the 2.0 page.
//   ?id=<drive>[&day=n]   the drive's page: the day's route link, else its
//                         own link (a day with no route yet; members only,
//                         so signed out it asks to sign in)
//   ?id=<drive>&edit      Edit Details, /club/new/?drive=
//   ?copy=<drive>         Duplicate Drive, /club/new/?copy=
//   ?org=<club>           New Drive
// The rest of the address goes along (?groups, #album).
import { linkRpc, rpc, signedIn } from "/assets/club-api.js?v=7bd1db9778";
import { draw, html } from "/assets/app-ui.js?v=6229a69078";
import { mountShell, siteLinks } from "/assets/app-shell.js?v=634bf6d3af";
import { newDriveHref } from "/assets/new-drive-words.js?v=437b907757";

const q = new URLSearchParams(location.search);
const uuid = (v) => (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v || "") ? v.toLowerCase() : "");
const id = uuid(q.get("id")), copy = uuid(q.get("copy")), org = uuid(q.get("org"));
const asked = Number.parseInt(q.get("day") || "", 10);
const n = asked >= 1 && asked <= 14 ? asked : 0;

/// `path` with the address's other parts, as they came.
function on(path, day) {
  const kept = new URLSearchParams(location.search);
  for (const key of ["id", "day", "org", "paid"]) kept.delete(key);
  if (day) kept.set("day", day);
  const text = kept.toString().replace(/=(?=&|$)/g, "");
  location.replace(path + (text ? `?${text}` : "") + location.hash);
}
function page() {
  clearTimeout(slow);
  document.getElementById("drive")?.remove();
  const main = Object.assign(document.createElement("main"), { id: "drive", className: "dp-none" });
  document.body.append(main);
  if (document.documentElement.classList.contains("shell")) mountShell({ key: "clubs", rail: true });
  return main;
}
/// A slow answer: the menu and Loading…, as the drive's own page after 0.9 s.
const slow = setTimeout(() => draw(page(), html`<p role="status">Loading…</p>`), 900);
function say(title, text, act) {
  const main = page();
  draw(main, html`<h1 class="h1">${title}</h1><p>${text}</p>${act ? html`<button type="button" class="btn acc" data-act>${act.label}</button>` : html`<a class="btn acc" href="/">Go to Home</a>`}${document.documentElement.classList.contains("shell") ? "" : siteLinks()}`);
  main.querySelector("[data-act]")?.addEventListener("click", act?.run);
}
/// Signed out (or the sign-in has run out): asked to, and back here after.
function askIn() {
  document.documentElement.classList.remove("shell", "rail");
  say("Sign in to see this drive", "It’s open to its club’s members.", { label: "Sign in", run: signIn });
}
const signIn = () => { if (!window.carveSignIn?.({ returnTo: location.pathname + location.search + location.hash })) location.href = "/plan/#sign-in"; };

async function open() {
  // Signed in by the app's hand-off first, when there's one (the head's script).
  await (window.carveHandoffDone || null);
  if (copy) return location.replace(`/club/new/?copy=${copy}`);
  if (!id) return location.replace(org ? newDriveHref(org) : "/club/");
  if (q.has("edit")) return location.replace(`/club/new/?drive=${id}${n ? `&day=${n}` : ""}`);
  // The day asked for, else the first with a route.
  const link = await linkRpc("drive_link_route", { p_token: id, p_day: n || null });
  if (link?.share_token && (!n || Number(link.day) === n)) return on(`/${link.share_token}`);
  const here = await signedIn();
  const drive = here ? await rpc("club_drive", { p_drive_id: id }).catch((e) => { if (e.code !== "not_found") throw e; }) : null;
  if (drive?.share_token) return on(`/drive/${drive.share_token}`, n);
  // Signed out, the day asked for has no route to open: asked to sign in, never another day unsaid.
  // Signed in and not one of the club's: the day that has a route is theirs to open, said first.
  if (link?.share_token && here) return say(`Day ${n} has no route yet`, `Day ${link.day}’s route is ready.`, { label: `Go to Day ${link.day}`, run: () => on(`/${link.share_token}`) });
  if (here) return say("This drive isn’t here", "It may have been deleted, or it’s another club’s.");
  askIn();
}
open().catch((e) => {
  if (e?.code === "sign_in") return askIn();
  say("The drive couldn’t be loaded", "Check your connection and try again.", { label: "Try again", run: () => location.reload() });
});
