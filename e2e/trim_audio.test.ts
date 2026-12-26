// silence trimming on screen (decisions/0035): the preview's trim, the bag's
// strip silence and the settings default, on harness.ts's served root with a
// folder pack "tone" added: 2 s of silence, 1 s of tone, 2 s of silence.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;
const RATE = 8000;

// toneWAV is a 16-bit mono pcm wav of a square wave between two silences.
function toneWAV(): Uint8Array {
  const frames = 5 * RATE;
  const b = Buffer.alloc(44 + 2 * frames);
  b.write("RIFF", 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(2 * RATE, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(2 * frames, 40);
  for (let i = 2 * RATE; i < 3 * RATE; i++) b.writeInt16LE(Math.floor(i / 10) % 2 === 0 ? 16000 : -16000, 44 + 2 * i);
  return b;
}

// 1 s of loud sound, then 1 s each of -33, -38 and -45 dB room tone.
function roomWAV(): Uint8Array {
  const b = Buffer.from(toneWAV()).subarray(0, 44 + 4 * RATE * 2);
  b.writeUInt32LE(b.length - 8, 4);
  b.writeUInt32LE(4 * RATE * 2, 40);
  const amplitudes = [16000, 734, 413, 184];
  for (let i = 0; i < 4 * RATE; i++) {
    const v = amplitudes[Math.floor(i / RATE)]!;
    b.writeInt16LE(Math.floor(i / 10) % 2 === 0 ? v : -v, 44 + 2 * i);
  }
  return b;
}

beforeAll(async () => {
  served = await serve();
  const pack = join(dirname(served.games), "assets", "tone");
  mkdirSync(pack, { recursive: true });
  writeFileSync(join(pack, "tone.wav"), toneWAV());
  writeFileSync(join(pack, "room.wav"), roomWAV());
  served.cli(["index"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario(name: string): void {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "trim_audio_drive.ts", name, name).done).toBe(true);
}

test("trim toggles aria-pressed, plays the selected threshold and back, and redraws the waveform and duration, in the sidebar and expanded", () => {
  scenario("preview");
}, 60_000);

test("strip silence plans and exports with trim, the game gets the trimmed sound, and the other mode is a conflict", () => {
  scenario("bag");
  const file = join(served?.games ?? "", "demo", "assets", "audio", "tone.wav");
  // 1 s of tone and 5 ms either side of it.
  expect(statSync(file).size).toBeLessThan(RATE * 2 * 1.1);
}, 60_000);

test("the saved strip audio silence persists over a reload and is what previews and the bag start from", () => {
  scenario("settings");
}, 60_000);

test("the saved threshold and the live preview dropdown control the waveform and duration", () => {
  scenario("threshold");
}, 60_000);
