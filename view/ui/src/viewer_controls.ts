// viewer_controls.ts: what a sound's and a model's controls share: play,
// which says pause while it plays, and loop, pressed while on.
import { iconButton, pixelIcon } from "./components";

// Play is button.play and what redraws it.
export interface Play {
  readonly element: HTMLButtonElement;
  show(playing: boolean): void;
}

export function playButton(run: () => void): Play {
  const element = iconButton("play", "play", pixelIcon("play"), run);
  return {
    element,
    show(playing: boolean): void {
      const name = playing ? "pause" : "play";
      if (element.getAttribute("aria-label") === name) return;
      element.setAttribute("aria-label", name);
      element.title = name;
      element.replaceChildren(pixelIcon(name));
    },
  };
}

// loopButton is button.loop, on at first; turned gets each change.
export function loopButton(on: boolean, turned: (on: boolean) => void): HTMLButtonElement {
  const element = iconButton("loop", "loop", pixelIcon("loop"), () => {
    on = !on;
    element.setAttribute("aria-pressed", String(on));
    turned(on);
  });
  element.setAttribute("aria-pressed", String(on));
  return element;
}
