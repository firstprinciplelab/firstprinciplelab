"use strict";

class QuietHoursPolicy {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.startHour = Number(options.startHour ?? 21);
    this.endHour = Number(options.endHour ?? 8);
    this.timeZone = options.timeZone || 'UTC';
  }

  evaluate(message, now = new Date()) {
    if (!this.enabled || message.bypassQuietHours) return { allowed: true };
    const hour = localHour(now, message.metadata?.timeZone || this.timeZone);
    const inQuiet = this.startHour === this.endHour
      ? true
      : this.startHour > this.endHour
        ? hour >= this.startHour || hour < this.endHour
        : hour >= this.startHour && hour < this.endHour;
    return { allowed: !inQuiet, hour, timeZone: message.metadata?.timeZone || this.timeZone };
  }
}

function localHour(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hour12: false }).formatToParts(date);
    return Number(parts.find((part) => part.type === 'hour')?.value || date.getUTCHours()) % 24;
  } catch { return date.getUTCHours(); }
}

module.exports = { QuietHoursPolicy };
