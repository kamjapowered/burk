// grid_player.ts: the grid's player, which plays the selected audio slot on
// space: one <audio>, kept in the page so it plays on while the selection
// moves and the side's play turns to stop while it plays.
import type { Asset } from "./api";
import { h } from "./dom";

// GridPlayer is audio.player and its play.
export interface GridPlayer {
  readonly element: HTMLAudioElement;
  play(a: Asset): void; // plays a's sound, or stops it when it is the one playing
}

// createGridPlayer returns the player; playing hears the id of the asset
// whose sound plays, null for none, each time that changes; failed a play
// the browser refused.
export function createGridPlayer(playing: (id: string | null) => void, failed: (e: unknown) => void): GridPlayer {
  const element = h("audio", { class: "player", preload: "none" });
  const playingID = () => (element.paused ? null : decodeURIComponent((element.getAttribute("src") ?? "").replace(/^\/raw\//, "")));
  for (const type of ["play", "pause", "ended"]) element.addEventListener(type, () => playing(playingID()));
  return {
    element,
    play(a: Asset): void {
      const src = `/raw/${encodeURIComponent(a.id)}`;
      if (element.getAttribute("src") === src && !element.paused) {
        element.pause();
        element.currentTime = 0;
        return;
      }
      element.setAttribute("src", src);
      element.play().catch(failed);
    },
  };
}
