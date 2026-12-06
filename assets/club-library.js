// A club's route library (0146, phase 2; Chris 11/26), on Club home as
// Past Drives since 12/01 (Chris via DevOps; past-drives.js): its routes on
// no drive as cards beside the past drives'; one added by link can be
// removed (asked twice). + Add Past Routes opens the planner on Import
// (/plan/?library=<club>), which adds it here.

import { $, armReset, rpc, WORDS } from "/assets/club-api.js?v=155cf57240";
import { renderPast } from "/assets/past-drives.js?v=b7bdd828f8";

/// Club home's Past Drives (Chris via DevOps, 12/01; past-drives.js): the
/// club's past drives and its library's routes on no drive, as cards.
/// gate(n): whether the section shows with n items (once the club has a
/// drive, E1-9); past(): the past drives Club home has; show() draws again.
export function libraryBox(org, { miles = () => true, gate = () => true, past = () => [], sheet = null } = {}) {
  let list = null;
  const say = (t) => { $("v-lib-said").textContent = t; };

  async function load() {
    $("v-lib-add").setAttribute("href", `/plan/?library=${encodeURIComponent(org().id)}`);
    $("v-lib-start").setAttribute("href", `/plan/?library=${encodeURIComponent(org().id)}`);
    try {
      list = await rpc("club_routes", { p_org_id: org().id });
      say("");
    } catch (failure) {
      list = [];
      say(failure.message);
    }
    asked = true;
    render();
    // Back from the planner (#library-<route>): the route just added, in view and marked (QA, 11/27).
    const back = /^#library(?:-([\w-]{1,64}))?$/.exec(location.hash);
    if (back) setTimeout(() => {
      const row = back[1] && document.querySelector(`#v-lib-list .pd-card[data-route="${back[1]}"]`);
      (row || $("v-lib")).scrollIntoView({ block: "center" });
      row?.classList.add("cl-lib-new");
    }, 600);
  }

  // Remove, on a route added by link: asked twice (Remove for good), as before.
  let removing = null;
  const remove = (r, b) => {
    const armed = removing === r.route_id;
    b.textContent = armed ? "Remove for good" : "Remove";
    b.setAttribute("aria-label", `${armed ? "Confirm: remove" : "Remove"} ${r.name} from the club's routes`);
    armReset(b, armed, () => { removing = null; render(); });
    b.addEventListener("click", async () => {
      if (removing !== r.route_id) { removing = r.route_id; return render(); }
      removing = null;
      try {
        list = await rpc("club_route_remove", { p_org_id: org().id, p_route_id: r.route_id });
        say("");
      } catch (failure) {
        say(WORDS[failure?.code] || failure.message);
      }
      render();
    });
  };

  let asked = false;
  function render() {
    if (!asked) return;
    const n = renderPast($("v-lib-list"), { drives: past(), routes: Array.isArray(list) ? list : [], sheet: sheet?.(), miles: miles(), member: true, remove });
    // None at all: the tour book to start.
    $("v-lib-none").hidden = n > 0;
    $("v-lib").hidden = !gate(n);
  }

  return { load, show: render };
}
