// font_queue.ts: bounded loading and retention of font faces shared by tiles and viewers.
import type { Asset } from "./api";

const AT_ONCE = 2;
const CAPACITY = 128;
export const FONT_MAX = 32 * 1024 * 1024;

type Done = (error?: unknown) => void;
interface Job { asset: Asset; places: Map<Node, Done> }
export interface FontQueue {
  want(asset: Asset, place: Node, done: Done): void;
}

export function createFontQueue(capacity = CAPACITY): FontQueue {
  const kept = new Map<string, FontFace>();
  const failed = new Map<string, unknown>();
  const jobs = new Map<string, Job>();
  const waiting: Job[] = [];
  let running = 0;

  function want(asset: Asset, place: Node, done: Done): void {
    const face = kept.get(asset.id);
    if (face !== undefined) {
      kept.delete(asset.id);
      kept.set(asset.id, face);
      done();
      return;
    }
    if (failed.has(asset.id)) return done(failed.get(asset.id));
    if (asset.size > FONT_MAX) {
      const error = new Error("font exceeds 32 MiB");
      failed.set(asset.id, error);
      done(error);
      return;
    }
    let job = jobs.get(asset.id);
    if (job === undefined) {
      job = { asset, places: new Map() };
      jobs.set(asset.id, job);
      waiting.push(job);
    }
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
        kept.set(id, face);
        if (kept.size > capacity) {
          const oldest = kept.keys().next().value!;
          document.fonts.delete(kept.get(oldest)!);
          kept.delete(oldest);
        }
        for (const [place, done] of job.places) if (place.isConnected) done();
      }, (error: unknown) => {
        failed.set(id, error);
        for (const [place, done] of job.places) if (place.isConnected) done(error);
      }).finally(() => {
        jobs.delete(id);
        running--;
        next();
      });
    }
  }
  return { want };
}
