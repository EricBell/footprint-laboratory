import type { ExitInput } from './levels';

/** A stop or target: the level, and whether it is SPY's price or the option's. */
export function ExitField({
  label,
  symbol,
  value,
  onChange,
}: {
  label: string;
  symbol: string;
  value: ExitInput;
  onChange: (value: ExitInput) => void;
}) {
  return (
    <label>
      {label}
      <span>
        <select
          aria-label={`${label} watches`}
          value={value.on}
          onChange={(e) => onChange({ ...value, on: e.target.value as ExitInput['on'] })}
        >
          <option value="underlying">{symbol}</option>
          <option value="premium">Option</option>
        </select>
        <input
          aria-label={label}
          inputMode="decimal"
          placeholder="none"
          value={value.value}
          onChange={(e) => onChange({ ...value, value: e.target.value })}
        />
      </span>
    </label>
  );
}
