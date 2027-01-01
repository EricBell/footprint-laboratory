/** Small pieces shared by the TTG-style chrome. */
import type { ReactNode } from 'react';

export const NOT_IN_VERSION = 'Not in this version';

/** A control that is shown to complete the look but does nothing (R4). */
export function Stub({
  children,
  label,
  className = 'ttg-button',
  pressed,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
  /** Drawn as selected. */
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className={className}
      title={NOT_IN_VERSION}
      aria-label={label}
      aria-pressed={pressed}
    >
      {children}
    </button>
  );
}

const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4',
  compare: 'M6 3v12a3 3 0 0 0 3 3h6m-2-3 3 3-3 3M18 21V9a3 3 0 0 0-3-3H9m2 3L8 6l3-3',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
  layers: 'm12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zm10-2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  sliders: 'M4 8h10m4 0h2M4 16h2m4 0h10M16 6v4M8 14v4',
  close: 'm6 6 12 12M18 6 6 18',
  calendar: 'M4 6h16v14H4zm0 5h16M8 3v5m8-5v5',
  zoomOut: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4M8 11h6',
  zoomIn: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4M8 11h6m-3-3v6',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
