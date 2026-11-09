// main.ts: boots the app: the search bar, and the results under it.
// everything lives inside boot: bun bundles top-level names as globals,
// where one such as status would be window.status.
import { search } from "./api";
import { h } from "./dom";
import { renderResults } from "./results";

function boot(): void {
  const results = h("div", {});
  const message = h("p", { class: "message" });

  // run searches the bar's words and lists what matched, or says what failed.
  async function run(words: string): Promise<void> {
    if (words.trim() === "") return;
    try {
      results.replaceChildren(renderResults(await search({ q: words })));
      message.replaceChildren();
    } catch (e) {
      message.replaceChildren(e instanceof Error ? e.message : String(e));
    }
  }

  const bar = h("input", {
    type: "search",
    placeholder: "search: door*, footstep wav",
    "aria-label": "search",
    onkeydown: (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === "Enter") void run(bar.value);
    },
  });

  document.body.replaceChildren(h("header", {}, bar), h("main", {}, message, results));
  bar.focus();
}

boot();
