// The First steps box's rows (Club home's, 11/13), for Club home and the
// drive page's "Before the drive" checklist (Organizer-Coaching-2026-11-30.md):
// numbered rows that tick themselves off, each with one button and, under
// it, "Show me how" (the step's guide, or its tour again).
//   step: { key, title, line, done, action, href?, onAct?, how?: { href } | { onClick } }

import { el } from "/assets/club-api.js?v=ed05725443";

export const SHOW_ME_HOW = "Show me how";

/// The rows for `steps` (cd-step, as Club home has always drawn them).
export function stepRows(steps) {
  return steps.map((step, i) => {
    const li = el("li", `cd-step step-${step.key}${step.done ? " done" : ""}`);
    const num = el("span", "cd-num", step.done ? "✓" : String(i + 1));
    num.setAttribute("aria-hidden", "true");
    const words = el("span", "cd-step-words");
    words.append(el("b", "", step.title), el("span", "", step.line));
    if (step.done) words.append(el("span", "visually-hidden", "Done."));
    const acts = [];
    if (step.action) {
      const act = step.href ? el("a", step.primary ? "go" : "go ghost", step.action) : el("button", step.primary ? "go" : "go ghost", step.action);
      if (step.href) act.href = step.href;
      else {
        act.type = "button";
        act.addEventListener("click", () => step.onAct?.(act));
      }
      acts.push(act);
    }
    // Show me how under the button (Chris, 11/30): its guide in a new tab,
    // or its tour shown again here.
    if (step.how && !step.done) {
      const how = el(step.how.href ? "a" : "button", "textlink small cd-how", SHOW_ME_HOW);
      if (step.how.href) {
        how.href = step.how.href;
        how.target = "_blank";
        how.rel = "noopener";
      } else {
        how.type = "button";
        how.addEventListener("click", () => step.how.onClick());
      }
      acts.push(how);
    }
    const side = el("span", "cd-step-acts");
    side.append(...acts);
    li.append(num, words, ...(acts.length ? [side] : []));
    return li;
  });
}
