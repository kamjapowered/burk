// the waveform queue (wave_queue.ts): how many sounds decode at once, who
// shares a decode, what is skipped, and what is kept.
import { expect, test } from "bun:test";
import type { Asset } from "./api";
import { createWaveQueue } from "./wave_queue";

const sound = (id: string, size = 100) => ({ id, size, kind: "audio" }) as Asset;
const place = (on = true) => ({ isConnected: on }) as unknown as Node;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// decoder is a load that answers only when the test says.
function decoder() {
  const asked: string[] = [];
  const answers = new Map<string, { give: (p: number[] | null) => void; fail: () => void }>();
  const load = (raw: string) => {
    asked.push(raw);
    return new Promise<number[] | null>((give, reject) => answers.set(raw, { give, fail: () => reject(new Error("bad")) }));
  };
  return { asked, answers, load };
}

test("at most two sounds decode at once, the next when one ends", async () => {
  const { asked, answers, load } = decoder();
  const q = createWaveQueue(load);
  for (const id of ["a", "b", "c"]) q.want(sound(id), place(), () => undefined);
  await settle();
  expect(asked).toEqual(["/raw/a", "/raw/b"]);
  answers.get("/raw/a")!.give([1]);
  await settle();
  expect(asked).toEqual(["/raw/a", "/raw/b", "/raw/c"]);
});

test("one decode draws every place that waits, each once however often it asked", async () => {
  const { asked, answers, load } = decoder();
  const q = createWaveQueue(load);
  const drawn: string[] = [];
  const first = place();
  q.want(sound("a"), first, () => drawn.push("first"));
  q.want(sound("a"), first, () => drawn.push("first"));
  q.want(sound("a"), place(), () => drawn.push("second"));
  await settle();
  expect(asked).toEqual(["/raw/a"]);
  answers.get("/raw/a")!.give([1]);
  await settle();
  expect(drawn).toEqual(["first", "second"]);
  q.want(sound("a"), place(), (p) => drawn.push(`kept ${p[0]}`));
  expect(drawn).toEqual(["first", "second", "kept 1"]);
});

test("a queued sound with no place in the page is dropped, and decoded when asked again", async () => {
  const { asked, answers, load } = decoder();
  const q = createWaveQueue(load);
  q.want(sound("a"), place(), () => undefined);
  q.want(sound("b"), place(), () => undefined);
  q.want(sound("gone"), place(false), () => undefined);
  q.want(sound("c"), place(), () => undefined);
  await settle();
  answers.get("/raw/a")!.give([1]);
  await settle();
  expect(asked).toEqual(["/raw/a", "/raw/b", "/raw/c"]);
  answers.get("/raw/b")!.give([1]);
  q.want(sound("gone"), place(), () => undefined);
  await settle();
  expect(asked).toEqual(["/raw/a", "/raw/b", "/raw/c", "/raw/gone"]);
});

test("a sound that fails or is too large is never drawn nor tried again", async () => {
  const { asked, answers, load } = decoder();
  const q = createWaveQueue(load);
  let drawn = 0;
  q.want(sound("bad"), place(), () => drawn++);
  q.want(sound("big", 49 * 1024 * 1024), place(), () => drawn++);
  await settle();
  answers.get("/raw/bad")!.fail();
  await settle();
  q.want(sound("bad"), place(), () => drawn++);
  await settle();
  expect(asked).toEqual(["/raw/bad"]);
  expect(drawn).toBe(0);
});

test("a sound kept while it waits is drawn without being decoded", async () => {
  const { asked, answers, load } = decoder();
  const q = createWaveQueue(load);
  const drawn: number[] = [];
  for (const id of ["a", "b"]) q.want(sound(id), place(), () => undefined);
  q.want(sound("c"), place(), (p) => drawn.push(p[0]!));
  await settle();
  q.keep("c", [0.5]);
  answers.get("/raw/a")!.give([1]);
  await settle();
  expect(asked).toEqual(["/raw/a", "/raw/b"]);
  expect(drawn).toEqual([0.5]);
});

test("past its capacity the peaks used longest ago are dropped", () => {
  const q = createWaveQueue(decoder().load, 2);
  q.keep("a", [1]);
  q.keep("b", [1]);
  q.peaks("a");
  q.keep("c", [1]);
  expect(["a", "b", "c"].map((id) => q.peaks(id) !== undefined)).toEqual([true, false, true]);
});
