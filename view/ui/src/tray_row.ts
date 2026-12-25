// tray_row.ts: one row of the bag's selected tab (decisions/0033 §8): the
// asset's slot, its name over the file it goes to with a conflict's owner,
// the plan's mark, and ×.
import type { Asset, ExportStep } from "./api";
import { appLink, iconButton } from "./components";
import { h } from "./dom";
import { bagFace, baseName } from "./tile";
import { outcomeText, ownerText } from "./tray_plan";

// TrayItem is one asset in the bag: its id, and the asset while the index
// holds it.
export interface TrayItem {
  id: string;
  asset: Asset | null;
}

// TrayRow is a row, and what a plan redraws of it.
export interface TrayRow {
  readonly el: HTMLElement;
  show(step: ExportStep | undefined): void; // its step, or none with no plan
  select(on: boolean): void; // whether it is the row selected
}

// trayRow is item's .tray-item[data-id]: .tray-slot, .tray-name (a link to
// its page), .target and a conflict's .owner, the .outcome mark, .remove. a
// click on it, but on the link or the button, selects it.
export function trayRow(item: TrayItem, on: { remove: () => void; select: () => void; follow: (path: string) => void }): TrayRow {
  const a = item.asset;
  const target = h("span", { class: "target" });
  const owner = h("span", { class: "owner" }, a === null ? "gone from the index" : "");
  const where = h("span", { class: "tray-where" }, target, owner);
  const outcome = h("span", { class: "outcome mark frame" });
  const name = appLink(`/a/${encodeURIComponent(item.id)}`, { class: "tray-name" }, on.follow, a === null ? item.id : baseName(a.path));
  const slot = h("span", { class: a?.kind === "image" ? "tray-slot frame image" : "tray-slot frame" }, ...(a === null ? [] : [bagFace(a)]));
  const remove = iconButton("remove", "remove", document.createTextNode("×"), on.remove);
  const el = h("div", { class: "tray-item frame", "data-id": item.id }, slot, h("span", { class: "tray-text" }, name, where), outcome, remove);
  el.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("a, button") !== null) return;
    on.select();
  });
  return {
    el,
    select: (selected: boolean) => el.setAttribute("class", selected ? "tray-item frame selected" : "tray-item frame"),
    show(step: ExportStep | undefined): void {
      const said = step === undefined ? "" : outcomeText(step);
      target.replaceChildren(step?.file ?? "");
      if (a !== null) owner.replaceChildren(step === undefined ? "" : ownerText(step));
      where.title = [target.textContent, owner.textContent].filter((t) => t !== "").join("\n");
      outcome.replaceChildren(said);
      outcome.setAttribute("class", `outcome mark frame ${said.replace(" ", "-")}`.trim());
    },
  };
}
