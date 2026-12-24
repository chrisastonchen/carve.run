// carve.run/email/unsubscribe/?k=<token> (never ?t=: the Worker takes that
// for a shared route): the album emails' unsubscribe
// (0203; Legal N-2 rule 4: it stops the three album emails and nothing else).
// A press, not the page opening: mail scanners open links. Mail apps' own
// one-click unsubscribe goes straight to the album-emails function. The page
// sends no referrer (its meta), so the token goes nowhere else.
import { SUPABASE_KEY, SUPABASE_URL } from "/assets/carve-session.js?v=9a2cb34985";

export const WORDS = {
  done: "You're unsubscribed",
  doneLine: "You won't get album emails from Carve any more. Other emails from Carve don't change.",
  bad: "This link doesn't work",
  badLine: "Write to support@carve.run and we'll unsubscribe you.",
  failed: "Couldn't reach Carve. Check the connection and try again.",
};

const token = new URLSearchParams(location.search).get("k") || "";
const title = document.getElementById("eu-title");
const line = document.getElementById("eu-line");
const go = document.getElementById("eu-go");

function say(head, words) {
  title.textContent = head;
  line.textContent = words;
}

if (!/^[0-9a-f]{64}$/.test(token)) {
  say(WORDS.bad, WORDS.badLine);
} else {
  go.hidden = false;
  go.addEventListener("click", async () => {
    go.disabled = true;
    try {
      const reply = await fetch(`${SUPABASE_URL}/rest/v1/rpc/album_email_unsubscribe`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ p_token: token }),
      });
      const body = reply.ok ? await reply.json() : null;
      if (body?.ok) { go.hidden = true; say(WORDS.done, WORDS.doneLine); return; }
      if (body?.error === "not_found") { go.hidden = true; say(WORDS.bad, WORDS.badLine); return; }
      line.textContent = WORDS.failed;
    } catch {
      line.textContent = WORDS.failed;
    }
    go.disabled = false;
  });
}
