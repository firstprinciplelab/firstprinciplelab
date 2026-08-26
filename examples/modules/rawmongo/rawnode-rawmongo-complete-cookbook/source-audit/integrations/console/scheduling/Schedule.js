'use strict';

import { ScheduledCommand } from './ScheduledCommand.js';

export class Schedule {
  constructor(options = {}) {
    this.events = [];
    this.timezone = options.timezone || options.timeZone || 'local';
  }

  command(name, args = [], options = {}) {
    const event = new ScheduledCommand(name, args, { timeZone: this.timezone, ...options });
    this.events.push(event);
    return event;
  }

  call(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('Schedule.call() requires a callback.');
    const event = new ScheduledCommand(callback, [], { timeZone: this.timezone, ...options });
    this.events.push(event);
    return event;
  }

  add(event) {
    if (!(event instanceof ScheduledCommand)) throw new TypeError('Schedule.add() requires a ScheduledCommand.');
    this.events.push(event);
    return event;
  }

  find(idOrName) {
    const value = String(idOrName || '');
    return this.events.find((event) => event.id === value || event.eventName === value || event.command === value) || null;
  }

  remove(idOrName) {
    const event = this.find(idOrName);
    if (!event) return false;
    const index = this.events.indexOf(event);
    this.events.splice(index, 1);
    return true;
  }

  clear() { const count = this.events.length; this.events.length = 0; return count; }
  all() { return [...this.events]; }
  list() { return this.events.map((event) => event.toJSON()); }

  async due(date = new Date(), context = {}) {
    const output = [];
    for (const event of this.events) if (await event.isDue(date, context)) output.push(event);
    return output;
  }
}

export default Schedule;
