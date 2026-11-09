// search's stale cursor: a 409 from /api/search is a StaleCursor, which the
// grid restarts on; any other error is a plain Error.
import { afterEach, expect, test } from "bun:test";
import { search, StaleCursor } from "./api";

function answer(status: number): void {
  const fake = async () => new Response(JSON.stringify({ error: "after c1: stale cursor" }), { status, headers: { "Content-Type": "application/json" } });
  Reflect.set(globalThis, "fetch", fake);
}

const real = globalThis.fetch;
afterEach(() => {
  Reflect.set(globalThis, "fetch", real);
});

async function thrownBy(status: number): Promise<unknown> {
  answer(status);
  try {
    await search({ q: "door", after: "c1" });
  } catch (e) {
    return e;
  }
  return null;
}

test("a 409 throws a StaleCursor with the server's error", async () => {
  const e = await thrownBy(409);
  expect(e instanceof StaleCursor).toBe(true);
  expect(e instanceof Error && e.message.includes("stale cursor")).toBe(true);
});

test("a 400 throws an Error that is no StaleCursor", async () => {
  const e = await thrownBy(400);
  expect(e instanceof Error).toBe(true);
  expect(e instanceof StaleCursor).toBe(false);
});
