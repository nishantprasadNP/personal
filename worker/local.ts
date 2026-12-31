import { systemClock } from "../shared/clock.ts";
import { createWorker } from "./app.ts";

/** Local preview entry. No sign-in, so it answers only on this computer's own names. */
const LOOPBACK = new Set(["127.0.0.1", "localhost"]);
export default createWorker({ allow: async (request) => LOOPBACK.has(new URL(request.url).hostname), clock: () => systemClock() });
