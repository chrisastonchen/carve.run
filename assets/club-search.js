// One club search at a time from a page. club_search takes over a second and the
// server drops a signed-out one at three, so searches that overlap while
// someone types all fail.
let out = null; // the one that's out: { key, answer, back }
const LONGEST = 10000; // the server gives up by 8 s: one never answered holds nobody up

/// club_search for `body`, sent once the one that's out is back; asked again
/// while it's out, the same question has the same answer. `wanted`: it's still
/// what its asker wants; when it isn't by then, nothing's sent → null.
export async function clubSearch(call, body, wanted = () => true) {
  const key = JSON.stringify(body);
  while (out && out.key !== key) {
    await out.back;
    if (!wanted()) return null;
  }
  if (!out) {
    const answer = call("club_search", body);
    const back = Promise.race([answer.catch(() => {}), new Promise((done) => setTimeout(done, LONGEST))]).then(() => { out = null; });
    out = { key, answer, back };
  }
  return out.answer;
}
