'use strict';

import { inspect } from 'node:util';

const DEFAULT_LEVEL_ROLES = Object.freeze({
  trace: 'muted',
  debug: 'debug',
  info: 'info',
  notice: 'accent',
  warn: 'warning',
  warning: 'warning',
  error: 'error',
  fatal: 'error',
  success: 'success',
});

const DEFAULT_REDACT = /password|passwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key/i;

function redact(value, matcher, seen = new WeakSet(), depth = 0, maxDepth = 8) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  if (depth >= maxDepth) return '[MaxDepth]';
  seen.add(value);

  if (Array.isArray(value)) return value.map((item) => redact(item, matcher, seen, depth + 1, maxDepth));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = matcher.test(key) ? '[redacted]' : redact(item, matcher, seen, depth + 1, maxDepth);
    matcher.lastIndex = 0;
  }
  return out;
}

function normalizeEntry(entry, message, context) {
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) return { ...entry };
  return {
    level: entry || 'info',
    message: message ?? '',
    ...(context && typeof context === 'object' ? context : {}),
  };
}

export class ColorLogFormatter {
  constructor(colors, options = {}) {
    if (!colors) throw new TypeError('ColorLogFormatter requires a RawNode Colors instance.');
    this.colors = colors;
    this.options = {
      mode: options.mode || 'auto',
      stream: options.stream || process.stdout,
      timestamp: options.timestamp !== false,
      uppercaseLevel: options.uppercaseLevel !== false,
      levelRoles: { ...DEFAULT_LEVEL_ROLES, ...(options.levelRoles || {}) },
      redact: options.redact === false ? null : (options.redact instanceof RegExp ? options.redact : DEFAULT_REDACT),
      maxDepth: Math.max(1, Number(options.maxDepth || 8)),
      inspect: { depth: 5, breakLength: 120, compact: true, colors: false, ...(options.inspect || {}) },
    };
  }

  format(entry, message = undefined, context = undefined) {
    const record = normalizeEntry(entry, message, context);
    const safe = this.options.redact
      ? redact(record, this.options.redact, new WeakSet(), 0, this.options.maxDepth)
      : record;
    const mode = this._mode();
    if (mode === 'json') return JSON.stringify(safe);
    if (mode === 'plain') return this.colors.plain(this._pretty(safe, false));
    return this._pretty(safe, true);
  }

  _mode() {
    if (this.options.mode !== 'auto') return this.options.mode;
    return this.options.stream?.isTTY === true ? 'pretty' : 'json';
  }

  _pretty(record, styled) {
    const level = String(record.level || 'info').toLowerCase();
    const label = this.options.uppercaseLevel ? level.toUpperCase() : level;
    const timestamp = record.timestamp || record.time || (this.options.timestamp ? new Date().toISOString() : null);
    const message = record.message ?? record.msg ?? '';
    const rest = { ...record };
    delete rest.level;
    delete rest.timestamp;
    delete rest.time;
    delete rest.message;
    delete rest.msg;

    const pieces = [];
    if (timestamp) pieces.push(styled ? this.colors.role('muted')(`[${timestamp}]`) : `[${timestamp}]`);
    const role = this.options.levelRoles[level] || 'info';
    pieces.push(styled ? this.colors.role(role)(label.padEnd(7)) : label.padEnd(7));
    pieces.push(this.colors.sanitize(String(message)));
    if (Object.keys(rest).length) pieces.push(inspect(rest, this.options.inspect));
    return pieces.join(' ');
  }
}

export function createColorLogFormatter(colors, options = {}) {
  const formatter = new ColorLogFormatter(colors, options);
  return formatter.format.bind(formatter);
}

export default ColorLogFormatter;
