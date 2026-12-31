/**
 * Version of the market generator (HANDOFF §5.1, "Repeatability").
 *
 * A session is `f(seed, symbolConfig, GENERATOR_VERSION)`. Bump this whenever a
 * change would make the same seed produce a different market, so replays of
 * older sessions can warn that the data differs.
 */
export const GENERATOR_VERSION = '0.4.0';
