import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { videoViewer } from "./video_viewer";
import { previewed, viewerOf } from "./viewer";
import { classes, elements, fake, fakeDocument, fire } from "../testdata/fake_document";

const asset: Asset = { id: "film", kind: "video", pack: "assets/pack.zip", path: "preview.webm", size: 863 };

beforeEach(() => {
  Reflect.set(globalThis, "document", {
    ...fakeDocument,
    createElement(tag: string) {
      const el = fakeDocument.createElement(tag);
      if (tag === "video") {
        Object.assign(el, {
          paused: true, ended: false, loop: false, duration: NaN, currentTime: 0,
          play() {
            Reflect.set(el, "paused", false);
            fire(el, "play");
            return Promise.resolve();
          },
          pause() {
            Reflect.set(el, "paused", true);
            fire(el, "pause");
          },
        });
      }
      return el;
    },
  });
  Reflect.set(globalThis, "requestAnimationFrame", () => 1);
  Reflect.set(globalThis, "cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  for (const key of ["document", "requestAnimationFrame", "cancelAnimationFrame"]) Reflect.deleteProperty(globalThis, key);
});

test("video assets dispatch to a metadata-only inline player without native controls", () => {
  expect(previewed(asset)).toBe(true);
  const viewer = viewerOf(asset, {});
  const root = fake(viewer.element);
  expect(["viewer", "frame", "video"].every((name) => classes(root).includes(name))).toBe(true);
  const video = elements(root).find((el) => el.tagName === "video")!;
  expect(video !== undefined).toBe(true);
  expect(video.getAttribute("src")).toBe("/raw/film");
  expect(video.getAttribute("preload")).toBe("metadata");
  expect(video.getAttribute("playsinline")).not.toBeNull();
  expect(video.getAttribute("controls")).toBeNull();
  viewer.leave();
});

test("the custom video toolbar plays, pauses, loops, writes time and stops on leave", () => {
  const viewer = videoViewer(asset, "/raw/film", {});
  const video = elements(fake(viewer.element)).find((el) => el.tagName === "video")!;
  expect(video !== undefined).toBe(true);
  expect(viewer.controls).not.toBeNull();
  const toolbar = fake(viewer.controls);
  expect(classes(toolbar).includes("viewer-controls")).toBe(true);
  const controls = elements(toolbar);
  const play = controls.find((el) => classes(el).includes("play"))!;
  const loop = controls.find((el) => classes(el).includes("loop"))!;
  const time = controls.find((el) => classes(el).includes("time"))!;
  expect(play.getAttribute("aria-label")).toBe("play");
  expect(time.textContent).toBe("0:00 / 0:00");
  Reflect.set(video, "duration", 4);
  fire(video, "loadedmetadata");
  expect(time.textContent).toBe("0:00 / 0:04");
  fire(play, "click");
  expect(Reflect.get(video, "paused")).toBe(false);
  expect(play.getAttribute("aria-label")).toBe("pause");
  Reflect.set(video, "currentTime", 2);
  fire(video, "timeupdate");
  expect(time.textContent).toBe("0:02 / 0:04");
  const wasLooping = Reflect.get(video, "loop");
  fire(loop, "click");
  expect(Reflect.get(video, "loop")).toBe(!wasLooping);
  expect(loop.getAttribute("aria-pressed")).toBe(String(!wasLooping));
  fire(play, "click");
  expect(Reflect.get(video, "paused")).toBe(true);
  expect(play.getAttribute("aria-label")).toBe("play");
  fire(play, "click");
  viewer.leave();
  expect(Reflect.get(video, "paused")).toBe(true);
});
