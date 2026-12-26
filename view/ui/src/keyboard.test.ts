import { expect, test } from "bun:test";
import { handleViewerKey } from "./keyboard";

test("shift with space or enter leaves the event and viewer alone", () => {
  for (const key of [" ", "Enter"]) {
    let queried = false;
    let prevented = false;
    const root = { querySelector: () => { queried = true; return null; } } as unknown as Document;
    const event = { key, shiftKey: true, preventDefault: () => { prevented = true; } } as unknown as KeyboardEvent;
    handleViewerKey(event, root);
    expect(queried).toBe(false);
    expect(prevented).toBe(false);
  }
});
