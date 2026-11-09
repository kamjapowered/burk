// the fetch helpers, against a fake fetch installed as the global `fetch`:
// it records each request and answers what the test set.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { search, type SearchResult } from "./api";

interface Call {
  url: URL;
  method: string;
}

let calls: Call[] = [];
let answer: Response = new Response("{}");

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  calls.push({ url: new URL(raw, "http://127.0.0.1:8095"), method: method.toUpperCase() });
  return Promise.resolve(answer);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const page: SearchResult = {
  total: 3,
  hits: [
    { id: "a1b2c3d4e5", kind: "image", pack: "assets/kenney.zip", pack_name: "kenney", path: "Sprites/door_open.png", size: 120, width: 8, height: 8 },
    { id: "f6g7h8j9k0", kind: "audio", pack: "assets/kenney.zip", pack_name: "kenney", path: "Audio/door_open.ogg", size: 900, duration_ms: 500 },
  ],
};

beforeEach(() => {
  calls = [];
  answer = json(page);
  Reflect.set(globalThis, "fetch", fakeFetch);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "fetch");
});

describe("search", () => {
  test("asks GET /api/search with the words and every filter given", async () => {
    await search({ q: "door* open", kind: "image", pack: "kenney", limit: 50 });
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.method).toBe("GET");
    expect(call.url.pathname).toBe("/api/search");
    expect(call.url.searchParams.get("q")).toBe("door* open");
    expect(call.url.searchParams.get("kind")).toBe("image");
    expect(call.url.searchParams.get("pack")).toBe("kenney");
    expect(call.url.searchParams.get("limit")).toBe("50");
  });

  test("leaves out the filters not given", async () => {
    await search({ q: "door" });
    expect([...calls[0].url.searchParams.keys()]).toEqual(["q"]);
  });

  test("a word is sent as it is, never as part of the url's syntax", async () => {
    await search({ q: "a&kind=font #x?" });
    expect(calls[0].url.searchParams.get("q")).toBe("a&kind=font #x?");
    expect(calls[0].url.searchParams.get("kind")).toBeNull();
  });

  test("returns the page the server answered", async () => {
    expect(await search({ q: "door" })).toEqual(page);
  });

  test("a non-ok answer throws the server's error", async () => {
    answer = json({ error: `unknown kind "nope"` }, 400);
    let thrown: unknown = null;
    try {
      await search({ q: "door", kind: "nope" });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message.includes(`unknown kind "nope"`)).toBe(true);
  });

  test("reads fetch per call, so a test can stand one in", async () => {
    await search({ q: "one" });
    const second: Call[] = [];
    Reflect.set(globalThis, "fetch", (input: string, init?: RequestInit) => {
      second.push({ url: new URL(input, "http://127.0.0.1:8095"), method: init?.method ?? "GET" });
      return Promise.resolve(json(page));
    });
    await search({ q: "two" });
    expect(calls).toHaveLength(1);
    expect(second).toHaveLength(1);
  });
});
