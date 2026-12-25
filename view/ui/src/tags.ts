// tags.ts: the tags of an asset or a pack in the sidebar: a mark per word,
// its word a link to every asset tagged so, its × removing it, then +,
// which opens the field whose words enter adds.
import { urlOfQuery } from "./bar";
import { appLink, icon, iconButton } from "./components";
import { tagWords } from "./detail";
import { h } from "./dom";

// TagWord is one tag; from is the pack around the asset that holds it,
// whose tags alone remove it.
export interface TagWord {
  word: string;
  from?: string;
}

// TagsOptions are what the tags call out to: edit asks the server and
// answers the tags after it; failed gets its refusal, "" once an edit lands.
export interface TagsOptions {
  edit: (words: string[], remove: boolean) => Promise<TagWord[]>;
  failed: (text: string) => void;
  follow: (path: string) => void;
}

// renderTags is .tags over words: a .tag.mark.frame[data-tag] each, then
// button "add tags" and, once pressed, input.tag-input. a refused edit
// changes nothing and keeps what was typed.
export function renderTags(words: TagWord[], opts: TagsOptions): HTMLElement {
  const input = h("input", { type: "text", class: "tag-input", "aria-label": "new tags" });
  const typed = h("span", { class: "field frame tag-field" }, input);
  typed.hidden = true;
  const list = h("div", { class: "tag-list" });
  let shown = false;
  const show = (open: boolean) => {
    shown = open;
    typed.hidden = !open;
    if (open) input.focus();
  };
  const add = iconButton("tag-add", "add tags", h("span", { "aria-hidden": "true" }, "+"), () => show(!shown));
  const edit = (changed: string[], remove: boolean) => {
    opts.edit(changed, remove).then(
      (after) => {
        opts.failed("");
        if (!remove) {
          input.value = "";
          show(false);
        }
        draw(after);
      },
      (e: unknown) => opts.failed(e instanceof Error ? e.message : String(e)),
    );
  };
  const draw = (now: TagWord[]) => {
    list.replaceChildren(...now.map(({ word, from }) => {
      const mark = h("span", { class: "tag mark frame", "data-tag": word }, appLink(urlOfQuery({ q: "", tag: word }), { class: "tag-search" }, opts.follow, word));
      if (from !== undefined) mark.title = `a tag of the pack ${from}`;
      else mark.append(h("button", { type: "button", class: "tag-remove", "aria-label": `remove ${word}`, onclick: () => edit([word], true) }, icon("remove")));
      return mark;
    }), add);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const words = tagWords(input.value);
    if (words.length > 0) edit(words, false);
  });
  draw(words);
  return h("div", { class: "tags" }, list, typed);
}
