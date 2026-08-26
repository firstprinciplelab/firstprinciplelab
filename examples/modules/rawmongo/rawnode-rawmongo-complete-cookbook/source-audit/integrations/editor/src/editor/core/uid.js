'use strict';

import { randomBytes, randomUUID } from 'node:crypto';

let sequence = 0;

function sanitizePrefix(prefix) {
  const value = String(prefix || 'rn')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return value || 'rn';
}

function randomToken() {
  try {
    return randomUUID().replace(/-/g, '');
  } catch {
    return randomBytes(16).toString('hex');
  }
}

/**
 * Create a collision-resistant editor identifier without external dependencies.
 * Existing callers keep the same createEditorId(prefix) API.
 */
export function createEditorId(prefix = 'rn') {
  sequence = (sequence + 1) >>> 0;
  return `${sanitizePrefix(prefix)}_${Date.now().toString(36)}_${sequence.toString(36)}_${randomToken()}`;
}

export class EditorIdGenerator {
  constructor(options = {}) {
    this.prefix = options.prefix || '';
  }

  create(prefix = 'rn') {
    return createEditorId(this.prefix ? `${this.prefix}_${prefix}` : prefix);
  }
}
