// font_queue.ts: bounded loading and retention of font faces shared by tiles and viewers.
import type { Asset } from "./api";

const AT_ONCE = 2;
const CAPACITY = 128;
export const FONT_MAX = 32 * 1024 * 1024;

type Done = (error?: unknown) => void;
interface Job { asset: Asset; places: Map<Node, Done>; tile: boolean }
export interface FontQueue {
  want(asset: Asset, place: Node, done: Done, viewer?: boolean): void;
  pin(id: string): () => void;
}

export function createFontQueue(capacity = CAPACITY): FontQueue {
  const kept = new Map<string, FontFace>();
  const pins = new Map<string, number>();
  const failed = new Map<string, unknown>();
  const jobs = new Map<string, Job>();
  const waiting: Job[] = [];
  let running = 0;

  function evict(): void {
    while (kept.size > capacity) {
      const id = [...kept.keys()].find((key) => !pins.has(key));
      if (id === undefined) return;
      document.fonts.delete(kept.get(id)!);
      kept.delete(id);
    }
  }

  function pin(id: string): () => void {
    pins.set(id, (pins.get(id) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const count = pins.get(id)! - 1;
      if (count === 0) pins.delete(id); else pins.set(id, count);
      evict();
    };
  }

  function want(asset: Asset, place: Node, done: Done, viewer = false): void {
    const face = kept.get(asset.id);
    if (face !== undefined) {
      kept.delete(asset.id);
      kept.set(asset.id, face);
      done();
      return;
    }
    if (!viewer && failed.has(asset.id)) return done(failed.get(asset.id));
    if (!viewer && asset.size > FONT_MAX) {
      const error = new Error("font exceeds 32 MiB");
      failed.set(asset.id, error);
      done(error);
      return;
    }
    let job = jobs.get(asset.id);
    if (job === undefined) {
      job = { asset, places: new Map(), tile: false };
      jobs.set(asset.id, job);
      waiting.push(job);
    }
    job.tile ||= !viewer;
    job.places.set(place, done);
    queueMicrotask(next);
  }

  function next(): void {
    while (running < AT_ONCE) {
      const job = waiting.shift();
      if (job === undefined) return;
      const id = job.asset.id;
      if (![...job.places.keys()].some((place) => place.isConnected)) {
        jobs.delete(id);
        continue;
      }
      running++;
      const face = new FontFace(`burk-${id}`, `url(/raw/${encodeURIComponent(id)})`);
      face.load().then(() => {
        document.fonts.add(face);
        failed.delete(id);
        kept.set(id, face);
        evict();
        for (const [place, done] of job.places) if (place.isConnected) done();
      }, (error: unknown) => {
        if (job.tile) failed.set(id, error);
        for (const [place, done] of job.places) if (place.isConnected) done(error);
      }).finally(() => {
        jobs.delete(id);
        running--;
        next();
      });
    }
  }
  return { want, pin };
}
