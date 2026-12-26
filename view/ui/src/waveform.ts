// waveform.ts: a sound's shape as pixel bars: its peaks, read by decoding
// the file in the browser, and the clip-path that cuts the bars out of a box.

// RATE is the sample rate a sound is decoded at: the least a browser must
// take, so a long one stays small. DECODE_MAX is the largest file decoded.
const RATE = 8000;
const DECODE_MAX = 48 * 1024 * 1024;
// PEAKS is how many peaks are kept of a sound, however long.
const PEAKS = 1024;

// a bar's width, the gap after it, and the step its height grows by, in px.
const BAR = 4;
const GAP = 2;

// SoundRefused is the server refusing a sound, in its own words.
export class SoundRefused extends Error {}

// refusal is a non-ok answer's error body, or else its status.
async function refusal(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `${res.status} ${res.statusText}`;
}

// tooLarge says a sound of size bytes is not decoded: loadPeaks never asks
// for it, so it hears no refusal.
export const tooLarge = (size: number) => size > DECODE_MAX;

// askRefusal fails with SoundRefused when the server refuses the sound at url.
export async function askRefusal(url: string, signal: AbortSignal): Promise<void> {
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok) throw new SoundRefused(await refusal(res));
  await res.body?.cancel();
}

// loadPeaks is the peaks of the sound of size bytes at raw, 0 to 1, the
// loudest 1; null for one too large to decode.
export async function loadPeaks(raw: string, size: number, signal: AbortSignal): Promise<number[] | null> {
  if (tooLarge(size)) return null;
  // the <audio> is reading the same url: no-store keeps the two apart.
  const res = await fetch(raw, { signal, cache: "no-store" });
  if (!res.ok) throw new SoundRefused(await refusal(res));
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await res.arrayBuffer());
  return peaksOf(sound.getChannelData(0), PEAKS);
}

// peaksOf is the loudest of each of count equal parts of samples, scaled so
// the loudest of all is 1; silence is all 0.
export function peaksOf(samples: ArrayLike<number>, count: number): number[] {
  const peaks = new Array<number>(count).fill(0);
  for (let i = 0; i < samples.length; i++) {
    const part = Math.floor((i * count) / samples.length);
    peaks[part] = Math.max(peaks[part]!, Math.abs(samples[i]!));
  }
  const top = peaks.reduce((a, b) => Math.max(a, b), 0);
  return top === 0 ? peaks : peaks.map((p) => p / top);
}

// barsPath is the clip-path of peaks drawn in a box of width × height: a bar
// every BAR + GAP px about the middle, its height a whole number of steps.
export function barsPath(peaks: number[], width: number, height: number): string {
  const bars = Math.max(1, Math.floor((width + GAP) / (BAR + GAP)));
  let d = "";
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i * peaks.length) / bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / bars));
    const peak = peaks.slice(from, to).reduce((a, b) => Math.max(a, b), 0);
    const tall = Math.max(BAR, Math.round((peak * height) / (2 * BAR)) * 2 * BAR);
    d += `M${i * (BAR + GAP)} ${Math.round((height - tall) / 2)}h${BAR}v${tall}h-${BAR}z`;
  }
  return `path("${d}")`;
}
