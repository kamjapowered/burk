// the settings view's hide dotfiles toggle, against the fake document
// (testdata/fake_document.ts) and a fake fetch.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Settings } from "./api";
import { createSettingsView } from "./settings_view";
import { dropdownDocument, thresholdOptions, thresholdTrigger } from "../testdata/dropdown_document";
import { elements, fake, fakeDocument, FakeElement, fire } from "../testdata/fake_document";

const realFetch = globalThis.fetch;
let stored: Settings;
let puts: Settings[] = [];

beforeEach(() => {
  puts = [];
  Reflect.set(globalThis, "document", { ...fakeDocument, documentElement: { dataset: {} } });
  globalThis.fetch = (async (_: unknown, init?: RequestInit) => {
    if (init?.method === "PUT") {
      stored = JSON.parse(String(init.body)) as Settings;
      puts.push(stored);
    }
    return Response.json(stored);
  }) as unknown as typeof fetch;
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  globalThis.fetch = realFetch;
});

const settle = () => new Promise((done) => setTimeout(done, 0));

function button(root: FakeElement, name: string): FakeElement {
  const found = elements(root).find((e) => e.tagName === "button" && e.textContent === name);
  if (found === undefined) throw new Error(`no button ${name}`);
  return found;
}

async function shown(hide: boolean): Promise<{ toggle: FakeElement; panel: FakeElement }> {
  stored = { roots: ["~/assets"], games: "~/games", theme: "system", hide_dotfiles: hide };
  const view = createSettingsView(() => undefined, (text) => { throw new Error(text); });
  view.load();
  await settle();
  await settle();
  const panel = fake(view.panel);
  return { panel, toggle: button(panel, "hide dotfiles") };
}

async function save(panel: FakeElement): Promise<void> {
  fire(button(panel, "save"), "click");
  await settle();
  await settle();
}

describe("the hide dotfiles toggle", () => {
  test("is under defaults, beside strip audio silence", async () => {
    const { panel } = await shown(true);
    const defaults = elements(panel).find((e) => e.getAttribute("aria-label") === "defaults")!;
    const names = elements(defaults).filter((e) => e.tagName === "button").map((e) => e.textContent);
    expect(names.includes("strip audio silence")).toBe(true);
    expect(names.includes("hide dotfiles")).toBe(true);
  });

  for (const hide of [false, true]) {
    test(`starts from hide_dotfiles ${hide}, flips on click and is saved`, async () => {
      const { panel, toggle } = await shown(hide);
      expect(toggle.getAttribute("aria-pressed")).toBe(String(hide));
      fire(toggle, "click");
      expect(toggle.getAttribute("aria-pressed")).toBe(String(!hide));
      expect(puts).toEqual([]);
      await save(panel);
      expect(puts.map((p) => p.hide_dotfiles)).toEqual([!hide]);
      fire(toggle, "click");
      expect(toggle.getAttribute("aria-pressed")).toBe(String(hide));
      await save(panel);
      expect(puts.map((p) => p.hide_dotfiles)).toEqual([!hide, hide]);
    });
  }
});

test("the settings threshold dropdown shows the saved value and persists a new threshold", async () => {
  const doc = dropdownDocument();
  try {
    stored = { roots: ["~/assets"], games: "~/games", theme: "system", hide_dotfiles: true, audio_trim_db: -40 };
    const view = createSettingsView(() => undefined, (text) => { throw new Error(text); });
    const panel = fake(view.panel);
    doc.body.appendChild(panel);
    view.load();
    await settle();
    await settle();
    const defaults = elements(panel).find((e) => e.getAttribute("aria-label") === "defaults")!;
    const trigger = thresholdTrigger(defaults);
    expect(trigger.textContent.includes("-40 dB")).toBe(true);
    fire(trigger, "click");
    const options = thresholdOptions(doc.body);
    expect(options.map((e) => e.textContent)).toEqual(["-50 dB", "-40 dB", "-36 dB", "-30 dB"]);
    fire(options[2]!, "click");
    expect(trigger.textContent.includes("-36 dB")).toBe(true);
    expect(puts).toEqual([]);
    await save(panel);
    expect(puts.map((p) => p.audio_trim_db)).toEqual([-36]);
    view.load();
    await settle();
    await settle();
    expect(thresholdTrigger(defaults).textContent.includes("-36 dB")).toBe(true);
  } finally {
    doc.restore();
  }
});
