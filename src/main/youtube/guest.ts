/// <reference lib="dom" />
// Code that runs inside the YouTube page. Each function is injected with
// `inject(fn, arg)`, i.e. as its source text, so it must be self-contained:
// no imports, no references to anything outside its own body.

/** The subset of YouTube's #movie_player API we use. */
interface MoviePlayer extends HTMLElement {
  getAvailableQualityLevels?(): string[];
  setPlaybackQualityRange?(min: string, max: string): void;
  setPlaybackQuality?(q: string): void;
  setOption?(module: string, option: string, value: unknown): void;
  unloadModule?(module: string): void;
  getVideoData?(): { isLive?: boolean } | undefined;
}

type GuestWindow = Window & {
  __ikvjInstalled?: boolean;
  __ikvjQuality?: string;
  __ikvjTempo?: { rate: number; keepPitch: boolean };
  /** A nudge in progress: `rate` is in force until `until` (performance.now). */
  __ikvjBend?: { rate: number; sign: number; until: number; timer: number };
  __ikvjApplyTempo?: () => void;
  __ikvjLoopTail?: boolean;
  __ikvjEnsureLayout?: () => void;
};

/**
 * Installed once per document. Every 400ms it re-asserts what YouTube keeps
 * undoing: the video-only layout (only on watch pages, so browsing keeps the
 * full UI), skipping ads, captions off, the target quality, the playback
 * speed, and the video staying paused while browsing.
 */
export function installGuest(css: string): void {
  const w = window as GuestWindow;
  if (w.__ikvjInstalled) return;
  w.__ikvjInstalled = true;

  const QUALITY_ORDER = ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  const isWatch = () => /youtube\.com\/(watch|shorts\/|live\/)|youtu\.be\//.test(location.href);

  const ensureLayout = () => {
    let el = document.getElementById('__ikvj_player_only');
    if (!isWatch()) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement('style');
      el.id = '__ikvj_player_only';
      el.textContent = css;
    }
    // Keep it last in <head> so it wins the cascade; YouTube rebuilds the DOM.
    const head = document.head ?? document.documentElement;
    if (el.parentNode !== head || head.lastChild !== el) head.appendChild(el);
  };

  w.__ikvjEnsureLayout = ensureLayout;

  const handleAds = () => {
    const skip = document.querySelector<HTMLElement>(
      '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button',
    );
    skip?.click();
    if (document.querySelector('.ad-showing, .ytp-ad-player-overlay')) {
      const v = document.querySelector('video');
      if (v && Number.isFinite(v.duration) && v.duration > 0) v.currentTime = v.duration;
    }
    document.querySelector<HTMLElement>('#dismiss-button button, .ytp-ad-overlay-close-button')?.click();
  };

  const enforcePlayer = () => {
    const p = document.getElementById('movie_player') as MoviePlayer | null;
    if (!p) return;
    try {
      p.setOption?.('captions', 'track', {});
      p.unloadModule?.('captions');
    } catch {
      /* captions module not loaded yet */
    }
    const target = w.__ikvjQuality ?? 'highest';
    const levels = p.getAvailableQualityLevels?.() ?? []; // best first, no 'auto'
    if (target === 'auto' || levels.length === 0) return;
    let pick: string | undefined;
    if (target === 'highest') {
      pick = levels[0];
    } else {
      // Best available at or below the target, else the lowest there is.
      const ti = QUALITY_ORDER.indexOf(target);
      pick = levels.find((l) => QUALITY_ORDER.indexOf(l) >= ti) ?? levels[levels.length - 1];
    }
    if (!pick) return;
    p.setPlaybackQualityRange?.(pick, pick);
    p.setPlaybackQuality?.(pick);
  };

  // Set on the element rather than through YouTube's API, which only takes
  // coarse steps. Any page but YouTube's own browsing pages has a say-so.
  const applyTempo = () => {
    const tempo = w.__ikvjTempo;
    if (!tempo || (!isWatch() && /(^|\.)youtube\.com$/.test(location.hostname))) return;
    const v = document.querySelector<HTMLVideoElement>('#movie_player video') ?? document.querySelector('video');
    if (!v) return;
    const rate = w.__ikvjBend?.rate ?? tempo.rate;
    if (v.preservesPitch !== tempo.keepPitch) v.preservesPitch = tempo.keepPitch;
    if (v.playbackRate !== rate) v.playbackRate = rate;
  };
  w.__ikvjApplyTempo = applyTempo;

  // Off a watch page the output is black, so a video still playing (YouTube's
  // miniplayer) would only be heard. Re-asserted because YouTube resumes it.
  const pauseMain = () => {
    const v = document.querySelector<HTMLVideoElement>('#movie_player video');
    if (v && !v.paused) v.pause();
  };

  // In the last second, go 30 s back (or to the start of a shorter video), so
  // the video never ends and YouTube never moves on to one nobody picked.
  const loopTail = () => {
    if (!w.__ikvjLoopTail || !isWatch()) return;
    // An ad has to end, and a live stream is always at its end.
    if (document.querySelector('.ad-showing, .ytp-ad-player-overlay')) return;
    const p = document.getElementById('movie_player') as MoviePlayer | null;
    if (p?.getVideoData?.()?.isLive) return;
    const v = p?.querySelector('video') ?? document.querySelector('video');
    if (!v || !Number.isFinite(v.duration) || v.duration <= 1) return;
    if ((v.paused && !v.ended) || v.currentTime < v.duration - 1) return;
    const ended = v.ended;
    v.currentTime = Math.max(0, v.currentTime - 30);
    if (ended) void v.play().catch(() => {});
  };

  const tick = () => {
    try {
      ensureLayout();
      applyTempo();
      if (isWatch()) {
        handleAds();
        enforcePlayer();
      } else {
        pauseMain();
      }
    } catch {
      /* never let one bad tick stop the loop */
    }
  };
  tick();
  setInterval(tick, 400);
  setInterval(loopTail, 100); // often enough to catch the last second at any speed
}

/**
 * Hide everything but the video now rather than on the next tick, and resolve
 * once that is what gets painted. Frames already on their way out still show
 * the old page, for around 0.1 s on a heavy one, so leave them time to pass.
 */
export function settleLayout(): Promise<void> {
  (window as GuestWindow).__ikvjEnsureLayout?.();
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 250)));
}

export function setQuality(quality: string): void {
  (window as GuestWindow).__ikvjQuality = quality;
}

export function setLoopTail(on: boolean): void {
  (window as GuestWindow).__ikvjLoopTail = on;
}

export function setTempo(rate: number, keepPitch: boolean): void {
  const w = window as GuestWindow;
  w.__ikvjTempo = { rate, keepPitch };
  // A bend was relative to the old speed; drop what is left of it.
  if (w.__ikvjBend) clearTimeout(w.__ikvjBend.timer);
  w.__ikvjBend = undefined;
  w.__ikvjApplyTempo?.();
}

/**
 * Shift playback by `ms` (+ = ahead) by running 10% fast or slow for a moment,
 * like a DJ's pitch bend: a seek would make the picture and sound hiccup.
 * Nudges made while one is running add up.
 */
export function nudge(ms: number): void {
  const BEND = 0.1;
  const w = window as GuestWindow;
  const v = document.querySelector<HTMLVideoElement>('#movie_player video') ?? document.querySelector('video');
  if (!v) return;
  const base = w.__ikvjTempo?.rate ?? 1;
  if (v.paused) {
    v.currentTime = Math.max(0, v.currentTime + (ms / 1000) * base);
    return;
  }
  const now = performance.now();
  const running = w.__ikvjBend;
  if (running) clearTimeout(running.timer);
  const left = running ? Math.max(0, running.until - now) * running.sign * BEND : 0;
  const total = left + ms;
  const duration = Math.abs(total) / BEND;
  const sign = Math.sign(total);
  const end = () => {
    w.__ikvjBend = undefined;
    w.__ikvjApplyTempo?.();
  };
  w.__ikvjBend = {
    rate: base * (1 + sign * BEND),
    sign,
    until: now + duration,
    timer: window.setTimeout(end, duration),
  };
  w.__ikvjApplyTempo?.();
}

/** Transport state for the UI, or null when there is no sized video yet. */
export function readVideo(): {
  time: number;
  duration: number;
  paused: boolean;
  height: number;
  maxHeight: number;
} | null {
  const v = document.querySelector('video');
  if (!v || !v.videoHeight) return null;
  const HEIGHTS: Record<string, number> = {
    highres: 4320, hd2160: 2160, hd1440: 1440, hd1080: 1080, hd720: 720,
    large: 480, medium: 360, small: 240, tiny: 144,
  };
  const p = document.getElementById('movie_player') as MoviePlayer | null;
  const levels = p?.getAvailableQualityLevels?.() ?? [];
  return {
    time: v.currentTime,
    duration: Number.isFinite(v.duration) ? v.duration : 0,
    paused: v.paused,
    height: v.videoHeight,
    maxHeight: Math.max(0, ...levels.map((l) => HEIGHTS[l] ?? 0)),
  };
}

export function togglePlay(): void {
  const v = document.querySelector('video');
  if (v) void (v.paused ? v.play() : v.pause());
}

export function seekTo(time: number): void {
  const v = document.querySelector('video');
  if (v) v.currentTime = time;
}

export function skipBy(delta: number): void {
  const v = document.querySelector('video');
  if (!v) return;
  const end = Number.isFinite(v.duration) ? v.duration : Infinity;
  v.currentTime = Math.min(Math.max(v.currentTime + delta, 0), end);
}

/** Source text to run `fn(arg)` in the page via executeJavaScript. */
export function inject<A extends unknown[]>(fn: (...args: A) => unknown, ...args: A): string {
  return `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`;
}
