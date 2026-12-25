// asset_page.ts: an asset expanded (/a/<id>, decisions/0033 §6),
// section.asset: its viewer over the whole inventory with the toolbar under
// it, and the sidebar without the preview it would repeat.
import type { Asset, PackInfo } from "./api";
import { iconButton, icon } from "./components";
import { h } from "./dom";
import { createInspector, type InspectorOptions } from "./inspector";
import { sidebar } from "./side";
import { RESULTS_ID } from "./tabs";
import { viewerOf } from "./viewer";

// AssetPage is section.asset; leave stops what its viewer started.
export interface AssetPage {
  readonly element: HTMLElement;
  showBag(): void;
  fail(text: string): void;
  leave(): void;
}

// renderAssetPage is a's page, collapse its ×.
export function renderAssetPage(a: Asset, p: PackInfo | null, opts: InspectorOptions, collapse: () => void): AssetPage {
  const inspector = createInspector(a, p, opts, true);
  const viewer = viewerOf(a, inspector.hooks);
  const close = iconButton("collapse", "collapse", icon("remove"), collapse);
  const toolbar = h("div", { class: "viewer-toolbar" }, ...(viewer.controls === null ? [] : [viewer.controls]), close);
  const side = sidebar();
  side.append(inspector.element);
  return {
    element: h("section", { class: "asset", "data-id": a.id }, h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, viewer.element, toolbar), side),
    showBag: inspector.showBag,
    fail: inspector.fail,
    leave(): void {
      inspector.leave();
      viewer.leave();
    },
  };
}
