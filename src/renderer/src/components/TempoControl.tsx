import { useEffect, useRef, useState } from 'react';
import type { YouTubeSource, YouTubeSourceId } from '../../../shared/state';
import { MAX_RATE, MIN_RATE, MIN_TAPS, playbackRate, TapTempo } from '../../../shared/tempo';
import { videoId } from '../../../shared/youtube';
import { command, dispatch } from '../store';
import { BpmInput, roundBpm } from './BpmInput';

const NUDGES = [-50, -10, 10, 50];

/** Speed of one YouTube source: matched to the app's BPM, or by hand. */
export function TempoControl({
  id,
  source,
  masterBpm,
  disabled,
}: {
  id: YouTubeSourceId;
  source: YouTubeSource;
  masterBpm: number;
  /** No video to nudge. */
  disabled: boolean;
}) {
  const rate = playbackRate(source, masterBpm);
  const taps = useRef(new TapTempo());
  const [count, setCount] = useState(0);
  const video = videoId(source.url);
  useEffect(() => {
    taps.current.reset();
    setCount(0);
  }, [video]);

  const tap = () => {
    const bpm = taps.current.tap(performance.now(), rate);
    setCount(taps.current.count);
    if (bpm !== null) dispatch({ type: 'youtube/setBpm', source: id, bpm: roundBpm(bpm) });
  };

  return (
    <div className="transport tempo">
      <span className="label">元 BPM</span>
      <BpmInput
        bpm={source.bpm}
        label="この動画の元の BPM"
        onCommit={(bpm) => dispatch({ type: 'youtube/setBpm', source: id, bpm })}
        onClear={() => dispatch({ type: 'youtube/setBpm', source: id, bpm: null })}
      />
      <button className="tap num" onClick={tap} title={`動画の拍に合わせて ${MIN_TAPS} 回以上タップ`}>
        {count > 0 && count < MIN_TAPS ? `${count}/${MIN_TAPS}` : 'Tap'}
      </button>
      <button
        className={source.sync ? 'toggle on' : 'toggle'}
        aria-pressed={source.sync}
        onClick={() => dispatch({ type: 'youtube/setSync', source: id, on: !source.sync })}
        title={
          source.sync && source.bpm === null
            ? '元の BPM を入れると、上部バーの BPM に合わせて再生します'
            : '再生速度を上部バーの BPM に合わせる'
        }
      >
        Sync
      </button>
      <input
        className="seek"
        type="range"
        min={MIN_RATE}
        max={MAX_RATE}
        step={0.01}
        value={rate}
        aria-label="再生速度"
        title="再生速度（動かすと Sync は切れます）"
        onChange={(e) => dispatch({ type: 'youtube/setRate', source: id, rate: Number(e.target.value) })}
      />
      <button
        className="rate num"
        onClick={() => dispatch({ type: 'youtube/setRate', source: id, rate: 1 })}
        title="等速に戻す"
      >
        ×{rate.toFixed(3)}
      </button>
      <button
        className={source.keepPitch ? 'toggle on' : 'toggle'}
        aria-pressed={source.keepPitch}
        onClick={() => dispatch({ type: 'youtube/setKeepPitch', source: id, on: !source.keepPitch })}
        title={source.keepPitch ? '速度を変えても音程を保つ' : '音程も速度と一緒に変わる'}
      >
        音程保持
      </button>
      {NUDGES.map((ms) => (
        <button
          key={ms}
          className="skip num"
          disabled={disabled}
          onClick={() => command({ type: 'player/nudge', source: id, ms })}
          title={`拍を ${Math.abs(ms)}ms ${ms > 0 ? '進める' : '遅らせる'}`}
        >
          {ms > 0 ? `+${ms}` : ms}ms
        </button>
      ))}
    </div>
  );
}
