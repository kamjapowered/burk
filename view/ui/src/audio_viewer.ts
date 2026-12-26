// audio_viewer.ts: a sound's viewer: its waveform, which is its timeline (a
// click or a drag on it seeks), over an <audio> without the browser's
// controls; play, loop, trim and the time are its controls.
import type { Asset } from "./api";
import { iconButton, pixelIcon } from "./components";
import { h } from "./dom";
import type { Viewer, ViewerHooks } from "./viewer";
import { loopButton, playButton } from "./viewer_controls";
import { barsPath, loadPeaks } from "./waveform";

// clockText is a moment of a sound as its controls write it: 0:01, 10:00.
export function clockText(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// audioViewer plays raw; a sound that does not play says so to failed. the
// bars are a flat line until the sound is decoded, and stay so when it
// cannot be: it may still play.
export function audioViewer(a: Asset, raw: string, hooks: ViewerHooks): Viewer {
  const audio = h("audio", { src: raw, preload: "metadata" });
  const left = new AbortController();
  const wave = h("div", { class: "wave" });
  const played = h("div", { class: "played" });
  const progress = h("div", { class: "progress", role: "slider", "aria-label": "seek", "aria-valuemin": "0", "aria-valuenow": "0" }, wave, played);
  const length = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (a.duration_ms ?? 0) / 1000);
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
  say(0, (a.duration_ms ?? 0) / 1000);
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

  let observer: ResizeObserver | null = null;
  loadPeaks(raw, a.size, left.signal).then((peaks) => {
    if (peaks === null || left.signal.aborted) return;
    observer = new ResizeObserver(() => {
      wave.style.clipPath = barsPath(peaks, wave.clientWidth, wave.clientHeight);
    });
    observer.observe(wave);
  }).catch(() => undefined);

  const trim = iconButton("trim", "trim silence", pixelIcon("trim"), () => undefined);
  trim.setAttribute("disabled", "");
  return {
    element: root,
    controls: h("div", { class: "viewer-controls" }, play.element, loopButton(false, (on) => (audio.loop = on)), trim, time),
    leave(): void {
      left.abort();
      observer?.disconnect();
      stop();
      // an <audio> taken out of the page plays on.
      audio.pause();
    },
  };
}
