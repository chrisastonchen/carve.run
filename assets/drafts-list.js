// Drafts (0089, board N6): the account's list, for the Drafts page and the
// planner's "drafts are full" prompt. Each row: name, roads and when it last
// changed, "Deleted in N days" near the end, Open and Delete (twice). A club
// drive's draft (0229; board 34, Product call 4) is tagged with its club, says
// what it still needs (its plan, 0238) and opens on the New Drive page.
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { WORDS, changedText, deletesText, factsText, nameText } from "/assets/drafts-words.js?v=8a9e34de7b";
import { firstMissing, needsText, newDriveHref } from "/assets/new-drive-words.js?v=437b907757";

async function rpc(name, body = {}) {
  const token = await accessToken();
  if (!token) throw Object.assign(new Error("sign_in"), { code: "sign_in" });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.message || "failed"), { code: data?.message });
  return data;
}

export const draftsMine = () => rpc("drafts_mine");
/// Both kinds, routes and club drives, each with its club (org_id) and plan (0229, 0238).
export const draftsAll = () => rpc("drafts_mine", { p_clubs: true });
/// Of these routes of the account's, the ones a drive may use (routes_copy_ok, 0239); null when it can't say.
export const routesCopyOk = (ids) => rpc("routes_copy_ok", { p_routes: ids.slice(0, 500) }).then((x) => (Array.isArray(x) ? new Set(x.map((v) => String(v).toLowerCase())) : null)).catch(() => null);
export const draftDelete = (id) => rpc("draft_delete", { p_id: id });

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/// The rows, in `list` (a <ul>); `onDeleted(id)` after one goes. `open`:
/// false in the planner's prompt (it's for deleting). `clubs`: club id → name,
/// for a club drive's tag; `unusable`: route ids a drive can't use (a day with
/// one needs a route, Product S3 12/15).
export function drawDrafts(list, drafts, { onDeleted, open = true, now = Date.now(), clubs = new Map(), unusable = new Set() } = {}) {
  list.replaceChildren(...drafts.map((d) => {
    const li = el("li", "draft-row");
    li.dataset.id = d.id;
    const what = el("div", "what");
    const club = !!d.org_id;
    const title = club ? (d.name || "").trim() || "Untitled drive" : nameText(d);
    const name = open ? el("a", "name", title) : el("span", "name", title);
    if (open) name.href = club ? newDriveHref(d.org_id, d.id) : `/plan/?draft=${encodeURIComponent(d.id)}`;
    const top = el("div", "top");
    top.append(name);
    // A club drive's draft carries its club's name (Chris 12/11); a personal one, no tag.
    if (club) top.append(el("span", "club", clubs.get(d.org_id) || "Club drive"));
    const facts = club ? [d.plan ? needsText(firstMissing(d.plan, unusable)) : "", changedText(d.updated_at, now)].filter(Boolean).join(" · ") : factsText(d, now);
    what.append(top, el("span", "facts", facts));
    const goes = deletesText(d.deletes_at, now);
    if (goes) what.append(el("span", "goes", goes));
    const acts = el("div", "acts");
    if (open) {
      const a = el("a", "open", WORDS.open);
      a.href = name.getAttribute("href");
      acts.append(a);
    }
    const del = el("button", "del", WORDS.delete);
    del.type = "button";
    del.addEventListener("click", async () => {
      // Asked twice: nothing goes without saying so.
      if (!del.dataset.sure) {
        del.dataset.sure = "1";
        del.textContent = WORDS.sure;
        return;
      }
      del.disabled = true;
      try {
        await draftDelete(d.id);
        li.remove();
        onDeleted?.(d.id);
      } catch {
        del.disabled = false;
        del.textContent = WORDS.delete;
        delete del.dataset.sure;
      }
    });
    acts.append(del);
    li.append(what, acts);
    return li;
  }));
}

/// The rows' look, for a page or a dialog that doesn't have it.
export const DRAFT_CSS = `
.draft-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.draft-row { display: flex; align-items: center; gap: 14px; padding: 14px 16px 14px 20px; border-radius: 16px; background: #161B18; border: 1px solid #2A332E; }
.draft-row .what { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
.draft-row .top { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; max-width: 100%; min-width: 0; }
.draft-row .club { min-width: 0; max-width: 100%; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 10px; border-radius: 999px; background: #14301F; color: #6FD39A; font-size: 13px; font-weight: 700; }
.draft-row .name { font-weight: 700; font-size: 17px; color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.draft-row a.name:hover { text-decoration: underline; }
.draft-row .facts { color: #9AA39D; font-size: 14.5px; }
.draft-row .goes { padding: 2px 10px; border-radius: 999px; background: #3A2A14; color: #F0B266; font-size: 13px; font-weight: 700; }
.draft-row .acts { display: flex; gap: 8px; flex-shrink: 0; align-items: center; }
.draft-row .open { display: inline-flex; align-items: center; height: 38px; padding: 0 16px; border-radius: 999px; background: #1D5B3A; color: #fff; font-weight: 700; font-size: 15px; text-decoration: none; }
.draft-row .del { height: 38px; padding: 0 14px; border: 0; border-radius: 999px; background: none; color: #EC796F; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
.draft-row .del[data-sure] { background: #371715; }
@media not all and (prefers-color-scheme: dark) {
  .draft-row { background: #fff; border-color: #E4E3DE; }
  .draft-row .facts { color: #5D636C; }
  .draft-row .club { background: #E3F0E7; color: #1D5B3A; }
  .draft-row .goes { background: #FFF1DD; color: #8A4B00; }
  .draft-row .del { color: #B3261E; }
  .draft-row .del[data-sure] { background: #FDECEA; }
}
@media (max-width: 699px) { .draft-row { padding: 12px; } .draft-row .acts .open { display: none; } }`;
