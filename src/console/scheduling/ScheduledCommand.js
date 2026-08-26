'use strict';

import { randomUUID } from 'node:crypto';
import { CronExpression } from './CronExpression.js';
import { parseDurationMs } from '../support/duration.js';

export class ScheduledCommand {
  constructor(command, args = [], options = {}) {
    if (!command) throw new TypeError('ScheduledCommand requires a command name or callback.');
    this.id = options.id || randomUUID();
    this.kind = typeof command === 'function' ? 'callback' : 'command';
    this.callback = this.kind === 'callback' ? command : null;
    this.command = this.kind === 'command' ? String(command) : String(options.command || options.name || command.name || 'callback');
    this.eventName = String(options.name || this.command || this.id);
    this.args = Array.isArray(args) ? [...args] : args;
    this.options = { ...(options.options || {}) };
    this.expression = new CronExpression(options.expression || '* * * * *');
    this.timeZone = options.timeZone || options.timezone || (options.utc === true ? 'UTC' : 'local');
    this.environments = new Set(options.environments || []);
    this.filters = [];
    this.rejectors = [];
    this.overlap = options.overlap !== false;
    this.oneServer = options.oneServer === true;
    this.lock = options.lock || null;
    this.timeoutMs = Math.max(0, parseDurationMs(options.timeoutMs ?? options.timeout, 0));
    this.description = options.description || '';
    this.tags = new Set(options.tags || []);
    this.enabled = options.enabled !== false;
    this.runInBackground = options.runInBackground === true;
    this.beforeCallbacks = [];
    this.afterCallbacks = [];
    this.successCallbacks = [];
    this.failureCallbacks = [];
  }

  cron(expression) { this.expression = new CronExpression(expression); return this; }
  everyMinute() { return this.cron('* * * * *'); }
  everyTwoMinutes() { return this.everyMinutes(2); }
  everyFiveMinutes() { return this.everyMinutes(5); }
  everyTenMinutes() { return this.everyMinutes(10); }
  everyFifteenMinutes() { return this.everyMinutes(15); }
  everyThirtyMinutes() { return this.everyMinutes(30); }
  everyMinutes(minutes) { const value = boundedInt(minutes, 1, 59, 'minutes'); return this.cron(`*/${value} * * * *`); }
  hourly() { return this.cron('0 * * * *'); }
  hourlyAt(minute = 0) { return this.cron(`${boundedInt(minute, 0, 59, 'minute')} * * * *`); }
  daily() { return this.cron('@daily'); }
  dailyAt(time = '00:00') {
    const [hour, minute] = parseTime(time);
    return this.cron(`${minute} ${hour} * * *`);
  }
  twiceDaily(first = 1, second = 13) { return this.cron(`0 ${boundedInt(first, 0, 23, 'hour')},${boundedInt(second, 0, 23, 'hour')} * * *`); }
  weekly() { return this.cron('@weekly'); }
  weeklyOn(day = 0, time = '00:00') { const [hour, minute] = parseTime(time); return this.cron(`${minute} ${hour} * * ${day}`); }
  monthly() { return this.cron('@monthly'); }
  monthlyOn(day = 1, time = '00:00') { const [hour, minute] = parseTime(time); return this.cron(`${minute} ${hour} ${boundedInt(day, 1, 31, 'day')} * *`); }
  yearly() { return this.cron('@yearly'); }
  timezone(value) { this.timeZone = String(value || 'local'); return this; }
  utc() { return this.timezone('UTC'); }
  name(value) { this.eventName = String(value || this.eventName); return this; }
  inEnvironments(...values) { this.environments = new Set(values.flat().map(String)); return this; }
  environmentsOnly(...values) { return this.inEnvironments(...values); }
  when(callback) { if (typeof callback === 'function') this.filters.push(callback); return this; }
  skip(callback) { if (typeof callback === 'function') this.rejectors.push(callback); return this; }
  withoutOverlapping(options = {}) { this.overlap = false; this.lock = { ttl: '1h', wait: 0, ...options }; return this; }
  onOneServer(options = {}) { this.oneServer = true; this.lock = { distributed: true, ttl: '1h', wait: 0, ...options }; return this; }
  withOptions(options = {}) { Object.assign(this.options, options); return this; }
  withArgs(args = []) { this.args = Array.isArray(args) ? [...args] : args; return this; }
  timeout(value) { this.timeoutMs = Math.max(0, parseDurationMs(value, 0)); return this; }
  tag(...values) { values.flat().forEach((value) => this.tags.add(String(value))); return this; }
  describe(value) { this.description = String(value || ''); return this; }
  before(callback) { if (typeof callback === 'function') this.beforeCallbacks.push(callback); return this; }
  after(callback) { if (typeof callback === 'function') this.afterCallbacks.push(callback); return this; }
  onSuccess(callback) { if (typeof callback === 'function') this.successCallbacks.push(callback); return this; }
  onFailure(callback) { if (typeof callback === 'function') this.failureCallbacks.push(callback); return this; }
  background(value = true) { this.runInBackground = value !== false; return this; }

  async isDue(date = new Date(), context = {}) {
    if (!this.enabled || !this.expression.matches(date, { timeZone: this.timeZone })) return false;
    const environment = String(context.environment || '');
    if (this.environments.size && !this.environments.has(environment)) return false;
    for (const filter of this.filters) if (!await filter(context, this)) return false;
    for (const rejector of this.rejectors) if (await rejector(context, this)) return false;
    return true;
  }

  nextRun(after = new Date()) { return this.expression.next(after, { timeZone: this.timeZone }); }

  toJSON() {
    return {
      id: this.id,
      name: this.eventName,
      kind: this.kind,
      command: this.command,
      args: Array.isArray(this.args) ? [...this.args] : this.args,
      options: { ...this.options },
      expression: this.expression.expression,
      timeZone: this.timeZone,
      utc: this.timeZone === 'UTC',
      environments: [...this.environments],
      overlap: this.overlap,
      oneServer: this.oneServer,
      lock: this.lock ? { ...this.lock } : null,
      timeoutMs: this.timeoutMs,
      description: this.description,
      tags: [...this.tags],
      enabled: this.enabled,
      runInBackground: this.runInBackground,
    };
  }
}

function parseTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value));
  if (!match) throw new TypeError(`Invalid schedule time [${value}]. Expected HH:MM.`);
  return [boundedInt(match[1], 0, 23, 'hour'), boundedInt(match[2], 0, 59, 'minute')];
}
function boundedInt(value, minimum, maximum, name) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < minimum || number > maximum) throw new RangeError(`${name} must be between ${minimum} and ${maximum}.`);
  return number;
}

export default ScheduledCommand;
