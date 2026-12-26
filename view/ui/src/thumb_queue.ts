// thumb_queue.ts: makes missing model thumbnails for the grid (decisions/0032).
// One render at a time settles after scrolling; detached fetches are aborted,
// and files over 32 MiB are left to the full viewer.
import { putThumb, type Asset } from "./api";
import type { ModelFormat } from "./model_load";
import { BUNDLE } from "./model_viewer";

const MAX_THUMB_BYTES = 32 * 1024 * 1024;

interface Job {
  asset: Asset;
  format: ModelFormat;
  places: Node[]; // who waits: with none left in the page, it is not drawn
  done: Promise<boolean>;
  finish: (made: boolean) => void;
  controller: AbortController;
}

// ThumbQueue is the app's one maker of model thumbnails.
export interface ThumbQueue {
  // make draws and puts the thumbnail of a, shown at place, and says whether
  // burk serve now holds it.
  make(a: Asset, format: ModelFormat, place: Node): Promise<boolean>;
  // keep puts png, already drawn, as the thumbnail of the model with id.
  keep(id: string, png: Blob): Promise<void>;
}

type Snapshot = (data: ArrayBuffer, format: ModelFormat) => Promise<Blob>;
interface Options {
  delay?: number;
  load?: () => Promise<{ snapshot: Snapshot }>;
  fetch?: typeof fetch;
  keep?: (id: string, png: Blob) => Promise<void>;
}

export function createThumbQueue(options: Options = {}): ThumbQueue {
  const jobs = new Map<string, Job>(); // waiting or being drawn, by id
  const waiting: Job[] = [];
  // failed are the models that gave no thumbnail: not tried again until reload.
  const failed = new Set<string>();
  let active: Job | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const connected = (job: Job) => job.places.some((p) => p.isConnected);
  const alive = (job: Job) => connected(job) && !job.controller.signal.aborted;
  // Places are often text nodes, so use their tile face to measure visibility.
  const visible = (job: Job) => job.places.some((place) => {
    if (!place.isConnected || typeof window === "undefined") return false;
    const element = place.nodeType === 1 ? place as Element : place.parentElement;
    if (element === null || typeof element?.getBoundingClientRect !== "function") return false;
    const rect = element.getBoundingClientRect();
    const grid = element.closest?.(".grid")?.getBoundingClientRect();
    return rect.bottom > Math.max(0, grid?.top ?? 0) && rect.right > Math.max(0, grid?.left ?? 0)
      && rect.top < Math.min(window.innerHeight, grid?.bottom ?? window.innerHeight)
      && rect.left < Math.min(window.innerWidth, grid?.right ?? window.innerWidth);
  });
  const prune = () => { if (active !== null && !connected(active)) active.controller.abort(); };
  function end(job: Job, made: boolean): void {
    if (jobs.get(job.asset.id) === job) jobs.delete(job.asset.id);
    job.finish(made);
  }
  // Defer starting work until scroll bursts settle (and tiles finish mounting).
  function schedule(): void {
    clearTimeout(timer);
    timer = setTimeout(next, options.delay ?? 120);
  }
  function make(a: Asset, format: ModelFormat, place: Node): Promise<boolean> {
    if (a.size > MAX_THUMB_BYTES || failed.has(a.id)) return Promise.resolve(false);
    prune();
    let job = jobs.get(a.id);
    if (job?.controller.signal.aborted) job = undefined;
    if (job === undefined) {
      let finish: Job["finish"] = () => undefined;
      const done = new Promise<boolean>((resolve) => (finish = resolve));
      job = { asset: a, format, places: [], done, finish, controller: new AbortController() };
      jobs.set(a.id, job);
      waiting.push(job);
    } else {
      const index = waiting.indexOf(job);
      if (index >= 0) { waiting.splice(index, 1); waiting.push(job); }
    }
    job.places.push(place);
    schedule();
    return job.done;
  }
  function next(): void {
    if (active !== null) return;
    for (let i = waiting.length - 1; i >= 0; i--) {
      if (!alive(waiting[i]!)) end(waiting.splice(i, 1)[0]!, false);
    }
    let index = waiting.length - 1;
    while (index >= 0 && !visible(waiting[index]!)) index--;
    if (index < 0) index = waiting.length - 1;
    const job = waiting.splice(index, 1)[0];
    if (job === undefined) return;
    active = job;
    const current = job;
    const check = setInterval(prune, 120);
    draw(current).then((made) => end(current, made), () => {
      if (alive(current)) failed.add(current.asset.id);
      end(current, false);
    }).finally(() => { clearInterval(check); active = null; schedule(); });
  }
  async function draw(job: Job): Promise<boolean> {
    const bundle = await (options.load ?? (() => import(BUNDLE) as Promise<typeof import("./viewer3d")>))();
    if (!alive(job)) return false;
    const res = await (options.fetch ?? fetch)(`/raw/${encodeURIComponent(job.asset.id)}`, { signal: job.controller.signal });
    if (!alive(job)) return false;
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const data = await res.arrayBuffer();
    if (!alive(job)) return false;
    const png = await bundle.snapshot(data, job.format);
    if (!alive(job)) return false;
    await keep(job.asset.id, png);
    return true;
  }
  async function keep(id: string, png: Blob): Promise<void> {
    if (options.keep !== undefined) return options.keep(id, png);
    await putThumb(id, { png: await base64Of(png) });
  }
  return { make, keep };
}
function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]!);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
