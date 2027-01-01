/** Market events (HANDOFF §4, §5.1): the hidden answer key and how an event is scripted. */
import type { Tick } from '../../price';

export const EVENT_TYPES = ['absorption', 'exhaustion', 'iceberg_defense', 'breakout'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface MarketEvent {
  id: number;
  day: number;
  type: EventType;
  /** The first second of the signature. */
  startSec: number;
  /** The last second of the follow-through. */
  endSec: number;
  /** The last second of the signature: a drill may pause here. */
  revealSec: number;
  price: Tick;
  /** The way price goes afterwards. */
  direction: 'up' | 'down';
  facts: Record<string, number>;
  drillable: boolean;
}

/** What one second of a scripted event does, in place of the random market. */
export interface Second {
  price: Tick;
  /** Volume as a multiple of the usual for the time of day. */
  volume: number;
  /** Share bought by aggressive buyers. */
  ask: number;
  /** No shares trade outside `min..max`. */
  min: Tick;
  max: Tick;
  /** Scales the shares at one price. */
  level?: { price: Tick; factor: number };
}

export interface Script {
  seconds: Second[];
  /** Offsets into `seconds`: where the signature starts and ends. */
  start: number;
  reveal: number;
  price: Tick;
  direction: 1 | -1;
  /** Numbers only the script knows, added to the event's facts. */
  facts: Record<string, number>;
}

export type LevelStrength = 'minor' | 'major';
export type ReactionOutcome = 'hold' | 'false_break' | 'breakout';

/** What price did when it reached a support or resistance level (hidden, like events). */
export interface LevelReaction {
  day: number;
  startSec: number;
  endSec: number;
  /** The zone's touch line, bounds and touches when price got there. */
  price: Tick;
  low: Tick;
  high: Tick;
  hits: number;
  strength: LevelStrength;
  outcome: ReactionOutcome;
  /** The way price was going when it reached the level: up into resistance. */
  approach: 'up' | 'down';
  /** The last closed 3-minute candle the zone was worked out from. */
  knownAt: { day: number; sec: number };
}
