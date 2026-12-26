// trim_default.ts: the saved silence trimming settings, as the previews and the
// bag read it. it may arrive after they are drawn, so they watch it.

import { h } from "./dom";
import { dropdown, type Dropdown } from "./dropdown";

export const DEFAULT_TRIM_DB = -40;

export function trimThreshold(db: number, changed: (db: number) => void) {
  return dropdown({ label: "silence threshold", className: "trim-threshold", value: String(db),
    options: [-50, -40, -36, -30].map((n) => ({ value: String(n), label: `${n} dB` })),
    onChange: (value) => changed(Number(value)) });
}

// trimGroup joins the button that turns trimming on and its threshold into one
// control (css/controls.css).
export function trimGroup(toggle: HTMLButtonElement, threshold: Dropdown): HTMLElement {
  return h("div", { class: "trim-group" }, toggle, threshold.element);
}

// TrimDefault is the saved default and who is told when it changes.
export interface TrimDefault {
  on(): boolean;
  db(): number;
  set(on: boolean, db?: number): void;
  watch(changed: (on: boolean, db: number) => void): () => void; // returns what unwatches
}

export function createTrimDefault(): TrimDefault {
  let value = false;
  let threshold = DEFAULT_TRIM_DB;
  const watchers = new Set<(on: boolean, db: number) => void>();
  return {
    on: () => value,
    db: () => threshold,
    set(on: boolean, db = threshold): void {
      if (on === value && db === threshold) return;
      value = on;
      threshold = db;
      for (const changed of watchers) changed(on, db);
    },
    watch(changed) {
      watchers.add(changed);
      return () => void watchers.delete(changed);
    },
  };
}
