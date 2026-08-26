'use strict';

import diagnosticsChannel from 'node:diagnostics_channel';
import { JwtContext } from './JwtContext.js';

const SENSITIVE = /token|secret|private|password|signature|payload|claims|authorization|cookie|keymaterial/i;
const CHANNEL_CACHE = new Map();

function channel(name) {
  let value = CHANNEL_CACHE.get(name);
  if (!value) {
    value = diagnosticsChannel.channel(name);
    CHANNEL_CACHE.set(name, value);
  }
  return value;
}

function redact(value, depth = 0, seen = new WeakSet()) {
  if (depth > 6) return '[Truncated]';
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (value instanceof Error) {
    return {
      name: value.name,
      code: value.code,
      category: value.category,
      retryable: value.retryable === true,
      message: value.publicMessage || (value.expose === true ? value.message : undefined),
    };
  }
  if (Array.isArray(value)) return value.slice(0, 50).map((entry) => redact(entry, depth + 1, seen));
  const output = Object.create(null);
  let count = 0;
  for (const [key, entry] of Object.entries(value)) {
    if (++count > 100) { output.__truncated = true; break; }
    output[key] = SENSITIVE.test(key) ? '[REDACTED]' : redact(entry, depth + 1, seen);
  }
  return output;
}

export class JwtAudit {
  constructor(options = {}) {
    this.events = options.events || null;
    this.logger = options.logger || null;
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 256);
    this.history = [];
    this.diagnostics = options.diagnostics !== false;
    this.channelPrefix = String(options.channelPrefix || 'rawnode.jwt');
  }

  emit(name, payload = {}) {
    const event = Object.freeze({
      name,
      at: Date.now(),
      context: redact(JwtContext.current()),
      ...redact(payload),
    });
    if (this.historyLimit > 0) {
      this.history.push(event);
      if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    }
    try { this.events?.dispatch?.(name, event); this.events?.emit?.(name, event); } catch {}
    try { this.logger?.info?.(name, event); } catch {}
    if (this.diagnostics) {
      try {
        channel(this.channelPrefix).publish(event);
        channel(`${this.channelPrefix}.${name.replace(/:/g, '.')}`).publish(event);
      } catch {}
    }
    return event;
  }

  snapshot() { return this.history.map((event) => ({ ...event, context: { ...(event.context || {}) } })); }
  clear() { this.history.length = 0; }
}

export default JwtAudit;
