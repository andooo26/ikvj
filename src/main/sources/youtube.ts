// One YouTube (or any URL) source: an offscreen page (see offscreen.ts) that
// the user clicks through from its preview; input is forwarded to the page.

import type { WebContents } from 'electron';
import type { Command, PointerInput } from '../../shared/commands';
import type { AppState, PlayerStatus, YouTubeSourceId } from '../../shared/state';
import { playbackRate } from '../../shared/tempo';
import { pageKind, type PageKind } from '../../shared/youtube';
import type { Store } from '../store';
import playerOnlyCss from '../youtube/player-only.css?raw';
import { inject, installGuest, nudge, readVideo, seekTo, setLoopTail, setQuality, setTempo, settleLayout, skipBy, togglePlay } from '../youtube/guest';
import { playerSession } from '../youtube/session';
import { OffscreenView, VIEW_H, VIEW_W, type ViewDeps } from './offscreen';

const STATUS_MS = 250;
/** Chromium's net error for a load that was cancelled. */
const ERR_ABORTED = -3;

/** Electron cursor types -> CSS cursors (anything else falls back to default). */
const CURSORS: Record<string, string> = {
  hand: 'pointer',
  ibeam: 'text',
  wait: 'wait',
  progress: 'progress',
  crosshair: 'crosshair',
  move: 'move',
  grab: 'grab',
  grabbing: 'grabbing',
  'not-allowed': 'not-allowed',
};

export interface PlayerDeps extends ViewDeps {
  store: Store;
  onStatus: (id: YouTubeSourceId, status: PlayerStatus) => void;
}

export class YouTubePlayer {
  private readonly view: OffscreenView;
  private page: PageKind = 'other';
  /** Bumped by every page change (not video to video), so a late settleLayout can't act on the next page. */
  private pageSeq = 0;
  private cursor = 'default';
  private statusTimer: NodeJS.Timeout | null = null;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly id: YouTubeSourceId,
    private readonly deps: PlayerDeps,
  ) {
    this.unsubscribe = deps.store.subscribe((next, prev) => this.onChange(next, prev));
    this.view = new OffscreenView(id, deps, {
      session: playerSession(),
      autoplayPolicy: 'no-user-gesture-required',
    });
  }

  start(): void {
    this.createWindow(this.deps.store.get());
    this.statusTimer = setInterval(() => void this.reportStatus(), STATUS_MS);
  }

  dispose(): void {
    this.unsubscribe();
    if (this.statusTimer) clearInterval(this.statusTimer);
    this.view.destroy();
  }

  command(cmd: Command): void {
    const wc = this.contents();
    if (!wc) return;
    switch (cmd.type) {
      case 'player/togglePlay':
        return this.run(inject(togglePlay));
      case 'player/seek':
        return this.run(inject(seekTo, cmd.time));
      case 'player/skip':
        return this.run(inject(skipBy, cmd.delta));
      case 'player/nudge':
        return this.run(inject(nudge, cmd.ms));
      case 'player/back':
        if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
        return;
      case 'player/reload':
        return wc.reload();
    }
  }

  input(ev: PointerInput): void {
    const wc = this.contents();
    if (!wc) return;
    this.view.boostPreview();
    const x = Math.round(ev.x * VIEW_W);
    const y = Math.round(ev.y * VIEW_H);
    const modifiers = ev.modifiers;
    switch (ev.kind) {
      case 'down':
      case 'up':
        wc.sendInputEvent({
          type: ev.kind === 'down' ? 'mouseDown' : 'mouseUp',
          x,
          y,
          button: ev.button,
          clickCount: Math.max(1, ev.clickCount),
          modifiers,
        });
        return;
      case 'move':
        wc.sendInputEvent({ type: 'mouseMove', x, y, modifiers });
        return;
      case 'wheel':
        // DOM deltas are "content moves down" positive; Chromium's are inverted.
        wc.sendInputEvent({
          type: 'mouseWheel',
          x,
          y,
          deltaX: -ev.deltaX,
          deltaY: -ev.deltaY,
          canScroll: true,
          modifiers,
        });
        return;
      case 'leave':
        wc.sendInputEvent({ type: 'mouseLeave', x, y, modifiers });
        return;
    }
  }

  private onChange(next: AppState, prev: AppState): void {
    if (next.settings !== prev.settings) {
      // The page is rendered at the output's pixel size; rebuild it.
      this.createWindow(next);
      return;
    }
    const src = next.sources[this.id];
    const was = prev.sources[this.id];
    const wc = this.contents();
    if (!wc) return;
    // Synced videos follow the clock, so this can change without the source.
    const rate = playbackRate(src, next.clock.bpm);
    if (rate !== playbackRate(was, prev.clock.bpm) || src.keepPitch !== was.keepPitch) {
      this.run(inject(setTempo, rate, src.keepPitch));
    }
    if (src === was) return;
    if (src.url !== was.url && src.url !== wc.getURL()) void wc.loadURL(src.url).catch(() => {});
    if (src.quality !== was.quality) this.run(inject(setQuality, src.quality));
    if (src.loopTail !== was.loopTail) this.run(inject(setLoopTail, src.loopTail));
    if (src.muted !== was.muted) wc.setAudioMuted(src.muted);
  }

  private createWindow(state: AppState): void {
    const wc = this.view.create(state);
    wc.setAudioMuted(state.sources[this.id].muted);
    wc.on('cursor-changed', (_e, type) => {
      this.cursor = CURSORS[type] ?? 'default';
    });
    // YouTube is a SPA: watch <-> browse happens through in-page navigation.
    wc.on('did-navigate', (_e, url) => this.onNavigated(url, true));
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => isMainFrame && this.onNavigated(url, false));
    // A load that fails outright (no such host, offline) shows a blank white page
    // without navigating: keep it off the output. Aborted = replaced by another.
    wc.on('did-fail-provisional-load', (_e, code, _desc, _url, isMainFrame) => {
      if (isMainFrame && code !== ERR_ABORTED) this.setPage('browse', true);
    });
    wc.on('dom-ready', () => {
      const now = this.deps.store.get();
      const src = now.sources[this.id];
      this.run(inject(setQuality, src.quality));
      this.run(inject(setTempo, playbackRate(src, now.clock.bpm), src.keepPitch));
      this.run(inject(setLoopTail, src.loopTail));
      this.run(inject(installGuest, playerOnlyCss));
      if (this.page === 'watch') this.showWhenClean();
    });
    // Links that want a new window open in this one instead.
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) void wc.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });

    const url = state.sources[this.id].url;
    this.setPage(url ? pageKind(url) : 'browse', true);
    if (url) void wc.loadURL(url).catch(() => {});
  }

  private contents(): WebContents | null {
    return this.view.contents();
  }

  /** `fresh` = a newly loaded document, which the guest isn't in yet. */
  private setPage(page: PageKind, fresh: boolean): void {
    // Video to video in the same document: it is collapsed already, or the wait
    // for that is still running and must stay valid, or it would stay black.
    if (!fresh && page === 'watch' && this.page === 'watch') return;
    this.page = page;
    this.pageSeq++;
    // YouTube's own UI must never reach the projector: black while browsing
    // or signing in, and on a watch page until it is collapsed to the video.
    if (page === 'watch') {
      this.view.setOutput(false);
      if (!fresh) this.showWhenClean(); // a fresh page does this on dom-ready
    } else {
      this.view.setOutput(page !== 'browse');
    }
  }

  private showWhenClean(): void {
    const seq = this.pageSeq;
    this.contents()
      ?.mainFrame.executeJavaScript(inject(settleLayout))
      .then(() => {
        if (seq === this.pageSeq) this.view.setOutput(true);
      })
      .catch(() => {}); // navigated away; the next page decides
  }

  private run(code: string): void {
    // The frame's own method: the WebContents one waits for the page to finish
    // loading, which on YouTube is long after it has started to show.
    this.contents()
      ?.mainFrame.executeJavaScript(code)
      .catch(() => {});
  }

  private onNavigated(url: string, fresh: boolean): void {
    this.setPage(pageKind(url), fresh);
    if (/^https?:/.test(url)) {
      this.deps.store.dispatch({ type: 'youtube/navigated', source: this.id, url });
    }
  }

  private async reportStatus(): Promise<void> {
    const wc = this.contents();
    if (!wc) return;
    let video: PlayerStatus['video'] = null;
    if (this.page !== 'browse') {
      video = (await wc.executeJavaScript(inject(readVideo)).catch(() => null)) as PlayerStatus['video'];
    }
    this.deps.onStatus(this.id, {
      url: wc.getURL(),
      title: wc.getTitle(),
      page: this.page,
      loading: wc.isLoading(),
      canGoBack: wc.navigationHistory.canGoBack(),
      cursor: this.cursor,
      video,
    });
  }
}
