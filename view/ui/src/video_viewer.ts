import type { Asset } from "./api";
import type { Viewer, ViewerHooks } from "./viewer";
import { h } from "./dom";

export function videoViewer(_a: Asset, _raw: string, _hooks: ViewerHooks): Viewer {
  return { element: h("div", {}), controls: null, leave: () => undefined };
}
