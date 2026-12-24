// shortlists.ts: the shortlist index, its closed-list filter, and screen loader.
import { fetchShortlists, loadShortlist } from "./api";
import { audition, type AuditionPage } from "./audition";
import { h } from "./dom";

export async function shortlistCount(): Promise<number> {
  return (await fetchShortlists()).shortlists.length;
}

export interface ShortlistScreenOptions {
  follow: (path: string) => void;
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  showBag: (ids: string[]) => void;
  counted: () => void;
}

// loadShortlistScreen loads either the shortlist index (name null) or an audition screen.
export async function loadShortlistScreen(
  name: string | null,
  opts: ShortlistScreenOptions,
): Promise<{ element: HTMLElement; audition: AuditionPage | null }> {
  if (name === null) return { element: await shortlistList(opts.follow), audition: null };
  const page = audition(await loadShortlist(name), opts);
  return { element: page.element, audition: page };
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
