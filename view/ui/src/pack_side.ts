// pack_side.ts: the packs view's sidebar, section.pack-chosen: four of the
// pack's assets, its name, its tags, its licence (a file and a label to
// confirm, or what was confirmed), and open pack pinned at the bottom. it
// repeats nothing its row says.
import { putLicence, putPackTags, type Licence, type PackInfo, type PackRow } from "./api";
import { button, icon, selectField } from "./components";
import { licenceLook } from "./detail";
import { h } from "./dom";
import { SAMPLE_COUNT, sampleFace } from "./pack_row";
import { renderTags } from "./tags";

// PackSideOptions are what the sidebar calls out to.
export interface PackSideOptions {
  follow: (path: string) => void;
  open: () => void; // the pack's assets
  confirmed: (l: Licence) => void; // the licence the server now holds
}

// renderPackSide is p's section; info is what /api/packs/<key> answers,
// null until it does or when it failed, which failure says.
export function renderPackSide(p: PackRow, info: PackInfo | null, failure: string, opts: PackSideOptions): HTMLElement {
  const message = h("p", { class: "message" }, failure);
  const failed = (text: string) => message.replaceChildren(text);
  const strip = h("div", { class: "pack-samples" });
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const s = p.samples[i];
    strip.append(h("span", { class: `pack-sample frame ${s?.kind ?? "empty"}` }, ...(s === undefined ? [] : [sampleFace(s)])));
  }
  const about = h("div", { class: "pack-about" }, h("h2", {}, p.name));
  if (info !== null) {
    const edit = async (words: string[], remove: boolean) => (await putPackTags(p.key, remove ? { words, remove } : { words })).tags.map((word) => ({ word }));
    about.append(renderTags(info.tags.map((word) => ({ word })), { edit, failed, follow: opts.follow }));
    if (info.error === undefined) about.append(renderLicence(info, failed, opts.confirmed));
  }
  const open = p.error === undefined ? [button("open-pack primary", "open pack", opts.open)] : [];
  return h("section", { class: "pack-chosen", "data-key": p.key }, strip, about, message, h("div", { class: "pack-actions" }, ...open));
}

// rawLink is a link to the pack's file through /raw/<id>, in a tab of its
// own: a pdf or a text the browser shows, never embedded.
function rawLink(p: PackInfo, file: string, cls: string, ...children: (Node | string)[]): HTMLAnchorElement {
  const id = p.ids[file] ?? "";
  return h("a", { class: cls, href: `/raw/${encodeURIComponent(id)}`, target: "_blank", rel: "noopener", title: `open ${file}`, "aria-label": `open ${file}` }, ...children);
}

// renderLicence is .licence: the form while not confirmed, the best
// candidate chosen, then the file and label confirm sent.
function renderLicence(p: PackInfo, failed: (text: string) => void, confirmed: (l: Licence) => void): HTMLElement {
  const box = h("div", { class: "licence" });
  if (p.licence !== null) {
    drawConfirmed(box, p, p.licence);
    return box;
  }
  const files = p.candidates ?? [];
  const select = h("select", { "aria-label": "licence file" }, ...files.map((f) => h("option", { value: f }, f)), h("option", { value: "" }, "no licence file"));
  const label = h("input", { type: "text", "aria-label": "licence label", placeholder: "label" });
  const read = h("span", { class: "licence-read" });
  // the file chosen can be read before it is confirmed.
  const link = () => read.replaceChildren(...(select.value === "" ? [] : [rawLink(p, select.value, "candidate-file", icon("open"))]));
  select.addEventListener("change", link);
  link();
  // confirm is disabled while its PUT is out, so it is sent once.
  const confirm = button("confirm-licence", "confirm", () => {
    const named = label.value.trim();
    const l: Licence = select.value === "" ? { none: true } : { file: select.value };
    confirm.disabled = true;
    putLicence(p.key, named === "" ? l : { ...l, label: named }).then(
      (after) => {
        failed("");
        if (after.licence === null) return;
        drawConfirmed(box, after, after.licence);
        confirmed(after.licence);
      },
      (e: unknown) => {
        confirm.disabled = false;
        failed(e instanceof Error ? e.message : String(e));
      },
    );
  });
  box.append(h("div", { class: "licence-choice" }, selectField(select), read), h("div", { class: "licence-choice" }, h("span", { class: "field frame" }, label), confirm));
  return box;
}

function drawConfirmed(box: HTMLElement, p: PackInfo, l: Licence): void {
  const named = l.label !== undefined && l.label !== "";
  const file = l.file !== undefined && l.file !== "" ? rawLink(p, l.file, "licence-file", l.file, icon("open")) : h("span", { class: "licence-none" }, "no licence file");
  box.replaceChildren(file, ...(named ? [h("span", { class: `mark frame ${licenceLook(l)}` }, l.label!)] : []));
}
