import type { ShortlistDetail, ShortlistsResponse, ShortlistResponse } from "./api";
import { keyRow, panel } from "./components";
import { assetFacts } from "./detail";
import { h } from "./dom";
import { addToSelection } from "./tray";
import { viewerOf, type Viewer } from "./viewer";

async function request<T>(path: string, method = "GET", body?: object): Promise<T> {
  const res = await fetch(path, method === "GET" ? {} : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  if (!res.ok) throw new Error((await res.json() as { error: string }).error);
  return await res.json() as T;
}
const pathOf = (name: string) => `/api/shortlists/${encodeURIComponent(name)}`;
export async function shortlistCount(): Promise<number> {
  return (await request<ShortlistsResponse>("/api/shortlists")).shortlists.length;
}
export async function shortlistList(follow: (path: string) => void): Promise<HTMLElement> {
  const list = h("div", { class: "shortlist-list" });
  const toggle = h("input", { type: "checkbox" });
  const draw = async () => {
    const data = await request<ShortlistsResponse>(`/api/shortlists${toggle.checked ? "?all=1" : ""}`);
    list.replaceChildren(...data.shortlists.map((s) => {
      const path = `/shortlists/${encodeURIComponent(s.name)}`;
      return h("a", { class: "shortlist-row frame", href: path, onclick: (e: Event) => { e.preventDefault(); follow(path); } },
        h("strong", {}, s.name), h("span", {}, s.closed ? "closed" : "open"),
        h("span", {}, `${s.picked} picked · ${s.rejected} rejected · ${s.pending} pending`), h("span", {}, s.note ?? ""));
    }));
  };
  toggle.addEventListener("change", () => { void draw(); });
  await draw();
  return h("section", { class: "shortlists" }, h("h1", {}, "shortlists"), h("label", {}, toggle, " include closed"), list);
}

export function audition(initial: ShortlistDetail, opts: { follow: (path: string) => void; has: (id: string) => boolean; toggle: (id: string) => void; showBag: (ids: string[]) => void; counted: () => void }): { element: HTMLElement; key: (key: string) => boolean; leave: () => void } {
  let data = initial;
  let index = 0;
  let viewer: Viewer | null = null;
  let closing = false;
  const element = h("section", { class: "audition" });
  const message = h("p", { class: "message" });
  const fail = (e: unknown) => message.replaceChildren(e instanceof Error ? e.message : String(e));
  const update = async (method: string, suffix: string, body?: object) => {
    try { data = (await request<ShortlistResponse>(pathOf(data.name) + suffix, method, body)).shortlist; draw(); opts.counted(); } catch (e) { fail(e); }
  };
  const decide = (which: "pick" | "reject" | "reset") => {
    const item = data.items[index];
    if (!item || data.closed || closing) return;
    const body = { pick: [] as string[], reject: [] as string[], reset: [] as string[] };
    body[which].push(item.id);
    void update("PUT", "/decide", body);
  };
  const key = (k: string): boolean => {
    const item = data.items[index];
    if (k === "Escape") opts.follow("/shortlists");
    else if (k === "ArrowLeft" || k === "ArrowRight") { index = Math.max(0, Math.min(data.items.length - 1, index + (k === "ArrowLeft" ? -1 : 1))); draw(); }
    else if (k === "p") decide("pick");
    else if (k === "r") decide("reject");
    else if (k === "u") decide("reset");
    else if (k === " " && viewer?.toggle) viewer.toggle();
    else if (k === "x" && item?.asset) { opts.toggle(item.id); draw(); }
    else return false;
    return true;
  };
  const button = (label: string, click: () => void, disabled = false) => {
    const b = h("button", { type: "button", class: "button frame pressable", onclick: click }, label);
    b.disabled = disabled;
    return b;
  };
  const draw = () => {
    viewer?.leave(); viewer = null;
    const item = data.items[index];
    const preview = item?.asset ? (viewer = viewerOf(item.asset, { failed: fail, playable: () => drawKeys() })).element : h("div", { class: "viewer frame none" }, "no preview", h("p", {}, "missing asset"));
    const keys = panel("keys", "keys", null);
    const drawKeys = () => { keys.replaceChildren(h("div", { class: "heading" }, h("h2", {}, "keys")), ...[["←", "previous"], ["→", "next"], ["p", "pick"], ["r", "reject"], ["u", "reset"], ...(viewer?.toggle ? [["space", "play"]] : []), ["x", "put in bag"], ["esc", "back"]].map(([k, v]) => keyRow(k, v))); };
    drawKeys();
    const facts = item?.asset ? assetFacts(item.asset).map(([k, v]) => h("div", { class: "shortlist-fact" }, h("span", {}, k), h("span", {}, v))) : [h("p", {}, item?.locator ?? "no items")];
    const itemPanel = panel("shortlist-item", "item", null, ...facts,
      h("div", { class: "shortlist-actions" }, button("pick", () => decide("pick"), data.closed || closing || !item), button("reject", () => decide("reject"), data.closed || closing || !item), button("reset", () => decide("reset"), data.closed || closing || !item), button(item && opts.has(item.id) ? "take out" : "put in bag", () => { if (item) { opts.toggle(item.id); draw(); } }, !item?.asset)));
    const counts = ["picked", "rejected", "pending"].map((s) => `${data.items.filter((i) => i.status === s).length} ${s}`).join(" · ");
    const summary = panel("shortlist-summary", "shortlist", null, h("p", {}, counts), button("send picked to bag", () => { for (const i of data.items) if (i.status === "picked" && i.asset) opts.showBag(addToSelection(sessionStorage, i.id)); }), button("close shortlist", () => { closing = true; draw(); void update("POST", "/close").finally(() => { closing = false; draw(); }); }, data.closed || closing));
    const rows = data.items.map((i, n) => button(`${i.status} · ${i.asset?.path ?? i.locator}`, () => { index = n; draw(); }));
    element.replaceChildren(h("div", { class: "audition-main" }, h("div", { class: "heading" }, h("h1", {}, data.name), h("span", {}, `${data.closed ? "closed · " : ""}${data.items.length ? index + 1 : 0} / ${data.items.length}`)), message, ...(data.note ? [h("p", { class: "shortlist-note frame" }, data.note)] : []), preview, h("div", { class: "shortlist-items" }, ...rows)), h("aside", { class: "audition-side" }, itemPanel, summary, keys));
  };
  draw();
  return { element, key, leave: () => viewer?.leave() };
}
export async function loadShortlist(name: string): Promise<ShortlistDetail> {
  return (await request<ShortlistResponse>(pathOf(name))).shortlist;
}
