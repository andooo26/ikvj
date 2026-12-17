import { useState } from 'react';
import { MAX_BPM, MIN_BPM } from '../../../shared/state';

const clamp = (v: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, v));

/** A BPM as measured by tapping: one decimal, in range. */
export const roundBpm = (v: number) => clamp(Math.round(v * 10) / 10);

/** BPM number field; empty means "not known" where the caller allows it. */
export function BpmInput({
  bpm,
  onCommit,
  onClear,
  label,
}: {
  bpm: number | null;
  onCommit: (bpm: number) => void;
  onClear?: () => void;
  label: string;
}) {
  // Local draft so typing "1" on the way to "128" isn't rejected mid-edit.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft);
    if (draft.trim() === '') onClear?.();
    else if (Number.isFinite(v)) onCommit(clamp(v));
    setDraft(null);
  };
  return (
    <input
      className="bpm num"
      type="number"
      min={MIN_BPM}
      max={MAX_BPM}
      step={0.1}
      placeholder="—"
      aria-label={label}
      title={label}
      value={draft ?? bpm ?? ''}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}
