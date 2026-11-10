// tray_row.ts: one row of the export screen (decisions/0013, 0018): the
// asset's slot, its name and pack, its folder field, the file it goes to
// with a conflict's owner, the plan mark and remove.
import type { Asset, ExportStep } from "./api";
import { h } from "./dom";
import { field } from "./header";
import { bagFace } from "./side";
import { baseName } from "./tile";
import { ownerText } from "./tray_plan";

// TrayItem is one asset in the bag as the export screen shows it: its id,
// and the asset when the index still holds it.
export interface TrayItem {
  id: string;
  asset: Asset | null;
}

// TrayRowOptions are what a row calls out to.
export interface TrayRowOptions {
  folder: (folder: string) => void; // its folder sent, on enter or change
  remove: () => void;
  follow: (path: string) => void; // its name, a link to its page
}

// TrayRow is a row, and what a plan redraws of it.
export interface TrayRow {
  readonly el: HTMLElement;
  show(step: ExportStep | undefined): void; // its step, or none with no plan
}

// trayRow is item's .tray-item[data-id]: .tray-slot.frame, .tray-name (a
// link to its page) and .tray-pack (packName, its pack's name), the folder
// field holding input.folder, .target and a conflict's .owner, the
// .outcome mark, button.remove.
export function trayRow(item: TrayItem, packName: string, folder: string, on: TrayRowOptions): TrayRow {
  const a = item.asset;
  const target = h("span", { class: "target" });
  const where = h("span", { class: "tray-where" }, target);
  const outcome = h("span", { class: "outcome mark frame" });
  const input = h("input", { type: "text", class: "folder", placeholder: "its kind's", "aria-label": "folder" });
  input.value = folder;
  let sent = folder;
  const send = () => {
    if (input.value === sent) return;
    sent = input.value;
    on.folder(input.value);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") send();
  });
  input.addEventListener("change", send);
  const path = `/a/${encodeURIComponent(item.id)}`;
  const name = h("a", {
    class: "tray-name",
    href: path,
    onclick: (e: Event) => {
      e.preventDefault();
      on.follow(path);
    },
  }, a === null ? item.id : baseName(a.path));
  const slot = h("div", { class: a?.kind === "image" ? "tray-slot frame image" : "tray-slot frame" }, ...(a === null ? [] : [bagFace(a)]));
  const text = h("div", { class: "tray-text" }, name, h("span", { class: "tray-pack" }, a === null ? "gone from the index" : packName));
  const remove = h("button", { type: "button", class: "remove button frame pressable", onclick: on.remove }, "remove");
  const el = h("div", { class: "tray-item", "data-id": item.id }, slot, text, field("folder", input), where, outcome, remove);
  return {
    el,
    show(step: ExportStep | undefined): void {
      target.replaceChildren(step?.file ?? "");
      const owner = step === undefined ? "" : ownerText(step);
      where.replaceChildren(target, ...(owner === "" ? [] : [h("span", { class: "owner" }, owner)]));
      where.title = owner === "" ? (step?.file ?? "") : `${step?.file ?? ""} · ${owner}`;
      outcome.replaceChildren(step?.outcome ?? "");
      outcome.setAttribute("class", step === undefined ? "outcome mark frame" : `outcome mark frame ${step.outcome.replace(" ", "-")}`);
    },
  };
}
