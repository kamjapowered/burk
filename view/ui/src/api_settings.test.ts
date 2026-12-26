// the settings view's fetches, against a fake fetch: /api/settings and the
// two cache actions, every write as json.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { clearThumbs, putSettings, rebuildIndex, settings, type Settings } from "./api";

interface Call {
  path: string;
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
    path: new URL(req.url).pathname,
    method: req.method.toUpperCase(),
    contentType: req.headers.get("Content-Type") ?? "",
    body: req.body === null ? "" : await req.text(),
  });
  return answer;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const saved: Settings = { roots: ["~/assets"], games: "~/games", theme: "light", hide_dotfiles: true, audio_trim_db: -40 };

beforeEach(() => {
  calls = [];
  Reflect.set(globalThis, "fetch", fakeFetch);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "fetch");
});

describe("the settings fetches", () => {
  test("settings() gets /api/settings and answers it", async () => {
    answer = json(saved);
    expect(await settings()).toEqual(saved);
    expect(calls.map((c) => [c.method, c.path])).toEqual([["GET", "/api/settings"]]);
  });

  test("putSettings() puts the settings as json and answers what was saved", async () => {
    answer = json(saved);
    expect(await putSettings(saved)).toEqual(saved);
    expect(calls.map((c) => [c.method, c.path, c.contentType])).toEqual([["PUT", "/api/settings", "application/json"]]);
    expect(JSON.parse(calls[0].body)).toEqual(saved);
  });

  test("putSettings() puts strip_audio_silence, and settings() answers it", async () => {
    const stripping = { ...saved, strip_audio_silence: true, audio_trim_db: -36 };
    answer = json(stripping);
    expect(await putSettings(stripping)).toEqual(stripping);
    expect(JSON.parse(calls[0].body).strip_audio_silence).toBe(true);
    answer = json(stripping);
    expect((await settings()).strip_audio_silence).toBe(true);
    expect(JSON.parse(calls[0].body).audio_trim_db).toBe(-36);
  });

  test("rebuildIndex() posts json to /api/cache/rebuild and answers the counts", async () => {
    answer = json({ packs: 2, assets: 9 });
    expect(await rebuildIndex()).toEqual({ packs: 2, assets: 9 });
    expect(calls.map((c) => [c.method, c.path, c.contentType])).toEqual([["POST", "/api/cache/rebuild", "application/json"]]);
  });

  test("clearThumbs() posts json to /api/cache/thumbs/clear and answers the count", async () => {
    answer = json({ removed: 4 });
    expect(await clearThumbs()).toEqual({ removed: 4 });
    expect(calls.map((c) => [c.method, c.path, c.contentType])).toEqual([["POST", "/api/cache/thumbs/clear", "application/json"]]);
  });

  test("each throws the server's error on a non-ok answer", async () => {
    for (const ask of [() => settings(), () => putSettings(saved), () => rebuildIndex(), () => clearThumbs()]) {
      answer = json({ error: "theme sepia: want system, dark or light" }, 400);
      const message = await ask().then(
        () => "nothing thrown",
        (e: unknown) => (e instanceof Error ? e.message : String(e)),
      );
      expect(message.includes("theme sepia")).toBe(true);
    }
  });
});
