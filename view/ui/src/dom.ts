// dom.ts: the helpers every screen shares. no framework: elements are built
// with h() and nothing else touches html as a string.

export type Attrs = Record<string, string | EventListener>;
export type Child = string | Node;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  throw new Error("todo");
}
