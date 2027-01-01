/** Chart Layers & Locks, Figure 5. Only the rows marked below do anything yet. */
import { useState } from 'react';
import { MARKER_LAYOUTS, useSettingsStore, type MarkerLayout } from '../../state';
import { Icon, NOT_IN_VERSION, Stub } from './Controls';
import { Switch } from './Switch';

const LAYOUT_NAMES: Record<MarkerLayout, string> = {
  atPrice: 'At Price',
  stacked: 'Stacked',
  onePerBar: '1 Per Bar',
};

/** A switch that moves and does nothing; it isn't saved. */
function StubSwitch({ title, note }: { title: string; note: string }) {
  const [on, setOn] = useState(false);
  return <Switch title={title} note={note} on={on} onChange={setOn} stub />;
}

export function LayersPanel({
  onClose,
  onSettings,
}: {
  onClose: () => void;
  onSettings: () => void;
}) {
  const { layers, setLayers } = useSettingsStore();

  return (
    <section className="popup layers" role="dialog" aria-label="Chart Layers and Locks">
      <header>
        <h2>Chart Layers &amp; Locks</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <Switch
        title="NL3 Order Flow"
        note="Large buys/sells, hidden icebergs & crossings"
        on={layers.orderFlow}
        onChange={(orderFlow) => setLayers({ orderFlow })}
      />
      <div className="box">
        <span>Marker Layout</span>
        <div className="options">
          {MARKER_LAYOUTS.map((markerLayout) => (
            <button
              key={markerLayout}
              type="button"
              className="option"
              aria-pressed={layers.markerLayout === markerLayout}
              onClick={() => setLayers({ markerLayout })}
            >
              {LAYOUT_NAMES[markerLayout]}
            </button>
          ))}
        </div>
      </div>
      <StubSwitch
        title="Options Flow & Key Levels"
        note="Live big-money flow, gamma walls & news"
      />
      <StubSwitch
        title="Extended Hours (23/5)"
        note="Pre-market, after-hours & overnight trading"
      />
      <StubSwitch
        title="Volume Profile"
        note="Volume traded at each price + busiest level (Point of Control)"
      />
      <StubSwitch
        title="Footprint Magnifier Lens"
        note="Zoomed 3-candle bid/ask volume & imbalance cluster lens on hover (or Alt+Shift)"
      />
      <Switch
        title="Candle Vol / Delta Strip"
        note="Per-candle Volume, Delta & Delta % footer strip when zoomed in"
        on={layers.strip}
        onChange={(strip) => setLayers({ strip })}
      />
      <button type="button" className="box field-row link" onClick={onSettings}>
        <b>
          <Icon name="sliders" /> Pro Footprint Settings
        </b>
        <small>Configure</small>
      </button>
      <Stub className="box field-row link">
        <span>
          <b>Option Contract Overlay</b>
          <small>Live option price (dual-axis or %)</small>
        </span>
        <small className="pick">Pick</small>
      </Stub>

      <h3>Contract Alerts &amp; Block Filter</h3>
      <StubSwitch
        title="Contract Size Marker & Ping"
        note="Highlight heavy volume bars, futures prints, or CME blocks"
      />
      <div className="box" title={NOT_IN_VERSION}>
        <div className="options">
          {['Candle', 'Print', 'Block'].map((name) => (
            <Stub key={name} className="option" pressed={name === 'Candle'}>
              {name}
            </Stub>
          ))}
        </div>
        <div className="options">
          {['Any Side', 'Buy', 'Sell'].map((name) => (
            <Stub key={name} className="option" pressed={name === 'Any Side'}>
              {name}
            </Stub>
          ))}
        </div>
        <div className="pair">
          <label>
            Min Contracts
            <input type="number" defaultValue={100} />
          </label>
          <label>
            CME Block Min
            <input type="number" defaultValue={50} />
          </label>
        </div>
        <div className="field-row">
          <label className="check">
            <input type="checkbox" defaultChecked /> Sound
          </label>
          <label className="check">
            <input type="checkbox" defaultChecked /> Toast
          </label>
        </div>
      </div>

      <h3>Chart Locks</h3>
      <div className="options">
        {['Lock Zoom', 'Lock Scroll', 'Lock Draw'].map((name) => (
          <Stub key={name} className="option">
            {name}
          </Stub>
        ))}
      </div>
    </section>
  );
}
