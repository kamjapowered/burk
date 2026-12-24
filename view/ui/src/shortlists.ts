// shortlists.ts: the shortlist index and its closed-list filter.
import { fetchShortlists } from "./api";
import { h } from "./dom";

export async function shortlistCount(): Promise<number> {
  return (await fetchShortlists()).shortlists.length;
}
export async function shortlistList(
  follow: (path: string) => void,
): Promise<HTMLElement> {
  const list = h("div", { class: "shortlist-list" });
  const toggle = h("input", { type: "checkbox" });
  let generation = 0;
  const error = h("p", { class: "message" });
  const draw = async () => {
    const mine = ++generation;
    try {
      const data = await fetchShortlists(toggle.checked);
      if (mine !== generation) return;
      error.replaceChildren();
      list.replaceChildren(
        ...data.shortlists.map((s) => {
          const path = `/shortlists/${encodeURIComponent(s.name)}`;
          return h(
            "a",
            {
              class: "shortlist-row frame",
              href: path,
              onclick: (e: Event) => {
                e.preventDefault();
                follow(path);
              },
            },
            h("strong", {}, s.name),
            h("span", {}, s.closed ? "closed" : "open"),
            h(
              "span",
              {},
              `${s.picked} picked · ${s.rejected} rejected · ${s.pending} pending`,
            ),
            h("span", {}, s.note ?? ""),
          );
        }),
      );
    } catch (e) {
      if (mine === generation)
        error.replaceChildren(e instanceof Error ? e.message : String(e));
    }
  };
  toggle.addEventListener("change", () => {
    void draw();
  });
  await draw();
  return h(
    "section",
    { class: "shortlists" },
    h("h1", {}, "shortlists"),
    h("label", {}, toggle, " include closed"),
    error,
    list,
  );
}
