// viewer_controls.ts: what a sound's and a model's controls share: play,
// which says pause while it plays, and loop, pressed while on.
import { button, iconButton, pixelIcon } from "./components";

// Play is button.play and what redraws it.
export interface Play {
  readonly element: HTMLButtonElement;
  show(playing: boolean): void;
}

export function playButton(run: () => void): Play {
  const element = button("play", "play", run);
  return {
    element,
    show(playing: boolean): void {
      const text = playing ? "pause" : "play";
      if (element.textContent !== text) element.textContent = text;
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
