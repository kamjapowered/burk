// tags.ts: the tags of an asset or a pack in the sidebar: a mark per word,
// its word a link to every asset tagged so, its × removing it (omitted for
// pack-inherited and read-only derived tags), then +, which opens the field
// whose words enter adds.
import { KINDS } from "./api";
import { urlOfQuery } from "./bar";
import { appLink, icon, iconButton } from "./components";
import { tagWords } from "./detail";
import { h } from "./dom";

const KIND_SET: ReadonlySet<string> = new Set(KINDS);

// TagWord is one tag; from is the pack around the asset that holds it,
// whose tags alone remove it; derived is a read-only tag computed by the
// index (not stored in tags.json).
export interface TagWord {
  word: string;
  from?: string;
  derived?: boolean;
}

// TagsOptions are what the tags call out to: edit asks the server and
// answers the tags after it; failed gets its refusal, "" once an edit lands.
export interface TagsOptions {
  edit: (words: string[], remove: boolean) => Promise<TagWord[]>;
  failed: (text: string) => void;
  follow: (path: string) => void;
}

function tagHref(word: string, derived: boolean): string {
  if (derived && KIND_SET.has(word)) return urlOfQuery({ q: "", kind: word });
  return urlOfQuery({ q: "", tags: [word] });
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
    list.replaceChildren(...now.map(({ word, from, derived }) => {
      const attrs: Record<string, string> = {
        class: derived ? "tag mark frame tag-derived" : "tag mark frame",
        "data-tag": word,
      };
      if (derived) {
        attrs["data-derived"] = "true";
        attrs.title = "derived tag";
      } else if (from !== undefined) {
        attrs.title = `a tag of the pack ${from}`;
      }
      const mark = h("span", attrs, appLink(tagHref(word, Boolean(derived)), { class: "tag-search" }, opts.follow, word));
      if (!derived && from === undefined) {
        mark.append(h("button", { type: "button", class: "tag-remove", "aria-label": `remove ${word}`, onclick: () => edit([word], true) }, icon("remove")));
      }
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
