import { useEffect, useRef, useState } from 'react';
import type { PlayerStatus, YouTubeSource as YouTubeSourceState, YouTubeSourceId } from '../../../shared/state';
import { QUALITIES, QUALITY_LABEL, type Quality } from '../../../shared/youtube';
import { formatTime } from '../format';
import { command, dispatch } from '../store';
import { PlayerPreview } from './PlayerPreview';
import { TempoControl } from './TempoControl';

/** How long the bar holds a new position until the player's status catches up. */
const SEEK_HOLD_MS = 500;
const SKIPS = [-3, -1, -0.5, 0.5, 1, 3];

function NavBar({ id, status }: { id: YouTubeSourceId; status: PlayerStatus | undefined }) {
  const [input, setInput] = useState('');
  return (
    <form
      className="navbar"
      onSubmit={(e) => {
        e.preventDefault();
        if (input.trim()) dispatch({ type: 'youtube/search', source: id, input });
      }}
    >
      <button
        type="button"
        onClick={() => command({ type: 'player/back', source: id })}
        disabled={!status?.canGoBack}
        title="戻る"
        aria-label="戻る"
      >
        ←
      </button>
      <button type="button" onClick={() => dispatch({ type: 'youtube/home', source: id })} title="YouTube のホーム">
        YouTube
      </button>
      <input
        className="url"
        placeholder="YouTube を検索"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      <button type="submit" disabled={!input.trim()}>
        検索
      </button>
    </form>
  );
}

function Transport({
  id,
  status,
  loopTail,
}: {
  id: YouTubeSourceId;
  status: PlayerStatus | undefined;
  loopTail: boolean;
}) {
  const video = status?.video ?? null;
  // While dragging the seek bar, show the drag position instead of playback.
  const [scrub, setScrub] = useState<number | null>(null);
  const time = scrub ?? video?.time ?? 0;
  const duration = video?.duration ?? 0;
  const disabled = !video;
  const seekRef = useRef<HTMLInputElement>(null);
  const holdTimer = useRef<number | undefined>(undefined);
  const scrubTo = (t: number) => {
    window.clearTimeout(holdTimer.current);
    setScrub(t);
  };
  /** The interaction is over: go back to following playback shortly. */
  const endScrub = () => {
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setScrub(null), SEEK_HOLD_MS);
  };
  // Seek on the native `change` event, which fires once when a drag ends (React's
  // onChange is `input`). Not on pointerup: the browser is still dragging then,
  // and resetting the value under it makes it report one more, bogus change.
  useEffect(() => {
    const el = seekRef.current;
    if (!el) return;
    const onCommit = () => {
      // Disabled mid-drag = the video went away, and the value with it.
      if (!el.disabled) command({ type: 'player/seek', source: id, time: Number(el.value) });
      endScrub();
    };
    el.addEventListener('change', onCommit);
    return () => {
      el.removeEventListener('change', onCommit);
      window.clearTimeout(holdTimer.current);
    };
  }, [id]);

  return (
    <div className="transport">
      {SKIPS.slice(0, 3).map((d) => (
        <button key={d} className="skip num" disabled={disabled} onClick={() => command({ type: 'player/skip', source: id, delta: d })}>
          {d}
        </button>
      ))}
      <button
        className="playpause"
        disabled={disabled}
        onClick={() => command({ type: 'player/togglePlay', source: id })}
        aria-label={video?.paused ? '再生' : '一時停止'}
      >
        {video?.paused ? '▶' : '❚❚'}
      </button>
      {SKIPS.slice(3).map((d) => (
        <button key={d} className="skip num" disabled={disabled} onClick={() => command({ type: 'player/skip', source: id, delta: d })}>
          +{d}
        </button>
      ))}
      <span className="num muted">{formatTime(time)}</span>
      <input
        ref={seekRef}
        className="seek"
        type="range"
        min={0}
        max={duration || 1}
        step={0.1}
        value={Math.min(time, duration || 1)}
        disabled={disabled || duration <= 0}
        aria-label="再生位置"
        onChange={(e) => scrubTo(Number(e.target.value))}
        // Also ends a drag that came back to where it started (no `change`).
        onLostPointerCapture={endScrub}
        onBlur={endScrub}
      />
      <span className="num muted">{formatTime(duration)}</span>
      <button
        className={loopTail ? 'toggle on' : 'toggle'}
        aria-pressed={loopTail}
        onClick={() => dispatch({ type: 'youtube/setLoopTail', source: id, on: !loopTail })}
        title={loopTail ? '終わりの 1 秒前で 30 秒前に戻る' : '最後まで再生する（そのあと別の動画に進むことがある）'}
      >
        末尾ループ
      </button>
      {video && (
        <span className="num muted" title="今の解像度 / この動画の最大">
          {video.height}p / {video.maxHeight ? `${video.maxHeight}p` : '—'}
        </span>
      )}
    </div>
  );
}

export function YouTubeSource({
  id,
  source,
  status,
  masterBpm,
}: {
  id: YouTubeSourceId;
  source: YouTubeSourceState;
  masterBpm: number;
  status: PlayerStatus | undefined;
}) {
  const browsing = status?.page === 'browse';
  return (
    <>
      <div className="subbar">
        <NavBar id={id} status={status} />
        <select
          value={source.quality}
          onChange={(e) => dispatch({ type: 'youtube/setQuality', source: id, quality: e.target.value as Quality })}
          title="YouTube の再生画質"
          aria-label="画質"
        >
          {QUALITIES.map((q) => (
            <option key={q} value={q}>
              {QUALITY_LABEL[q]}
            </option>
          ))}
        </select>
        <button
          className={source.muted ? 'toggle' : 'toggle on'}
          aria-pressed={!source.muted}
          onClick={() => dispatch({ type: 'youtube/setMuted', source: id, muted: !source.muted })}
          title={source.muted ? '音声: オフ' : '音声: オン'}
        >
          {source.muted ? '🔇' : '🔊'}
        </button>
      </div>
      <div className="tile-body">
        <div className="stage">
          <PlayerPreview id={id} cursor={status?.cursor ?? 'default'} />
          {!source.url && <div className="overlay">YouTube を検索してください</div>}
          {source.url && browsing && <div className="badge">閲覧中 · 出力は黒</div>}
          {status?.loading && <div className="badge right">読み込み中…</div>}
        </div>
      </div>
      <Transport id={id} status={status} loopTail={source.loopTail} />
      <TempoControl id={id} source={source} masterBpm={masterBpm} disabled={!status?.video} />
    </>
  );
}
