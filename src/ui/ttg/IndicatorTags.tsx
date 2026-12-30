/** The Chart Patterns, EMA and VWAP tags over the chart. */
import { useState, type ReactNode } from 'react';
import { EMA_PERIOD, useSettingsStore, type IndicatorState } from '../../state';
import { Icon, Stub } from './Controls';
import { NumberField } from './NumberField';

const EMA_COLOR = '#12e612';
const VWAP_COLOR = '#f472b6';

/** Values in ticks, at the hovered bar or the newest; null when there is none. */
export function IndicatorTags({
  ema,
  vwap,
  tickSize,
}: {
  ema: number | null;
  vwap: number | null;
  tickSize: number;
}) {
  const { indicators, setEma, setVwap } = useSettingsStore();
  const [editing, setEditing] = useState(false);
  /** One decimal, as in Figure 1. */
  const price = (ticks: number | null) => (ticks === null ? '' : (ticks * tickSize).toFixed(1));

  return (
    <div className="tags">
      <div className="chip tag">
        <span className="dot" style={{ background: '#2fd39a' }} />
        <b>Chart Patterns</b>
        <span>Double Bottom (confirmed)</span>
        <Stub className="icon-button" label="Show or hide Chart Patterns">
          <Icon name="eye" />
        </Stub>
        <Stub className="icon-button" label="Chart Patterns settings">
          <Icon name="sliders" />
        </Stub>
        <Stub className="icon-button" label="Remove Chart Patterns">
          <Icon name="close" />
        </Stub>
      </div>
      <Tag
        name="EMA"
        title={`EMA (${indicators.ema.period})`}
        color={EMA_COLOR}
        value={price(ema)}
        state={indicators.ema}
        onChange={setEma}
        settings={
          <>
            {editing && (
              <label
                className="period"
                onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && setEditing(false)}
              >
                Period
                <NumberField
                  label="EMA period"
                  value={indicators.ema.period}
                  {...EMA_PERIOD}
                  onChange={(period) => setEma({ period })}
                />
              </label>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="EMA settings"
              aria-expanded={editing}
              onClick={() => setEditing((on) => !on)}
            >
              <Icon name="sliders" />
            </button>
          </>
        }
      />
      <Tag
        name="VWAP"
        title="VWAP"
        color={VWAP_COLOR}
        value={price(vwap)}
        state={indicators.vwap}
        onChange={setVwap}
        settings={
          <Stub className="icon-button" label="VWAP settings">
            <Icon name="sliders" />
          </Stub>
        }
      />
    </div>
  );
}

/** A tag with show/hide, settings and remove; once removed, a chip to add it back. */
function Tag({
  name,
  title,
  color,
  value,
  state,
  onChange,
  settings,
}: {
  name: string;
  title: string;
  color: string;
  value: string;
  state: IndicatorState;
  onChange: (patch: Partial<IndicatorState>) => void;
  settings: ReactNode;
}) {
  if (!state.added) {
    return (
      <button
        type="button"
        className="chip tag add"
        onClick={() => onChange({ added: true, visible: true })}
      >
        + {name}
      </button>
    );
  }
  return (
    <div className={state.visible ? 'chip tag' : 'chip tag off'}>
      <span className="dot" style={{ background: color }} />
      <b>{title}</b>
      {value && <span>{value}</span>}
      <button
        type="button"
        className="icon-button"
        aria-label={`Show or hide ${name}`}
        aria-pressed={state.visible}
        onClick={() => onChange({ visible: !state.visible })}
      >
        <Icon name="eye" />
      </button>
      {settings}
      <button
        type="button"
        className="icon-button"
        aria-label={`Remove ${name}`}
        onClick={() => onChange({ added: false })}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
