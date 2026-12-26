import { h } from "./dom";

export interface Toaster {
  readonly element: HTMLElement;
  error(text: string): void;
  dispose(): void;
}

export function createToaster(timeout = 6000): Toaster {
  const element = h("div", { class: "toast-stack" });
  const active = new Map<string, { element: HTMLElement; timer: ReturnType<typeof setTimeout> }>();
  function remove(text: string): void {
    const toast = active.get(text);
    if (toast === undefined) return;
    clearTimeout(toast.timer);
    toast.element.remove();
    active.delete(text);
  }
  function error(text: string): void {
    if (text === "") return;
    const existing = active.get(text);
    if (existing !== undefined) {
      clearTimeout(existing.timer);
      existing.timer = setTimeout(() => remove(text), timeout);
      return;
    }
    if (active.size >= 3) remove(active.keys().next().value!);
    const dismiss = h("button", { type: "button", "aria-label": "dismiss" }, "×");
    dismiss.addEventListener("click", () => remove(text));
    const toast = h("div", { class: "toast frame", role: "alert" }, h("span", {}, text), dismiss);
    active.set(text, { element: toast, timer: setTimeout(() => remove(text), timeout) });
    element.append(toast);
  }
  return { element, error, dispose: () => { for (const text of active.keys()) remove(text); element.remove(); } };
}
