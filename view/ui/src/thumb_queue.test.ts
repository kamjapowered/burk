import { expect, test } from "bun:test";
import type { Asset } from "./api";
import { createThumbQueue } from "./thumb_queue";

const asset = (id: string, size = 1): Asset => ({ id, size, kind: "model", path: `${id}.glb`, pack: "p" });
const place = () => ({ isConnected: true }) as Node;
const wait = () => new Promise((resolve) => setTimeout(resolve, 10));

test("large files are skipped and queued jobs run newest first", async () => {
  const seen: string[] = [];
  const queue = createThumbQueue({ delay: 0, load: async () => ({ snapshot: async () => new Blob() }), fetch: (async (url: string) => { seen.push(url); return new Response(new Uint8Array([1])); }) as typeof fetch, keep: async () => undefined });
  expect(await queue.make(asset("large", 32 * 1024 * 1024 + 1), "glb", place())).toBe(false);
  const a = queue.make(asset("a"), "glb", place());
  const b = queue.make(asset("b"), "glb", place());
  expect(await Promise.all([a, b])).toEqual([true, true]);
  expect(seen).toEqual(["/raw/b", "/raw/a"]);
});

test("a detached job after import skips fetch and can be retried", async () => {
  let release: (() => void) | undefined;
  let fetches = 0;
  const queue = createThumbQueue({ delay: 0, load: async () => { await new Promise<void>((resolve) => { release = resolve; }); return { snapshot: async () => new Blob() }; }, fetch: (async () => { fetches++; return new Response(); }) as typeof fetch, keep: async () => undefined });
  const node = place();
  const first = queue.make(asset("a"), "glb", node);
  await wait();
  Reflect.set(node, "isConnected", false);
  release!();
  expect(await first).toBe(false);
  expect(fetches).toBe(0);
  const second = queue.make(asset("a"), "glb", place());
  await wait();
  release!();
  expect(await second).toBe(true);
});

test("detaching during fetch aborts it and allows a later retry", async () => {
  let signal: AbortSignal | undefined;
  const queue = createThumbQueue({ delay: 0, load: async () => ({ snapshot: async () => new Blob() }), fetch: ((_url: RequestInfo | URL, init?: RequestInit) => { signal = init?.signal ?? undefined; return new Promise<Response>((_resolve, reject) => signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))); }) as typeof fetch });
  const node = place();
  const first = queue.make(asset("a"), "glb", node);
  await wait();
  Reflect.set(node, "isConnected", false);
  queue.make(asset("other", 33 * 1024 * 1024), "glb", place());
  await new Promise((resolve) => setTimeout(resolve, 140));
  expect(signal?.aborted).toBe(true);
  expect(await first).toBe(false);
});

test("detaching while reading bytes skips snapshot", async () => {
  let release: ((data: ArrayBuffer) => void) | undefined;
  let snapshots = 0;
  const queue = createThumbQueue({ delay: 0, load: async () => ({ snapshot: async () => { snapshots++; return new Blob(); } }), fetch: (async () => ({ ok: true, arrayBuffer: () => new Promise<ArrayBuffer>((resolve) => { release = resolve; }) })) as unknown as typeof fetch });
  const node = place();
  const result = queue.make(asset("a"), "glb", node);
  await wait();
  Reflect.set(node, "isConnected", false);
  release!(new ArrayBuffer(0));
  expect(await result).toBe(false);
  expect(snapshots).toBe(0);
});

test("visible places precede newer overscan places", async () => {
  const previous = Reflect.get(globalThis, "window");
  Reflect.set(globalThis, "window", { innerWidth: 800, innerHeight: 600 });
  const measured = (top: number) => ({ isConnected: true, nodeType: 1, getBoundingClientRect: () => ({ top, bottom: top + 50, left: 0, right: 50 }) }) as unknown as Node;
  const seen: string[] = [];
  try {
    const queue = createThumbQueue({ delay: 0, load: async () => ({ snapshot: async () => new Blob() }), fetch: (async (url: string) => { seen.push(url); return new Response(); }) as typeof fetch, keep: async () => undefined });
    const a = queue.make(asset("visible"), "glb", measured(100));
    const b = queue.make(asset("overscan"), "glb", measured(700));
    await Promise.all([a, b]);
    expect(seen).toEqual(["/raw/visible", "/raw/overscan"]);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, "window"); else Reflect.set(globalThis, "window", previous);
  }
});

test("new requests defer fetch until the queue settles", async () => {
  const seen: string[] = [];
  const queue = createThumbQueue({ delay: 40, load: async () => ({ snapshot: async () => new Blob() }), fetch: (async (url: string) => { seen.push(url); return new Response(); }) as typeof fetch, keep: async () => undefined });
  const first = queue.make(asset("a"), "glb", place());
  await new Promise((resolve) => setTimeout(resolve, 20));
  const second = queue.make(asset("b"), "glb", place());
  await new Promise((resolve) => setTimeout(resolve, 25));
  expect(seen).toEqual([]);
  await Promise.all([first, second]);
  expect(seen).toEqual(["/raw/b", "/raw/a"]);
});
