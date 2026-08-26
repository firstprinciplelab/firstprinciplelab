'use strict';

import { estimateBytes, normalizeError, safeClone } from '../internal/primitives.js';

export class Diagnostics {
  constructor(options = {}) {
    this.maxItems = Math.max(1, Number(options.maxItems || 512));
    this.maxBytes = Math.max(1024, Number(options.maxBytes || 4 * 1024 * 1024));
    this.items = [];
    this.bytes = 0;
  }

  add(level, code, message, details = {}) {
    const item = Object.freeze({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      at: new Date().toISOString(),
      level: String(level || 'info'),
      code: String(code || 'CONFIG_DIAGNOSTIC'),
      message: String(message || ''),
      ...safeClone(details),
    });
    const bytes = estimateBytes(item);
    if (bytes > this.maxBytes) return false;
    this.items.push({ item, bytes });
    this.bytes += bytes;
    while (this.items.length > this.maxItems || this.bytes > this.maxBytes) {
      const removed = this.items.shift();
      this.bytes -= removed?.bytes || 0;
    }
    return item;
  }

  error(error, details = {}) {
    const normalized = normalizeError(error);
    return this.add('error', normalized.code || 'CONFIG_ERROR', normalized.message, { ...details, error: normalized });
  }

  list(options = {}) {
    const level = options.level ? String(options.level) : null;
    const limit = Math.max(0, Number(options.limit ?? this.items.length));
    const selected = this.items.map((entry) => entry.item).filter((item) => !level || item.level === level);
    return safeClone(limit ? selected.slice(-limit) : selected);
  }

  clear() { this.items.length = 0; this.bytes = 0; }
  snapshot() { return Object.freeze({ count: this.items.length, bytes: this.bytes, maxItems: this.maxItems, maxBytes: this.maxBytes }); }
}

export default Diagnostics;
