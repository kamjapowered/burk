// the pack page's fetches, against a fake fetch: /api/packs/<key>, its
// licence and its tags as json, the key one escaped path segment; and the
// search's tag.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { packInfo, putLicence, putPackTags, search, type PackInfo } from "./api";

interface Call {
  url: URL;
  raw: string; // the url as fetch was given it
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
    raw,
    method: req.method.toUpperCase(),
    contentType: req.headers.get("Content-Type") ?? "",
    body: req.body === null ? "" : await req.text(),
  });
  return answer;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// nested is a key with !/, spaces, parentheses and a cp437-decoded ü.
const nested = "assets/town pack.zip!/Extras (15ü).zip";

const town: PackInfo = {
  key: nested, name: "Extras (15ü)", kind: "zip", size: 1145, assets: 2, kinds: { image: 1, other: 1 },
  tags: [], licence: null, candidates: ["CREDITS.txt"], ids: { "CREDITS.txt": "a1b2c3d4e5" },
};

beforeEach(() => {
  calls = [];
  answer = json(town);
  Reflect.set(globalThis, "fetch", fakeFetch);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "fetch");
});

async function thrown(p: Promise<unknown>): Promise<Error> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(Error);
    return e as Error;
  }
  throw new Error("nothing thrown");
}

describe("packInfo", () => {
  test("asks GET /api/packs/<key>, the key one segment escaped by encodeURIComponent", async () => {
    expect(await packInfo(nested)).toEqual(town);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url.pathname).toBe(`/api/packs/${encodeURIComponent(nested)}`);
    expect(calls[0].url.pathname.split("/")).toHaveLength(4);
    expect(decodeURIComponent(calls[0].url.pathname.slice("/api/packs/".length))).toBe(nested);
  });

  test("url syntax in a key stays the key", async () => {
    await packInfo("assets/odd #1?x=%.zip");
    expect(calls[0].url.search).toBe("");
    expect(calls[0].url.hash).toBe("");
    expect(decodeURIComponent(calls[0].url.pathname.slice("/api/packs/".length))).toBe("assets/odd #1?x=%.zip");
  });

  test("a 404 throws the server's error", async () => {
    answer = json({ error: 'no asset or pack "assets/nope.zip"' }, 404);
    expect((await thrown(packInfo("assets/nope.zip"))).message).toBe('no asset or pack "assets/nope.zip"');
  });
});

describe("putLicence", () => {
  test("sends PUT /api/packs/<key>/licence as json, a file, and answers the pack after it", async () => {
    const confirmed: PackInfo = { ...town, licence: { file: "CREDITS.txt" }, candidates: undefined };
    answer = json(confirmed);
    expect(await putLicence(nested, { file: "CREDITS.txt" })).toEqual(confirmed);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.method).toBe("PUT");
    expect(call.url.pathname).toBe(`/api/packs/${encodeURIComponent(nested)}/licence`);
    expect(call.contentType.split(";")[0].trim()).toBe("application/json");
    expect(JSON.parse(call.body)).toEqual({ file: "CREDITS.txt" });
  });

  test("none with a label", async () => {
    await putLicence(nested, { none: true, label: "CC0" });
    expect(JSON.parse(calls[0].body)).toEqual({ none: true, label: "CC0" });
  });

  test("a 400 throws the server's error, which names the file", async () => {
    answer = json({ error: 'pack assets/town pack.zip holds no file "LICENSE.txt"' }, 400);
    expect((await thrown(putLicence(nested, { file: "LICENSE.txt" }))).message.includes("LICENSE.txt")).toBe(true);
  });
});

describe("putPackTags", () => {
  test("sends PUT /api/packs/<key>/tags as json and answers the pack after it", async () => {
    const tagged: PackInfo = { ...town, tags: ["medieval"] };
    answer = json(tagged);
    expect(await putPackTags(nested, { words: ["medieval"] })).toEqual(tagged);
    const [call] = calls;
    expect(call.method).toBe("PUT");
    expect(call.url.pathname).toBe(`/api/packs/${encodeURIComponent(nested)}/tags`);
    expect(call.contentType.split(";")[0].trim()).toBe("application/json");
    expect(JSON.parse(call.body)).toEqual({ words: ["medieval"] });
  });

  test("a removal says remove", async () => {
    await putPackTags(nested, { words: ["cozy"], remove: true });
    expect(JSON.parse(calls[0].body)).toEqual({ words: ["cozy"], remove: true });
  });

  test("a 400 throws the server's error, which names the word", async () => {
    answer = json({ error: 'tag "two-words": a tag is one word' }, 400);
    expect((await thrown(putPackTags(nested, { words: ["two-words"] }))).message.includes("two-words")).toBe(true);
  });
});

describe("search's tag", () => {
  test("a tag is sent as tag=", async () => {
    answer = json({ total: 0, hits: [] });
    await search({ q: "roof", tag: "medieval" });
    expect(calls[0].url.searchParams.get("tag")).toBe("medieval");
    expect(calls[0].url.searchParams.get("q")).toBe("roof");
  });

  test("a pack alone, with no words, is asked as it is", async () => {
    answer = json({ total: 0, hits: [] });
    await search({ q: "", pack: nested });
    expect(calls[0].url.searchParams.get("pack")).toBe(nested);
  });
});
