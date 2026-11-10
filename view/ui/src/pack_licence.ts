// pack_licence.ts: the pack page's licence panel (decisions/0013, 0017):
// while not confirmed, one form: the candidates and "no licence file" as
// radios, show all past the first three, the label, one confirm; once
// confirmed, the file and the label as facts.
import { putLicence, type Licence, type PackInfo } from "./api";
import { icon } from "./components";
import { h } from "./dom";
import { field } from "./header";

// CANDIDATES_SHOWN is how many licence candidates the form draws before
// "show all n" is clicked.
export const CANDIDATES_SHOWN = 3;

// rawLink is a link to the pack's file through /raw/<id>, opened in a tab
// of its own (a pdf or a text the browser shows, never embedded): the
// file's name, when given, then the open glyph.
function rawLink(p: PackInfo, file: string, cls: string, name: boolean): HTMLElement {
  const id = p.ids[file] ?? "";
  const attrs = { class: cls, href: `/raw/${encodeURIComponent(id)}`, target: "_blank", rel: "noopener", title: `open ${file}` };
  return name ? h("a", attrs, file, icon("open")) : h("a", { ...attrs, "aria-label": `open ${file}` }, icon("open"));
}

// fact is one row of a dl.facts: div.fact, its dt and its dd.
function fact(term: string, value: HTMLElement): HTMLElement {
  return h("div", { class: "fact" }, h("dt", {}, term), value);
}

// renderLicence is p's licence, section.licence.frame. confirmed: dl.facts
// with the file (a.licence-file, or .licence-none) and the label when there
// is one. not confirmed: the mark, the question, a .choice radio per
// candidate best first (the first CANDIDATES_SHOWN of them until
// button.show-all redraws them all), .no-licence last, the label field and
// one button.confirm-licence. the best candidate starts checked, or no
// licence file when there is none. confirm is PUT /api/packs/<key>/licence;
// the answer redraws the panel, an error goes to message.
export function renderLicence(p: PackInfo, message: HTMLElement): HTMLElement {
  const section = h("section", { class: "licence frame" });
  const draw = (now: PackInfo) => {
    section.replaceChildren(h("div", { class: "heading" }, h("h2", {}, "licence")));
    if (now.licence !== null) section.append(renderConfirmed(now, now.licence));
    else section.append(...renderForm(now, message, draw));
  };
  draw(p);
  return section;
}

function renderConfirmed(p: PackInfo, l: Licence): HTMLElement {
  const file = l.file !== undefined && l.file !== "" ? rawLink(p, l.file, "licence-file", true) : h("span", { class: "licence-none" }, "no licence file");
  const facts = h("dl", { class: "facts" }, fact("file", h("dd", {}, file)));
  if (l.label !== undefined && l.label !== "") facts.append(fact("label", h("dd", { class: "licence-label" }, l.label)));
  return facts;
}

// renderForm is the not confirmed form's parts, in order; draw redraws the
// panel with the pack a confirmation answers.
function renderForm(p: PackInfo, message: HTMLElement, draw: (now: PackInfo) => void): HTMLElement[] {
  const files = p.candidates ?? [];
  // picked is the checked choice's file, "" for no licence file: kept
  // across show all, which draws every radio again.
  let picked = files[0] ?? "";
  const radio = (file: string) => {
    const attrs: Record<string, string | EventListener> = { type: "radio", name: "licence", value: file, onchange: () => (picked = file) };
    if (file === picked) attrs.checked = "";
    return h("input", attrs);
  };
  const choices = h("div", { class: "choices", role: "radiogroup", "aria-label": "which file is the licence?" });
  // a choice is its radio and name in a label, so the name checks it; a
  // candidate's open glyph beside them links the file.
  const pick = (file: string, name: string) => h("label", { class: "choice-label" }, radio(file), h("span", { class: "choice-name" }, name));
  const drawChoices = (shown: string[]) =>
    choices.replaceChildren(
      ...shown.map((f) => h("div", { class: "candidate choice", "data-file": f }, pick(f, f), rawLink(p, f, "candidate-file", false))),
      h("div", { class: "no-licence choice" }, pick("", "no licence file")),
    );
  drawChoices(files.slice(0, CANDIDATES_SHOWN));
  const parts = [h("span", { class: "mark frame licence-unconfirmed" }, "not confirmed"), h("p", { class: "licence-question" }, "which file is the licence?"), choices];
  if (files.length > CANDIDATES_SHOWN) {
    const more = h("button", { type: "button", class: "show-all button frame pressable", onclick: () => {
      more.remove();
      drawChoices(files);
    } }, `show all ${files.length}`);
    parts.push(more);
  }
  const label = h("input", { type: "text", class: "licence-label-input", "aria-label": "licence label" });
  // confirm is disabled while its PUT is out, so it is sent once.
  const confirm = () => {
    const named = label.value.trim();
    const l: Licence = picked === "" ? { none: true } : { file: picked };
    button.disabled = true;
    putLicence(p.key, named === "" ? l : { ...l, label: named })
      .then((after) => {
        message.replaceChildren();
        draw(after);
      })
      .catch((e: unknown) => {
        button.disabled = false;
        message.replaceChildren(e instanceof Error ? e.message : String(e));
      });
  };
  const button = h("button", { type: "button", class: "confirm-licence button frame pressable primary", onclick: confirm }, "confirm");
  parts.push(field("label", label), button);
  return parts;
}
