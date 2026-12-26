import { putThumb, type Asset } from "./api";
import type { ModelFormat } from "./model_load";
import { BUNDLE } from "./model_viewer";

const MAX_THUMB_BYTES = 32 * 1024 * 1024;
interface Job {
  asset: Asset;
  format: ModelFormat;
  places: Node[];
  done: Promise<boolean>;
  finish: (made: boolean) => void;
  controller: AbortController;
}
export interface ThumbQueue {
  make(a: Asset, format: ModelFormat, place: Node): Promise<boolean>;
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
  const jobs = new Map<string, Job>();
  const waiting: Job[] = [];
  const failed = new Set<string>();
  let active: Job | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const connected = (job: Job) => job.places.some((p) => p.isConnected);
  const alive = (job: Job) => connected(job) && !job.controller.signal.aborted;
  const prune = () => { if (active !== null && !connected(active)) active.controller.abort(); };
  function end(job: Job, made: boolean): void {
    if (jobs.get(job.asset.id) === job) jobs.delete(job.asset.id);
    job.finish(made);
  }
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
    let job: Job | undefined;
    while ((job = waiting.pop()) !== undefined && !alive(job)) end(job, false);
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
