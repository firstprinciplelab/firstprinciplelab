'use strict';

const MONTHS = Object.freeze({ jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 });
const DAYS = Object.freeze({ sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 });
const PRESETS = Object.freeze({
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
  '@every-minute': '* * * * *',
  '@everyminute': '* * * * *',
});

/** Zero-dependency five-field cron expression with names, ranges, steps and presets. */
export class CronExpression {
  constructor(expression = '* * * * *') {
    const supplied = String(expression || '').trim().toLowerCase();
    this.source = supplied;
    this.expression = PRESETS[supplied] || supplied;
    const fields = this.expression.split(/\s+/);
    if (fields.length !== 5) throw new TypeError(`Cron expression requires five fields: [${this.expression}].`);
    const minutes = parseField(fields[0], 0, 59);
    const hours = parseField(fields[1], 0, 23);
    const daysOfMonth = parseField(fields[2], 1, 31);
    const months = parseField(fields[3], 1, 12, MONTHS);
    const daysOfWeek = parseField(fields[4], 0, 7, DAYS, true);
    this.minutes = minutes.values;
    this.hours = hours.values;
    this.daysOfMonth = daysOfMonth.values;
    this.months = months.values;
    this.daysOfWeek = daysOfWeek.values;
    this.dayOfMonthWildcard = daysOfMonth.wildcard;
    this.dayOfWeekWildcard = daysOfWeek.wildcard;
    Object.freeze(this);
  }

  matches(date = new Date(), options = {}) {
    const value = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(value.getTime())) return false;
    const parts = dateParts(value, options);
    const dayOfMonthMatch = this.daysOfMonth.has(parts.day);
    const dayOfWeekMatch = this.daysOfWeek.has(parts.weekday);
    // Traditional cron treats DOM and DOW as OR when both are restricted.
    const dayMatches = this.dayOfMonthWildcard
      ? dayOfWeekMatch
      : this.dayOfWeekWildcard
        ? dayOfMonthMatch
        : dayOfMonthMatch || dayOfWeekMatch;
    return this.minutes.has(parts.minute)
      && this.hours.has(parts.hour)
      && this.months.has(parts.month)
      && dayMatches;
  }

  isDue(date = new Date(), options = {}) { return this.matches(date, options); }

  next(after = new Date(), options = {}) {
    const input = after instanceof Date ? after : new Date(after);
    if (Number.isNaN(input.getTime())) throw new TypeError('Cron next() requires a valid date.');
    const candidate = new Date(input.getTime());
    candidate.setUTCSeconds(0, 0);
    candidate.setTime(candidate.getTime() + 60_000);
    const maximum = Math.max(1, Number(options.maxIterations) || 5 * 366 * 24 * 60);
    for (let index = 0; index < maximum; index++) {
      if (this.matches(candidate, options)) return new Date(candidate);
      candidate.setTime(candidate.getTime() + 60_000);
    }
    throw new RangeError(`No matching cron occurrence found within ${maximum} minutes for [${this.expression}].`);
  }

  async nextAsync(after = new Date(), options = {}) {
    const input = after instanceof Date ? after : new Date(after);
    if (Number.isNaN(input.getTime())) throw new TypeError('Cron nextAsync() requires a valid date.');
    const candidate = new Date(input.getTime());
    candidate.setUTCSeconds(0, 0);
    candidate.setTime(candidate.getTime() + 60_000);
    const maximum = Math.max(1, Number(options.maxIterations) || 5 * 366 * 24 * 60);
    const slice = Math.max(1, Number(options.maxPerSlice) || 4_096);
    for (let index = 0; index < maximum; index++) {
      if (options.signal?.aborted) throw options.signal.reason || new DOMException('Cron search aborted.', 'AbortError');
      if (this.matches(candidate, options)) return new Date(candidate);
      candidate.setTime(candidate.getTime() + 60_000);
      if (index > 0 && index % slice === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    throw new RangeError(`No matching cron occurrence found within ${maximum} minutes for [${this.expression}].`);
  }

  toJSON() { return { source: this.source, expression: this.expression }; }
}

function parseField(input, minimum, maximum, aliases = {}, normalizeSunday = false) {
  const values = new Set();
  const text = String(input).toLowerCase();
  for (const part of text.split(',')) {
    if (!part) throw new TypeError(`Empty cron field component in [${input}].`);
    const pieces = part.split('/');
    if (pieces.length > 2) throw new TypeError(`Invalid cron step [${part}].`);
    const [rangeInput, stepInput] = pieces;
    const step = stepInput == null ? 1 : number(stepInput, aliases);
    if (!Number.isInteger(step) || step < 1) throw new TypeError(`Invalid cron step [${part}].`);
    let start; let end;
    if (rangeInput === '*') { start = minimum; end = maximum; }
    else if (rangeInput.includes('-')) {
      const range = rangeInput.split('-');
      if (range.length !== 2) throw new TypeError(`Invalid cron range [${part}].`);
      start = number(range[0], aliases); end = number(range[1], aliases);
    } else { start = number(rangeInput, aliases); end = start; }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < minimum || end > maximum || start > end) {
      throw new TypeError(`Invalid cron range [${part}] for ${minimum}-${maximum}.`);
    }
    for (let value = start; value <= end; value += step) values.add(normalizeSunday && value === 7 ? 0 : value);
  }
  return Object.freeze({ values, wildcard: text === '*' || text.startsWith('*/') });
}

function number(value, aliases) {
  const normalized = String(value).toLowerCase();
  return Object.prototype.hasOwnProperty.call(aliases, normalized) ? aliases[normalized] : Number(normalized);
}

function dateParts(date, options = {}) {
  const timeZone = options.timeZone || options.timezone;
  if (options.utc === true || String(timeZone || '').toUpperCase() === 'UTC') {
    return {
      minute: date.getUTCMinutes(), hour: date.getUTCHours(), day: date.getUTCDate(),
      month: date.getUTCMonth() + 1, weekday: date.getUTCDay(),
    };
  }
  if (!timeZone || timeZone === 'local') {
    return {
      minute: date.getMinutes(), hour: date.getHours(), day: date.getDate(),
      month: date.getMonth() + 1, weekday: date.getDay(),
    };
  }
  const formatter = new Intl.DateTimeFormat('en-US-u-ca-gregory', {
    timeZone: String(timeZone), hour12: false, hourCycle: 'h23',
    minute: '2-digit', hour: '2-digit', day: '2-digit', month: '2-digit', weekday: 'short',
  });
  const values = Object.create(null);
  for (const part of formatter.formatToParts(date)) if (part.type !== 'literal') values[part.type] = part.value;
  return {
    minute: Number(values.minute), hour: Number(values.hour) % 24, day: Number(values.day),
    month: Number(values.month), weekday: DAYS[String(values.weekday || '').slice(0, 3).toLowerCase()],
  };
}

export default CronExpression;
