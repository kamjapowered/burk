// the audio tiles' waveforms in a real browser (docs/design.md), on
// harness.ts's served root with a folder pack "waves" added: a tone, a wav
// no browser decodes and one over the 48 MiB the ui decodes, all three in a
// shortlist. driven by waveform_drive.ts. run by just e2e.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, truncateSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";
import { hitID } from "./inventory_page";

let served: Served | null = null;
const RATE = 8000;

// wav is the header of a mono 16-bit wav of size bytes of samples, then the
// samples given; format 1 is pcm, any other one no browser decodes.
function wav(samples: Buffer, size = samples.length, format = 1): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + size, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(format, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(2 * RATE, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(size, 40);
  return Buffer.concat([h, samples]);
}

beforeAll(async () => {
  served = await serve();
  const pack = join(dirname(served.games), "assets", "waves");
  mkdirSync(pack, { recursive: true });
  // a square wave swelling and fading.
  const tone = Buffer.alloc(2 * RATE);
  for (let i = 0; i < RATE; i++) tone.writeInt16LE(Math.round(16000 * Math.sin((Math.PI * i) / RATE)) * (i % 20 < 10 ? 1 : -1), 2 * i);
  writeFileSync(join(pack, "swell.wav"), wav(tone));
  writeFileSync(join(pack, "broken.wav"), wav(Buffer.alloc(2 * RATE), 2 * RATE, 0x7777));
  const size = 49 * 1024 * 1024;
  writeFileSync(join(pack, "huge.wav"), wav(Buffer.alloc(0), size));
  truncateSync(join(pack, "huge.wav"), 44 + size);
  served.cli(["index"]);
  const ids = await Promise.all(["swell", "broken", "huge"].map((n) => hitID(served!.url, "waves", `${n}.wav`)));
  served.cli(["shortlist", "create", "sounds", ...ids]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario(name: string): void {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "waveform_drive.ts", name, name).done).toBe(true);
}

test("audio tiles draw their waveform over their length, the undecodable and too large keep the glyph with no toast, and the sidebar reuses the peaks", () => {
  scenario("grid");
}, 60_000);

test("to review draws the same waveforms and the selected rows keep the glyph", () => {
  scenario("review");
}, 60_000);
