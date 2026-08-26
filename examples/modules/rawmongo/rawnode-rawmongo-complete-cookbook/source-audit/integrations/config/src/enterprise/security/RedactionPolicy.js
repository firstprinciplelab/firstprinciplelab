'use strict';

import { matchesPath, safeClone } from '../internal/primitives.js';

const SECRET_KEY = /(?:^|[._-])(secret|password|passwd|pwd|token|api[-_]?key|private[-_]?key|client[-_]?secret|authorization|credential|pepper|signing[-_]?key|session[-_]?key|app[-_]?key)(?:$|[._-])/i;

export class RedactionPolicy {
  constructor(options = {}) {
    this.paths = Array.isArray(options.paths) ? options.paths.slice() : [];
    this.replacement = options.replacement ?? '[redacted]';
    this.detectNames = options.detectNames !== false;
    this.custom = typeof options.custom === 'function' ? options.custom : null;
  }

  sensitive(path, key = '') {
    if (this.custom && this.custom(path, key) === true) return true;
    if (matchesPath(path, this.paths)) return true;
    return this.detectNames && SECRET_KEY.test(`.${path || key}.`);
  }

  redact(value, path = '') {
    if (this.sensitive(path, path.split('.').at(-1) || '')) return this.replacement;
    if (Array.isArray(value)) return value.map((entry, index) => this.redact(entry, `${path}[${index}]`));
    if (value && typeof value === 'object') {
      const output = {};
      for (const key of Object.keys(value)) {
        const childPath = path ? `${path}.${key}` : key;
        output[key] = this.redact(value[key], childPath);
      }
      return output;
    }
    return safeClone(value);
  }
}

export default RedactionPolicy;
