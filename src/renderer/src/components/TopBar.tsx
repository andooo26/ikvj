import { useRef } from 'react';
import {
  FRAME_RATES,
  RESOLUTIONS,
  type AppState,
  type FrameRate,
  type Resolution,
  type Stats,
} from '../../../shared/state';
import { dispatch } from '../store';
import { BpmInput, roundBpm } from './BpmInput';
import { LoginControl } from './LoginControl';
import { ProjectorControl } from './ProjectorControl';

/** Taps further apart than this start a new measurement. */
const TAP_RESET_MS = 2000;
const TAP_WINDOW = 5;

function BpmControl({ bpm }: { bpm: number }) {
  const taps = useRef<number[]>([]);

  const tap = () => {
    const now = Date.now();
    const t = taps.current;
    const last = t.at(-1);
    if (last !== undefined && now - last > TAP_RESET_MS) t.length = 0;
    t.push(now);
    if (t.length > TAP_WINDOW) t.shift();
    const first = t[0];
    if (first !== undefined && t.length >= 2) {
      const bpm = 60000 / ((now - first) / (t.length - 1));
      dispatch({ type: 'clock/setBpm', bpm: roundBpm(bpm) });
    }
    // The tap itself is a beat, so the grid lines up with it.
    dispatch({ type: 'clock/sync', at: now });
  };

  return (
    <div className="group">
      <span className="label">BPM</span>
      <BpmInput bpm={bpm} label="全体の BPM" onCommit={(v) => dispatch({ type: 'clock/setBpm', bpm: v })} />
      <button onClick={tap} title="拍に合わせて数回タップ">
        Tap
      </button>
      <button onClick={() => dispatch({ type: 'clock/sync', at: Date.now() })} title="今を1拍目にそろえる">
        Sync
      </button>
    </div>
  );
}

export function TopBar({ state, stats }: { state: AppState; stats: Stats | null }) {
  const { settings } = state;
  return (
    <header className="topbar">
      <span className="wordmark">ikvj</span>
      <BpmControl bpm={state.clock.bpm} />
      <div className="spacer" />
      <ProjectorControl state={state} stats={stats} />
      <div className="group">
        <span className="label">出力</span>
        <select
          value={settings.resolution}
          onChange={(e) => dispatch({ type: 'settings/set', resolution: e.target.value as Resolution })}
        >
          {Object.entries(RESOLUTIONS).map(([key, r]) => (
            <option key={key} value={key}>
              {key} ({r.width}×{r.height})
            </option>
          ))}
        </select>
        <select
          value={settings.fps}
          onChange={(e) => dispatch({ type: 'settings/set', fps: Number(e.target.value) as FrameRate })}
        >
          {FRAME_RATES.map((f) => (
            <option key={f} value={f}>
              {f}fps
            </option>
          ))}
        </select>
      </div>
      <LoginControl />
      <span className="muted" title="GPU エンジン">
        {stats?.engine ?? '…'}
      </span>
    </header>
  );
}
