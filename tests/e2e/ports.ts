/** Empty server (no questions) and one fixture server per viewport, so saved answers never collide. */
export const EMPTY_PORT = 4399;
/** Servers with a synthetic PYQ bank (blank test scans). */
export const SCAN_PORTS: Record<string, number> = { desktop: 4396, mobile: 4395 };
export const FIXTURE_PORTS: Record<string, number> = { desktop: 4398, mobile: 4397 };
export const SETUP_PORTS: Record<string, number> = { desktop: 4407, mobile: 4408 };
