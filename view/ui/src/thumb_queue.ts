// thumb_queue.ts: draws the thumbnails burk serve does not hold yet of the
// models in the grid, a few at a time, and puts them (decisions/0032).
import { putThumb, type Asset } from "./api";
import { BUNDLE } from "./model_viewer";

// AT_ONCE is how many models are fetched and drawn at once.
const AT_ONCE = 2;

interface Job {
  asset: Asset;
  format: "glb" | "fbx";
  places: Node[]; // who waits: with none left in the page, it is not drawn
  done: Promise<boolean>;
  finish: (made: boolean) => void;
}

const jobs = new Map<string, Job>(); // waiting or being drawn, by id
const waiting: Job[] = [];
// failed are the models that gave no thumbnail: not tried again until reload.
const failed = new Set<string>();
let running = 0;

// makeThumb draws and puts the thumbnail of a, shown at place, and says
// whether burk serve now holds it.
export function makeThumb(a: Asset, format: "glb" | "fbx", place: Node): Promise<boolean> {
  if (failed.has(a.id)) return Promise.resolve(false);
  let job = jobs.get(a.id);
  if (job === undefined) {
    let finish: Job["finish"] = () => undefined;
    const done = new Promise<boolean>((resolve) => (finish = resolve));
    job = { asset: a, format, places: [], done, finish };
    jobs.set(a.id, job);
    waiting.push(job);
  }
  job.places.push(place);
  // a tile's image may fail before the tile is in the page.
  queueMicrotask(next);
  return job.done;
}

function next(): void {
  while (running < AT_ONCE) {
    const job = waiting.shift();
    if (job === undefined) return;
    // scrolled away before its turn: asked again when its tile is drawn again.
    if (!job.places.some((p) => p.isConnected)) {
      end(job, false);
      continue;
    }
    running++;
    draw(job)
      .then(
        () => end(job, true),
        () => {
          failed.add(job.asset.id);
          end(job, false);
        },
      )
      .finally(() => {
        running--;
        next();
      });
  }
}

function end(job: Job, made: boolean): void {
  jobs.delete(job.asset.id);
  job.finish(made);
}

async function draw(job: Job): Promise<void> {
  const bundle = (await import(BUNDLE)) as typeof import("./viewer3d");
  const res = await fetch(`/raw/${encodeURIComponent(job.asset.id)}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const png = await bundle.snapshot(await res.arrayBuffer(), job.format);
  await putThumb(job.asset.id, { png: await base64Of(png) });
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]!);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
