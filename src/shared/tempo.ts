// How fast a YouTube video plays: by hand, or matched to the app's BPM.

import type { YouTubeSource } from './state';
import { videoId } from './youtube';

export const MIN_RATE = 0.5;
export const MAX_RATE = 2;
/** Largest beat nudge, ms. */
export const MAX_NUDGE_MS = 1000;

/** What a newly opened video starts with; its BPM isn't known yet. */
export const FRESH_TEMPO = { bpm: null, rate: 1 } as const satisfies Partial<YouTubeSource>;

/**
 * The speed that brings `bpm` to `target`, counting half and double time as a
 * match: 174 against 87 plays at 1x, not 0.5x. Always within 1/√2..√2.
 */
export function matchRate(bpm: number, target: number): number {
  let rate = target / bpm;
  while (rate > Math.SQRT2) rate /= 2;
  while (rate < Math.SQRT1_2) rate *= 2;
  return rate;
}

/** The speed a source should play at right now. */
export function playbackRate(source: YouTubeSource, masterBpm: number): number {
  return source.sync && source.bpm !== null ? matchRate(source.bpm, masterBpm) : source.rate;
}

/** Whether going from one page to another means a different video. */
export function isNewVideo(from: string, to: string): boolean {
  const key = (url: string) => videoId(url) ?? url.replace(/[?#].*$/, '');
  return key(from) !== key(to);
}

/** Taps further apart than this start a new measurement. */
const TAP_RESET_MS = 2000;
/** Fewer taps than this are too rough to change the speed of what's on air. */
export const MIN_TAPS = 4;
const TAP_WINDOW = 16;

/**
 * Measures a video's own BPM from taps. Time is counted in the video's time,
 * so it stays right when the video isn't at 1x, or changes speed between taps.
 */
export class TapTempo {
  private beats: number[] = [];
  private last = 0;

  get count(): number {
    return this.beats.length;
  }

  reset(): void {
    this.beats = [];
  }

  /** `rate` is the speed the video has been playing at since the last tap. */
  tap(now: number, rate: number): number | null {
    const elapsed = now - this.last;
    this.last = now;
    const prev = this.beats.at(-1);
    if (prev === undefined || elapsed > TAP_RESET_MS) {
      this.beats = [0];
      return null;
    }
    this.beats.push(prev + elapsed * rate);
    if (this.beats.length > TAP_WINDOW) this.beats.shift();
    if (this.beats.length < MIN_TAPS) return null;
    return (60000 * (this.beats.length - 1)) / (this.beats.at(-1)! - this.beats[0]!);
  }
}
