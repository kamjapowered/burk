// hide dotfiles on screen (issues/0013): the settings toggle rebuilds the
// running server's index, on harness.ts's served root with dotfiles added.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

// storedZip is a zip of uncompressed entries, each holding data.
function storedZip(names: string[], data: Buffer): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const name of names) {
    const n = Buffer.from(name);
    const sizes = Buffer.alloc(12);
    sizes.writeUInt32LE(Number(Bun.hash.crc32(data)), 0);
    sizes.writeUInt32LE(data.length, 4);
    sizes.writeUInt32LE(data.length, 8);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    sizes.copy(local, 14);
    local.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    sizes.copy(entry, 16);
    entry.writeUInt16LE(n.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    central.push(entry, n);
    offset += local.length + n.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

beforeAll(async () => {
  served = await serve();
  const root = join(dirname(served.games), "assets");
  mkdirSync(join(root, ".hidden_pack"), { recursive: true });
  mkdirSync(join(root, "__MACOSX"), { recursive: true });
  for (const name of [".DS_Store", ".dotprobe-junk.png", "dotprobe-loose.png", ".hidden_pack/secret.png", ".hidden_pack/dotprobe-secret.png", "__MACOSX/dotprobe-meta.png"]) {
    writeFileSync(join(root, name), PNG);
  }
  writeFileSync(join(root, "bundle.zip"), storedZip(["dotprobe-plain.png", ".DS_Store", ".meta/dotprobe-hidden.png", "__MACOSX/dotprobe-zip.png"], PNG));
  served.cli(["index"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario(name: string): void {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "dotfiles_drive.ts", name, name).done).toBe(true);
}

const config = () =>
  JSON.parse(readFileSync(join(dirname(served?.games ?? ""), "home", ".config", "burk", "config.json"), "utf8")) as { hide_dotfiles?: boolean };

test("dotfiles and __MACOSX start hidden, and the saved toggle shows and hides them without a restart", () => {
  scenario("show");
  expect(config().hide_dotfiles).toBe(false);
  scenario("hide");
  expect(config().hide_dotfiles).toBe(true);
}, 60_000);
