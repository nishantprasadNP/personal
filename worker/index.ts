import { systemClock } from "../shared/clock.ts";
import { isOwner } from "./access.ts";
import { createWorker } from "./app.ts";

/** Production entry. There is no local or test identity in this file or anything it imports. */
export default createWorker({ allow: (request, env) => isOwner(request, env), clock: () => systemClock() });
