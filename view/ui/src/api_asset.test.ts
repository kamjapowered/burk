// the asset page's fetches, against a fake fetch: /api/assets/<id>, and
// PUT /api/tags as json.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { asset, putTags, type Asset } from "./api";

interface Call {
  url: URL;
  method: string;
  contentType: string;
  body: string;
}

let calls: Call[] = [];
let answer: Response = new Response("{}");

async function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const req = new Request(new URL(raw, "http://127.0.0.1:8095"), init);
  calls.push({
    url: new URL(req.url),
    method: req.method.toUpperCase(),
    contentType: req.headers.get("Content-Type") ?? "",
    body: req.body === null ? "" : await req.text(),
  });
  return answer;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const door: Asset = {
  id: "a1b2c3d4e5", kind: "image", pack: "assets/kenney.zip", path: "Sprites/door_open.png",
  size: 120, crc32: "0a1b2c3d", width: 16, height: 16, tags: ["cozy", "ui"],
};

beforeEach(() => {
  calls = [];
  answer = json(door);
  Reflect.set(globalThis, "fetch", fakeFetch);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "fetch");
});

describe("asset", () => {
  test("asks GET /api/assets/<id> and answers the asset", async () => {
    expect(await asset("a1b2c3d4e5")).toEqual(door);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url.pathname).toBe("/api/assets/a1b2c3d4e5");
  });

  test("a 404 throws the server's error", async () => {
    answer = json({ error: 'no asset "zzzz"' }, 404);
    let thrown: unknown = null;
    try {
      await asset("zzzz");
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe('no asset "zzzz"');
  });
});

describe("putTags", () => {
  test("sends PUT /api/tags as json, the edit as it is, and answers the asset after it", async () => {
    expect(await putTags({ id: "a1b2c3d4e5", words: ["cozy", "ui"] })).toEqual(door);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.method).toBe("PUT");
    expect(call.url.pathname).toBe("/api/tags");
    expect(call.contentType.split(";")[0].trim()).toBe("application/json");
    expect(JSON.parse(call.body)).toEqual({ id: "a1b2c3d4e5", words: ["cozy", "ui"] });
  });

  test("a removal says remove", async () => {
    await putTags({ id: "a1b2c3d4e5", words: ["ui"], remove: true });
    expect(JSON.parse(calls[0].body)).toEqual({ id: "a1b2c3d4e5", words: ["ui"], remove: true });
  });

  test("a 400 throws the server's error, which names the word", async () => {
    answer = json({ error: 'tag "two-words": a tag is one word of letters and digits, without "-"' }, 400);
    let thrown: unknown = null;
    try {
      await putTags({ id: "a1b2c3d4e5", words: ["two-words"] });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message.includes("two-words")).toBe(true);
  });
});
