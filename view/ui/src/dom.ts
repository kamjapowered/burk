// dom.ts: the helpers every screen shares. no framework: elements are built
// with h() and nothing else touches html as a string.

export type Attrs = Record<string, string | EventListener>;
export type Child = string | Node;

// h builds a <tag>. an on- attr is only ever a listener ("onclick" →
// "click"): a string there would be an inline script, so it throws, as does a
// function under any other name. every other attr is set verbatim; a string
// child is a text node, so no input ever reaches the page as html or script.
// attrs are checked before anything is built. document is read per call, so
// tests can stand a fake one behind it.
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const entries = Object.entries(attrs);
  for (const [name, value] of entries) {
    const listener = name.toLowerCase().startsWith("on");
    if (listener && typeof value !== "function") throw new Error(`h(${tag}): attr ${name} is an on- attr, its value must be a function`);
    if (!listener && typeof value === "function") throw new Error(`h(${tag}): attr ${name} is a function, only on- attrs may be`);
  }
  const el = document.createElement(tag);
  for (const [name, value] of entries) {
    if (typeof value === "function") el.addEventListener(name.slice(2).toLowerCase(), value);
    else el.setAttribute(name, value);
  }
  for (const child of children) {
    el.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return el;
}

// focusedKey says whether e belongs to what has the focus rather than to
// the page: any key typed into a field, space and enter on a button or link.
// a grid's slot is a link a click leaves focused, but its keys are the
// page's: enter opens it in the app, space plays it.
export function focusedKey(e: KeyboardEvent): boolean {
  const t = e.target;
  if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement) return true;
  const link = t instanceof HTMLAnchorElement && !t.classList.contains("tile");
  return (e.key === " " || e.key === "Enter") && (t instanceof HTMLButtonElement || link);
}
