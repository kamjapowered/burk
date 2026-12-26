import { afterAll, beforeAll, expect, test } from "bun:test";
import { drive, serve, type Served } from "./harness";
let served: Served;
beforeAll(async () => { served = await serve(); }, 120_000);
afterAll(async () => { await served?.stop(); });
test("error toasts preserve the shell and dismiss in both themes", () => {
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "toast_drive.ts", "toast", "toast").done).toBe(true);
});
