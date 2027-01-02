import { SPEEDS, type Speed } from '../../playback';

export function SpeedSelect({
  speed,
  onChange,
}: {
  speed: Speed;
  onChange: (speed: Speed) => void;
}) {
  return (
    <label>
      Speed
      <select value={speed} onChange={(e) => onChange(Number(e.target.value) as Speed)}>
        {SPEEDS.map((value) => (
          <option key={value} value={value}>
            {value === 1 ? '1× (real time)' : `${value}×`}
          </option>
        ))}
      </select>
    </label>
  );
}
