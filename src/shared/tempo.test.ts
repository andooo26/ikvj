import { describe, expect, it } from 'vitest';
import { reduce } from './reducer';
import { initialState, type AppState } from './state';
import { isNewVideo, matchRate, playbackRate, TapTempo } from './tempo';

const WATCH = 'https://www.youtube.com/watch?v=';

describe('matchRate', () => {
  it.each([
    [128, 132, 132 / 128],
    [174, 87, 1],
    [87, 174, 1],
    [140, 72, 144 / 140],
    [40, 240, 0.75],
  ])('%d BPM against %d plays at %d', (bpm, target, rate) => {
    expect(matchRate(bpm, target)).toBeCloseTo(rate, 10);
  });
});

describe('playbackRate', () => {
  const src = { ...initialState().sources.A, rate: 1.2 };
  it('follows the master BPM only when synced and the BPM is known', () => {
    expect(playbackRate({ ...src, bpm: 120, sync: true }, 126)).toBeCloseTo(1.05);
    expect(playbackRate({ ...src, bpm: 120, sync: false }, 126)).toBe(1.2);
    expect(playbackRate({ ...src, bpm: null, sync: true }, 126)).toBe(1.2);
  });
});

describe('isNewVideo', () => {
  it('ignores everything but the video id', () => {
    expect(isNewVideo(`${WATCH}aqz-KE-bpKQ`, `${WATCH}aqz-KE-bpKQ&list=x&t=3`)).toBe(false);
    expect(isNewVideo(`${WATCH}aqz-KE-bpKQ`, `${WATCH}jNQXAC9IVRw`)).toBe(true);
    expect(isNewVideo('https://example.com/a#1', 'https://example.com/a#2')).toBe(false);
  });
});

describe('TapTempo', () => {
  it('needs a few taps, then reports the BPM', () => {
    const t = new TapTempo();
    expect([0, 500, 1000].map((ms) => t.tap(ms, 1))).toEqual([null, null, null]);
    expect(t.tap(1500, 1)).toBeCloseTo(120);
  });

  it('divides out the playback speed, even when it changes mid-tap', () => {
    const t = new TapTempo();
    t.tap(0, 1); // a 120 BPM video: a beat every 500 ms of its own time
    t.tap(500, 1);
    t.tap(900, 1.25);
    expect(t.tap(1300, 1.25)).toBeCloseTo(120);
  });

  it('starts over after a pause', () => {
    const t = new TapTempo();
    for (const ms of [0, 500, 1000, 1500]) t.tap(ms, 1);
    expect(t.tap(9000, 1)).toBeNull();
    expect(t.count).toBe(1);
  });
});

describe('tempo actions', () => {
  const run = (s: AppState, ...actions: Parameters<typeof reduce>[1][]) =>
    actions.reduce((acc, a) => reduce(acc, a, 0), s);
  const playing = run(
    initialState(),
    { type: 'youtube/navigated', source: 'A', url: `${WATCH}aqz-KE-bpKQ` },
    { type: 'youtube/setBpm', source: 'A', bpm: 120 },
    { type: 'youtube/setSync', source: 'A', on: true },
  );

  it('turning sync off goes back to normal speed', () => {
    const s = run(playing, { type: 'youtube/setSync', source: 'A', on: false });
    expect(playbackRate(s.sources.A, 126)).toBe(1);
  });

  it('a hand on the speed takes over from sync', () => {
    const s = run(playing, { type: 'youtube/setRate', source: 'A', rate: 0.8 });
    expect(s.sources.A).toMatchObject({ sync: false, rate: 0.8, bpm: 120 });
  });

  it('forgets the BPM on another video, but not on the same one', () => {
    const same = run(playing, { type: 'youtube/navigated', source: 'A', url: `${WATCH}aqz-KE-bpKQ&t=9` });
    expect(same.sources.A.bpm).toBe(120);
    const other = run(playing, { type: 'youtube/navigated', source: 'A', url: `${WATCH}jNQXAC9IVRw` });
    expect(other.sources.A).toMatchObject({ bpm: null, rate: 1, sync: true });
  });
});
