// app/Services/Calendar/CalendarRecurrenceService.js

import { value, idOf } from './CalendarAccessService.js';

const WEEKDAYS = Object.freeze(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']);

function validDate(value, fallback = null) {
  if (!value) return fallback;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function startOfDay(date) {
  const out = new Date(date);
  out.setHours(0, 0, 0, 0);
  return out;
}

function dayDiff(a, b) {
  return Math.floor((startOfDay(a).getTime() - startOfDay(b).getTime()) / 86_400_000);
}

function addDays(date, count) {
  const out = new Date(date);
  out.setDate(out.getDate() + count);
  return out;
}

function addMonths(date, count) {
  const source = new Date(date);
  const day = source.getDate();
  const out = new Date(source);
  out.setDate(1);
  out.setMonth(out.getMonth() + count);
  const lastDay = new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate();
  out.setDate(Math.min(day, lastDay));
  return out;
}

function addYears(date, count) {
  const source = new Date(date);
  const out = new Date(source);
  const month = out.getMonth();
  out.setFullYear(out.getFullYear() + count);
  if (out.getMonth() !== month) out.setDate(0);
  return out;
}

function occurrenceKey(date) {
  return date.toISOString();
}

export class CalendarRecurrenceService {
  constructor({ maxOccurrences = Number(process.env.CALENDAR_MAX_OCCURRENCES || 1000) || 1000 } = {}) {
    this.maxOccurrences = Math.max(1, Math.min(10_000, maxOccurrences));
  }

  expand(event, rangeStart, rangeEnd) {
    const baseStart = validDate(value(event, 'start'));
    if (!baseStart) return [];

    const baseEnd = validDate(value(event, 'end'), baseStart);
    const duration = Math.max(0, baseEnd.getTime() - baseStart.getTime());
    const recurrence = value(event, 'recurrence', {}) || {};
    const frequency = String(recurrence.frequency || 'none').toLowerCase();
    const start = validDate(rangeStart, addDays(baseStart, -1));
    const end = validDate(rangeEnd, addYears(baseStart, 1));
    const until = validDate(recurrence.until, null);
    const countLimit = recurrence.count == null ? null : Math.max(1, Number(recurrence.count) || 1);
    const interval = Math.max(1, Number(recurrence.interval || 1) || 1);
    const exceptions = new Set((Array.isArray(value(event, 'recurrence_exceptions', []))
      ? value(event, 'recurrence_exceptions', [])
      : [])
      .map((item) => validDate(item))
      .filter(Boolean)
      .map((date) => occurrenceKey(date)));

    if (frequency === 'none') {
      if (baseEnd < start || baseStart > end) return [];
      return [this.occurrence(event, baseStart, new Date(baseStart.getTime() + duration), false)];
    }

    const output = [];
    let generated = 0;

    const push = (occurrenceStart) => {
      if (generated >= this.maxOccurrences) return false;
      generated++;
      if (countLimit && generated > countLimit) return false;
      if (until && occurrenceStart > until) return false;
      if (occurrenceStart > end) return false;
      if (exceptions.has(occurrenceKey(occurrenceStart))) return true;

      const occurrenceEnd = new Date(occurrenceStart.getTime() + duration);
      if (occurrenceEnd >= start && occurrenceStart <= end) {
        output.push(this.occurrence(event, occurrenceStart, occurrenceEnd, true));
      }
      return true;
    };

    if (frequency === 'daily') {
      let cursor = new Date(baseStart);
      while (cursor <= end && generated < this.maxOccurrences) {
        if (!push(cursor)) break;
        cursor = addDays(cursor, interval);
      }
      return output;
    }

    if (frequency === 'weekly') {
      const weekdays = Array.isArray(recurrence.by_weekday) && recurrence.by_weekday.length
        ? new Set(recurrence.by_weekday.map((day) => String(day).toUpperCase()))
        : new Set([WEEKDAYS[baseStart.getDay()]]);

      let cursor = new Date(baseStart);
      while (cursor <= end && generated < this.maxOccurrences * 7) {
        const diff = dayDiff(cursor, baseStart);
        const week = Math.floor(diff / 7);
        if (week % interval === 0 && weekdays.has(WEEKDAYS[cursor.getDay()])) {
          const occurrenceStart = new Date(cursor);
          occurrenceStart.setHours(
            baseStart.getHours(),
            baseStart.getMinutes(),
            baseStart.getSeconds(),
            baseStart.getMilliseconds(),
          );
          if (occurrenceStart >= baseStart && !push(occurrenceStart)) break;
        }
        cursor = addDays(cursor, 1);
      }
      return output;
    }

    if (frequency === 'monthly') {
      let cursor = new Date(baseStart);
      while (cursor <= end && generated < this.maxOccurrences) {
        if (!push(cursor)) break;
        cursor = addMonths(cursor, interval);
      }
      return output;
    }

    if (frequency === 'yearly') {
      let cursor = new Date(baseStart);
      while (cursor <= end && generated < this.maxOccurrences) {
        if (!push(cursor)) break;
        cursor = addYears(cursor, interval);
      }
      return output;
    }

    return [this.occurrence(event, baseStart, baseEnd, false)];
  }

  occurrence(event, start, end, recurring = false) {
    const seriesId = idOf(event);
    return {
      seriesId,
      occurrenceId: recurring ? `${seriesId}::${start.toISOString()}` : seriesId,
      start,
      end,
      recurring,
    };
  }
}

export default CalendarRecurrenceService;
