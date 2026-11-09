// on- attrs are only ever listeners: a string under one would become an
// inline script handler, so h() refuses it before touching the document.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { h } from "./dom";

const calls: string[] = [];

const fakeDocument = {
  createElement: (tag: string) => {
    calls.push(`createElement ${tag}`);
    return {
      setAttribute: (name: string) => calls.push(`setAttribute ${name}`),
      addEventListener: (type: string) => calls.push(`addEventListener ${type}`),
      appendChild: () => calls.push("appendChild"),
    };
  },
  createTextNode: (data: string) => ({ data }),
};

beforeEach(() => {
  calls.length = 0;
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

describe("h on- attrs", () => {
  test("a string under onclick throws, naming the attr, and nothing is set", () => {
    expect(() => h("div", { class: "tile", onclick: "alert(1)" })).toThrow("onclick");
    expect(calls).toEqual([]);
  });

  test("a string under an upper-case on- attr throws too", () => {
    expect(() => h("div", { onClick: "alert(1)" })).toThrow("onClick");
    expect(calls).toEqual([]);
  });
});
