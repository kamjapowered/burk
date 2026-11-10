// the export line the asset page copies (asset_copy.ts): the chosen game or
// <game>, --to the folder given on the export screen, or --to <folder> for
// a kind with no default folder; a word a shell would split, quoted.
import { describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { exportLine, shellWord } from "./asset_copy";

function asset(kind: string): Asset {
  return { id: "abc", kind, pack: "assets/p.zip", path: "x", size: 1 };
}

describe("exportLine", () => {
  const cases: [string, string, string, string, string][] = [
    ["an image, no game chosen", "image", "", "", "burk export <game> abc"],
    ["an image into the game chosen", "image", "demo", "", "burk export demo abc"],
    ["an audio into the game chosen", "audio", "demo", "", "burk export demo abc"],
    ["an other asks for its folder", "other", "demo", "", "burk export demo abc --to <folder>"],
    ["an other's folder given", "other", "demo", "sfx/raw", "burk export demo abc --to sfx/raw"],
    ["an image's folder given overrides its kind's", "image", "demo", "gems", "burk export demo abc --to gems"],
    ["a game with a space, quoted", "image", "my game", "", "burk export 'my game' abc"],
    ["a folder with a quote, quoted", "other", "demo", "it's", `burk export demo abc --to 'it'\\''s'`],
  ];
  for (const [name, kind, game, folder, want] of cases) test(name, () => expect(exportLine(asset(kind), game, folder)).toBe(want));
});

describe("shellWord", () => {
  const cases: [string, string, string][] = [
    ["a plain word as is", "demo-2_v1.0/x", "demo-2_v1.0/x"],
    ["a space, quoted", "a b", "'a b'"],
    ["a dollar, quoted", "$HOME", "'$HOME'"],
    ["a quote, closed, escaped and reopened", "a'b", `'a'\\''b'`],
    ["empty, quoted", "", "''"],
  ];
  for (const [name, word, want] of cases) test(name, () => expect(shellWord(word)).toBe(want));
});
