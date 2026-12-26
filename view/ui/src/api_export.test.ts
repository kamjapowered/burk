// the export tray's fetches, against a fake fetch: /api/games, and the plan
// and the export as POST /api/export, json only (decisions/0007).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { exportPlan, games, type ExportPlan, type ExportRequest } from "./api";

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

beforeEach(() => {
  calls = [];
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

const plan: ExportPlan = {
  game: "demo",
  dry_run: true,
  steps: [{ outcome: "new", file: "images/door.png", id: "a1b2c3d4e5", pack: "assets/kenney.zip", path: "Sprites/door.png" }],
};

describe("games", () => {
  test("asks GET /api/games and answers the games folder's games", async () => {
    answer = json({ folder: "/home/me/games", games: ["demo", "other"] });
    expect(await games()).toEqual({ folder: "/home/me/games", games: ["demo", "other"] });
    expect(calls.length).toBe(1);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url.pathname).toBe("/api/games");
  });

  test("a non-ok answer throws the server's error: no games folder", async () => {
    answer = json({ error: 'no games folder: add "games": "~/games" to config.json' }, 404);
    expect((await thrown(games())).message.includes("config.json")).toBe(true);
  });
});

describe("exportPlan", () => {
  const req: ExportRequest = { game: "demo", items: [{ id: "a1b2c3d4e5" }, { id: "f6g7h8j9k0", to: "sfx" }], dry_run: true, trim: true, trim_db: -36 };

  test("sends the request as POST /api/export, as json", async () => {
    answer = json(plan);
    expect(await exportPlan(req)).toEqual(plan);
    expect(calls.length).toBe(1);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url.pathname).toBe("/api/export");
    expect(calls[0].contentType).toBe("application/json");
    expect(JSON.parse(calls[0].body)).toEqual(req);
  });

  test("a refused folder throws the server's error, which names it", async () => {
    answer = json({ error: 'export refused: f6g7h8j9k0 folder "burk.json" would take the place of the game\'s burk.json' }, 400);
    expect((await thrown(exportPlan(req))).message.includes("burk.json")).toBe(true);
  });

  test("a conflict throws the server's error, which names its owner", async () => {
    answer = json({ error: "export refused, nothing written:\n  images/door.png: already holds assets/kenney.zip!/Sprites/door.png" }, 409);
    expect((await thrown(exportPlan({ ...req, dry_run: false }))).message.includes("assets/kenney.zip!/Sprites/door.png")).toBe(true);
  });
});
