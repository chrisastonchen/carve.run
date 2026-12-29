// carve.run/join/: signing up, on a page of its own (Chris, 12/27). The email
// (or Apple or Google), what brings them, the code, their name. The ways in
// are the sign-in popup's (carve-site.js); a new account from that popup, or
// back from Apple or Google (plan.js finishOnJoin), comes here for the rest.
import { country, emailChoice } from "/assets/email-choice.js?v=230b4905d6";
import { usernameFrom } from "/assets/join-words.js?v=d96dc6839e";

const page = document.getElementById("join");
const $ = (sel) => page.querySelector(sel);
const form = (step) => $(`[data-step="${step}"]`);
const title = $("h1"), sub = $(".dsub");
const FIRST = [title.textContent, sub.textContent];
const WORDS = {
  intents: ["What brings you to Carve?", "Pick any."],
  username: ["Your name on Carve", "It’s shown on the routes you share and the drives you join."],
};
const INTENTS_KEY = "carve.intents"; // { id, intents }, as plan.js keepIntents: the signed-in Home reads it
const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

const where = country();
let session = null;
let answer = null; // what brings them, picked before there's an account to keep it on

const site = window.carveSignUp(page, {
  sent: (step) => step(answer ? "code" : "intents"),
  back: (made) => site.finish(made), // an account already: signed in, nothing more to ask
  fresh: named,
  step(step) {
    const [h, p] = step === "code" ? ["Check your email", `We sent a 6-digit code to ${$("[data-code-to]").textContent}.`] : WORDS[step] || FIRST;
    title.textContent = h;
    sub.textContent = p;
    page.querySelectorAll("[data-first]").forEach((n) => { n.hidden = step !== "email"; });
    // The question opens on its heading, not on its first choice (the user, 2026-11-04).
    if (step === "intents") title.focus();
    if (step === "username") $("#join-name").focus();
    scrollTo(0, 0);
  },
});
const say = (text) => { $(".err").textContent = text; $(".err").hidden = !text; };

/// A new account: the question if it hasn't been answered, then the name.
function named(made) {
  session = made;
  const id = session.user.id.toLowerCase();
  const kept = read(INTENTS_KEY);
  if (answer) keep(INTENTS_KEY, { id, intents: answer });
  else if (kept?.id === id && Array.isArray(kept.intents)) answer = kept.intents;
  let name = ""; // Google's or Apple's, to keep or change
  try { name = sessionStorage.getItem("carve.join.name") || ""; sessionStorage.removeItem("carve.join.name"); } catch { /* private mode */ }
  if (name && !$("#join-name").value) { $("#join-name").value = name.slice(0, 40); suggest(); }
  page.step(answer ? "username" : "intents");
}

// ── what brings you to Carve? ──
const picks = () => [...form("intents").querySelectorAll("input:checked")].map((box) => box.value);
function answered(list) {
  answer = list;
  if (session) named(session);
  else page.step("code");
}
form("intents").addEventListener("change", () => { form("intents").querySelector(".btn").disabled = !picks().length; });
form("intents").addEventListener("submit", (event) => { event.preventDefault(); answered(picks()); });
$("#join-skip").addEventListener("click", () => answered([]));

// ── the name: the username follows it as it's typed, until they change it ──
let suggested = "";
function suggest() {
  const field = $("#join-username");
  if (field.value && field.value !== suggested) return;
  suggested = usernameFrom($("#join-name").value);
  field.value = suggested;
}
$("#join-name").addEventListener("input", suggest);
let saving = false;
form("username").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving) return;
  saving = true;
  say("");
  const username = $("#join-username").value.trim(), name = $("#join-name").value.trim().slice(0, 40), id = session.user.id.toLowerCase();
  try {
    const made = await site.rest("profiles", { id, username, ...(name ? { display_name: name } : {}) }, "return=representation");
    if (made.status === 409) {
      const free = await freeLike(username);
      say(`@${username} is taken. Try another${free ? `, like @${free}` : ""}.`);
      $("#join-username").focus();
    } else if (!made.ok) say("Couldn’t save that. Try again.");
    else {
      keep("carve.first-name", { id, name: name.split(/\s+/)[0] || "" }); // Home's greeting has it at once
      await Promise.race([extras(id), new Promise((done) => setTimeout(done, 3000))]);
      site.finish(session);
      return; // on their way: no second tap
    }
  } catch {
    say("Couldn’t save that. Check the connection and try again.");
  }
  saving = false;
});

/// Their answer (profile_intents, 0053), then the emails: neither holds the sign-up up.
async function extras(id) {
  if (answer) await site.rest("profile_intents", { id, intents: answer }, "resolution=merge-duplicates,return=minimal").catch(() => {});
  const at = await where;
  await site.rest("rpc/email_prefs_set", emailChoice(at, $("#join-tick input").checked)).catch(() => {});
}

/// A taken username is never changed for them: a free one like it, to pick.
async function freeLike(name) {
  const base = name.replace(/\d+$/, "").slice(0, 18) || name.slice(0, 18);
  const options = Array.from({ length: 8 }, (_, i) => `${base}${i + 2}`);
  try {
    const response = await site.rest(`profiles?select=username&or=(${options.map((o) => `username.ilike.${o}`).join(",")})`);
    if (!response.ok) return null;
    const taken = (await response.json()).map((r) => String(r.username).toLowerCase());
    return options.find((o) => !taken.includes(o.toLowerCase()));
  } catch { return null; }
}

$("#join-sign-in").addEventListener("click", (event) => {
  if (window.carveSignIn?.({ returnTo: site.then })) event.preventDefault();
});
where.then(({ us }) => { $("#join-tick").hidden = us; });

// Signed in already: on to where they were going, or the rest of a new account.
const kept = read("carve.plan.session");
if (kept?.refresh_token && kept.user?.id) {
  const response = await site.rest(`profiles?id=eq.${kept.user.id.toLowerCase()}&select=id`).catch(() => null);
  const rows = response?.ok ? await response.json() : null;
  if (rows?.length) site.finish(kept);
  else if (rows) named(kept);
}
