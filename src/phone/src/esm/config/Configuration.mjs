
'use strict';

import { deepMerge, getPath, safeClone } from '../support/utilities.mjs';

export class Configuration {
  constructor(defaults = {}, supplied = {}) {
    this.values = deepMerge(defaults, supplied);
  }
  get(path, fallback = undefined) { return getPath(this.values, path, fallback); }
  has(path) { return getPath(this.values, path, Symbol.for('missing')) !== Symbol.for('missing'); }
  all() { return safeClone(this.values); }
  merge(values) { this.values = deepMerge(this.values, values); return this; }
  snapshot() { return this.all(); }
}

export default Configuration;
