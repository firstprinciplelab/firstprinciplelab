'use strict';

import { createHash } from 'node:crypto';
import { DuplicateRouteNameError } from './errors/RouteError.js';
import { safeClone, stableStringify } from '../support/safe.js';

export class RouteManifest {
  constructor(options = {}) {
    this.detectGlobalNameConflicts = options.detectGlobalNameConflicts !== false;
    this.entries = [];
    this.byName = new Map();
    this.frozen = false;
  }

  add(input) {
    if (this.frozen) throw new Error('Route manifest is frozen.');
    const entries = Array.isArray(input) ? input : [input];
    for (const raw of entries) {
      if (!raw) continue;
      const entry = Object.freeze(safeClone(raw));
      if (entry.name && this.detectGlobalNameConflicts) {
        const existing = this.byName.get(entry.name);
        if (existing) throw new DuplicateRouteNameError(`Duplicate global route name '${entry.name}'.`, { protocol: entry.protocol, route: entry.name });
        this.byName.set(entry.name, entry);
      }
      this.entries.push(entry);
    }
    return this;
  }

  list(options = {}) {
    return this.entries.filter((entry) => !options.protocol || entry.protocol === options.protocol).map((entry) => ({ ...entry }));
  }
  named(name) { return this.byName.get(String(name)) || null; }
  fingerprint() { return createHash('sha256').update(stableStringify(this.entries)).digest('hex'); }
  freeze() { this.frozen = true; Object.freeze(this.entries); return this; }
  snapshot() { return { routes: this.list(), count: this.entries.length, fingerprint: this.fingerprint(), frozen: this.frozen }; }
}

export default RouteManifest;


