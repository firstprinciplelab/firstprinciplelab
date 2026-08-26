"use strict";

/**
 * Scheduler — priority/schedule helpers.
 * Delegates actual timing to MailJobQueue (scheduleAt/scheduleIn).
 */
class Scheduler {
  constructor() {}
  normalizeOptions(msg, cfg) {
    const out = Object.assign({}, cfg || {});
    if (msg && typeof msg.priority === "string") out.priority = msg.priority;
    if (msg && typeof msg.scheduleAt === "number") out.scheduleAt = msg.scheduleAt;
    return out;
  }
}

module.exports = Scheduler;


