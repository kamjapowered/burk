// wave_queue.ts: the waveform peaks the app holds, and their decoding for
// the grid's audio tiles, a few at a time. the sidebar and the expanded
// viewer read and keep the same peaks, so a sound is decoded once.
import type { Asset } from "./api";
import { loadPeaks, tooLarge } from "./waveform";

// AT_ONCE is how many sounds are fetched and decoded at once; CAPACITY how
// many sounds' peaks are kept, the least recently used dropped first.
const AT_ONCE = 2;
const CAPACITY = 512;

type Draw = (peaks: number[]) => void;

interface Job {
  asset: Asset;
  places: Map<Node, Draw>; // who waits: with none left in the page, it is not decoded
}

// WaveQueue is the app's one holder of waveform peaks.
export interface WaveQueue {
  // peaks are the kept peaks of the raw sound with id.
  peaks(id: string): number[] | undefined;
  keep(id: string, peaks: number[]): void;
  // want calls draw with the peaks of a, shown at place, at once when kept,
  // else once decoded; never for a sound that cannot be. asked again for the
  // same place, it draws once.
  want(a: Asset, place: Node, draw: Draw): void;
}

export function createWaveQueue(load: typeof loadPeaks = loadPeaks, capacity = CAPACITY): WaveQueue {
  const kept = new Map<string, number[]>(); // oldest used first
  const jobs = new Map<string, Job>(); // waiting or being decoded, by id
  const waiting: Job[] = [];
  // failed are the sounds that did not decode: not tried again until reload.
  const failed = new Set<string>();
  let running = 0;

  function keep(id: string, peaks: number[]): void {
    kept.delete(id);
    kept.set(id, peaks);
    if (kept.size > capacity) kept.delete(kept.keys().next().value!);
  }

  function peaks(id: string): number[] | undefined {
    const found = kept.get(id);
    if (found !== undefined) keep(id, found);
    return found;
  }

  function want(a: Asset, place: Node, draw: Draw): void {
    const known = peaks(a.id);
    if (known !== undefined) return draw(known);
    if (failed.has(a.id) || tooLarge(a.size)) return;
    let job = jobs.get(a.id);
    if (job === undefined) {
      job = { asset: a, places: new Map() };
      jobs.set(a.id, job);
      waiting.push(job);
    }
    job.places.set(place, draw);
    // a tile asks before it is in the page.
    queueMicrotask(next);
  }

  function next(): void {
    while (running < AT_ONCE) {
      const job = waiting.shift();
      if (job === undefined) return;
      const { id, size } = job.asset;
      // a viewer may have decoded it while it waited.
      const known = peaks(id);
      if (known !== undefined) {
        jobs.delete(id);
        for (const draw of job.places.values()) draw(known);
        continue;
      }
      // scrolled away before its turn: asked again when its tile is shown.
      if (![...job.places.keys()].some((p) => p.isConnected)) {
        jobs.delete(id);
        continue;
      }
      running++;
      // the whole file, whatever the previews' trim.
      load(`/raw/${encodeURIComponent(id)}`, size, new AbortController().signal)
        .then(
          (got) => {
            if (got === null) return void failed.add(id);
            keep(id, got);
            for (const draw of job.places.values()) draw(got);
          },
          () => void failed.add(id),
        )
        .finally(() => {
          jobs.delete(id);
          running--;
          next();
        });
    }
  }

  return { peaks, keep, want };
}
