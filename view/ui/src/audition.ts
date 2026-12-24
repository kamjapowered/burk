// audition.ts: shortlist decisions and the active asset viewer.
import { updateShortlist, type ShortlistDetail } from "./api";
import { keyRow, panel } from "./components";
import { assetFacts } from "./detail";
import { h } from "./dom";
import { addToSelection, bagVerb } from "./tray";
import { viewerOf, type Viewer } from "./viewer";

export interface AuditionPage {
  element: HTMLElement;
  key: (key: string) => boolean;
  leave: () => void;
}

export function audition(
  initial: ShortlistDetail,
  opts: {
    follow: (path: string) => void;
    has: (id: string) => boolean;
    toggle: (id: string) => void;
    showBag: (ids: string[]) => void;
    counted: () => void;
  },
): AuditionPage {
  let data = initial;
  let index = 0;
  let viewer: Viewer | null = null;
  let closing = false;
  let left = false;
  let activeID: string | undefined;
  let preview: HTMLElement | null = null;
  const element = h("section", { class: "audition" });
  const message = h("p", { class: "message" });
  const heading = h("div", { class: "heading" });
  const strip = h("div", { class: "shortlist-items" });
  const side = h("aside", { class: "audition-side" });
  const main = h(
    "div",
    { class: "audition-main" },
    heading,
    message,
    ...(data.note
      ? [h("p", { class: "shortlist-note frame" }, data.note)]
      : []),
    strip,
  );
  element.append(main, side);
  const fail = (e: unknown) =>
    !left &&
    message.replaceChildren(e instanceof Error ? e.message : String(e));
  const update = async (method: string, suffix: string, body?: object) => {
    try {
      const next = await updateShortlist(data.name, suffix, method, body);
      opts.counted();
      if (left) return;
      data = next;
      message.replaceChildren();
      draw();
    } catch (e) {
      fail(e);
    }
  };
  const decide = (which: "pick" | "reject" | "reset") => {
    const item = data.items[index];
    if (!item || data.closed || closing) return;
    const body = {
      pick: [] as string[],
      reject: [] as string[],
      reset: [] as string[],
    };
    body[which].push(item.id);
    void update("PUT", "/decide", body);
  };
  const key = (k: string): boolean => {
    const item = data.items[index];
    if (k === "Escape") opts.follow("/shortlists");
    else if (k === "ArrowLeft" || k === "ArrowRight") {
      index = Math.max(
        0,
        Math.min(data.items.length - 1, index + (k === "ArrowLeft" ? -1 : 1)),
      );
      message.replaceChildren();
      draw();
    } else if (k === "p") decide("pick");
    else if (k === "r") decide("reject");
    else if (k === "u") decide("reset");
    else if (k === " " && viewer?.toggle) viewer.toggle();
    else if (k === "x" && item?.asset) {
      opts.toggle(item.id);
      draw();
    } else return false;
    return true;
  };
  const button = (label: string, click: () => void, disabled = false) => {
    const b = h(
      "button",
      { type: "button", class: "button frame pressable", onclick: click },
      label,
    );
    b.disabled = disabled;
    return b;
  };
  const draw = () => {
    if (left) return;
    const item = data.items[index];
    if (preview === null || activeID !== item?.id) {
      viewer?.leave();
      viewer = null;
      activeID = item?.id;
      const next = item?.asset
        ? (viewer = viewerOf(item.asset, {
            failed: fail,
            playable: () => draw(),
          })).element
        : h(
            "div",
            { class: "viewer frame none" },
            "no preview",
            h("p", {}, "missing asset"),
          );
      if (preview) preview.replaceWith(next);
      else main.insertBefore(next, strip);
      preview = next;
    }
    const keys = panel("keys", "keys", null);
    const drawKeys = () => {
      keys.replaceChildren(
        h("div", { class: "heading" }, h("h2", {}, "keys")),
        ...[
          ["←", "previous"],
          ["→", "next"],
          ...(!data.closed
            ? [
                ["p", "pick"],
                ["r", "reject"],
                ["u", "reset"],
              ]
            : []),
          ...(viewer?.toggle ? [["space", "play"]] : []),
          ...(item?.asset ? [["x", bagVerb(opts.has(item.id))]] : []),
          ["esc", "back"],
        ].map(([k, v]) => keyRow(k, v)),
      );
    };
    drawKeys();
    const facts = item?.asset
      ? assetFacts(item.asset).map(([k, v]) =>
          h(
            "div",
            { class: "shortlist-fact" },
            h("span", {}, k),
            h("span", {}, v),
          ),
        )
      : [h("p", {}, item?.locator ?? "no items")];
    const itemPanel = panel(
      "shortlist-item",
      "item",
      null,
      ...facts,
      h(
        "div",
        { class: "shortlist-actions" },
        button("pick", () => decide("pick"), data.closed || closing || !item),
        button(
          "reject",
          () => decide("reject"),
          data.closed || closing || !item,
        ),
        button("reset", () => decide("reset"), data.closed || closing || !item),
        button(
          bagVerb(!!item && opts.has(item.id)),
          () => {
            if (item) {
              opts.toggle(item.id);
              draw();
            }
          },
          !item?.asset,
        ),
      ),
    );
    const counts = ["picked", "rejected", "pending"]
      .map((s) => `${data.items.filter((i) => i.status === s).length} ${s}`)
      .join(" · ");
    const summary = panel(
      "shortlist-summary",
      "shortlist",
      null,
      h("p", {}, counts),
      button("send picked to bag", () => {
        for (const i of data.items)
          if (i.status === "picked" && i.asset)
            opts.showBag(addToSelection(sessionStorage, i.id));
        draw();
      }),
      button(
        "close shortlist",
        () => {
          closing = true;
          draw();
          void update("POST", "/close").finally(() => {
            closing = false;
            draw();
          });
        },
        data.closed || closing,
      ),
    );
    const rows = data.items.map((i, n) => {
      const row = button(`${i.status} · ${i.asset?.path ?? i.locator}`, () => {
        index = n;
        message.replaceChildren();
        draw();
      });
      if (n === index) row.setAttribute("aria-current", "true");
      return row;
    });
    heading.replaceChildren(
      h("h1", {}, data.name),
      h(
        "span",
        {},
        `${data.closed ? "closed · " : ""}${data.items.length ? index + 1 : 0} / ${data.items.length}`,
      ),
    );
    strip.replaceChildren(...rows);
    side.replaceChildren(itemPanel, summary, keys);
  };
  draw();
  return {
    element,
    key,
    leave: () => {
      left = true;
      viewer?.leave();
      viewer = null;
    },
  };
}
