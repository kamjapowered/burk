import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("the readme credits each bundled asset", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const section = readme.match(/^## credits\s*\n([\s\S]*?)(?=^## |(?![\s\S]))/im)?.[1] ?? "";
  for (const name of ["1-bit pixel icons", "monogram", "karla", "three.js"]) expect(section.toLowerCase()).toContain(name);
});
