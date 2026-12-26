// video_viewer.ts: inline video with the shared viewer controls.
import type { Asset } from "./api";
import { clockText } from "./audio_viewer";
import { h } from "./dom";
import type { Viewer, ViewerHooks } from "./viewer";
import { loopButton, playButton } from "./viewer_controls";

export function videoViewer(a: Asset, raw: string, hooks: ViewerHooks): Viewer {
  const video = h("video", { src: raw, preload: "metadata", playsinline: "" });
  const element = h("div", { class: "viewer frame video" }, video);
  const time = h("span", { class: "time" });
  let left = false;
  const play = playButton(() => {
    if (video.paused) {
      video.play().catch((e: unknown) => {
        if (!left && !(e instanceof DOMException && e.name === "AbortError")) {
          hooks.failed?.(`the video ${a.path} did not play: ${e instanceof Error ? e.message : String(e)}`);
        }
      });
    } else video.pause();
    draw();
  });
  const draw = () => {
    play.show(!video.paused && !video.ended);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    time.replaceChildren(`${clockText(video.currentTime)} / ${clockText(duration)}`);
  };
  draw();
  for (const type of ["loadedmetadata", "durationchange", "timeupdate", "play", "pause", "ended"]) {
    video.addEventListener(type, draw);
  }
  video.addEventListener("error", () => {
    if (!left) hooks.failed?.(`the video ${a.path} did not load`);
  });
  return {
    element,
    controls: h("div", { class: "viewer-controls" }, play.element, loopButton(false, (on) => { video.loop = on; }), time),
    leave(): void {
      left = true;
      video.pause();
    },
  };
}
