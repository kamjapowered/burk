// A framed listbox shared by every dropdown in the app.
import { h } from "./dom";

export interface DropdownOption { value: string; label: string }
export interface Dropdown {
  element: HTMLButtonElement;
  value: string;
  setOptions(options: DropdownOption[], selectedValue: string): void;
}

let sequence = 0;
let closeCurrent: (() => void) | null = null;

export function dropdown(config: { label: string; options: DropdownOption[]; value?: string; className?: string; onChange?: (value: string) => void }): Dropdown {
  const id = `dropdown-${++sequence}`;
  const text = h("span", { class: "dropdown-value" });
  const trigger = h("button", { type: "button", class: `field frame select-field dropdown-trigger ${config.className ?? ""}`.trim(), "aria-label": config.label, "aria-haspopup": "listbox", "aria-expanded": "false", "aria-controls": id }, text, h("span", { class: "field-arrow", "aria-hidden": "true" }, "▾"));
  let options = config.options.slice();
  let value = config.value ?? options[0]?.value ?? "";
  let menu: HTMLDivElement | null = null;
  let observer: MutationObserver | null = null;
  let active = 0;
  let pointerInside = false;

  function update(): void {
    trigger.value = value;
    text.replaceChildren(options.find((item) => item.value === value)?.label ?? "");
  }
  function close(focus = false): void {
    if (!menu) return;
    document.removeEventListener("focusout", focusout, true);
    menu.remove();
    menu = null;
    observer?.disconnect();
    observer = null;
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("pointerup", pointerEnd, true);
    document.removeEventListener("pointercancel", pointerEnd, true);
    pointerInside = false;
    document.removeEventListener("scroll", scroll, true);
    document.removeEventListener("keydown", escape);
    window.removeEventListener("resize", resized);
    trigger.setAttribute("aria-expanded", "false");
    if (closeCurrent === closeOther) closeCurrent = null;
    if (focus && trigger.isConnected) trigger.focus();
  }
  function closeOther(): void { close(); }
  function outside(e: Event): void {
    pointerInside = trigger.contains(e.target as Node) || !!menu?.contains(e.target as Node);
    if (!pointerInside) close();
  }
  function pointerEnd(): void { pointerInside = false; }
  function mousedown(e: MouseEvent): void { if (menu) e.preventDefault(); }
  function scroll(e: Event): void {
    if (!menu?.contains(e.target as Node)) close();
  }
  function resized(): void { close(); }
  function focusout(e: FocusEvent): void {
    const next = e.relatedTarget as Node | null;
    // Safari can blur a button without a related target during an inside click.
    if (!next && pointerInside) return;
    if (!next || (!trigger.contains(next) && !menu?.contains(next))) close();
  }
  function escape(e: KeyboardEvent): void {
    if (e.key === "Escape" && menu) { e.preventDefault(); close(true); }
  }
  function select(index: number): void {
    const item = options[index];
    if (!item) return;
    const changed = value !== item.value;
    value = item.value;
    update();
    close(true);
    if (changed) config.onChange?.(value);
  }
  function focusOption(index: number): void {
    if (!menu || options.length === 0) return;
    active = Math.max(0, Math.min(index, options.length - 1));
    (menu.children[active] as HTMLButtonElement | undefined)?.focus();
  }
  function keys(e: KeyboardEvent): void {
    if (e.key === "Tab") { close(true); return; }
    if (e.key === "Escape") {
      if (menu) { e.preventDefault(); close(true); }
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const wasOpen = menu !== null;
      if (!wasOpen) open();
      if (!menu) return;
      if (e.key === "Home") focusOption(0);
      else if (e.key === "End") focusOption(options.length - 1);
      else if (!wasOpen) focusOption(active);
      else focusOption(active + (e.key === "ArrowDown" ? 1 : -1));
    } else if (menu && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      select(active);
    }
  }
  function open(): void {
    if (trigger.disabled || menu) return;
    closeCurrent?.();
    menu = h("div", { id, class: "frame dropdown-menu", role: "listbox", "aria-label": config.label });
    active = Math.max(0, options.findIndex((item) => item.value === value));
    options.forEach((item, index) => {
      const option = h("button", { type: "button", class: "dropdown-option", role: "option", "aria-selected": String(item.value === value), "data-value": item.value }, item.label);
      option.addEventListener("click", () => select(index));
      option.addEventListener("focus", () => { active = index; });
      menu!.append(option);
    });
    menu.addEventListener("keydown", keys);
    menu.addEventListener("mousedown", mousedown);
    document.body.append(menu);
    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 120), window.innerWidth - margin * 2);
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin))}px`;
    const below = window.innerHeight - rect.bottom - margin;
    const above = rect.top - margin;
    const desired = Math.min(menu.scrollHeight, 280);
    const upward = below < desired && above > below;
    const available = Math.max(0, upward ? above : below);
    menu.style.maxHeight = `${Math.min(280, available)}px`;
    if (upward) menu.style.bottom = `${window.innerHeight - rect.top}px`;
    else menu.style.top = `${rect.bottom}px`;
    trigger.setAttribute("aria-expanded", "true");
    closeCurrent = closeOther;
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("pointerup", pointerEnd, true);
    document.addEventListener("pointercancel", pointerEnd, true);
    document.addEventListener("scroll", scroll, true);
    document.addEventListener("keydown", escape);
    document.addEventListener("focusout", focusout, true);
    window.addEventListener("resize", resized);
    observer = new MutationObserver(() => { if (!trigger.isConnected) close(); });
    observer.observe(document.body, { childList: true, subtree: true });
    focusOption(active);
  }
  trigger.addEventListener("click", () => { if (menu) close(); else open(); });
  trigger.addEventListener("keydown", keys);
  trigger.addEventListener("mousedown", mousedown);
  update();
  return {
    element: trigger,
    get value() { return value; },
    set value(next: string) { value = next; update(); },
    setOptions(next: DropdownOption[], selectedValue: string) { close(); options = next.slice(); value = selectedValue; update(); },
  };
}
