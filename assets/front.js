// carve.run signed out (web/index.html) and How it Works (web/car-clubs/), Chris, 12/26: the way to a demo, a
// route handed to the planner, the app's buttons, and the drawings moving only
// while they're on the screen. Nothing typed here goes into an address.
const DEMO_KEY = "carve.demo.email";
const HANDOFF_KEY = "carve.plan.handoff"; // plan.js takeHandoff
const ua = navigator.userAgent || "";
const android = /android/i.test(ua);
const phone = android || /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
const keep = (key, value) => { try { sessionStorage.setItem(key, value); return true; } catch { return false; } };

// The green pages: the phone's own bar is green too (Home signed in keeps its own; this file is only loaded signed out).
if (document.querySelector(".mk")) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = "#123524"; });

// ── Schedule a demo: the email comes along to /demo/ ──
document.querySelectorAll(".em").forEach((form) => form.addEventListener("submit", (event) => {
  event.preventDefault();
  const email = form.querySelector("input").value.trim();
  if (email) keep(DEMO_KEY, email);
  location.href = "/demo/";
}));

// ── Already have a route? (the home page only) ──
const say = (text) => { const p = document.querySelector(".rw .err"); p.textContent = text; p.hidden = !text; };
function handOff(what) {
  if (keep(HANDOFF_KEY, JSON.stringify({ ...what, at: Date.now() }))) location.href = "/plan/";
  else say("That file is too big to bring along. Open it in the planner instead.");
}
document.querySelector(".paste")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const typed = event.target.querySelector("input").value.trim();
  const url = /^[\w-]+(\.[\w-]+)+\//.test(typed) ? `https://${typed}` : typed;
  if (!/^https?:\/\/(?:[\w-]+\.)*(?:google\.[a-z.]+|goo\.gl|ridewithgps\.com|carve\.run)\//i.test(url)) return say("Paste a link from Ride with GPS or Google Maps.");
  handOff({ kind: "link", url });
});
document.querySelector(".gpx input")?.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = ""; // the same file, picked again, is a change
  if (!file) return;
  if (!/\.gpx$/i.test(file.name)) return say("That isn’t a GPX file.");
  if (file.size > 3_000_000) return say("That file is too big to bring along. Open it in the planner instead.");
  handOff({ kind: "gpx", name: file.name, text: await file.text() });
});

// ── the app: a phone's own store, a computer's code to scan ──
const dialog = document.getElementById("get-dialog");
document.querySelectorAll("[data-get]").forEach((link) => {
  if (android) link.href = "https://play.google.com/store/apps/details?id=run.carve.app";
  if (!phone && dialog.showModal) {
    // Not a store's address here: carve-site.js would count opening the code as a Store Tap.
    link.href = "/get/";
    link.addEventListener("click", (event) => { event.preventDefault(); dialog.showModal(); });
  }
});
dialog.addEventListener("click", (event) => { if (event.target === dialog || event.target.closest(".x")) dialog.close(); });

// Get started free: the sign-up page, then Home (signed in, carve.run is Home).
document.querySelectorAll("[data-join]").forEach((link) => link.addEventListener("click", (event) => {
  if (window.carveSignIn?.({ join: true, returnTo: "/" })) event.preventDefault();
}));
document.getElementById("front-sign-in").addEventListener("click", (event) => {
  if (window.carveSignIn?.({ returnTo: window.carveSignInBack?.(), join: false })) event.preventDefault();
});

// ── moving only on the screen ──
if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const seen = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    target.classList.toggle("off", !isIntersecting);
    const video = target.querySelector("video");
    if (!video) return;
    if (!isIntersecting) return video.pause();
    if (!video.getAttribute("src")) video.src = video.dataset.src;
    video.play().catch(() => {}); // Low Power Mode: its still stays
  }), { rootMargin: "120px 0px" });
  // .top is one drawing: the headline, the window and the phone keep the same time
  document.querySelectorAll(".top, .win:not(.hro), .pro, .amb, .fs>.fp, .sct").forEach((drawing) => seen.observe(drawing));
}
