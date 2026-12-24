// pack_page.ts: what pack_screen_drive.ts and pack_licence_drive.ts share
// about the pack page (/p/<key>, decisions/0013, docs/design.md): opening it,
// reading its tabs, heading, side and licence form. nothing here runs on
// import: a drive file runs its scenario when loaded. the tokens, boxes and
// errors are asset_page.ts's.
//
// the page, as both drives read it:
//
//	section.pack[data-key=<key>]       the pack page: tabs, panel and side,
//	                                   all inside it
//	  .tabs[role=tablist]              the kind tabs of the pack's grid
//	    button.tab.frame[role=tab]     data-kind all, then each kind: a
//	                                   .tab-label and a .tab-count; the
//	                                   active one aria-selected="true" and
//	                                   .tab-on. the counts are the search of
//	                                   the pack alone (its nested packs'
//	                                   assets included), all their sum
//	  .panel.frame                     the main panel the tabs join
//	    .heading                       a .sprite-jar, h2 the pack's name,
//	                                   .count "n assets" (what the grid holds)
//	    .tile[data-id]                 a slot of the grid, as on search
//	  aside.side                       the side column, 336 px: framed
//	                                   sections, each its h2 first
//	    section.about.frame            h2 "about"; dl.facts (dt, dd): kind,
//	                                   size, and inside when it holds
//	                                   something ("1 pack", "1 not indexed");
//	                                   .tags: a .tag.mark.frame[data-tag] each
//	                                   (a.tag-search, its word, and a remove
//	                                   button), a label.field "add" holding
//	                                   input.tag-input and a keycap "enter";
//	                                   .nested: an a.nested-pack[href] per pack
//	                                   nested in it, at any depth
//	    section.licence.frame          h2 "licence", then one of:
//	      not confirmed                .mark.frame.licence-unconfirmed "not
//	                                   confirmed", .licence-question "which
//	                                   file is the licence?", the choices:
//	                                   a .choice each holding one
//	                                   input[type=radio][name=licence]: a
//	                                   .candidate.choice[data-file] per
//	                                   candidate, best first, its
//	                                   a.candidate-file to /raw/<id>; last
//	                                   .no-licence.choice "no licence file";
//	                                   button.show-all "show all n" while
//	                                   more than three candidates hide; a
//	                                   label.field "label" holding
//	                                   input.licence-label-input; one
//	                                   button.confirm-licence "confirm"
//	      confirmed                    dl.facts: "file", its dd an
//	                                   a.licence-file to /raw/<id> or a
//	                                   .licence-none "no licence file"; then
//	                                   "label", its dd .licence-label, when
//	                                   there is one
//	    section.keys.frame             h2 "keys", a .key per key
import type { Page } from "playwright-core@1.56.1";

// Tab is one kind tab as shown.
export interface Tab {
  kind: string;
  label: string;
  count: string;
  selected: string; // aria-selected
  on: boolean; // .tab-on
  frame: boolean;
}

// Choice is one .choice of the licence form.
export interface Choice {
  file: string; // data-file; "" for no licence file
  none: boolean; // .no-licence
  text: string;
  radio: boolean; // holds one input[type=radio][name=licence]
  checked: boolean;
  href: string; // its a.candidate-file's href, "" when none
}

// Form is section.licence as shown.
export interface Form {
  heading: string;
  mark: { text: string; frame: boolean } | null; // .licence-unconfirmed
  question: string;
  choices: Choice[];
  showAll: string; // button.show-all's text, "" when there is none
  label: { label: string; input: boolean } | null;
  confirms: { text: string; primary: boolean; pressable: boolean }[]; // every button.confirm-licence
  facts: [string, string][]; // dl.facts, when confirmed
  fileHref: string; // a.licence-file's href, "" when none
  none: boolean; // a .licence-none is shown
}

export function packPage(key: string): string {
  return `/p/${encodeURIComponent(key)}`;
}

// openPack loads the page of the pack key and waits for its grid.
export async function openPack(page: Page, url: string, key: string, search = ""): Promise<void> {
  await page.goto(url + packPage(key) + search);
  await shownPack(page, key);
}

export async function shownPack(page: Page, key: string): Promise<void> {
  await page.waitForSelector(`section.pack[data-key="${key}"] .tile[data-id]`);
}

export async function tabsOf(page: Page): Promise<Tab[]> {
  return page.locator("section.pack button.tab").evaluateAll((els) =>
    els.map((e) => ({
      kind: e.getAttribute("data-kind") ?? "",
      label: (e.querySelector(".tab-label")?.textContent ?? "").trim(),
      count: (e.querySelector(".tab-count")?.textContent ?? "").trim(),
      selected: e.getAttribute("aria-selected") ?? "",
      on: e.classList.contains("tab-on"),
      frame: e.classList.contains("frame"),
    })),
  );
}

export async function tileIDs(page: Page): Promise<string[]> {
  const ids = await page.locator("section.pack .tile[data-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? ""));
  return ids.sort();
}

// factsIn are the dt and dd pairs of selector's dl.facts.
export async function factsIn(page: Page, selector: string): Promise<[string, string][]> {
  return page.evaluate(
    (s) =>
      [...document.querySelectorAll(`${s} dl.facts dt`)].map((dt): [string, string] => [
        (dt.textContent ?? "").trim(),
        (dt.nextElementSibling?.textContent ?? "").trim(),
      ]),
    selector,
  );
}

// packKeys are the side's keys: each .key's keycap, then what it does.
export async function packKeys(page: Page): Promise<[string, string][]> {
  return page.locator("section.pack aside.side section.keys .key").evaluateAll((els) =>
    els.map((k): [string, string] => {
      const cap = (k.querySelector(".keycap")?.textContent ?? "").trim();
      const all = (k.textContent ?? "").trim();
      return [cap, all.slice(all.indexOf(cap) + cap.length).trim()];
    }),
  );
}

// formOf reads section.pack's section.licence.
export async function formOf(page: Page): Promise<Form> {
  return page.evaluate(() => {
    const text = (el: Element | null | undefined) => (el?.textContent ?? "").trim();
    const s = document.querySelector("section.pack aside.side section.licence");
    const mark = s?.querySelector(".licence-unconfirmed") ?? null;
    const label = s?.querySelector("input.licence-label-input")?.closest(".field") ?? null;
    return {
      heading: text(s?.querySelector("h2")),
      mark: mark === null ? null : { text: text(mark), frame: mark.classList.contains("mark") && mark.classList.contains("frame") },
      question: text(s?.querySelector(".licence-question")),
      choices: [...(s?.querySelectorAll(".choice") ?? [])].map((c) => {
        const radios = c.querySelectorAll('input[type="radio"][name="licence"]');
        return {
          file: c.getAttribute("data-file") ?? "",
          none: c.classList.contains("no-licence"),
          text: text(c),
          radio: radios.length === 1,
          checked: radios.length === 1 && (radios[0] as HTMLInputElement).checked,
          href: c.querySelector("a.candidate-file")?.getAttribute("href") ?? "",
        };
      }),
      showAll: text(s?.querySelector("button.show-all")),
      label: label === null ? null : { label: text(label.querySelector(".field-label")), input: true },
      confirms: [...(s?.querySelectorAll("button.confirm-licence") ?? [])].map((b) => ({
        text: text(b),
        primary: b.classList.contains("primary"),
        pressable: b.classList.contains("frame") && b.classList.contains("pressable"),
      })),
      facts: [...(s?.querySelectorAll("dl.facts dt") ?? [])].map((dt): [string, string] => [text(dt), text(dt.nextElementSibling)]),
      fileHref: s?.querySelector("a.licence-file")?.getAttribute("href") ?? "",
      none: s?.querySelector(".licence-none") != null,
    };
  });
}

// pick checks the radio of the choice for file ("" for no licence file).
export async function pick(page: Page, file: string): Promise<void> {
  const choice = file === "" ? "section.pack section.licence .no-licence.choice" : `section.pack section.licence .candidate.choice[data-file="${file}"]`;
  await page.locator(`${choice} input[type="radio"]`).check();
}
