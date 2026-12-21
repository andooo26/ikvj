import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialState } from '../../shared/state';
import { YouTubePlayer, type PlayerDeps } from './youtube';

// The page and the engine, reduced to what decides whether output is on.
const h = vi.hoisted(() => ({ wc: null as unknown, output: true, settle: [] as (() => void)[] }));

vi.mock('../youtube/session', () => ({ playerSession: () => ({}) }));
vi.mock('./offscreen', () => ({
  VIEW_W: 960,
  VIEW_H: 540,
  OffscreenView: class {
    create = () => h.wc;
    contents = () => h.wc;
    destroy() {}
    setOutput(on: boolean) {
      h.output = on;
    }
  },
}));

const A = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
const B = 'https://www.youtube.com/watch?v=bbbbbbbbbbb';
const HOME = 'https://www.youtube.com/';

let wc: EventEmitter;
let player: YouTubePlayer;
const load = (url: string) => wc.emit('did-navigate', {}, url);
const inPage = (url: string) => wc.emit('did-navigate-in-page', {}, url, true);
/** Let every settleLayout still waiting finish. */
const settle = async () => {
  h.settle.splice(0).forEach((done) => done());
  await new Promise((r) => setTimeout(r));
};

beforeEach(() => {
  h.output = true;
  h.settle = [];
  wc = Object.assign(new EventEmitter(), {
    setAudioMuted() {},
    setWindowOpenHandler() {},
    loadURL: async () => {},
    mainFrame: {
      executeJavaScript: (code: string) =>
        code.includes('requestAnimationFrame')
          ? new Promise<void>((r) => h.settle.push(r))
          : Promise.resolve(),
    },
  });
  h.wc = wc;
  const store = { get: () => initialState(), subscribe: () => () => {}, dispatch() {} };
  player = new YouTubePlayer('A', { store, onStatus() {} } as unknown as PlayerDeps);
  player.start();
  return () => player.dispose();
});

describe('YouTubePlayer output', () => {
  it('is black until a loaded video page is collapsed', async () => {
    load(A);
    wc.emit('dom-ready');
    expect(h.output).toBe(false);
    await settle();
    expect(h.output).toBe(true);
  });

  it('comes on when YouTube rewrites the URL during the wait', async () => {
    load(A);
    wc.emit('dom-ready');
    inPage(`${A}&t=1`);
    expect(h.output).toBe(false);
    await settle();
    expect(h.output).toBe(true);
  });

  it('stays black when the URL is rewritten before the page is ready', async () => {
    load(A);
    inPage(`${A}&t=1`);
    await settle();
    expect(h.output).toBe(false);
    wc.emit('dom-ready');
    await settle();
    expect(h.output).toBe(true);
  });

  it('stays on from video to video', async () => {
    load(A);
    wc.emit('dom-ready');
    await settle();
    inPage(B);
    expect(h.output).toBe(true);
  });

  it('stays black when the user goes back to browsing during the wait', async () => {
    load(HOME);
    wc.emit('dom-ready');
    inPage(A);
    inPage(HOME);
    await settle();
    expect(h.output).toBe(false);
  });

  it('goes black when a page fails to load, but not when a load is cancelled', async () => {
    load(A);
    wc.emit('dom-ready');
    await settle();
    wc.emit('did-fail-provisional-load', {}, -3, 'ERR_ABORTED', B, true);
    expect(h.output).toBe(true);
    wc.emit('did-fail-provisional-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', 'https://x.invalid/', true);
    wc.emit('dom-ready'); // the error page's own
    await settle();
    expect(h.output).toBe(false);
  });

  it('is black on the Google sign-in page', async () => {
    load(A);
    wc.emit('dom-ready');
    await settle();
    load('https://accounts.google.com/v3/signin/identifier');
    expect(h.output).toBe(false);
  });
});
