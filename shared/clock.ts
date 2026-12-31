/**
 * The one clock used by the app. Production always uses the real time.
 * Tests pass their own `Clock` to `createApp`; nothing in a request can change it.
 */
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
