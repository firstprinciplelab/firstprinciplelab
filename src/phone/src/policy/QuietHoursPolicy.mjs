'use strict';

import { PhoneValidationError } from '../errors/index.mjs';

function hourInZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  return Number(parts.find((part) => part.type === 'hour')?.value || date.getUTCHours());
}

export class QuietHoursPolicy {
  constructor(options = {}) { this.enabled = options.enabled === true; this.startHour = Number(options.startHour ?? 21); this.endHour = Number(options.endHour ?? 8); this.timeZone = options.timeZone || 'UTC'; this.mode = options.mode || 'reject'; }
  async evaluate(message) {
    if (!this.enabled) return { allowed: true };
    const zone = message.metadata?.timeZone || this.timeZone; const hour = hourInZone(new Date(), zone);
    const quiet = this.startHour > this.endHour ? hour >= this.startHour || hour < this.endHour : hour >= this.startHour && hour < this.endHour;
    if (!quiet) return { allowed: true };
    if (this.mode === 'allow-transactional' && message.metadata?.transactional === true) return { allowed: true };
    throw new PhoneValidationError('Phone delivery is blocked during quiet hours', { code: 'PHONE_QUIET_HOURS', details: { timeZone: zone, hour } });
  }
}
export default QuietHoursPolicy;
