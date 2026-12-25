// style.css's foundations in a real browser (decisions/0013, 0009): the
// tokens, the fonts and text styles, the frame's pixels at 1× and 2×, on
// harness.ts's served root, driven by foundations_drive.ts. the values are
// the figma file's page "2 · foundations". run by just e2e.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Framed, Measured, Paged, Report, Run, Tokened, Typed } from "./foundations_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = drive<Report>(served, "foundations_drive.ts", name, name);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

// the 11 tokens, light then dark.
const tokens: Record<string, [string, string]> = {
  bg: ["#ebe3d3", "#161412"],
  surface: ["#f7f2e8", "#211e1b"],
  tile: ["#e6dccb", "#4a453f"],
  check: ["#ddd1bc", "#55504a"],
  edge: ["#4a3a2c", "#8a8279"],
  ink: ["#2b211a", "#f0ebe3"],
  muted: ["#665646", "#cfc7bb"],
  accent: ["#a82c22", "#ff7a63"],
  "on-accent": ["#fffaf0", "#1f0b07"],
  new: ["#256a3f", "#7ad6a0"],
  there: ["#2e5288", "#9dbff4"],
};

test("the 11 tokens compute to figma's values, dark by default and light by prefers-color-scheme", () => {
  const r = scenario<Tokened>("tokens");
  expect(r.dark).toEqual(Object.fromEntries(Object.entries(tokens).map(([n, [, dark]]) => [n, dark])));
  expect(r.light).toEqual(Object.fromEntries(Object.entries(tokens).map(([n, [light]]) => [n, light])));
}, 30_000);

test("spacing 8 / 16 / 24 as custom properties", () => {
  const r = scenario<Tokened>("tokens");
  expect(r.spaces).toEqual({ "--space-s": "8px", "--space-m": "16px", "--space-l": "24px" });
}, 30_000);

test("the six text styles compute in their fonts, loaded: the pixel four in monogram, body and small in Karla", () => {
  const r = scenario<Typed>("type");
  const family = (s: { family: string }) => s.family.split(",")[0].trim().replace(/["']/g, "");
  for (const name of ["display", "title", "ui", "ui-small"]) {
    expect({ name, first: family(r.styles[name]), rendered: r.styles[name].rendered }).toEqual({ name, first: "monogram", rendered: true });
  }
  const karla: Record<string, [string, string, string]> = { body: ["13px", "400", "18px"], small: ["11px", "400", "14px"] };
  for (const [name, [size, weight, lineHeight]] of Object.entries(karla)) {
    const s = r.styles[name];
    expect({ name, first: family(s), size: s.size, weight: s.weight, lineHeight: s.lineHeight, rendered: s.rendered })
      .toEqual({ name, first: "Karla", size, weight, lineHeight, rendered: true });
  }
}, 30_000);

test("burk's page loads monogram and karla from /fonts/ as fonts, under its csp, on --bg", () => {
  const r = scenario<Paged>("page");
  expect(r.monogram > 0).toBe(true);
  expect(r.karla > 0).toBe(true);
  expect(r.fonts.some((f) => f.path.includes("monogram-extended"))).toBe(true);
  expect(r.fonts.filter((f) => f.path.includes("pixelify"))).toEqual([]);
  for (const f of r.fonts) {
    expect({ path: f.path, status: f.status, contentType: f.contentType.split(";")[0] })
      .toEqual({ path: f.path, status: 200, contentType: f.path.endsWith(".ttf") ? "font/ttf" : "font/woff2" });
  }
  expect(r.background).toBe("rgb(22, 20, 18)");
}, 30_000);

// edges are the runs of edge or accent at a line's two ends.
function ends(runs: Run[]): { first: Run; last: Run } {
  return { first: runs[0], last: runs[runs.length - 1] };
}

// notched says the line, the bounds' outer column or row, leaves out one
// design pixel (2 css px) at each end: bg, then token, then bg.
function notched(runs: Run[], token: string, b: number, bottom = b) {
  expect(runs.length).toBe(3);
  expect(runs[0]).toEqual(["bg", b]);
  expect(runs[1][0]).toBe(token);
  expect(runs[2]).toEqual(["bg", bottom]);
}

// noEdgeInside says nothing between a line's two edges is edge or accent.
function noEdgeInside(runs: Run[]) {
  expect(runs.slice(1, -1).filter(([t]) => t === "edge" || t === "accent")).toEqual([]);
}

function checkFrames(r: Framed, scale: number) {
  const b = 2 * scale;
  const boxed = (m: Measured, w: number, h: number) => expect({ width: m.width, height: m.height }).toEqual({ width: w * scale, height: h * scale });

  // .frame: 2 px of --edge all round, the corner pixel left out.
  const f = r.frame;
  boxed(f, 120, 44);
  for (const line of [f.midColumn, f.midRow]) {
    expect(ends(line)).toEqual({ first: ["edge", b], last: ["edge", b] });
    noEdgeInside(line);
  }
  notched(f.leftColumn, "edge", b);
  notched(f.topRow, "edge", b);
  notched(f.bottomRow, "edge", b);
  expect(f.corners).toEqual({ tl: "bg", tr: "bg", bl: "bg", br: "bg" });
  for (const c of Object.values(f.inner)) expect(["edge", "accent", "mixed"].includes(c)).toBe(false);

  // .pressable: one more design pixel of edge at the bottom; held down,
  // the bottom is the frame's again.
  const p = r.pressable;
  boxed(p, 120, 44);
  expect(ends(p.midColumn)).toEqual({ first: ["edge", b], last: ["edge", 2 * b] });
  noEdgeInside(p.midColumn);
  expect(ends(p.midRow)).toEqual({ first: ["edge", b], last: ["edge", b] });
  notched(p.leftColumn, "edge", b, 2 * b);
  notched(p.bottomRow, "edge", b);
  expect(p.corners).toEqual({ tl: "bg", tr: "bg", bl: "bg", br: "bg" });
  const d = r.pressed;
  expect(ends(d.midColumn)).toEqual({ first: ["edge", b], last: ["edge", b] });
  noEdgeInside(d.midColumn);
  notched(d.leftColumn, "edge", b);

  // .selected: an --accent edge and a 2 px --accent ring inside it, so 4 px
  // of accent, the outer corner pixel left out, the inner corner filled.
  const s = r.selected;
  boxed(s, 120, 44);
  for (const line of [s.midColumn, s.midRow]) {
    expect(ends(line)).toEqual({ first: ["accent", 2 * b], last: ["accent", 2 * b] });
    noEdgeInside(line);
  }
  notched(s.leftColumn, "accent", b);
  notched(s.topRow, "accent", b);
  expect(s.corners).toEqual({ tl: "bg", tr: "bg", bl: "bg", br: "bg" });
  expect(s.inner).toEqual({ tl: "accent", tr: "accent", bl: "accent", br: "accent" });

  // .tab-on: the frame without its bottom edge, its sides running down to
  // the box's bottom so it joins the panel below.
  const t = r.tabOn;
  boxed(t, 92, 44);
  expect(t.midColumn[0]).toEqual(["edge", b]);
  expect(t.midColumn.slice(1).filter(([k]) => k === "edge" || k === "accent")).toEqual([]);
  expect(t.leftColumn.length).toBe(2);
  expect(t.leftColumn[0]).toEqual(["bg", b]);
  expect(t.leftColumn[1][0]).toBe("edge");
  notched(t.topRow, "edge", b);
  expect(t.corners).toEqual({ tl: "bg", tr: "bg", bl: "edge", br: "edge" });
}

test("the frame, pressable, selected and tab-on edges are pixel-exact at 1×", () => {
  const r = scenario<Framed>("frames-1x");
  expect(r.scale).toBe(1);
  checkFrames(r, 1);
}, 30_000);

test("the frame, pressable, selected and tab-on edges are pixel-exact at 2×", () => {
  const r = scenario<Framed>("frames-2x");
  expect(r.scale).toBe(2);
  checkFrames(r, 2);
}, 30_000);
