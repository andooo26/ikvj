// Pure state transitions. Actions are already validated (see actions.ts), so
// this only encodes what each one means. `now` (ms, wall clock) is passed in
// rather than read, so fades stay testable.

import type { Action } from './actions';
import { liveOpacity } from './mixer';
import type { AppState, GenSource, GenSourceId, YouTubeSource, YouTubeSourceId } from './state';
import { FRESH_TEMPO, isNewVideo } from './tempo';
import { searchUrl, YOUTUBE_HOME } from './youtube';

function patchYouTube(state: AppState, id: YouTubeSourceId, patch: Partial<YouTubeSource>): AppState {
  return { ...state, sources: { ...state.sources, [id]: { ...state.sources[id], ...patch } } };
}

/** Move a source to another page; a different video starts with a fresh tempo. */
function openPage(state: AppState, id: YouTubeSourceId, url: string): AppState {
  const fresh = isNewVideo(state.sources[id].url, url) ? FRESH_TEMPO : {};
  return patchYouTube(state, id, { url, ...fresh });
}

function patchGen(state: AppState, id: GenSourceId, patch: Partial<GenSource>): AppState {
  return { ...state, sources: { ...state.sources, [id]: { ...state.sources[id], ...patch } } };
}

export function reduce(state: AppState, action: Action, now: number): AppState {
  switch (action.type) {
    case 'mixer/setOpacity': {
      // A hand on a fader wins over a running fade: freeze every channel where
      // the fade has got to, then apply the move.
      const opacity = { ...liveOpacity(state.mixer, now), [action.source]: action.value };
      return { ...state, mixer: { ...state.mixer, opacity, fade: null } };
    }
    case 'mixer/solo': {
      const from = liveOpacity(state.mixer, now);
      const opacity = { A: 0, B: 0, C: 0, D: 0, [action.source]: 1 };
      const { fadeMs } = state.mixer;
      return {
        ...state,
        mixer: { ...state.mixer, opacity, fade: fadeMs > 0 ? { from, start: now, duration: fadeMs } : null },
      };
    }
    case 'mixer/setFadeMs':
      return { ...state, mixer: { ...state.mixer, fadeMs: action.ms } };
    case 'mixer/reorder':
      return { ...state, mixer: { ...state.mixer, order: [...action.order] } };
    case 'output/set':
      return { ...state, outputs: { ...state.outputs, [action.source]: action.on } };
    case 'clock/setBpm':
      return { ...state, clock: { ...state.clock, bpm: action.bpm } };
    case 'clock/sync':
      return { ...state, clock: { ...state.clock, beatEpoch: action.at } };
    case 'settings/set':
      return {
        ...state,
        settings: {
          resolution: action.resolution ?? state.settings.resolution,
          fps: action.fps ?? state.settings.fps,
        },
      };
    case 'youtube/search': {
      const url = searchUrl(action.input);
      return url ? openPage(state, action.source, url) : state;
    }
    case 'youtube/home':
      return openPage(state, action.source, YOUTUBE_HOME);
    case 'youtube/navigated':
      return state.sources[action.source].url === action.url
        ? state
        : openPage(state, action.source, action.url);
    case 'youtube/setQuality':
      return patchYouTube(state, action.source, { quality: action.quality });
    case 'youtube/setMuted':
      return patchYouTube(state, action.source, { muted: action.muted });
    case 'youtube/setBpm':
      return patchYouTube(state, action.source, { bpm: action.bpm });
    case 'youtube/setSync':
      return patchYouTube(state, action.source, { sync: action.on, rate: 1 });
    case 'youtube/setRate':
      return patchYouTube(state, action.source, { rate: action.rate, sync: false });
    case 'youtube/setKeepPitch':
      return patchYouTube(state, action.source, { keepPitch: action.on });
    case 'youtube/setLoopTail':
      return patchYouTube(state, action.source, { loopTail: action.on });
    case 'projector/set':
      return {
        ...state,
        projector: {
          ...state.projector,
          target: action.target ?? state.projector.target,
          displayId: action.displayId ?? state.projector.displayId,
        },
      };
    case 'projector/setOpen':
      return state.projector.open === action.open
        ? state
        : { ...state, projector: { ...state.projector, open: action.open } };
    case 'gen/set': {
      const { type: _type, source, ...patch } = action;
      // Optional keys arrive as undefined when unset; don't let them clobber.
      const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      return patchGen(state, source, defined);
    }
  }
}
