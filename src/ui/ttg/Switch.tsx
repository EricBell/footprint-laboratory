/** An on/off switch as in Figures 5 and 6, with its title and note. */
import { NOT_IN_VERSION } from './Controls';

export function Switch({
  title,
  note,
  on,
  onChange,
  stub = false,
}: {
  title: string;
  note: string;
  on: boolean;
  onChange: (on: boolean) => void;
  /** The switch moves but nothing happens (R4). */
  stub?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="switch-row"
      title={stub ? NOT_IN_VERSION : undefined}
      onClick={() => onChange(!on)}
    >
      <span>
        <b>{title}</b>
        <small>{note}</small>
      </span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}
