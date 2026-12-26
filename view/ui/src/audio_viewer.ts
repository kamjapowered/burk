// audio_viewer.ts: a sound's viewer: its waveform, which is its timeline (a
// click or a drag on it seeks), over an <audio> without the browser's
// controls; play, loop, trim and the time are its controls.
import type { Asset } from "./api";
import { iconButton, pixelIcon } from "./components";
import { h } from "./dom";
import { DEFAULT_TRIM_DB, trimGroup, trimThreshold } from "./trim_default";
import type { Viewer, ViewerHooks } from "./viewer";
import { loopButton, playButton } from "./viewer_controls";
import { askRefusal, barsPath, loadPeaks, SoundRefused, tooLarge } from "./waveform";

// clockText is a moment of a sound as its controls write it: 0:01, 10:00.
export function clockText(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// audioViewer plays raw, or with trim pressed raw?trim=1&db=N; a sound that does not play says so to failed. the
// bars are a flat line until the sound is decoded, and stay so when it
// cannot be: it may still play.
export function audioViewer(a: Asset, raw: string, hooks: ViewerHooks): Viewer {
  let trimmed = hooks.trim?.on() ?? false;
  let db = hooks.trim?.db() ?? DEFAULT_TRIM_DB;
  const source = () => (trimmed ? `${raw}?trim=1&db=${db}` : raw);
  const audio = h("audio", { src: source(), preload: "metadata" });
  // loading is the peaks' fetch of the source now played.
  let loading = new AbortController();
  const wave = h("div", { class: "wave" });
  const played = h("div", { class: "played" });
  const progress = h("div", { class: "progress", role: "slider", "aria-label": "seek", "aria-valuemin": "0", "aria-valuenow": "0" }, wave, played);
  // the index's duration is the untrimmed sound's.
  const indexed = () => (trimmed ? 0 : (a.duration_ms ?? 0) / 1000);
  const length = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : indexed());
  const time = h("span", { class: "time" });
  const play = playButton(() => {
    // a pause before the sound starts cuts its play short: not an error.
    if (audio.paused) audio.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) hooks.failed?.(`the sound did not play: ${e instanceof Error ? e.message : String(e)}`);
    });
    else audio.pause();
    play.show(!audio.paused);
  });
  // a sound under a second is not 0:00 long.
  const say = (at: number, total: number) => time.replaceChildren(`${clockText(at)} / ${clockText(total > 0 ? Math.max(1, Math.round(total)) : 0)}`);
  const draw = () => {
    const total = length();
    const share = total > 0 ? Math.min(1, audio.currentTime / total) : 0;
    play.show(!audio.paused);
    played.style.width = `${share * 100}%`;
    wave.style.setProperty("--played", `${share * 100}%`);
    progress.setAttribute("aria-valuemax", String(Math.round(total)));
    progress.setAttribute("aria-valuenow", String(Math.round(audio.currentTime)));
    progress.setAttribute("aria-valuetext", clockText(audio.currentTime));
    say(audio.currentTime, total);
  };
  const root = h("div", { class: "viewer frame audio" }, progress, audio);
  let frame: number | null = null;
  const stop = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const tick = () => {
    frame = null;
    if (!root.isConnected || audio.paused || audio.ended) return;
    draw();
    frame = requestAnimationFrame(tick);
  };
  audio.addEventListener("play", () => {
    if (frame === null && !audio.paused && !audio.ended) frame = requestAnimationFrame(tick);
  });
  for (const type of ["pause", "ended", "emptied"]) audio.addEventListener(type, stop);
  say(0, indexed());
  for (const type of ["loadedmetadata", "play", "pause", "timeupdate", "seeking", "seeked", "ended", "emptied"]) audio.addEventListener(type, draw);

  const seek = (e: PointerEvent) => {
    const box = progress.getBoundingClientRect();
    if (box.width > 0) audio.currentTime = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * length();
  };
  progress.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    progress.setPointerCapture(e.pointerId);
    seek(e);
  });
  progress.addEventListener("pointermove", (e) => {
    if (progress.hasPointerCapture(e.pointerId)) seek(e);
  });

  // only a refusal to trim is news: an undecodable sound may still play.
  const refused = (signal: AbortSignal) => (e: unknown) => {
    if (!signal.aborted && trimmed && e instanceof SoundRefused) hooks.failed?.(e.message);
  };
  // the <audio> does not say why it failed: for a sound whose peaks are never
  // asked for, the server is asked.
  audio.addEventListener("error", () => {
    const { signal } = loading;
    if (trimmed && tooLarge(a.size)) askRefusal(source(), signal).catch(refused(signal));
  });

  let observer: ResizeObserver | null = null;
  const shape = () => {
    const { signal } = loading;
    // only the whole file's peaks are shared: the grid draws no trimmed sound.
    const whole = !trimmed;
    const cut = (peaks: number[]) => {
      observer = new ResizeObserver(() => {
        if (!signal.aborted) wave.style.clipPath = barsPath(peaks, wave.clientWidth, wave.clientHeight);
      });
      observer.observe(wave);
    };
    const known = whole ? hooks.waves?.peaks(a.id) : undefined;
    if (known !== undefined) return cut(known);
    loadPeaks(source(), a.size, signal).then((peaks) => {
      if (peaks === null || signal.aborted) return;
      if (whole) hooks.waves?.keep(a.id, peaks);
      cut(peaks);
    }).catch(refused(signal));
  };
  const drop = () => {
    loading.abort();
    observer?.disconnect();
    observer = null;
  };
  shape();

  const trim = iconButton("trim", "trim silence", pixelIcon("trim"), () => use(!trimmed));
  trim.setAttribute("aria-pressed", String(trimmed));
  const threshold = trimThreshold(db, (next) => use(trimmed, next));
  const use = (on: boolean, next = db) => {
    const previous = source();
    trimmed = on;
    db = next;
    threshold.value = String(db);
    trim.setAttribute("aria-pressed", String(on));
    if (previous === source()) return;
    drop();
    stop();
    audio.pause();
    audio.setAttribute("src", source());
    audio.currentTime = 0;
    wave.style.clipPath = "";
    draw();
    loading = new AbortController();
    shape();
  };
  const unwatch = hooks.trim?.watch(use);
  return {
    element: root,
    controls: h("div", { class: "viewer-controls audio-controls" }, play.element, loopButton(false, (on) => (audio.loop = on)), trimGroup(trim, threshold), time),
    leave(): void {
      unwatch?.();
      drop();
      stop();
      // an <audio> taken out of the page plays on.
      audio.pause();
    },
  };
}
