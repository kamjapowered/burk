// trim_default.ts: the saved strip_audio_silence, as the previews and the
// bag read it. it may arrive after they are drawn, so they watch it.

// TrimDefault is the saved default and who is told when it changes.
export interface TrimDefault {
  on(): boolean;
  set(on: boolean): void;
  watch(changed: (on: boolean) => void): () => void; // returns what unwatches
}

export function createTrimDefault(): TrimDefault {
  let value = false;
  const watchers = new Set<(on: boolean) => void>();
  return {
    on: () => value,
    set(on: boolean): void {
      if (on === value) return;
      value = on;
      for (const changed of watchers) changed(on);
    },
    watch(changed) {
      watchers.add(changed);
      return () => void watchers.delete(changed);
    },
  };
}
