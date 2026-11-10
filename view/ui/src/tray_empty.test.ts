// empty the bag (tray.ts): the selection and its folders go, the game stays.
import { expect, test } from "bun:test";
import { emptySelection, FOLDERS_KEY, GAME_KEY, SELECTION_KEY } from "./tray";

test("emptySelection empties the bag and its folders, the game kept", () => {
  const items: Record<string, string> = { [SELECTION_KEY]: '["a"]', [FOLDERS_KEY]: '{"a":"x"}', [GAME_KEY]: "demo" };
  emptySelection({ getItem: (k) => items[k] ?? null, setItem: (k, v) => void (items[k] = v) });
  expect(items).toEqual({ [SELECTION_KEY]: "[]", [FOLDERS_KEY]: "{}", [GAME_KEY]: "demo" });
});
