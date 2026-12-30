/** A number box that applies each valid value as it is typed. */
import { useState } from 'react';

export function NumberField({
  label,
  value,
  min,
  max = Number.MAX_SAFE_INTEGER,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [shown, setShown] = useState(value);
  // Follow changes from elsewhere (slider, reset), but not the echo of typing.
  if (value !== shown) {
    setShown(value);
    if (Number(draft) !== value) setDraft(String(value));
  }

  return (
    <input
      type="number"
      aria-label={label}
      value={draft}
      min={min}
      max={max === Number.MAX_SAFE_INTEGER ? undefined : max}
      step={step}
      onChange={(e) => {
        setDraft(e.target.value);
        const next = e.target.valueAsNumber;
        // A half-typed or out-of-range number waits.
        if (next >= min && next <= max) onChange(next);
      }}
      onBlur={() => setDraft(String(value))}
    />
  );
}
