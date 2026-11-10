// detail.ts: one asset's page: its preview as large as fits (an image
// scaled by whole numbers, pixelated, on a checkerboard; an svg only ever
// in an <img>; <audio controls>; a font's sample text through FontFace),
// its facts as burk info prints them, "add to export", and its tags.
import { putTags, type Asset } from "./api";
import { h } from "./dom";

// imageScale is how much an image of width × height is drawn in a box of
// boxWidth × boxHeight: the largest whole number that fits, so pixels stay
// square; an image larger than the box shrinks to fit it instead (under 1).
// an image of unknown size is drawn as it is (1).
export function imageScale(width: number, height: number, boxWidth: number, boxHeight: number): number {
  if (width <= 0 || height <= 0) return 1;
  const fit = Math.min(boxWidth / width, boxHeight / height);
  return fit >= 1 ? Math.floor(fit) : fit;
}

// factsOf are a's facts, as burk info prints them, in its order: id, kind,
// pack, path, size, then crc32, dimensions (64x64) or duration (0.42s) when
// known. the tags are not among them: the page edits them on their own.
export function factsOf(a: Asset): [string, string][] {
  const out: [string, string][] = [
    ["id", a.id],
    ["kind", a.kind],
    ["pack", a.pack],
    ["path", a.path],
    ["size", String(a.size)],
  ];
  if (a.crc32 !== undefined) out.push(["crc32", a.crc32]);
  if (a.width !== undefined && a.height !== undefined) out.push(["dimensions", `${a.width}x${a.height}`]);
  // ms / 1000 prints its shortest decimal, as burk info does: 3.97, 1, 125.5.
  if (a.duration_ms !== undefined) out.push(["duration", `${a.duration_ms / 1000}s`]);
  return out;
}

// assetFacts are a's facts as the side's pack panel lists them: path, kind
// with its extension (image · png), size (sizeText), dimensions (11 × 9) or
// duration (durationText) when known, and id.
export function assetFacts(a: Asset): [string, string][] {
  void a;
  return [];
}

// sizeText is a size as the side writes it: bytes under 1 KB (412 B), then
// KB, MB, GB of 1024, one decimal under 10 (6.2 KB), whole from 10 (18 KB).
export function sizeText(bytes: number): string {
  void bytes;
  return "";
}

// scaleText is an image's scale as its heading writes it: ×36, ×1, ×0.65.
export function scaleText(k: number): string {
  void k;
  return "";
}

// tagWords are the words typed into the tag field: split at spaces and
// commas, empty ones dropped, otherwise as typed. the server checks each
// and names the one it refuses.
export function tagWords(input: string): string[] {
  return input.split(/[\s,]+/).filter((w) => w !== "");
}

// SAMPLE is a font's sample line until the owner types another.
const SAMPLE = "the quick brown fox jumps over the lazy dog";

// GLYPHS are the lines every font shows under its sample.
const GLYPHS = ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789"];

// FONT_SIZES are the three sizes a font is shown at, in css pixels.
const FONT_SIZES = [16, 32, 64];

// previewOf is a's preview: an image's <img> of /raw/<id> on a checkerboard,
// an svg's too (never an <object>, <iframe> or inline <svg>), a sound's
// <audio controls> of /raw/<id>; a font's sample lines are filled once its
// FontFace loads.
export function previewOf(a: Asset): HTMLElement {
  const raw = `/raw/${encodeURIComponent(a.id)}`;
  switch (a.kind) {
    case "image": {
      const img = h("img", { src: raw, alt: a.path });
      const preview = h("div", { class: "preview image" }, img);
      img.addEventListener("load", () => fitImage(img, preview), { once: true });
      return preview;
    }
    case "audio":
      return h("div", { class: "preview audio" }, h("audio", { src: raw, controls: "", preload: "metadata" }));
    case "font":
      return fontPreview(a, raw);
  }
  return h("div", { class: "preview none" }, "no preview");
}

// fitImage draws img at imageScale of the box preview gives it, now and
// whenever the box changes. sizes go through the cssom: the page's policy
// refuses style attributes.
function fitImage(img: HTMLImageElement, preview: HTMLElement): void {
  const fit = () => {
    const k = imageScale(img.naturalWidth, img.naturalHeight, preview.clientWidth, preview.clientHeight);
    img.style.width = `${img.naturalWidth * k}px`;
    img.style.height = `${img.naturalHeight * k}px`;
  };
  fit();
  new ResizeObserver(fit).observe(preview);
}

// fontPreview is a font's preview: an input for the sample line, and once
// the font loads from raw, the sample and its glyphs at each of
// FONT_SIZES, in that font.
function fontPreview(a: Asset, raw: string): HTMLElement {
  const lines = h("div", { class: "font-lines" });
  const status = h("p", { class: "message" }, "loading the font");
  const samples: HTMLElement[] = [];
  const input = h("input", {
    type: "text",
    class: "sample-input",
    value: SAMPLE,
    "aria-label": "sample text",
    oninput: () => {
      for (const s of samples) s.textContent = input.value;
    },
  });
  const family = `burk-${a.id}`;
  const face = new FontFace(family, `url(${raw})`);
  document.fonts.add(face);
  face
    .load()
    .then(() => {
      status.replaceChildren();
      for (const size of FONT_SIZES) {
        const sample = sampleLine(input.value, family, size);
        samples.push(sample);
        lines.append(sample, ...GLYPHS.map((g) => sampleLine(g, family, size)));
      }
    })
    .catch((e: unknown) => {
      status.replaceChildren(`the font did not load: ${e instanceof Error ? e.message : String(e)}`);
    });
  return h("div", { class: "preview font" }, input, status, lines);
}

// sampleLine is a .font-sample line of text in family at size px.
function sampleLine(text: string, family: string, size: number): HTMLElement {
  const line = h("div", { class: "font-sample" }, text);
  line.style.fontFamily = `"${family}"`;
  line.style.fontSize = `${size}px`;
  return line;
}

// AssetPageOptions are what the asset page calls out to.
export interface AssetPageOptions {
  addToExport: (id: string) => void; // "add to export"
}

// renderAssetPage is a's page: section.asset[data-id], its preview, its
// facts in dl.facts, "add to export", a link to its pack's page (where its
// licence is), and its tags, edited through PUT /api/tags.
export function renderAssetPage(a: Asset, opts: AssetPageOptions): HTMLElement {
  const facts = h("dl", { class: "facts" });
  for (const [name, value] of factsOf(a)) facts.append(h("dt", {}, name), h("dd", {}, value));
  const add = h("button", { type: "button", class: "add-export", onclick: () => opts.addToExport(a.id) }, "add to export");
  const pack = h("a", { class: "pack-link", href: `/p/${encodeURIComponent(a.pack)}` }, "the pack and its licence");
  const message = h("p", { class: "message" });
  return h(
    "section",
    { class: "asset", "data-id": a.id },
    previewOf(a),
    h("aside", {}, facts, add, pack, renderTags(a, message), message),
  );
}

// renderTags is a's tags: a .tag[data-tag] each, and an input.tag-input
// whose words Enter adds. the asset's own tag has a button that removes it;
// a pack's tag has none, its title naming the pack, as only the pack's tags
// remove it. the server's answer redraws them; its error goes to message and
// changes nothing.
export function renderTags(a: Asset, message: HTMLElement): HTMLElement {
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", class: "tag-input", placeholder: "add tags: ui, cozy", "aria-label": "add tags" });
  const edit = (words: string[], remove: boolean) => {
    putTags(remove ? { id: a.id, words, remove } : { id: a.id, words })
      .then((after) => {
        message.replaceChildren();
        if (!remove) input.value = "";
        draw(after);
      })
      .catch((e: unknown) => message.replaceChildren(e instanceof Error ? e.message : String(e)));
  };
  const draw = (now: Asset) => {
    list.replaceChildren(
      ...(now.tags ?? []).map((t) => {
        const pack = now.pack_tags?.find((p) => p.tag === t);
        if (pack !== undefined) return h("span", { class: "tag pack-tag", "data-tag": t, title: `a tag of the pack ${pack.pack}` }, t);
        return h("span", { class: "tag", "data-tag": t }, t, h("button", { type: "button", "aria-label": `remove ${t}`, onclick: () => edit([t], true) }, "×"));
      }),
    );
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const words = tagWords(input.value);
    if (words.length > 0) edit(words, false);
  });
  draw(a);
  return h("div", { class: "tags" }, list, input);
}
