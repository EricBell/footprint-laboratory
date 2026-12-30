import { Icon, Stub } from './Controls';

/** Static until the indicators are drawn (chunk 14). */
const TAGS = [
  { name: 'Chart Patterns', detail: 'Double Bottom (confirmed)', color: '#2fd39a' },
  { name: 'EMA (9)', detail: '', color: '#12e612' },
  { name: 'VWAP', detail: '', color: '#f472b6' },
];

export function IndicatorTags() {
  return (
    <div className="tags">
      {TAGS.map(({ name, detail, color }) => (
        <div key={name} className="chip tag">
          <span className="dot" style={{ background: color }} />
          <b>{name}</b>
          {detail && <span>{detail}</span>}
          <Stub className="icon-button" label={`Show or hide ${name}`}>
            <Icon name="eye" />
          </Stub>
          <Stub className="icon-button" label={`${name} settings`}>
            <Icon name="sliders" />
          </Stub>
          <Stub className="icon-button" label={`Remove ${name}`}>
            <Icon name="close" />
          </Stub>
        </div>
      ))}
    </div>
  );
}
