// export_page.ts: what export_screen_drive.ts reads of the export screen
// (/export, decisions/0013, docs/design.md, figma's export frames). nothing
// here runs on import. the bar, the tokens and the errors are
// asset_page.ts's; export_drive.ts keeps the tray's older checks.
//
// the screen, as the drive reads it:
//
//	section.tray                       the export screen: the main panel
//	                                   and the side, both inside it
//	  .panel.frame                     the main panel
//	    .heading                       h2 "export the bag", .count "n files"
//	                                   (no .count while the bag is empty)
//	    .tray-game                     label.field "game" (its .field-label)
//	                                   holding select.game-picker; then
//	                                   .tray-folder: the chosen game's assets
//	                                   folder (<games>/<game>/assets), the
//	                                   games folder while none is chosen
//	    .tray-item[data-id=<id>]       a row per asset in the bag, in order:
//	      .tray-slot.frame             its slot: an image's img[src=/thumb/<id>]
//	      .tray-name                   the file's base name
//	      .tray-pack                   its pack's name
//	      label.field "folder"         holding input.folder
//	      .target                      the file inside the game's assets
//	      .owner                       a conflict's owner (ownerText); none
//	                                   on any other row
//	      .outcome.mark.frame          the plan mark: "new", "already
//	                                   there" or "conflict", the outcome's
//	                                   class too (new, already-there,
//	                                   conflict); empty with no plan
//	      button.remove.button.frame.pressable  "remove"
//	    .tray-empty                    with the bag empty: h2 or p "the bag is
//	                                   empty", then a .key: keycap "x",
//	                                   "put in bag"
//	  aside.side                       the side column
//	    section.plan.frame             h2 "plan"; dl.facts new, already there,
//	                                   conflict and their counts, only while
//	                                   a plan is shown; .tray-message, the one
//	                                   line (choose a game, the conflict's,
//	                                   a refusal, done: then also .done);
//	                                   button.export-run.button.frame.pressable
//	                                   "export", .primary while enabled;
//	                                   once an export is done, also
//	                                   button.empty-bag.button.frame.pressable
//	                                   "empty the bag", and only then
//	    section.keys.frame             h2 "keys", a .key per key
import type { Page } from "playwright-core@1.56.1";

// Row is one .tray-item as shown.
export interface Row {
  id: string;
  slot: boolean; // a .tray-slot.frame
  thumb: string; // its img's src, "" when none
  name: string;
  pack: string;
  folderLabel: string; // the .field-label of the label.field holding input.folder
  folder: string; // input.folder's value
  target: string;
  owner: string | null; // .owner's text, null when the row has none
  mark: string; // .outcome's text
  markFrame: boolean; // .outcome is .mark.frame
  markClass: string; // which of new, already-there, conflict .outcome has, "" none
  remove: { text: string; pressable: boolean } | null;
}

// Screen is section.tray as shown.
export interface Screen {
  path: string;
  heading: string;
  count: string | null; // .heading .count, null when none
  gameLabel: string; // the .field-label of the label.field holding the picker
  game: string; // the picker's value
  folder: string; // .tray-folder
  rows: Row[];
  empty: { text: string; keys: [string, string][] } | null; // .tray-empty
  plan: {
    heading: string;
    facts: [string, string][];
    line: string;
    done: boolean; // .tray-message.done
    run: { text: string; enabled: boolean; primary: boolean; pressable: boolean } | null;
    emptyBag: { text: string; pressable: boolean } | null; // button.empty-bag
  } | null; // aside.side section.plan.frame
  keys: [string, string][]; // aside.side section.keys
  sideSections: string[]; // the class lists' first word of aside.side's sections, in order
}

// screenOf reads the export screen as it is.
export async function screenOf(page: Page): Promise<Screen> {
  return page.evaluate(() => {
    const text = (el: Element | null | undefined) => (el?.textContent ?? "").trim();
    const keysIn = (root: Element | null | undefined): [string, string][] =>
      [...(root?.querySelectorAll(".key") ?? [])].map((k): [string, string] => {
        const cap = text(k.querySelector(".keycap"));
        const all = text(k);
        return [cap, all.slice(all.indexOf(cap) + cap.length).trim()];
      });
    const s = document.querySelector("section.tray");
    const main = s?.querySelector(".panel.frame");
    const picker = s?.querySelector("select.game-picker");
    const plan = s?.querySelector("aside.side section.plan.frame");
    const run = plan?.querySelector("button.export-run");
    const emptyBag = plan?.querySelector("button.empty-bag");
    const empty = main?.querySelector(".tray-empty");
    const line = plan?.querySelector(".tray-message");
    return {
      path: location.pathname,
      heading: text(main?.querySelector(".heading h2")),
      count: main?.querySelector(".heading .count") ? text(main.querySelector(".heading .count")) : null,
      gameLabel: text(picker?.closest("label.field")?.querySelector(".field-label")),
      game: picker instanceof HTMLSelectElement ? picker.value : "",
      folder: text(main?.querySelector(".tray-game .tray-folder")),
      rows: [...(main?.querySelectorAll(".tray-item[data-id]") ?? [])].map((el) => {
        const input = el.querySelector("input.folder");
        const outcome = el.querySelector(".outcome");
        const remove = el.querySelector("button.remove");
        const owner = el.querySelector(".owner");
        return {
          id: el.getAttribute("data-id") ?? "",
          slot: el.querySelector(".tray-slot.frame") !== null,
          thumb: el.querySelector(".tray-slot img")?.getAttribute("src") ?? "",
          name: text(el.querySelector(".tray-name")),
          pack: text(el.querySelector(".tray-pack")),
          folderLabel: text(input?.closest("label.field")?.querySelector(".field-label")),
          folder: input instanceof HTMLInputElement ? input.value : "",
          target: text(el.querySelector(".target")),
          owner: owner === null ? null : text(owner),
          mark: text(outcome),
          markFrame: outcome?.classList.contains("mark") === true && outcome.classList.contains("frame"),
          markClass: ["new", "already-there", "conflict"].find((c) => outcome?.classList.contains(c)) ?? "",
          remove: remove === null ? null : {
            text: text(remove),
            pressable: ["button", "frame", "pressable"].every((c) => remove.classList.contains(c)),
          },
        };
      }),
      empty: empty == null ? null : { text: text(empty), keys: keysIn(empty) },
      plan: plan == null ? null : {
        heading: text(plan.querySelector("h2")),
        facts: [...plan.querySelectorAll("dl.facts dt")].map((dt): [string, string] => [text(dt), text(dt.nextElementSibling)]),
        line: text(line),
        done: line?.classList.contains("done") === true,
        run: run instanceof HTMLButtonElement ? {
          text: text(run),
          enabled: !run.disabled,
          primary: run.classList.contains("primary"),
          pressable: ["button", "frame", "pressable"].every((c) => run.classList.contains(c)),
        } : null,
        emptyBag: emptyBag == null ? null : {
          text: text(emptyBag),
          pressable: ["button", "frame", "pressable"].every((c) => emptyBag.classList.contains(c)),
        },
      },
      keys: keysIn(s?.querySelector("aside.side section.keys.frame")),
      sideSections: [...(s?.querySelectorAll("aside.side > section") ?? [])].map((e) => e.classList[0] ?? ""),
    };
  });
}

// marksAre waits until the rows' plan marks read marks, in order.
export async function marksAre(page: Page, marks: string[]): Promise<void> {
  await page.waitForFunction((marks) => {
    const got = [...document.querySelectorAll("section.tray .tray-item[data-id] .outcome")].map((e) => (e.textContent ?? "").trim());
    return got.length === marks.length && got.every((m, i) => m === marks[i]);
  }, marks);
}

// lineIs waits until the plan panel's one line reads line.
export async function lineIs(page: Page, line: string): Promise<void> {
  await page.waitForFunction(
    (line) => (document.querySelector("section.tray aside.side section.plan .tray-message")?.textContent ?? "").trim() === line,
    line,
  );
}

// folderOf types folder into id's input.folder and sends it with enter.
export async function folderOf(page: Page, id: string, folder: string): Promise<void> {
  const input = page.locator(`section.tray .tray-item[data-id="${id}"] input.folder`);
  await input.fill(folder);
  await input.press("Enter");
}
