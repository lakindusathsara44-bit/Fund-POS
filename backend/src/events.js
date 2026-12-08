import { EventEmitter } from "node:events";
export const liveEvents = new EventEmitter();
liveEvents.setMaxListeners(100);