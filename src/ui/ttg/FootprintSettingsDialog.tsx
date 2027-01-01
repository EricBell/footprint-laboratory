/** Footprint Settings, Figure 6. */
import { TICK_MULTIPLIERS, type CellMode } from '../../analytics';
import { IMBALANCE_RATIO, MIN_STACKED_LEVELS, useSettingsStore } from '../../state';
import { Icon } from './Controls';
import { NumberField } from './NumberField';
import { Switch } from './Switch';

const MODES: { mode: CellMode; name: string; note: string }[] = [
  { mode: 'bidAsk', name: 'Bid x Ask', note: 'Split bid and ask volume' },
  { mode: 'delta', name: 'Delta', note: 'Net buy minus sell per level' },
  { mode: 'volume', name: 'Volume', note: 'Total volume histogram per level' },
  { mode: 'profile', name: 'Profile', note: 'Bid/ask bars with volume profile' },
];

export function FootprintSettingsDialog({
  autoMultiplier,
  onClose,
}: {
  /** The row size in use, shown on the Auto button while Auto is selected. */
  autoMultiplier: number;
  onClose: () => void;
}) {
  const { footprint, setFootprint, resetFootprint } = useSettingsStore();

  return (
    <section className="popup" role="dialog" aria-label="Footprint Settings">
      <header>
        <h2>Footprint Settings</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <h3>Cell display mode</h3>
      <div className="modes">
        {MODES.map(({ mode, name, note }) => (
          <button
            key={mode}
            type="button"
            className="option"
            aria-pressed={footprint.cellMode === mode}
            onClick={() => setFootprint({ cellMode: mode })}
          >
            <b>{name}</b>
            <small>{note}</small>
          </button>
        ))}
      </div>

      <h3>Tick multiplier</h3>
      <div className="options">
        {(['auto', ...TICK_MULTIPLIERS] as const).map((m) => (
          <button
            key={m}
            type="button"
            className="option"
            aria-pressed={footprint.tickMultiplier === m}
            onClick={() => setFootprint({ tickMultiplier: m })}
          >
            {m !== 'auto'
              ? m
              : footprint.tickMultiplier === 'auto'
                ? `Auto (${autoMultiplier})`
                : 'Auto'}
          </button>
        ))}
      </div>

      <div className="box">
        <div className="field-row">
          <b>Diagonal Imbalance Ratio</b>
          <span>
            <NumberField
              label="Diagonal imbalance ratio"
              value={footprint.imbalanceRatio}
              {...IMBALANCE_RATIO}
              onChange={(imbalanceRatio) => setFootprint({ imbalanceRatio })}
            />{' '}
            x
          </span>
        </div>
        <input
          type="range"
          aria-label="Diagonal imbalance ratio slider"
          {...IMBALANCE_RATIO}
          value={footprint.imbalanceRatio}
          onChange={(e) => setFootprint({ imbalanceRatio: e.target.valueAsNumber })}
        />
        <div className="field-row scale">
          <small>1.5x (Sensitive)</small>
          <small>2.5x (Std)</small>
          <small>5.0x (Strict)</small>
        </div>
        <div className="pair">
          <label>
            Min Imbalance Vol
            <NumberField
              label="Min imbalance volume"
              value={footprint.minImbalanceVol}
              min={0}
              onChange={(minImbalanceVol) => setFootprint({ minImbalanceVol })}
            />
          </label>
          <label>
            Big Cluster Vol (0 = off)
            <NumberField
              label="Big cluster volume"
              value={footprint.bigClusterVol}
              min={0}
              onChange={(bigClusterVol) => setFootprint({ bigClusterVol })}
            />
          </label>
        </div>
      </div>

      <Switch
        title="Stacked Imbalance Zones"
        note="Project consecutive diagonal imbalances until mitigated"
        on={footprint.stackedZones}
        onChange={(stackedZones) => setFootprint({ stackedZones })}
      />
      <div className="box field-row">
        <span>Min Stacked Levels</span>
        <NumberField
          label="Min stacked levels"
          value={footprint.minStackedLevels}
          {...MIN_STACKED_LEVELS}
          onChange={(minStackedLevels) => setFootprint({ minStackedLevels })}
        />
      </div>
      <Switch
        title="Unfinished Auctions"
        note="Mark bar extremes with volume on both bid and ask"
        on={footprint.unfinishedAuctions}
        onChange={(unfinishedAuctions) => setFootprint({ unfinishedAuctions })}
      />
      <Switch
        title="Exhaustion Prints"
        note="Detect sharp volume drop-off at high or low extremes"
        on={footprint.exhaustionPrints}
        onChange={(exhaustionPrints) => setFootprint({ exhaustionPrints })}
      />
      <Switch
        title="Cumulative Delta (CVD) Row"
        note="Session cumulative volume delta in footprint footer"
        on={footprint.cvdRow}
        onChange={(cvdRow) => setFootprint({ cvdRow })}
      />
      <Switch
        title="Min / Max Delta Rows"
        note="Largest and smallest price-level delta in each bar"
        on={footprint.minMaxRows}
        onChange={(minMaxRows) => setFootprint({ minMaxRows })}
      />

      <footer>
        <button type="button" className="ttg-button outlined" onClick={resetFootprint}>
          <Icon name="reset" />
          Reset to Defaults
        </button>
      </footer>
    </section>
  );
}
